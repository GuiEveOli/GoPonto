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
