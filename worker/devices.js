// O único dado persistente no aparelho é uma credencial dedicada ao widget.
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
const randomHex=n=>hex(crypto.getRandomValues(new Uint8Array(n)))
const digest=async value=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))))

export async function devices({data,user,owner,send,secret,receivedAt,widget,reply}){
 const {op}=data
 const invalid=()=>reply({error:'invalid'},400)
 const allowed=(...keys)=>Object.keys(data).every(k=>k==='op'||keys.includes(k))
 const call=async dados=>{
  const result=await send('/rest/v1/rpc/goponto_dispositivo',{
   operacao:op,usuario:user?.id??null,dados
  },{'x-goponto-key':secret,'x-goponto-action':op})
  if(result.status===404)throw Error('devices_setup')
  if(!result.ok)throw Error('unavailable')
  const body=await result.json()
  if(body.error)throw Error(body.error)
  return body
 }
 try{
  if(op==='device_pair'){
   if(!allowed('code')||typeof data.code!=='string'||data.code.length>48)return invalid()
   const code=data.code.replace(/[\s-]/g,'').toLowerCase()
   if(!/^[0-9a-f]{32}$/.test(code))return invalid()
   const deviceToken='gpdev_'+randomHex(32)
   const paired=await call({codeHash:await digest(code),tokenHash:await digest(deviceToken),owner:owner||null})
   if(!paired.id)throw Error('unavailable')
   return reply({id:paired.id,name:paired.name,deviceToken})
  }
  if(op==='widget_status'||op==='widget_punch'){
   const {deviceToken,...input}=data
   if('access' in input||typeof deviceToken!=='string'||!/^gpdev_[a-f0-9]{64}$/.test(deviceToken))return invalid()
   const tokenHash=await digest(deviceToken)
   // O banco revalida a credencial também ao gravar, mesmo após uma leitura válida.
   const rpc=(method,_,generation=0,events=[])=>call({tokenHash,owner:owner||null,method,generation,events})
   const result=await widget(input,null,rpc,receivedAt)
   return reply(result.body,result.status)
  }
  if(!user)return invalid()
  if(op==='device_create'){
   if(!allowed('access','name')||typeof data.name!=='string')return invalid()
   const name=data.name.trim()
   if(!name||name.length>48||/[\u0000-\u001f\u007f]/.test(name))return invalid()
   const code=randomHex(16)
   const result=await call({name,email:user.email.trim().toLowerCase(),codeHash:await digest(code)})
   return reply({id:result.id,code:code.match(/.{4}/g).join('-'),expiresAt:result.expiresAt})
  }
  if(op==='device_list'&&allowed('access'))return reply(await call({}))
  if(op==='device_revoke'&&allowed('access','id')&&typeof data.id==='string'&&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(data.id))
   return reply(await call({id:data.id}))
  return invalid()
 }catch(e){
  if(e.message==='device'||e.message==='pairing')return reply({error:e.message},401)
  if(e.message==='account')return reply({error:'account'},403)
  return reply({error:e.message==='devices_setup'?'devices_setup':'unavailable'},503)
 }
}
