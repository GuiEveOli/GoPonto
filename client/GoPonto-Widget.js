// GoPonto · Tela de Início. Vincule este iPhone antes de instalar o widget.
// O botão carrega a versão exibida. Uma atualização nunca repete uma batida.
const deviceKey='GoPonto.device.v1'
const cacheKey='GoPonto.summary.v1'
const family=config.widgetFamily||'medium'
const small=family==='small',large=['large','extraLarge','extraLargePortrait'].includes(family)
const actions=['entry','lunch_start','lunch_end','exit']
const times=['Entrada','Almoço','Retorno','Saída']
const labels=['Registrar entrada','Iniciar almoço','Retornar do almoço','Encerrar jornada']
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s)
const validTime=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t)
const validDate=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)
const dateText=d=>d.slice(8)+'/'+d.slice(5,7)
function hours(n,signed=false){
 const m=Math.abs(n)
 return (n<0?'−':signed&&n>0?'+':'')+Math.floor(m/60)+'h'+String(m%60).padStart(2,'0')
}
function read(key){
 try{return Keychain.contains(key)?JSON.parse(Keychain.get(key)):null}catch{return null}
}
function save(value){
 try{
  if(value)Keychain.set(cacheKey,JSON.stringify(value))
  else if(Keychain.contains(cacheKey))Keychain.remove(cacheKey)
 }catch{} // Falha no cache não invalida uma batida confirmada pelo servidor.
}
function valid(s){
 return s&&validDate(s.date)&&validTime(s.time)&&Number.isSafeInteger(s.generation)&&
  (s.revision===''||uuid(s.revision))&&Array.isArray(s.punches)&&s.punches.length<=4&&
  s.punches.every(validTime)&&[s.workedMinutes,s.remainingMinutes,s.targetMinutes,s.balanceMinutes].every(Number.isSafeInteger)&&
  ['not_started','working','break','completed','blocked'].includes(s.status)&&
  typeof s.canPunch==='boolean'&&(!s.canPunch||(
   s.status!=='blocked'&&s.status!=='completed'&&s.punches.length<4&&s.nextAction===actions[s.punches.length]))
}
function buttonId(device,s){
 return ['punch',device.id,s.date,s.generation,s.revision,s.nextAction,UUID.string().toLowerCase()].join('|')
}
function intent(device){
 const id=args.widgetAction?.id
 if(config.runsInApp||!config.runsInWidget||!id||id==='refresh')return null
 const [type,deviceId,date,version,revision,nextAction,requestId,...extra]=String(id).split('|')
 if(type!=='punch'||extra.length||deviceId!==device.id||!validDate(date)||!/^\d+$/.test(version)||
    !(revision===''||uuid(revision))||!actions.includes(nextAction)||!uuid(requestId))return null
 return {date,generation:Number(version),revision,nextAction,requestId}
}
async function request(device,punch){
 const req=new Request(device.site+'/api/portal')
 req.method='POST'
 req.headers={'Content-Type':'application/json','X-GoPonto-Client':'2'}
 req.onRedirect=()=>null
 req.timeoutInterval=8
 req.body=JSON.stringify({op:punch?'widget_punch':'widget_status',deviceToken:device.deviceToken,...punch})
 let result
 try{result=await req.loadJSON()}catch{
  if([401,403].includes(req.response?.statusCode))throw Error('denied')
  throw Error('unavailable')
 }
 const status=req.response.statusCode
 if(status===401||status===403)throw Error('denied')
 if(status===409)throw Error('changed')
 if(status!==200||!valid(result))throw Error('unavailable')
 return result
}
async function load(){
 const device=read(deviceKey)
 if(!device||!uuid(device.id)||!/^gpdev_[a-f0-9]{64}$/.test(device.deviceToken)||
    !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(device.site))
  return {error:'Vincule o iPhone em GoPonto → Integrações → Scriptable.'}
 const cached=read(cacheKey)
 const previous=cached?.device===device.id&&cached.site===device.site&&valid(cached.state)?cached:null
 const punch=intent(device)
 let state,message='',uncertain=false
 try{
  if(punch){
   try{
    state=await request(device,punch)
    const receipt=state.receipt
    if(!receipt||receipt.requestId!==punch.requestId||receipt.date!==punch.date||
       receipt.action!==punch.nextAction||!validTime(receipt.time))throw Error('unavailable')
    message=state.date===receipt.date&&state.revision===receipt.requestId?
     '✓ '+times[actions.indexOf(receipt.action)]+' '+receipt.time:'Jornada atualizada'
   }catch(e){
    if(e.message==='denied')throw e
    // Inclusive depois de timeout, a única segunda chamada permitida é de leitura.
    uncertain=e.message!=='changed'
    state=await request(device,null)
    message=state.revision===punch.requestId?'✓ Batida registrada':
     uncertain?'Confira as batidas':'Jornada atualizada'
   }
  }else state=await request(device,null)
  // O iOS pode executar uma nova leitura logo depois de executar a ação.
  const at=Date.now()
  if(!message&&previous?.state.date===state.date&&previous.state.revision===state.revision&&previous.until>at)
   message=previous.message
  const until=punch?at+60000:previous?.until||0
  delete state.receipt
  save({device:device.id,site:device.site,state,at,message,until})
  return {device,state,message}
 }catch(e){
  if(e.message==='denied'){
   save(null)
   return {error:'Acesso revogado. Vincule o iPhone novamente.'}
  }
  const note=punch?'Confira a batida no GoPonto':'Sem conexão'
  if(!previous||Date.now()-previous.at>12*3600000)return {error:note+'. Atualize para consultar.'}
  return {device,state:previous.state,offline:true,message:note}
 }
}

