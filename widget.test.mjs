import {scriptableTest} from './scripts/test-scriptable.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import worker from './dist/server/index.js'
import vercel from './api/portal.js'
import {merge,valid} from './client/cloud.js'

const uid=()=>crypto.randomUUID()
const owner=uid(),date='2026-12-30'
const env={SUPABASE_URL:'https://db.example.org',GOPONTO_SITE_URL:'https://app.example.org',
 GOPONTO_API_KEY:uid(),GOPONTO_DB_TOKEN:uid(),GOPONTO_OWNER_EMAIL:'owner@example.org'}
const record=(fields={})=>({id:uid(),key:date,kind:'Trabalho',t:[],prev:'',
 note:'nota privada',at:new Date().toISOString(),...fields})
const punch=({date,generation,revision,nextAction})=>({
 op:'widget_punch',date,generation,revision,nextAction,requestId:uid()
})

function setup(t,platform='worker'){
 const ms=(time,day=date)=>Date.parse(day+'T'+time+':00-03:00')
 t.mock.timers.enable({apis:['Date'],now:ms('08:00')})
 const db={generation:3,all:[],writes:0,allowed:true}
 if(platform==='vercel'){
  const previous=process.env
  process.env={...previous,...env}
  t.after(()=>{process.env=previous})
 }
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(url===env.SUPABASE_URL+'/auth/v1/user'){
   db.onAuth?.()
   if(opts.headers.Authorization!=='Bearer session')return Response.json({},{status:401})
   return Response.json({id:owner,email:env.GOPONTO_OWNER_EMAIL,
    email_confirmed_at:'2026-01-01',identities:[{provider:'email'}]})
  }
  const {usuario,operacao,versao,eventos}=JSON.parse(opts.body)
  assert.equal(url,env.SUPABASE_URL+'/rest/v1/rpc/goponto_portal')
  assert.equal(opts.headers['x-goponto-key'],env.GOPONTO_DB_TOKEN)
  assert.equal(usuario,owner)
  if(operacao==='status')return Response.json({linked:true,allowed:db.allowed,generation:db.generation})
  assert.equal(operacao,'sync')
  if(!db.allowed)return Response.json({error:'account'})
  if(eventos.length){
   db.writes++
   assert.equal(eventos.length,1)
   assert.ok(valid(eventos[0]))
   db.beforeWrite?.()
  }
  if(versao!==db.generation)return Response.json({reset:true,generation:db.generation})
  db.all=merge(db.all,eventos).items
  if(eventos.length&&db.loseResponse)throw Error('Conexão interrompida após gravar')
  return Response.json({app:'GoPonto',generation:db.generation,all:db.all})
 })
 async function send(data={},expected=200){
  const req=new Request(env.GOPONTO_SITE_URL+'/api/portal',{method:'POST',
   headers:{'content-type':'application/json','x-goponto-client':'2'},
   body:JSON.stringify({op:'widget_status',access:'session',...data})})
  const res=platform==='worker'?await worker.fetch(req,env):await vercel.fetch(req)
  const body=await res.json()
  assert.equal(res.status,expected,JSON.stringify(body))
  assert.match(res.headers.get('cache-control'),/no-store/)
  assert.doesNotMatch(JSON.stringify(body),/nota privada|"all"|"email"|"access"/)
  return body
 }
 return {db,send,at:(...args)=>t.mock.timers.setTime(ms(...args))}
}

