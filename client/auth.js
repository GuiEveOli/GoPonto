const main=document.querySelector('main')
const get=k=>JSON.parse(localStorage.getItem('gp:'+k)||'null')
const put=(k,v)=>localStorage.setItem('gp:'+k,JSON.stringify(v))
const remove=k=>localStorage.removeItem('gp:'+k)
export let account=null
const fail=code=>Object.assign(new Error(code),{code})
async function post(data){
 const r=await fetch('/api/portal',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-GoPonto-Client':'2'},body:JSON.stringify(data),signal:AbortSignal.timeout(40000)})
 const body=await r.json()
 if(!r.ok||body.error)throw fail(body.error||'unavailable')
 return body
}
async function token(){
 const renew=async()=>{
  const session=get('session')
  if(!session)return null
  if(session.expires>Date.now()+60000)return session.access
  const fresh=await post({op:'refresh',refresh:session.refresh})
  if(get('session')?.refresh!==session.refresh||session.id!==fresh.id)throw fail('session')
  put('session',fresh)
  return fresh.access
 }
 return navigator.locks?navigator.locks.request('gp:refresh',renew):renew()
}
export async function portal(op,data={}){
 try{
  const access=await token()
  if(account&&!access)throw fail('session')
  return await post({...data,op,access})
 }catch(e){
  if(account&&['account','session'].includes(e.code)){
   remove('access');remove('session');location.replace('/')
  }
  throw e
 }
}
export async function logout(){
 const current=get('session')
 remove('access');remove('session')
 if(!get('log')?.some(v=>v.dirty||v.cloud!=='supabase')){
  remove('log');remove('supabaseSync')
 }
 document.querySelector('dialog')?.close()
 document.body.replaceChildren()
 if(current&&navigator.onLine)await Promise.race([post({op:'logout',access:current.access}).catch(()=>{}),new Promise(resolve=>setTimeout(resolve,2000))])
 location.replace('/')
}
const base64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
function card(title,description){
 document.body.classList.add('locked')
 main.innerHTML=`<section class="authBox"><div class="logo"><img src="./logo.svg" alt="">Go<span>Ponto</span></div><h1></h1><p></p><form class="authChoices"></form><div class="authNote" role="status"></div><div role="alert"></div></section>`
 main.querySelector('h1').textContent=title
 main.querySelector('p').textContent=description
}
function showError(e){
 const message={config:'Configuração incompleta. Confira as variáveis de ambiente do servidor e publique novamente.',session:'Sessão ou link expirado. Entre novamente.',account:'Entre com o e-mail vinculado a este GoPonto.',credentials:'E-mail ou senha incorretos.',weak:'Use uma senha mais forte com pelo menos 8 caracteres.',same:'Use uma senha diferente da atual.',confirm:'Confirme o e-mail recebido antes de entrar.',exists:'Esta conta já foi cadastrada. Use a opção Entrar.',rate:'Muitas tentativas. Aguarde alguns minutos.',address:'O envio está restrito pelo Supabase. Use o e-mail da sua conta do projeto.',disabled:'Ative o provedor de e-mail no Supabase.',invalid:'Confira os dados ou solicite outro link.',match:'As senhas precisam ser iguais.',browser:'Abra o link no navegador em que solicitou a recuperação.'}[e.code]
 const alert=main.querySelector('[role=alert]')
 if(alert)alert.textContent=message||'Não foi possível confirmar o acesso. Verifique a conexão e tente novamente.'
}
function submit(fn){
 const form=main.querySelector('form')
 form.onsubmit=async e=>{
  e.preventDefault()
  const buttons=form.querySelectorAll('button')
  buttons.forEach(el=>el.disabled=true)
  main.querySelector('[role=alert]').textContent=''
  try{await fn(form)}catch(e){showError(e)}
  finally{buttons.forEach(el=>el.disabled=false)}
 }
}
let lastEmail='',canCreate=false
function login(mode='login',notice='',recovery=null){
 const signin=mode==='login',newAccount=mode==='signup',recover=mode==='recover',change=mode==='password'
 const [title,sub,action]={
 login:['Entre no GoPonto','Acesse seus registros e o banco de horas.','Entrar'],
 signup:['Crie sua conta','Cadastre o e-mail que vai usar para acessar seu histórico.','Criar conta'],
 recover:['Recuperar senha','Enviaremos um link para o seu e-mail. Abra o link neste navegador.','Enviar link'],
 password:['Nova senha','Escolha uma nova senha para o GoPonto.','Salvar nova senha']}[mode]
 card(title,sub)
 const form=main.querySelector('form')
 form.innerHTML=`${change?'':'<label>E-mail<input type="email" name="email" required maxlength="320" placeholder="seu@email.com" autocomplete="email" autocapitalize="none"></label>'}
 ${recover?'':`<label>${change?'Nova senha':'Senha'}<input type="password" name="pass" maxlength="1024" ${signin?'autocomplete="current-password" placeholder="Digite sua senha"':'autocomplete="new-password" minlength="8" placeholder="Pelo menos 8 caracteres"'} required></label>`}
 ${change||newAccount?'<label>Confirmar senha<input name="repeat" type="password" required autocomplete="new-password" placeholder="Repita a senha"></label>':''}
 ${signin?'<button class="authAlt forgot" type="button" data-mode="recover">Esqueci minha senha</button>':''}
 <button class="btn primary" type="submit">${action}</button>
 ${signin?(canCreate?'<button type="button" class="authAlt" data-mode="signup">Criar conta</button>':''):'<button type="button" class="authAlt" data-mode="login">Voltar para o login</button>'}`
 main.querySelector('.authNote').textContent=notice
 if(!change)form.elements.email.value=lastEmail
 form.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{lastEmail=form.elements.email?.value.trim()||lastEmail;login(b.dataset.mode)})
 submit(async f=>{
  const password=f.elements.pass?.value
  const email=f.elements.email?.value.trim()
  if(email)lastEmail=email
  if(f.elements.repeat&&f.elements.repeat.value!==password)throw fail('match')
  if(recover){
   const verifier=base64(crypto.getRandomValues(new Uint8Array(48)))
   const challenge=base64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)))
   await post({op:'recover',email,challenge})
   put('recovery',{verifier,time:Date.now()})
   return login('login','Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.')
  }
  if(change){
   await post({op:'password',password,access:recovery.access})
   await post({op:'logout',access:recovery.access}).catch(()=>{})
   remove('session');remove('access')
   return login('login','Senha atualizada. Entre com a nova senha.')
  }
  const session=await post({op:mode,email,password})
  if(session.confirm)return login('login','Confira seu e-mail para confirmar a conta. Depois, entre com sua senha.')
  put('session',session)
  f.reset()
  await authorize()
 })
}
async function authorize(){
 const state=await portal('status')
 canCreate=state.linked===false
 if(!state.id)return login()
 if(!state.linked){
  card('Vincular esta conta?',state.email+' será o único e-mail com acesso ao GoPonto. Seus registros anteriores serão mantidos.')
  const form=main.querySelector('form')
  form.innerHTML='<button type="submit" class="btn primary">Vincular e entrar</button><button type="button" class="authAlt">Usar outro e-mail</button>'
  form.querySelector('.authAlt').onclick=logout
  submit(async()=>{
   const result=await portal('link',{confirm:state.id})
   if(!result.linked)throw fail('account')
   await openApp({id:state.id,email:state.email},result)
  })
  return
 }
 if(!state.allowed){
  remove('access');remove('session');login();showError(fail('account'));return
 }
 return openApp({id:state.id,email:state.email},state)
}
async function openApp(profile,state){
 if(state&&state.generation>(get('generation')||0)){
  remove('log');remove('supabaseSync');put('generation',state.generation)
 }
 account=profile
 put('access',profile)
 document.body.classList.remove('locked')
 window.addEventListener('storage',e=>{
  if((e.key==='gp:access'&&(!e.newValue||JSON.parse(e.newValue).id!==profile.id))||e.key===null)location.replace('/')
 })
 await import('./app.js')
}
async function boot(){
 if(get('prefs')?.dark)document.documentElement.dataset.theme='dark'
 card('GoPonto','Verificando seu acesso…')
 const params=new URLSearchParams(location.search)
 const code=params.get('code')
 const hash=new URLSearchParams(location.hash.slice(1))
 const denied=params.has('error')||hash.has('error')
 if(code||denied||location.hash)history.replaceState({},'',location.pathname)
 try{
  if(denied)throw fail('invalid')
  if(code){
   const recovery=get('recovery')
   if(!recovery||Date.now()-recovery.time>3600000)throw fail('browser')
   const s=await post({op:'exchange',code,verifier:recovery.verifier})
   remove('recovery')
   return login('password','',s)
  }
  if(hash.get('type')==='signup')return login('login','E-mail confirmado. Use seu e-mail e senha para entrar.')
  if(!navigator.onLine){
   const saved=get('access'),s=get('session')
   if(saved?.id&&s?.id===saved.id&&s.expires>Date.now())return openApp(saved)
  }
  await authorize()
 }catch(e){
  if(['account','session'].includes(e.code)){remove('session');remove('access')}
  login();showError(e)
  const retry=document.createElement('button')
  retry.className='authAlt';retry.textContent='Tentar novamente';retry.onclick=()=>location.replace('/')
  main.querySelector('.authBox').append(retry)
 }
}
boot()
