import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {pending,outgoing,reconcile,merge,valid} from './client/cloud.js'
import {info} from './client/core.js'
import worker from './dist/server/index.js'
const app='GoPonto',id=()=>crypto.randomUUID()
const first={key:'2026-12-04',t:['08:00','13:50'],kind:'Trabalho',note:'Folgas',at:new Date().toISOString(),id:id(),prev:''}
const edit={...first,id:id(),prev:first.id,half:'Folga'}
const local=[{...first,dirty:false},{...edit,dirty:true}]
assert.deepEqual(outgoing(local),[first,edit])
const synced=reconcile({app,all:[first,edit]},local).items
assert.equal(synced.some(pending),false)
assert.equal(outgoing(synced).length,0)
assert.equal(merge(synced,local).items.length,2)
assert.throws(()=>reconcile({app,all:[]},synced))
const offline={...edit,id:id(),prev:edit.id,half:'Descontar',dirty:true}
const resumed=reconcile({app,all:[first,edit]},[...synced,offline])
assert.deepEqual(outgoing(resumed.items).map(v=>v.id),[offline.id])
const conflict=reconcile({app,all:[first,edit,{...offline,id:id(),half:'Folga'}]},resumed.items)
assert.equal(conflict.conflicts[0].id,offline.id)
const second=reconcile({app,all:[first,edit]},[]).items
assert.equal(info(first.key,{[first.key]:second.at(-1)},'2026-12-23').balance,0)
assert.ok(valid({...first,key:'saldo-2026-11-26',kind:'Transferência',t:[],value:-103}))
assert.equal(outgoing(Array(510).fill(first)).length,500)
console.log('Migração do Google e do dispositivo, reconexão, restauração e conflitos OK')
const base='https://app.example.org',api=base+'/api/portal'
const env={SUPABASE_URL:"https://test.example.org",GOPONTO_SITE_URL:base,GOPONTO_DB_TOKEN:id(),GOPONTO_API_KEY:id()}
const call=(req,context=env)=>worker.fetch(req,context)
for(const file of readdirSync('client')){
 const path=file==='index.html'?'/':'/'+file
 const res=await call(new Request(base+path))
 assert.equal(res.status,200)
 assert.deepEqual(Buffer.from(await res.arrayBuffer()),readFileSync('client/'+file))
}
const payload={op:'sync',access:'good',generation:0,events:[first,edit],usuario:'ignorar'}
const req=(data=payload,origin=base)=>new Request(api,{method:'POST',headers:{origin,'x-goponto-client':'2','content-type':'application/json'},body:JSON.stringify(data)})
assert.equal((await call(new Request(api))).status,405)
assert.equal((await call(req(payload,'https://other.invalid'))).status,403)
assert.equal((await call(req(),{})).status,503)
assert.equal((await call(new Request(base+'/database/schema.sql'))).status,404)
assert.equal((await call(req({op:'clear',generation:0}))).status,400)
assert.equal((await call(req({op:'clear',confirm:'LIMPAR'}))).status,400)
assert.equal((await call(req({op:'link'}))).status,401)
const orig=globalThis.fetch,owner=id(),urlBase='https://test.example.org'
const requests=[]
let linked=false,provider='email'
globalThis.fetch=async(url,opt)=>{
 const path=url.substring(urlBase.length)
 requests.push({path,opt})
 if(path.startsWith('/auth/v1/signup?'))return Response.json({id:owner})
 if(path.startsWith('/auth/v1/recover?'))return Response.json({})
 if(path==='/auth/v1/user'){
  if(opt.headers.Authorization!=='Bearer good')return Response.json({}, {status:401})
  return Response.json({id:owner,email:'test@example.org',email_confirmed_at:first.at,identities:[{provider}]})
 }
 if(path.startsWith('/auth/v1/token?grant_type='))return Response.json({access_token:'good',refresh_token:'new',expires_in:3600,user:{id:owner}})
 if(path==='/rest/v1/rpc/goponto_portal'){
  const params=JSON.parse(opt.body)
  if(params.operacao==='status')return Response.json({generation:0,linked})
  if(params.operacao==='clear')return Response.json({generation:1,cleared:true})
  if(params.operacao==='link'){linked=true;return Response.json({generation:0,linked})}
  return Response.json({app,all:[first,edit],generation:0})
 }
 throw Error('Caminho inválido')
}
const send=async data=>(await call(req(data))).json()
const loginData={email:'teste@example.org',password:id()}
assert.equal((await send({op:'login',...loginData})).id,owner)
assert.equal(requests.at(-1).path,'/auth/v1/token?grant_type=password')
assert.equal((await send({op:'signup',...loginData})).confirm,true)
assert.equal((await send({op:'recover',email:loginData.email,challenge:'x'.repeat(43)})).sent,true)
assert.equal((await send({op:'password',access:'good',password:id()})).changed,true)
assert.equal(requests.at(-1).opt.method,'PUT')
assert.equal(requests.at(-1).opt.headers['x-goponto-key'],undefined)
assert.equal((await call(req({...payload,access:null}))).status,401)
assert.equal((await call(req({op:'clear',confirm:'LIMPAR',generation:0}))).status,401)
provider='google'
assert.equal((await call(req(payload))).status,401)
provider='email'
assert.deepEqual(await send(payload),{app,all:[first,edit],generation:0})
assert.deepEqual(JSON.parse(requests.at(-1).opt.body),{operacao:'sync',usuario:owner,versao:0,eventos:[first,edit],ultima:null})
assert.equal(requests.at(-1).opt.headers['x-goponto-key'],env.GOPONTO_DB_TOKEN)
assert.equal((await send({op:'exchange',code:'code',verifier:'verifier'})).access,'good')
assert.equal(requests.at(-1).path,'/auth/v1/token?grant_type=pkce')
assert.deepEqual(JSON.parse(requests.at(-1).opt.body),{auth_code:'code',code_verifier:'verifier'})
assert.equal((await send({op:'refresh',refresh:'old'})).refresh,'new')
assert.equal((await call(req({...payload,access:'bad'}))).status,401)
assert.equal((await call(req({op:'link',access:'good',confirm:id()}))).status,400)
assert.equal((await send({op:'link',access:'good',confirm:owner})).linked,true)
assert.equal((await call(req({op:'signup',...loginData}))).status,409)
assert.equal((await send({op:'clear',access:'good',confirm:'LIMPAR',generation:0,last:edit.id})).cleared,true)
assert.deepEqual(JSON.parse(requests.at(-1).opt.body),{operacao:'clear',usuario:owner,versao:0,eventos:[],ultima:edit.id})
assert.equal(requests.at(-1).opt.headers['x-goponto-action'],'clear')
assert.ok(requests.every(a=>a.opt.headers.apikey===env.GOPONTO_API_KEY))
globalThis.fetch=async()=>Response.json({details:env.GOPONTO_DB_TOKEN},{status:403})
const fail=await call(req())
assert.equal(fail.status,401)
assert.equal((await fail.text()).includes(env.GOPONTO_DB_TOKEN),false)
globalThis.fetch=orig
console.log('PWA, login com senha, titular, renovação, limpeza e API com transporte simulado OK')