for(const platform of ['worker','vercel'])test(platform+' · quatro batidas, saldo e fim da jornada',async t=>{
 const {db,send,at}=setup(t,platform)
 db.all=[record({kind:'Transferência',key:'saldo-2026-11-26',value:91})]
 const times=['08:00','12:00','13:30','17:54']
 const actions=['entry','lunch_start','lunch_end','exit']
 let state=await send()
 assert.equal(state.revision,'')
 assert.equal(state.status,'not_started')
 assert.deepEqual(state.cycle,['2026-11-26','2027-02-25'])
 assert.equal(db.writes,0)
 for(const [i,time] of times.entries()){
  at(time)
  state=await send()
  assert.equal(state.nextAction,actions[i])
  assert.equal(state.canPunch,true)
  const req=punch(state)
  state=await send(req)
  assert.deepEqual(state.receipt,{date,time,action:actions[i],requestId:req.requestId})
  assert.equal(state.revision,req.requestId)
  assert.deepEqual(state.punches,times.slice(0,i+1))
  assert.equal(state.status,['working','break','working','completed'][i])
  assert.equal(state.expectedExit,i===3?null:'17:54')
  assert.equal(state.balanceMinutes,91)
  if(i===2){
   at('16:00')
   const partial=await send()
   assert.equal(partial.workedMinutes,390)
   assert.equal(partial.remainingMinutes,114)
  }
 }
 assert.equal(state.nextAction,null)
 assert.equal(state.canPunch,false)
 assert.equal(state.workedMinutes,504)
 assert.equal((await send({...punch(state),nextAction:'exit'},409)).error,'complete')
 assert.equal(db.writes,4)
})

test('sessão, titular, contrato e horário sob controle do servidor',async t=>{
 const {db,send}=setup(t)
 const req=punch(await send())
 for(const data of [{},req]){
  await send({...data,access:null},401)
  await send({...data,access:'bad'},401)
  db.allowed=false
  await send(data,403)
  db.allowed=true
 }
 for(const patch of [{time:'07:00'},{events:[record()]},{requestId:null},{revision:null},{generation:-1}]){
  await send({...req,...patch},400)
 }
 await send({events:[record()]},400)
 await send({...req,nextAction:'exit'},409)
 assert.equal(db.writes,0)
})

test('toque duplo, minuto repetido, reenvio após perda de conexão e UUID em maiúsculas',async t=>{
 const {db,send,at}=setup(t)
 const state=await send(),req=punch(state)
 req.requestId=req.requestId.toUpperCase()
 db.loseResponse=true
 await send(req,503)
 db.loseResponse=false
 const saved=await send(req)
 assert.equal(saved.receipt.time,'08:00')
 assert.equal((await send(punch(saved),409)).error,'time_order')
 at('12:00')
 assert.equal((await send(req)).receipt.time,'08:00')
 assert.equal((await send(punch(state),409)).error,'changed')
 await send({...punch(saved),requestId:req.requestId},409)
 assert.equal(db.writes,1)
 assert.equal(db.all.length,1)
})

test('edição concorrente e limpeza do histórico entre leitura e gravação',async t=>{
 const {db,send}=setup(t)
 const req=punch(await send())
 db.beforeWrite=()=>db.all.push(record({t:['07:55']}))
 await send(req,409)
 assert.deepEqual(db.all.map(row=>row.t),[['07:55']])
 db.beforeWrite=()=>{db.all=[];db.generation++}
 await send(punch(await send()),409)
 await send(req,409)
 assert.equal(db.all.length,0)
})

test('folga, férias, meio período, anotação, remoção, virada de dia e fim de semana',async t=>{
 const {db,send,at}=setup(t)
 for(const fields of [{kind:'Folga'},{kind:'Férias'},{t:['06:00','07:30'],half:'Folga'}]){
  db.all=[record(fields)]
  const state=await send()
  assert.equal(state.canPunch,false)
  await send({...punch(state),nextAction:'entry'},409)
 }
 db.all=[record({kind:'Removido',deleted:true})]
 const saved=await send(punch(await send()))
 assert.equal(db.all.at(-1).prev,db.all[0].id)
 assert.equal(db.all.at(-1).note,'')
 db.all=[record({t:['07:00']})]
 at('13:10')
 const late=await send()
 assert.ok(late.warnings.some(w=>w.sev==='bad'))
 await send(punch(late))
 assert.equal(db.all.at(-1).note,'nota privada')
 at('23:59','2027-01-01')
 const before=await send()
 assert.equal(before.date,'2027-01-01')
 at('00:01','2027-01-02')
 await send(punch(before),409)
 await send(punch(saved),409)
 await send(punch(await send()))
 assert.equal(db.all.at(-1).kind,'Extra')
 assert.equal(db.all.at(-1).key,'2027-01-02')
})

