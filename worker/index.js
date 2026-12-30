import {devices} from './devices.js'
import {widget} from './widget.js'

// Uso individual. Na Vercel, a função exige um e-mail autorizado no servidor.
// Para compartilhar com outros usuários é necessário separar as contas antes de abrir o site.
const assets = /*BUILD_ASSETS*/{}
const reply = (body,status=200)=>Response.json(body,{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Cross-Origin-Resource-Policy':'same-origin'
}})
async function sync(request,env){
 const receivedAt=new Date()
 const h=request.headers
 if(request.method!=='POST')return reply({error:'Método inválido'},405)
 if(h.get('x-goponto-client')!=='2'||h.get('content-type')!=='application/json'||
    (h.has('sec-fetch-site')&&h.get('sec-fetch-site')!=='same-origin')||
    (h.has('origin')&&h.get('origin')!==new URL(request.url).origin))return reply({error:'Acesso negado'},403)
 const host=env.SUPABASE_URL?.replace(/\/$/,'')
 const site=env.GOPONTO_SITE_URL?.replace(/\/$/,'')
 const owner=env.GOPONTO_OWNER_EMAIL?.trim().toLowerCase()
 const allowed=email=>!owner||email?.trim().toLowerCase()===owner
 if(!host?.startsWith('https://')||!site||!env.GOPONTO_DB_TOKEN||!env.GOPONTO_API_KEY||
    (env.requireOwner&&(!owner?.includes('@')||!site.startsWith('https://'))))return reply({error:'config'},503)
 if(Number(h.get('content-length'))>1500000)return reply({error:'Lote grande'},413)
 const data=await request.json().catch(()=>null)
 const bad=(error='invalid',status=400)=>reply({error},status)
 const failed=()=>bad('unavailable',503),expired=()=>bad('session',401)
 if(!data||typeof data.op!=='string')return bad()
 const {op,access}=data
 const send=(path,body,headers={},method=body?'POST':'GET')=>fetch(host+path,{method,redirect:'error',
  headers:{'content-type':'application/json',apikey:env.GOPONTO_API_KEY,...headers},body:body?JSON.stringify(body):undefined})
 const rpc=async (operation,user=null,generation=data.generation??0,events=data.events)=>{
  const r=await send('/rest/v1/rpc/goponto_portal',{
   operacao:operation,usuario:user,versao:generation,
   eventos:operation==='sync'?events:[],ultima:operation==='clear'?data.last||null:null
  },{'x-goponto-key':env.GOPONTO_DB_TOKEN,'x-goponto-action':operation})
  if(!r.ok)throw Error()
  return r.json()
 }
 const redirect='?redirect_to='+encodeURIComponent(site+'/')
 const authError=async r=>{
  if(r.status===429)return bad('rate',429)
  if(r.status>=500)return failed()
  const code=(await r.json().catch(()=>({}))).error_code
  return bad(({email_not_confirmed:'confirm',weak_password:'weak',same_password:'same',email_provider_disabled:'disabled',signup_disabled:'disabled',email_address_not_authorized:'address',over_email_send_rate_limit:'rate',user_already_exists:'exists',invalid_credentials:'credentials'})[code]||(op==='login'?'credentials':'invalid'))
 }
 const session=t=>t.access_token&&t.refresh_token&&t.user?.id?
  reply({access:t.access_token,refresh:t.refresh_token,expires:Date.now()+1000*t.expires_in,id:t.user.id}):expired()
 try{
  if(['login','signup','recover','password'].includes(op)){
   const {email,password,challenge}=data
   if(op!=='password'&&(typeof email!=='string'||!email.includes('@')||email.length>320))return bad()
   if(op!=='password'&&!allowed(email))return bad('credentials',403)
   if(op!=='recover'&&(typeof password!=='string'||!password||password.length>1024))return bad()
   if(['password','signup'].includes(op)&&password.length<8)return bad('weak')
   if(op==='recover'){
    if(typeof challenge!=='string'||!/^[\w-]{43}$/.test(challenge))return bad()
    const r=await send('/auth/v1/recover'+redirect,{email,code_challenge:challenge,code_challenge_method:'s256'})
    return r.ok?reply({sent:true}):authError(r)
   }
   if(op==='password'){
    if(!access)return expired()
    const r=await send('/auth/v1/user',{password},{Authorization:'Bearer '+access},'PUT')
    return r.ok?reply({changed:true}):authError(r)
   }
   if(op==='signup'&&(await rpc('status')).linked!==false)return bad('exists',409)
   const r=await send(op==='login'?'/auth/v1/token?grant_type=password':'/auth/v1/signup'+redirect,{email,password})
   if(!r.ok)return authError(r)
   const t=await r.json()
   return op==='signup'&&!t.access_token?reply({confirm:true}):session(t)
  }
  if(op==='exchange'||op==='refresh'){
   const pkce=op==='exchange'
   const payload=pkce?{auth_code:data.code,code_verifier:data.verifier}:{refresh_token:data.refresh}
   if(Object.values(payload).some(x=>typeof x!=='string'||!x||x.length>8192))return bad()
   const r=await send('/auth/v1/token?grant_type='+(pkce?'pkce':'refresh_token'),payload)
   if(!r.ok)return r.status>=500||r.status===429?failed():expired()
   return session(await r.json())
  }
  if(op==='logout'&&access){
   const r=await send('/auth/v1/logout?scope=local',{},{Authorization:'Bearer '+access})
   return reply({revoked:r.ok})
  }
  const isWidget=op==='widget_status'||op==='widget_punch'
  const manage=['device_create','device_list','device_revoke'].includes(op)
  const deviceRequest=user=>devices({data,user,owner,send,secret:env.GOPONTO_DB_TOKEN,receivedAt,widget,reply})
  if(op==='device_pair')return deviceRequest()
  if('deviceToken' in data)return isWidget?deviceRequest():bad()
  if(!isWidget&&!manage&&!['sync','status','link','clear'].includes(op))return bad()
  if(op==='sync'&&(!Array.isArray(data.events)||data.events.length>500))return bad()
  if(op==='clear'&&data.confirm!=='LIMPAR')return bad()
  if(['clear','sync'].includes(op)&&!Number.isSafeInteger(data.generation))return bad()
  if(!access)return op==='status'?reply({linked:(await rpc('status')).linked}):expired()
  const r=await send('/auth/v1/user',null,{Authorization:'Bearer '+access})
  if(!r.ok)return r.status>=500||r.status===429?failed():expired()
  const user=await r.json()
  if(!user.id||!user.email_confirmed_at||!user.identities?.some(i=>i.provider==='email'))return expired()
  if(!allowed(user.email))return bad('account',403)
  if(manage)return deviceRequest(user)
  if(isWidget){
   const result=await widget(data,user.id,rpc,receivedAt)
   return reply(result.body,result.status)
  }
  if(op==='link'&&data.confirm!==user.id)return bad()
  const result=await rpc(op,user.id)
  if(result.error==='account')return bad('account',403)
  if(result.error==='changed')return bad('changed',409)
  if(!Number.isSafeInteger(result.generation))return failed()
  if(op==='status'){result.email=user.email;result.id=user.id}
  return reply(result)
 }catch{return failed()}
}
export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname
  if(path==='/api/portal')return sync(request,env)
  if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405})
  const asset=assets[path==='/'?'/index.html':path]
  if(!asset)return new Response(null,{status:404})
  const [mime,base64]=asset
  const bytes=request.method==='HEAD'?null:Uint8Array.from(atob(base64),s=>s.charCodeAt(0))
  return new Response(bytes,{headers:{'Content-Type':mime,'Cache-Control':'private, no-cache',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}})
 }
}
