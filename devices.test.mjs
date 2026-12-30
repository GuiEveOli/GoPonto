import {scriptableTest} from './scripts/test-scriptable.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {PGlite} from '@electric-sql/pglite'
import worker from './dist/server/index.js'
import vercel from './api/portal.js'

const owner=randomUUID(),other=randomUUID()
const env={SUPABASE_URL:'https://db.example.org',GOPONTO_SITE_URL:'https://app.example.org',
 GOPONTO_API_KEY:randomUUID(),GOPONTO_DB_TOKEN:randomUUID(),GOPONTO_OWNER_EMAIL:'gui@example.org'}
const hash=s=>createHash('sha256').update(s).digest('hex')
const source=path=>readFileSync(path,'utf8')
const session={access:'test-session'}
const post=(op,fields={})=>new Request(env.GOPONTO_SITE_URL+'/api/portal',{method:'POST',
 headers:{'content-type':'application/json','x-goponto-client':'2'},body:JSON.stringify({op,...fields})})

test('PostgreSQL local · vínculo, acesso restrito e revogação',async t=>{
 const db=new PGlite()
 const before=process.env
 process.env={...before,...env}
 t.after(async()=>{process.env=before;await db.close()})
 await db.exec('create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key)')
 await db.query('insert into auth.users values ($1),($2)',[owner,other])
 for(const file of ['schema','portal','devices'])
  await db.exec(source('database/'+file+'.sql').replaceAll('TOKEN_SHA256',hash(env.GOPONTO_DB_TOKEN)))
 await db.query('update public.goponto_controle set titular=$1',[owner])
 const rpc=async(op,user,data,key=env.GOPONTO_DB_TOKEN)=>db.transaction(async tx=>{
  await tx.exec('set local role anon')
  await tx.query("select set_config('request.headers',$1,true)",[JSON.stringify({'x-goponto-key':key,'x-goponto-action':op})])
  return (await tx.query('select public.goponto_dispositivo($1,$2,$3) as result',[op,user,JSON.stringify(data)])).rows[0].result
 })
 await assert.rejects(rpc('device_list',owner,{},'wrong'),e=>e.code==='42501')
 assert.equal((await rpc('device_list',other,{})).error,'account')
 let beforeWrite
 const dbCalls=[]
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(url===env.SUPABASE_URL+'/auth/v1/user'){
   if(options.headers.Authorization!=='Bearer '+session.access)return Response.json({},{status:401})
   return Response.json({id:owner,email:env.GOPONTO_OWNER_EMAIL,email_confirmed_at:'2026-01-01',identities:[{provider:'email'}]})
  }
  assert.equal(url,env.SUPABASE_URL+'/rest/v1/rpc/goponto_dispositivo')
  const {operacao,usuario,dados}=JSON.parse(options.body)
  assert.equal(options.headers['x-goponto-action'],operacao)
  dbCalls.push(options.body)
  if(dados.events?.length&&beforeWrite)await beforeWrite()
  return Response.json(await rpc(operacao,usuario,dados,options.headers['x-goponto-key']))
 })
 async function send(op,data,expected=200,useVercel=false){
  const res=useVercel?await vercel.fetch(post(op,data)):await worker.fetch(post(op,data),env)
  const body=await res.json()
  assert.equal(res.status,expected,op+' '+(body.error||''))
  assert.match(res.headers.get('cache-control'),/no-store/)
  return body
 }
 const create=name=>send('device_create',{...session,name})
 const list=async()=>(await send('device_list',session)).devices
 for(const op of ['device_create','device_revoke','device_list'])await send(op,{},401)
 await send('device_create',{...session,name:' '},400)
 const expired=await create('Antigo')
 await db.exec("update goponto_private.dispositivos set expira=now()-interval '1 second'")
 await send('device_pair',{code:expired.code},401)
 assert.deepEqual(await list(),[])
 const old=await create('Primeiro')
 const fresh=await create('iPhone')
 await send('device_pair',{code:old.code},401)
 const attempts=await Promise.all([0,1].map(()=>worker.fetch(post('device_pair',{code:fresh.code}),env)))
 assert.deepEqual(attempts.map(r=>r.status).sort(),[200,401])
 const paired=await attempts.find(r=>r.ok).json()
 assert.equal(paired.id,fresh.id)
 const token={deviceToken:paired.deviceToken}
 assert.match(token.deviceToken,/^gpdev_[0-9a-f]{64}$/)
 assert.ok(dbCalls.every(s=>!s.includes(token.deviceToken)&&!s.includes(fresh.code.replaceAll('-',''))))
 const stored=(await db.query('select * from goponto_private.dispositivos')).rows[0]
 assert.equal(stored.credencial,hash(token.deviceToken))
 assert.equal(stored.codigo,null)
 const [device]=await list()
 assert.deepEqual(Object.keys(device).sort(),['expiresAt','id','lastSeenAt','name','pairedAt'])
 assert.ok(device.pairedAt&&device.lastSeenAt)
 for(const op of ['device_create','device_list','device_revoke','sync','clear','link'])
  await send(op,token,400)
 await send('widget_status',{...session,...token},400)
 await send('widget_punch',{...token,events:[]},400)
 const state=await send('widget_status',token,200,true)
 const {generation,date,revision,nextAction}=state
 const punch={...token,generation,date,revision,nextAction,requestId:randomUUID()}
 const saved=await send('widget_punch',punch)
 assert.equal(saved.receipt.requestId,punch.requestId)
 assert.equal((await send('widget_punch',punch)).punches.length,1)
 const second=await create('iPad')
 const tablet=await send('device_pair',{code:second.code})
 await send('device_revoke',{...session,id:paired.id})
 await send('widget_status',token,401)
 await send('widget_punch',punch,401)
 assert.equal((await list()).length,1)
 const tabletToken={deviceToken:tablet.deviceToken}
 await send('widget_status',tabletToken)
 await db.exec('delete from public.goponto_registros')
 beforeWrite=()=>send('device_revoke',{...session,id:tablet.id})
 await send('widget_punch',{...punch,...tabletToken,requestId:randomUUID()},401)
 assert.equal((await db.query('select * from public.goponto_registros')).rows.length,0)
 assert.deepEqual(await list(),[])
 beforeWrite=null

 await t.test('Widget → API → PostgreSQL · quatro batidas, prévia, dupla, falha de rede e revogação',async t=>{
  const link=await send('device_pair',{code:(await create('iPhone')).code})
  const device={site:env.GOPONTO_SITE_URL,id:link.id,deviceToken:link.deviceToken}
  const ms=(time,day='2026-12-30')=>Date.parse(day+'T'+time+':00-03:00')
  t.mock.timers.enable({apis:['Date'],now:ms('08:00')})
  let offline=false,loseResponse=false
  const {render,calls,storage}=scriptableTest(device,async data=>{
   if(offline)throw Error('Sem conexão')
   const res=await worker.fetch(post(data.op,data),env)
   if(loseResponse&&data.op==='widget_punch')throw Error('Resposta perdida')
   return res
  })
  const first=await render()
  assert.equal(first.punch.title,'Registrar entrada')
  assert.ok(first.buttons.some(b=>b.id==='refresh'))
  const preview=await render(first.punch.id,'medium',true)
  assert.equal(preview.preview,true)
  await render('refresh')
  await render('punch')
  await render(first.punch.id.replace(link.id,other))
  assert.ok(calls.every(c=>c.op==='widget_status'))
  const stale=(await render()).punch.id
  const entry=await render(first.punch.id)
  assert.match(entry.text,/✓ Entrada 08:00/)
  assert.equal(entry.punch,undefined)
  assert.match((await render()).text,/✓ Entrada 08:00/)
  t.mock.timers.setTime(ms('12:00'))
  await render(first.punch.id)
  assert.match((await render(stale)).text,/Jornada atualizada/)
  const lunch=await render(null,'small')
  assert.equal(lunch.punch.title,'Almoço')
  loseResponse=true
  const onBreak=await render(lunch.punch.id)
  assert.match(onBreak.text,/✓ Batida registrada/)
  assert.deepEqual(calls.slice(-2).map(c=>c.op),['widget_punch','widget_status'])
  loseResponse=false
  t.mock.timers.setTime(ms('13:30'))
  const resume=await render('refresh','large')
  assert.equal(resume.punch.title,'Retornar do almoço')
  assert.match(resume.text,/Em intervalo/)
  await render(resume.punch.id)
  t.mock.timers.setTime(ms('16:00'))
  const afternoon=await render()
  assert.equal(afternoon.punch.title,'Encerrar jornada')
  assert.match(afternoon.text,/6h30/)
  assert.match(afternoon.text,/17:54/)
  assert.ok(Math.abs(afternoon.progress[0]-39000/504)<1e-6)
  offline=true
  const lost=await render(afternoon.punch.id)
  assert.equal(lost.punch,undefined)
  assert.match(lost.text,/Confira a batida/)
  const count=calls.length
  offline=false
  const next=await render('refresh')
  assert.deepEqual(calls.slice(count).map(c=>c.op),['widget_status'])
  t.mock.timers.setTime(ms('17:54'))
  const completed=await render(next.punch.id)
  assert.equal(completed.punch,undefined)
  assert.match(completed.text,/Concluída/)
  assert.deepEqual(completed.progress,[100])
  assert.deepEqual((await db.query('select batidas from public.goponto_registros order by ordem')).rows.map(r=>r.batidas.at(-1)),
   ['08:00','12:00','13:30','17:54'])
  t.mock.timers.setTime(ms('08:00','2026-12-31'))
  const tomorrow=await render(afternoon.punch.id)
  assert.equal(tomorrow.punch.title,'Registrar entrada')
  assert.equal((await db.query('select * from public.goponto_registros')).rows.length,4)
  await send('device_revoke',{...session,id:link.id})
  const revoked=await render(tomorrow.punch.id)
  assert.match(revoked.text,/revogado/)
  assert.equal(storage.has('GoPonto.summary.v1'),false)
  assert.equal(revoked.punch,undefined)
 })
})

