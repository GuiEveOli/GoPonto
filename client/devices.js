import {portal} from './auth.js'

const dateLabel=value=>new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})
export function scriptable({modal,btn,esc,toast,dlg}){
 modal('Scriptable',`<div class="devices">
  <p>O acesso permite consultar a jornada e bater ponto. Revogue quando quiser.</p>
  <div class="pairStep">
   <b>1. Prepare o Scriptable</b>
   <small>No iPhone, toque em + no Scriptable e cole o script no editor.</small>
   <button type="button" class="btn" id="copyScript" disabled>Carregando script…</button>
   <div id="manualScript"></div>
  </div>
  <div class="pairStep">
   <b>2. Vincule o aparelho</b>
   <label>Nome do aparelho<input id="deviceName" maxlength="48" autocomplete="off" placeholder="Meu iPhone" required></label>
   <button class="btn primary" id="createCode">Gerar código</button>
   <div id="pairResult" role="status"></div>
  </div>
  <div class="row"><b>Aparelhos</b>${btn('deviceRefresh','Atualizar','sync','text')}</div>
  <div id="deviceList" aria-live="polite">Consultando…</div>
  ${btn('settings','Configurações','prev','text')}
 </div>`)
 const panel=dlg.querySelector('.devices')
 const get=s=>panel.querySelector(s)
 const form=panel.closest('form')
 form.onsubmit=e=>{e.preventDefault();createCode()}
 const problem=form.querySelector('#error')
 const active=()=>panel.isConnected&&dlg.open
 const list=get('#deviceList'),result=get('#pairResult'),generate=get('#createCode')
 let pendingId=null,timeout,loading=false
 const hideCode=()=>{
  clearTimeout(timeout)
  pendingId=null
  result.replaceChildren()
 }
 dlg.addEventListener('close',hideCode,{once:true})
 function report(e){
  if(!active())return
  problem.textContent=e.code==='devices_setup'?'A integração ainda não foi ativada no servidor. Aplique a atualização de dispositivos no Supabase.':
   'Não foi possível confirmar a operação. Verifique a conexão e atualize a lista de aparelhos.'
 }
 async function copy(value,target,button){
  try{
   await navigator.clipboard.writeText(value)
   if(!active())return
   const label=button.textContent
   button.textContent='Copiado!'
   button.disabled=true
   setTimeout(()=>{button.textContent=label;button.disabled=false},1800)
  }catch{
   if(!active())return
   target.innerHTML='<label>Selecione e copie o conteúdo<textarea readonly rows="4"></textarea></label>'
   const field=target.querySelector('textarea')
   field.value=value
   field.focus()
   field.select()
  }
 }
 const copyScript=get('#copyScript')
 async function loadScript(){
  try{
   const res=await fetch('./GoPonto-Vincular.js',{cache:'no-store'})
   const source=await res.text()
   const placeholder="'https://seu-goponto.example'"
   if(!res.ok||!source.includes(placeholder))throw Error()
   const script=source.replace(placeholder,JSON.stringify(location.origin))
   copyScript.onclick=()=>copy(script,get('#manualScript'),copyScript)
   copyScript.textContent='Copiar script de vinculação'
  }catch{
   copyScript.textContent='Tentar carregar o script novamente'
   copyScript.onclick=loadScript
  }
  copyScript.disabled=false
 }
 function drawList(devices){
  if(pendingId&&!devices.some(d=>d.id===pendingId&&d.expiresAt))hideCode()
  generate.textContent=devices.some(d=>d.expiresAt)?'Substituir código pendente':'Gerar código'
  list.replaceChildren()
  if(!devices.length)list.textContent='Nenhum aparelho vinculado.'
  for(const d of devices){
   const row=document.createElement('div')
   row.className='deviceEntry'
   const pending=!!d.expiresAt
   const detail=pending?'Código válido até '+dateLabel(d.expiresAt):'Último acesso em '+dateLabel(d.lastSeenAt||d.pairedAt)
   const label=pending?'Cancelar código':'Revogar'
   row.innerHTML=`<div><b>${esc(d.name)}</b><small>${esc(detail)}</small></div><button type="button" class="text minus">${label}</button>`
   row.querySelector('button').onclick=()=>{
    if(loading||!confirm(pending?'Cancelar o código de '+d.name+'?':'Revogar o acesso de '+d.name+'? As batidas já salvas serão mantidas.'))return
    run(async()=>{
     await portal('device_revoke',{id:d.id})
     if(pendingId===d.id)hideCode()
     if(active())toast(pending?'Código cancelado.':'Acesso revogado.')
    })
   }
   list.append(row)
  }
 }
 async function run(action){
  if(loading||!active())return
  loading=true
  problem.textContent=''
  panel.querySelectorAll('button:not(#copyScript)').forEach(b=>b.disabled=true)
  try{
   if(action)await action()
   const {devices}=await portal('device_list')
   if(active())drawList(devices)
  }catch(e){
   list.textContent='Lista indisponível.'
   report(e)
  }finally{
   loading=false
   panel.querySelectorAll('button:not(#copyScript)').forEach(b=>b.disabled=false)
  }
 }
 function createCode(){
  const name=get('#deviceName').value.trim()
  if(!name){problem.textContent='Informe o nome do aparelho.';return}
  run(async()=>{
   hideCode()
   const {id,code,expiresAt}=await portal('device_create',{name})
   if(!active())return
   pendingId=id
   result.innerHTML=`<small>Execute o script e cole o código no campo solicitado. Uso único até ${dateLabel(expiresAt)}. Não compartilhe.</small>
    <code>${esc(code)}</code><button type="button" class="btn">Copiar código</button><div></div>`
   result.querySelector('button').onclick=e=>copy(code,result.lastElementChild,e.currentTarget)
   result.scrollIntoView({block:'nearest'})
   timeout=setTimeout(()=>{
    hideCode()
    if(active())run()
   },Math.max(0,Date.parse(expiresAt)-Date.now()))
  })
 }
 get('[data-act=deviceRefresh]').onclick=()=>run()
 loadScript()
 run()
}
