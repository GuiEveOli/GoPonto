import {clock,info,now,range,summary,validate,weekday} from '../client/core.js'

const actions=['entry','lunch_start','lunch_end','exit']
const buttons=['Registrar entrada','Iniciar almoço','Retornar do almoço','Encerrar jornada']
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
const problem=(error,status=409)=>({body:{error},status})

function snapshot(result,instant){
 const {today,time,n}=instant
 const db=Object.create(null)
 for(const event of result.all)db[event.key]=event
 const row=info(today,db,today,n)
 const count=row.t.length
 // Como no PWA, um fim de semana sem registro aceita uma jornada extra.
 const blocked=!row.work&&!!row.r
 const done=row.complete
 const next=done||blocked?null:actions[count]
 const reason=done?'complete':blocked?'non_working_day':
  validate([...row.t,time])?'time_order':null
 const cycle=range('Ciclo',today)
 const body={
  date:today,time,generation:result.generation,revision:db[today]?.id||'',
  status:blocked?'blocked':done?'completed':['not_started','working','break','working'][count],
  kind:row.r?.kind||(weekday(today)?'Trabalho':'Extra'),punches:row.t,
  workedMinutes:row.worked,targetMinutes:blocked?0:row.goal,
  remainingMinutes:done||blocked?0:Math.max(0,row.goal-row.worked),
  balanceMinutes:summary(cycle,db,today).balance,cycle,
  expectedExit:!count||done||blocked?null:clock(row.exit),
  nextAction:next,buttonLabel:next?buttons[count]:null,canPunch:!reason,reason,
  warnings:row.warnings
 }
 return {body,note:row.r?.note||''}
}

function checkResult(result,generation){
 if(result.error==='account')return problem('account',403)
 if(result.reset)return problem('changed')
 if(result.app!=='GoPonto'||result.generation!==generation||!Array.isArray(result.all))
  return problem('unavailable',503)
}

// A RPC ignora IDs repetidos e versões concorrentes. Só confirme uma
// batida que exista no histórico devolvido pelo banco, inclusive no reenvio.
function receipt(result,request){
 const event=result.all.find(v=>v.id===request.requestId)
 if(!event)return null
 if(event.key!==request.date||event.prev!==request.revision||
    !['Trabalho','Extra'].includes(event.kind)||actions[event.t.length-1]!==request.nextAction)
  return problem('changed')
 const {body}=snapshot(result,now())
 body.receipt={requestId:event.id,date:event.key,time:event.t.at(-1),action:request.nextAction}
 return {body}
}

export async function widget(data,user,rpc,receivedAt){
 const punch=data.op==='widget_punch'
 const fields=punch?['op','access','generation','date','revision','nextAction','requestId']:['op','access']
 if(Object.keys(data).some(key=>!fields.includes(key)))return problem('invalid',400)
 let generation=data.generation
 if(punch){
  if(!Number.isSafeInteger(generation)||generation<0||generation>2147483647||
     typeof data.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(data.date)||
     !(data.revision===''||uuid(data.revision))||!actions.includes(data.nextAction)||
     !uuid(data.requestId))return problem('invalid',400)
  data={...data,requestId:data.requestId.toLowerCase()}
 }else{
  const state=await rpc('status',user)
  if(!state.linked||!state.allowed)return problem('account',403)
  if(!Number.isSafeInteger(state.generation))return problem('unavailable',503)
  generation=state.generation
 }
 const current=await rpc('sync',user,generation,[])
 const error=checkResult(current,generation)
 if(error)return error
 if(!punch)return {body:snapshot(current,now()).body}

 const existing=receipt(current,data)
 if(existing)return existing
 const at=receivedAt.toISOString()
 const {body,note}=snapshot(current,now(receivedAt))
 if(body.date!==data.date||body.date!==now().today||body.revision!==data.revision)return problem('changed')
 if(!body.canPunch)return problem(body.reason)
 if(body.nextAction!==data.nextAction)return problem('changed')
 const event={id:data.requestId,key:body.date,prev:body.revision,kind:body.kind,
  t:[...body.punches,body.time],note,at}
 const saved=await rpc('sync',user,generation,[event])
 return checkResult(saved,generation)||receipt(saved,data)||problem('changed')
}