test('Scriptable · vincula somente pelo diálogo e salva o token no Keychain',async()=>{
 const run=Object.getPrototypeOf(async()=>{}).constructor
 const sourceCode=source('client/GoPonto-Vincular.js')
  .replace("'https://seu-goponto.example'",JSON.stringify(env.GOPONTO_SITE_URL))
 const script=new run('Alert','Request','Keychain','Script',sourceCode)
 const code='abcd-'.repeat(7)+'abcd'
 const token='gpdev_'+'1'.repeat(64)
 const storage=new Map(),messages=[]
 let cancelled=true,requests=0
 class Dialog{
  addAction(){}
  addCancelAction(){}
  addSecureTextField(){this.secure=true}
  textFieldValue(){assert.ok(this.secure);return code}
  async presentAlert(){messages.push(this.message);return cancelled?-1:0}
 }
 class PairRequest{
  constructor(url){assert.equal(url,env.GOPONTO_SITE_URL+'/api/portal')}
  async loadJSON(){
   requests++
   assert.equal(this.onRedirect(),null)
   assert.equal(this.method,'POST')
   assert.deepEqual(JSON.parse(this.body),{op:'device_pair',code})
   this.response={statusCode:200}
   return {deviceToken:token,id:owner,name:'iPhone'}
  }
 }
 const launch=()=>script(Dialog,PairRequest,{contains:k=>storage.has(k),set:(k,v)=>storage.set(k,v)},{complete(){}})
 await launch()
 assert.equal(requests,0)
 cancelled=false
 await launch()
 assert.equal(requests,1)
 assert.deepEqual(JSON.parse(storage.get('GoPonto.device.v1')),{id:owner,site:env.GOPONTO_SITE_URL,deviceToken:token})
 assert.ok(messages.every(m=>!m.includes(token)&&!m.includes(code)))
})

