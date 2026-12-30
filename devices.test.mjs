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