// A função Vercel deve usar a mesma lógica de autenticação e sincronização.
const vercel=JSON.parse(readFileSync('vercel.json','utf8'))
assert.equal(vercel.outputDirectory,'client')
assert.ok(readFileSync(vercel.outputDirectory+'/index.html','utf8').includes('./auth.js'))
const {default:handler}=await import('./api/portal.js')
const savedEnv=process.env
process.env={...env}
try{
 assert.equal((await handler.fetch(req())).status,503)
 process.env.GOPONTO_OWNER_EMAIL='Test@Example.org'
 let calls=0
 globalThis.fetch=async(url,opt)=>{
  calls++
  if(url===urlBase+'/auth/v1/user')return Response.json({id:owner,email:'test@example.org',identities:[{provider:'email'}],email_confirmed_at:first.at})
  if(url===urlBase+'/rest/v1/rpc/goponto_portal'){
   assert.equal(opt.headers['x-goponto-key'],env.GOPONTO_DB_TOKEN)
   return Response.json({generation:0,linked:true,allowed:true})
  }
  throw Error('Rota inesperada')
 }
 const other=await handler.fetch(req({op:'signup',...loginData}))
 assert.equal(other.status,403)
 assert.equal(calls,0)
 const res=await handler.fetch(req({op:'status',access:'good'}))
 assert.equal(res.status,200)
 assert.equal((await res.json()).id,owner)
 process.env.GOPONTO_OWNER_EMAIL='other@example.org'
 assert.equal((await handler.fetch(req(payload))).status,403)
 assert.equal(calls,3)
 assert.equal((await handler.fetch(req({op:'clear',access:'good',generation:0,confirm:'LIMPAR'}))).status,403)
 assert.equal(calls,4)
}finally{
 process.env=savedEnv
 globalThis.fetch=orig
}
console.log('Vercel: saída estática, função, configuração e acesso do titular OK')