test('Widget · sem vínculo, tela bloqueada, folga, meio período e validade da consulta local',async t=>{
 const missing=scriptableTest(null,()=>assert.fail())
 assert.match((await missing.render()).text,/Vincule/)
 assert.equal(missing.calls.length,0)
 const device={id:randomUUID(),site:env.GOPONTO_SITE_URL,deviceToken:'gpdev_'+'b'.repeat(64)}
 const state={date:'2026-12-30',time:'10:20',generation:1,revision:randomUUID(),punches:[],workedMinutes:0,
  remainingMinutes:0,targetMinutes:0,balanceMinutes:-65,status:'blocked',kind:'Folga',canPunch:false}
 let connected=true
 const sim=scriptableTest(device,async()=>{
  if(!connected)throw Error()
  return Response.json(state)
 })
 assert.equal((await sim.render(null,'accessoryCircular')).punch,undefined)
 assert.equal(sim.calls.length,0)
 const dayOff=await sim.render()
 assert.match(dayOff.text,/Folga/)
 assert.match(dayOff.text,/−1h05/)
 assert.equal(dayOff.punch,undefined)
 Object.assign(state,{status:'completed',kind:'Trabalho',punches:['06:00','10:20'],workedMinutes:260,targetMinutes:504})
 const partial=await sim.render()
 assert.doesNotMatch(partial.text,/Almoço/)
 assert.match(partial.text,/Saída 10:20/)
 assert.equal(partial.punch,undefined)
 connected=false
 const cached=await sim.render()
 assert.match(cached.text,/Sem conexão/)
 assert.match(cached.text,/30\/12 10:20/)
 assert.equal(cached.punch,undefined)
 t.mock.timers.enable({apis:['Date'],now:Date.now()+13*3600000})
 assert.doesNotMatch((await sim.render()).text,/10:20/)
})