test('o minuto de chegada prevalece sobre a latência, sem atravessar a meia-noite',async t=>{
 const {db,send,at}=setup(t)
 const req=punch(await send())
 db.onAuth=()=>at('08:01')
 const saved=await send(req)
 assert.equal(saved.receipt.time,'08:00')
 assert.equal(saved.time,'08:01')
 at('23:59')
 db.onAuth=()=>at('00:00','2026-12-31')
 assert.equal((await send(punch(saved),409)).error,'changed')
 assert.equal(db.writes,1)
})

test('intervalo · janela, sugestão e limites com e sem retorno',async t=>{
 const {db,send,at}=setup(t)
 db.all=[record({t:['08:00','12:00']})]
 at('12:59')
 const interval=await send()
 assert.deepEqual(interval.returnWindow,{earliest:'13:00',suggested:'13:30',latest:'14:00'})
 assert.equal(interval.pauseMinutes,59)
 assert.equal(interval.hint,'A partir de 13:00')
 assert.equal(interval.nextCheckMinutes,1)
 assert.equal(interval.canPunch,true)
 at('13:29')
 assert.equal((await send()).nextCheckMinutes,1)
 at('13:30')
 assert.equal((await send()).hint,'Volte até 14:00')
 at('13:50')
 assert.equal((await send()).warnings[0].sev,'warn')
 at('14:00')
 assert.equal((await send()).nextCheckMinutes,1)
 at('14:01')
 const late=await send()
 assert.equal(late.hint,'Pausa maior que 2h')
 assert.equal(late.expectedExit,'18:25')
 for(const [time,bad] of [['12:59',true],['13:00',false],['14:00',false],['14:01',true]]){
  db.all=[record({t:['08:00','12:00']})]
  at(time)
  const state=await send(punch(await send()))
  assert.equal(state.returnWindow,null)
  assert.equal(state.warnings.some(w=>w.sev==='bad'),bad)
  assert.equal(state.punches.at(-1),time)
 }
})

test('avisos informativos · 6h seguidas, teto de 10h e extra disponível',async t=>{
 const {db,send,at}=setup(t,'vercel')
 db.all=[record({t:['08:00']})]
 at('13:49')
 const first=await send()
 assert.equal(first.pauseBy,'14:00')
 assert.equal(first.nextCheckMinutes,1)
 for(const [time,severity] of [['13:50','warn'],['14:00','warn'],['14:01','bad']]){
  at(time)
  const state=await send()
  assert.equal(state.warnings[0].sev,severity)
  assert.equal(state.canPunch,true)
 }
 db.all=[record({t:['08:00','12:00','13:30']})]
 for(const [time,amount,available] of [['16:00',0,96],['17:54',0,96],['18:24',30,66],['19:20',86,10],['19:30',96,0],['19:31',97,0]]){
  at(time)
  const state=await send()
  assert.equal(state.exitBy,'19:30')
  assert.equal(state.expectedExit,'17:54')
  assert.equal(state.maxExtraMinutes,96)
  assert.equal(state.extraMinutes,amount)
  assert.equal(state.availableExtraMinutes,available)
  assert.equal(state.dayBalanceMinutes,null)
  if(available<=10)assert.equal(state.warnings[0].sev,amount>96?'bad':'warn')
 }
 const finished=await send(punch(await send()))
 assert.equal(finished.dayBalanceMinutes,97)
 assert.equal(finished.balanceMinutes,97)
 assert.equal(finished.hint,'10h excedidas')
 assert.equal(finished.nextAction,null)
 assert.equal(finished.exitBy,null)
 db.all=[record({t:['08:00','11:00','12:30']})]
 at('16:00')
 const shorter=await send()
 assert.equal(shorter.availableExtraMinutes,36)
 assert.equal(shorter.exitBy,'18:30')
 db.all=[record({t:['08:00','10:00','11:30']})]
 const conflict=await send()
 assert.equal(conflict.availableExtraMinutes,0)
 assert.equal(conflict.hint,'Limite 17:30')
})