const color=(light,dark)=>Color.dynamic(new Color(light),new Color(dark))
const bg=color('#FFFFFF','#102029'),ink=color('#192638','#F3F7F9')
const muted=color('#54667A','#B0C4CE'),green=color('#007D69','#67E4BF')
const pale=color('#E6F6F0','#193C38'),track=color('#E6EDF0','#29404B')
const alertColor=color('#A04915','#FFBE82'),white=new Color('#FFFFFF')
function text(parent,value,size,tint=ink,bold=false){
 const t=parent.addText(String(value))
 t.font=bold?Font.boldSystemFont(size):Font.mediumSystemFont(size)
 t.textColor=tint
 t.lineLimit=1
 t.minimumScaleFactor=0.72
 return t
}
function row(parent){
 const r=parent.addStack()
 r.layoutHorizontally()
 r.centerAlignContent()
 return r
}
function symbol(parent,name,size,tint){
 const sf=SFSymbol.named(name)
 if(!sf)return
 const image=parent.addImage(sf.image)
 image.imageSize=new Size(size,size)
 image.tintColor=tint
 parent.addSpacer(4)
}
function header(w,s,notice,attention){
 const top=row(w)
 symbol(top,'clock.fill',15,green)
 text(top,'Go',14,ink,true)
 text(top,'Ponto',14,green,true)
 if(!small&&s){
  top.addSpacer()
  if(notice){
   text(top,notice,10,attention?alertColor:green,true)
   top.addSpacer()
  }else text(top,'Banco  ',11,muted)
  text(top,hours(s.balanceMinutes,true),14,s.balanceMinutes<0?alertColor:green,true)
 }
}
function control(parent,label,id,primary=false,subtitle=''){
 const container=row(parent)
 const spoken=primary?label:'Atualizar jornada'
 if(typeof container.setAction==='function'){
  if(!primary&&subtitle)container.size=new Size(76,32)
  container.backgroundColor=primary?new Color('#007D69'):pale
  container.cornerRadius=10
  container.setPadding(8,small?6:10,8,small?6:10)
  container.addSpacer()
  if(!primary)symbol(container,'arrow.clockwise',12,green)
  text(container,primary?label:subtitle||'Atualizar',primary?13:11,primary?white:green,true)
  container.addSpacer()
  container.setAction(spoken,{id})
 }else if(primary)container.addButton(label,{id})
 else container.addRefreshButton('Atualizar')
}
function stamps(w,s){
 const line=row(w)
 const half=s.status==='completed'&&s.punches.length===2
 for(const i of half?[0,1]:[0,1,2,3]){
  if(i)line.addSpacer()
  const col=line.addStack()
  col.layoutVertically()
  text(col,half&&i===1?'Saída':times[i],large?12:10,muted)
  text(col,s.punches[i]||'--:--',large?19:14,s.punches[i]?ink:muted,true)
 }
}
function progress(w,s,attention){
 const line=row(w)
 const credited=s.creditedMinutes??s.workedMinutes
 text(line,hours(credited),large?22:13,ink,true)
 text(line,' / '+hours(s.targetMinutes),large?14:11,muted)
 line.addSpacer()
 let caption=s.expectedExit?'Saída prevista  '+s.expectedExit:dateText(s.date)
 if(s.status==='completed')caption=s.dayBalanceMinutes==null?'Concluída':'Concluída · '+hours(s.dayBalanceMinutes,true)
 else if(s.returnWindow)caption=s.pauseMinutes>s.plannedLunchMinutes?'Intervalo '+hours(s.pauseMinutes):'Retorno sugerido '+s.returnWindow.suggested
 else if(s.extraMinutes>0)caption='Extra '+hours(s.extraMinutes,true)
 text(line,caption,large?14:11,attention||s.dayBalanceMinutes<0?alertColor:green,true)
 if(typeof w.addProgress==='function'){
  w.addSpacer(3)
  const bar=w.addProgress(Math.min(100,100*credited/Math.max(1,s.targetMinutes)),{
   style:'linear',progressColor:attention?alertColor:green,trackColor:track,thickness:large?7:4
  })
  bar.size=new Size(0,large?7:4)
 }
}
function detail(w,s,warning){
 const line=row(w)
 const done=s.status==='completed'
 text(line,done?'Trabalhadas '+hours(s.workedMinutes):'Restam '+hours(s.remainingMinutes),13,muted)
 line.addSpacer()
 text(line,dateText(s.date)+' · '+s.kind,12,muted)
 if(s.returnWindow){
  const {earliest,latest}=s.returnWindow
  text(w,'Intervalo '+hours(s.pauseMinutes)+' · Volte entre '+earliest+' e '+latest,12,ink,true)
  text(w,'Saída prevista '+s.expectedExit,12,muted)
 }else if(s.half){
  text(w,'Computadas '+hours(s.creditedMinutes)+' · '+s.half,12,ink,true)
 }else if(s.availableExtraMinutes!=null){
  text(w,'Saída limite '+s.exitBy+' · Extra disponível '+hours(s.availableExtraMinutes),12,ink,true)
 }else if(!done&&s.maxExtraMinutes!=null){
  text(w,'Almoço previsto '+hours(s.plannedLunchMinutes)+' · Extra até '+hours(s.maxExtraMinutes),12,muted)
 }
 if(warning)text(w,warning.text,12,warning.sev==='ok'?green:alertColor,true).lineLimit=2
}
function draw(model){
 const w=new ListWidget()
 w.backgroundColor=bg
 w.setPadding(10,small?10:14,10,small?10:14)
 const {state:s,device,message,offline,error}=model
 const supported=typeof w.addButton==='function'
 const fallback=s?.reason==='time_order'?1:['completed','blocked'].includes(s?.status)?60:15
 const minutes=!s||offline?5:s.nextCheckMinutes??fallback
 const warning=!offline&&s?.warnings?.find(v=>v.sev!=='ok')
 const hint=offline?null:s?.hint
 w.refreshAfterDate=new Date(Date.now()+minutes*60000)
 const notice=!offline&&s?.canPunch&&message?message:hint
 header(w,s,notice,!!warning&&notice===hint)
 w.addSpacer()
 if(!s||!supported){
  text(w,!supported?'Atualize o Scriptable para usar botões.':error,small?11:13,muted,true).lineLimit=4
  w.addSpacer()
  if(supported&&home)control(w,'','refresh')
  return w
 }
 const status={not_started:'Não iniciada',working:'Trabalhando',break:'Em intervalo',completed:'Concluída',blocked:s.kind}[s.status]
 const last=s.punches[s.punches.length-1]
 if(small){
  text(w,hint||status,12,warning?alertColor:green,true).lineLimit=2
  let summary=last?'Última '+last:'Sem batidas'
  if(!offline&&s.returnWindow)summary=s.pauseMinutes>s.plannedLunchMinutes?'Pausa '+hours(s.pauseMinutes):'Retorno '+s.returnWindow.suggested
  text(w,summary,12,ink,true)
  text(w,offline?message+' · '+dateText(s.date)+' '+s.time:message||'Atualizado '+s.time,10,offline?alertColor:muted).lineLimit=2
 }else{
  stamps(w,s)
  w.addSpacer()
  if(offline)text(w,message+' · '+dateText(s.date)+' '+s.time,12,alertColor,true)
  else if(s.status==='blocked')text(w,s.kind+' · '+dateText(s.date),13,muted,true)
  else progress(w,s,!!warning)
  if(large&&!offline&&s.status!=='blocked'){
   w.addSpacer()
   text(w,status,14,green,true)
   detail(w,s,warning||s.warnings?.[0])
  }
 }
 w.addSpacer()
 const footer=row(w)
 if(!offline&&s.canPunch){
  control(footer,small?times[s.punches.length]:s.buttonLabel||labels[s.punches.length],
   buttonId(device,s),true)
  if(small)return w
 }else if(!small){
  text(footer,offline?'Consulta local':message||(s.reason==='time_order'?'Aguarde o próximo minuto':status),12,offline?alertColor:green,true)
  footer.addSpacer()
 }
 if(!small)footer.addSpacer(7)
 control(footer,'','refresh',false,small||offline?'':s.time)
 return w
}

const home=['small','medium','large','extraLarge','extraLargePortrait'].includes(family)
const model=home?await load():{error:'Use o widget na Tela de Início.'}
const widget=draw(model)
if(config.runsInApp)await widget.presentMedium()
Script.setWidget(widget)
Script.complete()