test('meio período, bloqueios, mudança de escala e transferência no limite do ciclo',async t=>{
 const {db,send,at}=setup(t)
 at('16:00')
 for(const [half,credit,balance] of [['Descontar',240,-264],['Folga',504,0]]){
  db.all=[record({t:['08:00','12:00'],half})]
  const state=await send()
  assert.equal(state.status,'completed')
  assert.equal(state.half,half)
  assert.equal(state.workedMinutes,240)
  assert.equal(state.creditedMinutes,credit)
  assert.equal(state.dayBalanceMinutes,balance)
  assert.equal(state.balanceMinutes,balance)
  assert.equal(state.pauseMinutes,null)
  assert.equal(state.returnWindow,null)
  assert.equal(state.canPunch,false)
 }
 for(const kind of ['Folga','Férias','Feriado','Abono','Falta','Compensação']){
  db.all=[record({kind})]
  const state=await send()
  assert.equal(state.reason,'non_working_day')
  assert.equal(state.nextAction,null)
  assert.equal(state.maxExtraMinutes,0)
 }
 for(const [key,goal,lunch,extra] of [['2026-11-30',528,70,72],['2026-12-01',504,90,96]]){
  at('12:10',key)
  db.all=[record({key,t:['08:00','12:00']})]
  const state=await send()
  assert.deepEqual([state.targetMinutes,state.plannedLunchMinutes,state.maxExtraMinutes],[goal,lunch,extra])
  assert.equal(state.returnWindow.suggested,lunch===70?'13:10':'13:30')
 }
 db.all=[record({key:'saldo-2026-11-26',kind:'Transferência',value:91}),
  record({key:'saldo-2027-02-26',kind:'Transferência',value:-15})]
 at('23:59','2027-02-25')
 const previous=await send()
 assert.equal(previous.balanceMinutes,91)
 assert.equal(previous.nextCheckMinutes,1)
 at('00:00','2027-02-26')
 const next=await send()
 assert.equal(next.balanceMinutes,-15)
 assert.deepEqual(next.cycle,['2027-02-26','2027-05-25'])
 assert.equal(db.writes,0)
})

test('os três tamanhos do widget exibem o resumo do servidor sem criar batidas',async t=>{
 const {db,send,at}=setup(t)
 const device={id:uid(),site:env.GOPONTO_SITE_URL,deviceToken:'gpdev_'+'2'.repeat(64)}
 const sim=scriptableTest(device,async()=>Response.json(await send()))
 db.all=[record({t:['08:00']})]
 at('13:50')
 for(const size of ['small','medium','large']){
  const view=await sim.render(null,size)
  assert.match(view.text,/10 min até 6h/)
  assert.ok(view.punch)
 }
 db.all=[record({t:['08:00','12:00']})]
 at('12:59')
 const lunch=await sim.render(null,'large')
 assert.match(lunch.text,/Retorno sugerido 13:30/)
 assert.match(lunch.text,/Volte entre 13:00 e 14:00/)
 assert.match(lunch.text,/Saída prevista 17:54/)
 assert.equal(+lunch.widget.refreshAfterDate-Date.now(),60000)
 at('14:01')
 const late=await sim.render()
 assert.match(late.text,/Pausa maior que 2h/)
 assert.match(late.text,/Intervalo 2h01/)
 assert.doesNotMatch(late.text,/Retorno sugerido/)
 assert.ok(late.punch)
 db.all=[record({t:['08:00','11:00','12:30']})]
 at('16:30')
 const extra=await sim.render(null,'large')
 assert.match(extra.text,/Saída limite 18:30 · Extra disponível 0h36/)
 at('18:10')
 assert.match((await sim.render()).text,/Extra \+0h16/)
 for(const half of ['Folga','Descontar']){
  db.all=[record({t:['08:00','12:00'],half})]
  const result=await sim.render(null,'large')
  assert.match(result.text,/Trabalhadas 4h00/)
  assert.ok(result.text.includes('Meio período · '+half))
  assert.equal(result.punch,undefined)
  assert.deepEqual(result.progress,[half==='Folga'?100:100*240/504])
  assert.ok(result.text.includes(half==='Folga'?'Computadas 8h24':'Concluída · −4h24'))
 }
 db.all=[record({kind:'Férias'})]
 const blocked=await sim.render(null,'large')
 assert.match(blocked.text,/Férias/)
 assert.doesNotMatch(blocked.text,/Restam|Almoço previsto/)
 assert.equal(blocked.punch,undefined)
 assert.ok(sim.calls.every(c=>c.op==='widget_status'))
 assert.equal(db.writes,0)
})
