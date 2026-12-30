import {scriptable} from './devices.js'
import {portal,account,logout} from './auth.js'
import {valid,merge,pending,outgoing,reconcile} from './cloud.js'
import {parseBatch,batchEvents} from './import.js'

import {now,punchPlan,clock,minutes,labels,range,info,summary,reminders,plain,hours,long,day,add,br,cap,days,weekday,kinds,validate,daily,schedule,MAX,pad,halfOptions,fromSheet,recovery} from './core.js'
import {icon as I} from './icons.js'
const $=s=>document.querySelector(s),main=$('main'),dlg=$('dialog')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const read=(k,f)=>JSON.parse(localStorage.getItem('gp:'+k)??'null')??f
function put(k,v){localStorage.setItem('gp:'+k,JSON.stringify(v))}
let {today,time,sec,n}=now(),period=range('Ciclo',today),mode='Ciclo',view='Lista'
let tab='home',prefs=read('prefs',{enabled:true,times:['08:00','12:00','13:30','17:54'],adapt:true,dark:false})
let log=read('log',[]),db={},syncing=false,err='',conflicts={},installEvent,toastTimer
let generation=read('generation',0),clearing=false
const recoveryDraft={recFull:'0',recPartial:'0',recWork:clock(Math.floor(schedule(today).target/2)),recExtra:'30',recStart:''}
function index(){db={};for(const v of log)db[v.key]=v}
index()
function commit(items){
 if(generation!==read('generation',0)){location.reload();return false}
 try{put('log',items);log=items;index();return true}
 catch{toast('Espaço insuficiente. A alteração não foi salva. Exporte os registros.');return false}
}
function save(key,r){
 if(!commit([...log,{...r,key,id:crypto.randomUUID(),prev:db[key]?.id||'',at:new Date().toISOString(),dirty:true}]))return false
 draw();sync();return true
}
function toast(s){const t=$('#toast');(dlg.open?dlg:document.body).append(t);t.textContent=s;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),4300)}
const btn=(act,label,ic='',cls='btn',title='')=>`<button type="button" class="${cls}" data-act="${act}" ${title?`title="${esc(title)}" aria-label="${esc(title)}"`:''}>${ic?I(ic):''}${label}</button>`
const ib=(act,ic,title)=>btn(act,'',ic,'ib',title)
const title=(ic,s)=>`<h2><span class="symbol">${I(ic,21)}</span>${s}</h2>`
const tag=(s,cls='')=>`<span class="tag ${cls}">${s}</span>`
const val=m=>`<b class="${m<0?'minus':m>0?'green':''}">${m==null?'—':hours(m,true)}</b>`
const opts=(options,s)=>options.map(k=>`<option ${k===s?'selected':''}>${k}</option>`).join('')
const dateText=d=>cap(long(d,{weekday:'long',day:'numeric',month:'long',year:'numeric'}))
const subdate=d=>cap(long(d,{weekday:'short'}).replace('.',''))
const nav={home:'Início',history:'Histórico',wallet:'Banco de horas',calc:'Calculadora'}
const syncLabel=()=>syncing?'Sincronizando…':err?'Verificar sincronização':!navigator.onLine?'Sem conexão':log.some(pending)?'Envio pendente':!read('supabaseSync',0)?'Aguardando conexão':'Supabase sincronizado'
function header(){
 document.documentElement.dataset.theme=prefs.dark?'dark':'light'
 $('header').innerHTML=`<div class="wrap top"><button class="logo" data-act="home"><img src="logo.svg" alt="">Go<span>Ponto</span></button>
 <nav>${Object.entries(nav).map(([id,s])=>btn(id,s,id,id===tab?'active':'')).join('')}</nav>
 <div class="tools">${ib('theme',prefs.dark?'sun':'moon','Alternar tema')}${ib('reminders','bell','Lembretes')}${ib('settings','gear','Configurações')}<button class="avatar" data-act="settings" title="Minha conta">GP</button></div></div>`
}
const wave=`<svg class="wave" viewBox="0 0 500 320" preserveAspectRatio="none" aria-hidden="true">${Array.from({length:31},(_,j)=>`<path d="M -20 ${154+j*4} C 135 ${325+j*3}, 270 ${92+j*8}, 334 ${178+j*3} S 467 ${156-j*4}, 540 ${63-j*2}"/>`).join('')}</svg>`
function intro(s,hint,action=''){
 return `<div class="intro"><div><h1>${s}</h1><div class="hint">${hint}</div></div>${action}</div>`
}
const newBtn=()=>`<div class="entryActions">${btn('batch','Importar em lote','paste','btn importBtn','Importar em lote')}${btn('new','Adicionar registro','plus','btn new','Adicionar registro')}</div>`
const warnings=r=>r.warnings.map(w=>`<div class="notice ${w.sev}">${I('info',18)}${w.text}</div>`).join('')
function home(){
 const r=info(today,db,today,n),plan=punchPlan(r,time),k=r.t.length,cy=range('Ciclo',today),s=summary(cy,db,today)
 const status=r.half?'Meio período · '+r.half:!r.work?r.kind:['Jornada não iniciada','Em expediente','Em intervalo','Em expediente','Jornada concluída'][k]
 const recent=days(add(today,-15),add(today,-1)).filter(d=>weekday(d)||plain(db[d])).reverse().slice(0,4).map(d=>info(d,db,today))
 const pct=Math.min(100,r.total*100/r.goal)
 const label=r.half?'Saldo do dia':k===2?'Retorno sugerido':k===4?'Saldo do dia':'Saída prevista'
 const target=r.half?hours(r.balance,true):k===2?plan.returnWindow.suggested:k===4?hours(r.balance,true):plan.expectedExit||'—'
 return intro('Olá!',dateText(today),newBtn())+`<div class="grid">
 <section class="hero">${wave}
 <div class="pill"><i></i>${status}</div>
 <div id="clock">${time}<span>:${sec}</span></div>
 <div class="zone">Horário de Brasília</div>
 ${!plan.nextAction?btn('edit:'+today,'Editar registro','edit','punch'):btn('punch','Bater ponto','finger','punch')}
 <div class="next">${r.half?hours(r.worked)+' trabalhadas · '+hours(r.total)+' computadas':k===4?'Quatro marcações registradas':!r.work?r.r?'Dia sem expediente':'Registro como hora extra':'Próxima marcação: <b>'+labels[k]+'</b>'}</div>
 </section>
 <section class="card journey"><div class="row">${title('timer','Jornada de hoje')}${ib('edit:'+today,'edit','Editar jornada de hoje')}</div>
 <div class="row progress-text"><div><strong>${hours(r.total)}</strong><span> / ${hours(r.goal)}</span></div><span>${r.half?'Dia encerrado':r.total>r.goal?hours(r.total-r.goal)+' extra':r.total===r.goal?'Meta atingida':hours(r.goal-r.total)+' restantes'}</span></div>
 <div class="track"><div style="width:${pct}%"></div></div>
 <div class="steps">${(r.half?['enter','exit']:['enter','meal','coffee','exit']).map((ic,i)=>`<div class="step ${i<k?'done':i===k&&r.work?'current':''}"><div>${I(ic,19)}</div><span>${(r.half?['Entrada','Saída']:['Entrada','Almoço','Retorno','Saída'])[i]}</span><b>${r.t[i]||'--:--'}</b></div>`).join('')}</div>
 <div class="limits"><span>${I('clock',17)}${label} <b>${target}</b></span><span>${I('info',17)}${r.half?'Trabalhado':k===1?'Pausa até':'Saída limite'} <b>${r.half?hours(r.worked):plan.pauseBy||plan.exitBy||'—'}</b></span></div>
 ${plan.returnWindow?`<div class="hint">Retorno entre ${plan.returnWindow.earliest} e ${plan.returnWindow.latest} · ${hours(plan.pauseMinutes)} de intervalo</div>`:''}
 ${k===2&&r.kind==='Trabalho'&&!r.half?btn('half:'+today,'Encerrar como meio período','clock','btn halfToday'):''}
 ${warnings(r)}</section>
 <section class="card bank"><div class="row">${title('wallet','Banco de horas')}${btn('wallet','Ver detalhes','','text')}</div>
 <div class="bankdate">${I('calendar',17)}${br(cy[0])} a ${br(cy[1])}</div>
 <div class="balance">${val(s.balance)}<span>Saldo do ciclo</span></div>
 <div class="credits">${credit(s.plus,true)}${credit(s.minus,false)}</div></section>
 <section class="card recent"><div class="row">${title('history','Registros recentes')}${btn('history','Ver histórico','','text')}</div>
 <div class="mini"><div class="record caption"><span>Data</span><span>Computado</span><span>Saldo</span><span>Situação</span></div>${recent.map(r=>row(r,true)).join('')}</div></section></div>`
}
function credit(m,p){return `<div><span class="round ${p?'ok':'bad'}">${I(p?'up':'down',18)}</span><div><span>${p?'Créditos':'Débitos'}</span><b>${hours(m,true)}</b></div></div>`}
function badge(r){
 const bad=r.warnings.some(w=>w.sev==='bad')
 if(r.partial)return tag('Meio período',bad?'bad':r.half?'ok':'warn')+(r.half?' <small class="halfMode">'+r.half+'</small>':'')
 return tag(bad?'Revisar':r.status,bad||r.kind==='Falta'?'bad':r.complete?'ok':r.pending&&r.d<today?'warn':'')
}
function row(r,mini=false){
 return `<button class="record" data-act="edit:${r.d}" title="${br(r.d)} · ${esc(r.r?.note||'Abrir registro')}"><span>${br(r.d).slice(0,5)} <small>${subdate(r.d)}</small></span>${mini?'':`<span class="stamps">${r.t.join(' · ')||'—'}</span>`}<span>${r.t.length?r.complete?hours(r.total):r.t.length===2&&r.d<today?hours(r.total):'Parcial':'—'}</span><span>${val(r.balance)}</span><span>${badge(r)}</span>${mini?'':I('edit',16)}</button>`
}
function draw(){
 header()
 main.innerHTML=`<div class="wrap">${({home,history:historyPage,wallet,calc})[tab]()}<footer><button data-act="connect" id="sync">${I('cloud',17)}${syncLabel()}</button>${btn('install','Instalar app','download','text')}</footer></div>`
 if(tab==='calc')compute()
}
function changeTab(id){
 tab=id;mode=id==='history'?'Mês':'Ciclo';period=range(mode,today);draw();window.scrollTo(0,0)
}
function filters(){
 return `<div class="filters"><select aria-label="Período" id="mode">${opts(['Dia','Semana','Mês','Ciclo','Personalizado'],mode)}</select><div class="dates">${mode==='Personalizado'?`<input type="date" id="from" aria-label="De" value="${period[0]}"> a <input type="date" id="to" aria-label="Até" value="${period[1]}">`:`${ib('prev','prev','Período anterior')}<b>${mode==='Mês'?cap(long(period[0],{month:'long',year:'numeric'})):mode==='Dia'?br(period[0]):period.map(br).join(' a ')}</b>${ib('next','next','Próximo período')}`}</div>${btn('reset','Atual','','text')}</div>`
}
function historyPage(){
 const s=summary(period,db,today),all=s.rows.slice().reverse()
 const cal=view==='Calendário'
 return intro('Histórico','Consulte ou ajuste as marcações de cada dia.',newBtn())+`<section class="card"><div class="row flex">${filters()}<div class="toggle">${['Lista','Calendário'].map((v,i)=>btn('view:'+v,v,i?'calendar':'list',v===view?'selected':'')).join('')}</div></div>
 ${cal?calendar(s.rows):`<div class="full"><div class="record caption"><span>Data</span><span class="stamps">Marcações</span><span>Computado</span><span>Saldo</span><span>Situação</span></div>${all.map(r=>row(r)).join('')}</div>`}
 <div class="row summary"><span>${s.worked} ${s.worked===1?'dia trabalhado':'dias trabalhados'} · ${s.pending} ${s.pending===1?'pendente':'pendentes'}</span>${val(s.balance)}</div></section>`
}
function calendar(rows){
 let out='',month=''
 for(const r of rows){
  if(month!==r.d.slice(0,7)){
   if(month)out+='</div>'
   month=r.d.slice(0,7)
   out+=`<h3>${cap(long(r.d,{month:'long',year:'numeric'}))}</h3><div class="calendar">${['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(x=>'<small>'+x+'</small>').join('')}${'<span></span>'.repeat((day(r.d)+6)%7)}`
  }
  out+=`<button data-act="edit:${r.d}" class="${r.d===today?'selected':''} ${!r.work?'rest':''}">${Number(r.d.slice(-2))}<small>${r.partial?'Meio período'+(r.half?' · '+hours(r.balance,true):''):r.complete?val(r.balance):r.pending?'Pendente':r.work?'':r.kind}</small></button>`
 }
 return out+'</div>'
}
function wallet(){
 const s=summary(period,db,today),d=period[0],previous=range('Ciclo',add(d,-1))
 return intro('Banco de horas','Acompanhe o saldo apurado e planeje o restante do período.',btn('calc','Simular recuperação','calc','btn primary','Simular recuperação'))+`<section class="card">${filters()}
 <div class="stats">${[['Saldo apurado',val(s.balance)],['Créditos',val(s.plus)],['Débitos',val(s.minus)],['Saldo transferido',val(s.carry)]].map(([l,v])=>`<div>${l}${v}</div>`).join('')}</div>
 <div class="pair"><div>${title('calendar','Dias do período')}${metrics([['Previstos',s.due],['Trabalhados',s.worked],['Restantes',s.remaining],['Pendentes',s.pending]])}</div>
 <div>${title('timer','Horas do período')}${metrics([['Previstas',hours(s.expected)],['Trabalhadas',hours(s.actual)],['Computadas',hours(s.total)],['Meta restante',hours(s.remainingMinutes)],['Projeção na meta',val(s.balance)]])}</div></div>
 <p class="muted">A projeção usa a meta de cada dia. Até 30/11/2026, a jornada é de 8h48. A partir de 01/12/2026, é de 8h24. Dias incompletos ficam pendentes até a correção, sem desconto automático.</p>
 ${mode==='Ciclo'?`<div class="row summary flex"><span>Saldo do ciclo anterior · ${val(summary(previous,db,today).balance)}</span>${btn('carry','Ajustar transferência','wallet')}</div>`:''}
 </section>`
}
function metrics(list){return list.map(([name,v])=>`<div class="row metric"><span>${name}</span><b>${v}</b></div>`).join('')}


function field(label,id,v,type='time',extra=''){
 return `<label>${label}<input id="${id}" type="${type}" value="${esc(v)}" ${extra}></label>`
}
function calc(){
 const s=summary(range('Ciclo',today),db,today),r=info(today,db,today)
 const plan=[0,1,2].map(i=>r.t[i]||prefs.times[i])
 if(validate(plan))plan.splice(0,3,...prefs.times.slice(0,3))
 return intro('Calculadora','Simule horários e compensações sem alterar seus registros.')+`<div class="grid calculators">
 ${recoveryCard(s)}
 <section class="card">${title('clock','Horário de saída')}${field('Data da jornada','simDate',today,'date')}<div class="fields">${labels.slice(0,3).map((v,i)=>field(v,'sim'+i,plan[i])).join('')}${field('Extra desejada (min)','extra',0,'number','min="0" max="96"')}</div><div class="result" id="out"></div></section>
 <section class="card">${title('wallet','Saldo e folgas')}<div class="fields">${field('Horas de saldo','balH',Math.floor(Math.abs(s.balance)/60),'number','min="0" max="99999"')}${field('Minutos','balM',Math.abs(s.balance)%60,'number','min="0" max="59"')}<label>Tipo<select id="sign">${opts(['Crédito','Débito'],s.balance<0?'Débito':'Crédito')}</select></label>${field('Dias para compensar','count',Math.max(1,s.remaining),'number','min="1" max="3660"')}</div><div class="result" id="comp"></div></section>
 <section class="card">${title('calendar','Dias úteis e horas')}<div class="fields">${field('Início','start',today,'date')}${field('Fim','finish',range('Ciclo',today)[1],'date')}</div><div class="result" id="business"></div></section>
 <section class="card">${title('up','Projeção do ciclo')}<div class="fields">${field('Dias restantes','remain',s.remaining,'number','min="0" max="3660"')}${field('Trabalho por dia','avg',clock(schedule(today).target))}</div><div class="result" id="project"></div></section></div>`
}
const number=id=>Number($(id).value)
const numeric=(...ids)=>ids.every(id=>$(id).value!==''&&$(id).validity.valid&&Number.isInteger(number(id)))
function recoveryCard(s){
 const end=range('Ciclo',today)[1],start=recoveryDraft.recStart||add(today,1)
 return `<section class="card recoveryCard" id="recoveryCard">
 <div class="row">${title('wallet','Previsão de recuperação')}<span class="tag">Simulação</span></div>
 <p class="muted">Planeje faltas e horas extras usando o saldo do ciclo atual.</p>
 <div class="recoveryCurrent"><span>Saldo atual</span>${val(s.balance)}<small>Até ${br(today)} · Ciclo até ${br(end)}</small></div>
 <div class="fields recoveryFields">
 ${field('Faltas integrais (dias)','recFull',recoveryDraft.recFull,'number','min="0" max="366" step="1"')}
 ${field('Dias com meio período','recPartial',recoveryDraft.recPartial,'number','min="0" max="366" step="1"')}
 ${field('Horas trabalhadas no dia parcial','recWork',recoveryDraft.recWork,'time')}
 ${field('Início do planejamento','recStart',start,'date','min="'+add(today,1)+'" max="'+add(today,3660)+'"')}
 <div class="recoverySlider">
 <div class="row"><label for="recExtra">Hora extra por dia</label><output id="recExtraValue" for="recExtra">${esc(recoveryDraft.recExtra)} min</output></div>
 <input id="recExtra" type="range" min="0" max="${MAX-schedule(start).target}" step="1" value="${esc(recoveryDraft.recExtra)}">
 <div class="recoveryScale" id="recExtraScale" aria-hidden="true"></div>
 </div>
 </div>
 <div id="recResult" aria-live="polite"></div>
 <p class="muted recoveryNote">Faltas primeiro, extras nos dias úteis seguintes. Dias parciais descontam apenas as horas restantes da jornada. Exclui sábados, domingos, Natal, Ano Novo e dias sem expediente cadastrados. Outros lançamentos futuros não entram na simulação. Nenhum registro será alterado.</p>
 </section>`
}
function computeRecovery(){
 const cy=range('Ciclo',today),start=$('#recStart').value,shift=schedule(start||today)
 const slider=$('#recExtra'),limit=MAX-shift.target
 slider.max=limit
 slider.value=String(Math.min(limit,Math.max(0,Number(slider.value))))
 recoveryDraft.recExtra=slider.value
 const extra=number('#recExtra'),extraText=extra<60?extra+' min':hours(extra)+' ('+extra+' min)'
 $('#recExtraValue').textContent=extraText
 slider.setAttribute('aria-valuetext',extra+' minutos')
 $('#recExtraScale').innerHTML=[0,30,60,limit].filter((v,i,a)=>v<=limit&&a.indexOf(v)===i).map(v=>`<span style="left:${v/limit*100}%">${v===0?'0 min':v===limit?hours(v):v===60?'1h':'30 min'}</span>`).join('')
 $('#recWork').disabled=number('#recPartial')===0
 const full=number('#recFull'),partial=number('#recPartial')
 const work=partial?minutes($('#recWork').value):0
 const valid=numeric('#recFull','#recPartial','#recExtra')&&$('#recStart').value&&$('#recStart').validity.valid&&(!partial||($('#recWork').value&&work<shift.target))
 const p=valid?recovery({balance:summary(cy,db,today).balance,start,cycleEnd:cy[1],full,partial,partialWork:work,extra,db}):null
 if(!p){$('#recResult').innerHTML='<div class="notice warn">Confira as quantidades, a data, as horas trabalhadas no dia parcial e o limite diário de 10h.</div>';return}
 const recovered=p.after>=0,when=recovered?'Saldo não fica negativo':p.zeroDate?br(p.zeroDate):extra?'Além de 10 anos':'Sem previsão'
 const count=recovered?'0 dias':p.zeroDate?p.extraDays+' '+(p.extraDays===1?'dia útil':'dias úteis'):'—'
 $('#recResult').innerHTML=`<div class="recoveryResults">
 <div><span>Desconto previsto</span>${val(-p.missing)}</div>
 <div><span>Saldo após faltas</span>${val(p.after)}</div>
 <div><span>Dias de hora extra para zerar</span><b>${count}</b></div>
 <div><span>Previsão de recuperação</span><b>${when}</b></div>
 <div class="recoveryEnd"><span>Saldo projetado em ${br(cy[1])}</span>${val(p.cycleBalance)}<small>${hours(p.cycleExtra)} em extras até o fim do ciclo</small></div>
 </div>${p.outsideCycle?'<div class="notice warn">A recuperação passa do fim do ciclo. A data pressupõe a transferência do saldo para o próximo ciclo.</div>':''}${!extra&&p.after<0?'<div class="notice warn">Informe minutos extras por dia para calcular a recuperação.</div>':''}`
}
function compute(){
 computeRecovery()
 const shift=schedule($('#simDate').value||today),limit=MAX-shift.target
 const currentGoal=schedule(today).target
 $('#extra').max=limit
 const t=[0,1,2].map(i=>$('#sim'+i).value),a=daily(t.filter(Boolean),null,shift),extra=number('#extra')
 $('#out').innerHTML=validate(t)||(!numeric('#extra')?'Informe de 0 a '+limit+' minutos.':`Meta de ${hours(shift.target)} · Saída às <b>${clock(a.exit+extra)}</b> · Limite às ${clock(a.end)}${a.exit+extra>a.end?' · Ultrapassa o limite':''}${warnings(a)}`)
 const amt=number('#balH')*60+number('#balM'),part=Math.ceil(amt/number('#count')),neg=$('#sign').value==='Débito'
 const count=number('#count'),remainder=amt%count
 const portion=(qty,m)=>hours(m)+' em '+qty+(qty===1?' dia':' dias')
 const distribution=remainder?portion(remainder,part)+(part>1?' e '+portion(count-remainder,part-1):''):hours(part)+' por dia'
 $('#comp').innerHTML=!numeric('#balH','#balM','#count')?'Revise os valores.':`<b>${Math.floor(amt/currentGoal)} dia(s) e ${hours(amt%currentGoal)}</b> de ${neg?'débito':'folga'}. ${part>(neg?MAX-currentGoal:currentGoal)?'Use mais dias para respeitar o limite diário.':amt===0?'Saldo zerado.':(neg?'Acrescente ':'Desconte ')+distribution+'.'}`
 const p=[$('#start').value,$('#finish').value],s=summary(p,db,today)
 $('#business').innerHTML=s.rows.length?`<b>${s.due} dias úteis · ${hours(s.expected)}</b> de jornada, descontando folgas e feriados cadastrados.`:'Revise o período (até 10 anos).'
 const cy=summary(range('Ciclo',today),db,today),avg=minutes($('#avg').value)
 $('#project').innerHTML=!numeric('#remain')||!$('#avg').value||avg>MAX?'Informe até 10h diárias e uma quantidade válida de dias.':`Saldo atual ${val(cy.balance)} · Projeção ${val(cy.balance+avg*number('#remain')-(number('#remain')===cy.remaining?cy.remainingMinutes:currentGoal*number('#remain')))}`
}
function modal(label,body,submit,saveLabel='Salvar'){
 document.body.append($('#toast'))
 dlg.innerHTML=`<div class="row"><h2 id="modalTitle">${label}</h2>${ib('close','close','Fechar')}</div><form>${body}<div id="error" role="alert"></div>${submit?`<div class="actions">${btn('close','Cancelar')}<button class="btn primary">${saveLabel}</button></div>`:''}</form>`
 $('dialog form').onsubmit=e=>{e.preventDefault();submit?.()}
 dlg.classList.toggle('batchDialog',!!$('#batchReview')||!!$('#pasteRows'))
 if(!dlg.open)dlg.showModal()
 dlg.scrollTop=0
}
function error(msg){$('#error').textContent=msg}
function journal(key){
 const events=log.filter(r=>r.key===key).reverse()
 return events.length?`<details><summary>Histórico de alterações (${events.length})</summary>${events.map(o=>`<p>${new Date(o.at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}<br>${esc(o.half?'Meio período · '+o.half:o.kind)} · ${o.t.join(' / ')} ${esc(o.note)}</p>`).join('')}</details>`:''
}
function halfChoices(d,t,choice){
 const worked=minutes(t[1])-minutes(t[0]),goal=schedule(d).target
 return `<fieldset class="halfChoices"><legend>Meio período</legend>
 <p>${hours(worked)} trabalhadas · Meta de ${hours(goal)}</p>
 <div>${halfOptions.map((value,i)=>`<button type="button" data-half="${value}" aria-pressed="${value===choice}"><b>${value}</b><span>${i?hours(goal):hours(worked)} no dia</span><span>Saldo ${val(i?0:worked-goal)}</span></button>`).join('')}</div>
 </fieldset>`
}
function edit(d=today,isNew=false,forceHalf=false){
 const r=info(d,db,today,n),orig=db[d]?.id
 const initial=r.r?.kind||(weekday(d)?'Trabalho':'Extra')
 let half=r.half,short=forceHalf||r.partial
 modal(r.r?'Editar registro':'Adicionar registro',`<div class="fields">${field('Data','date',d,'date','min="1900-01-01" max="2100-12-31" required '+(!isNew?'disabled':''))}<label>Tipo de dia<select id="kind">${opts(kinds,initial)}</select></label></div>
 <div id="workFields"><div class="row shiftToggle">${btn('toggleHalf','Meio período','','text')}<small class="muted">Meta de ${hours(r.goal)}</small></div>
 <div class="fields" id="times"></div></div>
 <div id="feedback"></div><label>Observação<input id="note" maxlength="300" placeholder="Opcional" value="${esc(r.r?.note)}"></label>
 ${journal(d)}${r.r?btn('clear:'+d,'Remover registro','','text minus'):''}`,()=>{
  const kind=$('#kind').value,t=values(),note=$('#note').value.trim()
  if(db[d]?.id!==orig)return error('Este registro mudou. Reabra para atualizar.')
  if(validate(t))return error(validate(t))
  if(work()&&!t.length)return error('Informe pelo menos a entrada.')
  if(work()&&(d>today||d===today&&t.at(-1)>now().time))return error('A batida não pode ser futura. Para simular, use a Calculadora.')
  if(short&&kind==='Trabalho'&&t.length!==2)return error('Informe a entrada e a saída do período.')
  if(short&&kind==='Trabalho'&&!half)return error('Escolha Descontar ou Folga para encerrar o meio período.')
  const decision=t.length===2&&kind==='Trabalho'&&half?{half}:{}
  if(save(d,{kind,t,note,...decision})){dlg.close();toast('Registro salvo no dispositivo.')}
 },'Salvar registro')
 const work=()=>['Trabalho','Extra'].includes($('#kind').value)
 const toggle=$('[data-act="toggleHalf"]')
 function fields(t){
  $('#times').innerHTML=(short?['Entrada','Saída']:labels).map((l,i)=>field(l,'t'+i,t[i]||'')).join('')
  toggle.textContent=short?'Usar quatro batidas':'Registrar meio período'
 }
 function values(){
  const a=work()?[...$('#times').querySelectorAll('input')].map(i=>i.value):[]
  if($('#kind').value==='Trabalho'&&a.filter(Boolean).length===2)return a.filter(Boolean)
  while(a.length&&!a.at(-1))a.pop()
  return a
 }
 function preview(){
  error('')
  const regular=$('#kind').value==='Trabalho'
  $('#workFields').hidden=!work()
  const a=values(),calc=daily(a,null,schedule(d)),pair=regular&&a.length===2&&!validate(a)
  toggle.hidden=!regular||a.filter(Boolean).length>2
  if(!pair)half=null
  const help=pair?halfChoices(d,a,half)+(!half&&!short?'<p>Se ainda vai voltar do almoço, deixe as duas opções em branco.</p>':''):''
  $('#feedback').innerHTML=validate(a)||(help+(a.length===4?`<div class="result">Trabalhado <b>${hours(calc.total)}</b> · Saldo ${val(calc.total-($('#kind').value==='Extra'?0:calc.goal))}</div>`:'')+warnings(calc))
 }
 toggle.onclick=()=>{
  const times=values()
  short=!short;half=null
  fields(times);preview()
 }
 $('#feedback').onclick=e=>{
  const selected=e.target.closest('[data-half]')?.dataset.half
  if(!selected)return
  const times=values()
  half=selected
  if(!short){short=true;fields(times)}
  preview()
 }
 $('#kind').onchange=()=>{
  if(short&&$('#kind').value!=='Trabalho'){
   const times=[...$('#times').querySelectorAll('input')].map(i=>i.value)
   short=false;fields(times)
  }
  preview()
 }
 fields(r.t);$('#times').oninput=preview;preview()
 $('#date').onchange=e=>{if(e.target.value&&e.target.validity.valid)edit(e.target.value,true)}
}
function punch(){
 const cur=now();if(cur.today!==today){tick();return toast('O dia mudou. Confira a data e tente novamente.')}
 const r=info(today,db,today,cur.n),plan=punchPlan(r,cur.time)
 if(plan.reason==='time_order')return toast('Já existe uma batida neste minuto ou em horário posterior. Use a edição para corrigir.')
 if(!plan.canPunch)return
 const t=[...r.t,cur.time]
 if(save(today,{t,kind:plan.kind,note:r.r?.note||''}))toast(labels[t.length-1]+' registrada às '+cur.time+'.')
}
function carry(){
 const d=period[0],k='saldo-'+d,s=summary(range('Ciclo',add(d,-1)),db,today).balance
 modal('Transferência entre ciclos',`<p>O trimestre começa em zero. Se desejar, transfira o saldo anterior de ${val(s)} ou registre outro valor em minutos. Use um número negativo para débito.</p>${field('Saldo inicial em minutos','carry',plain(db[k])?.value??s,'number','min="-999999" max="999999" required')}${journal(k)}`,()=>{if(save(k,{kind:'Transferência',t:[],value:number('#carry'),note:number('#carry')+' min'}))dlg.close()})
}
function settings(){
 modal('Configurações',`<div class="settings">${[['connect','cloud','Supabase',syncLabel()],['integrations','device','Integrações','Scriptable e aparelhos vinculados'],['reminders','bell','Lembretes','Horários e notificações'],['theme',prefs.dark?'sun':'moon','Aparência',prefs.dark?'Tema escuro':'Tema claro'],['install','download','Instalar GoPonto','Celular ou computador'],['backup','device','Exportar dados','Histórico completo em JSON'],['restore','history','Restaurar dados','Importar arquivo do GoPonto'],['erase','trash','Limpar todos os registros','Todos os ciclos e o histórico de edições'],['logout','exit','Sair da conta',esc(account.email)]].map(([a,i,l,h])=>`<button type="button" data-act="${a}">${I(i)}<span>${l}<small>${h}</small></span>${I('next',17)}</button>`).join('')}</div>
 <details><summary>Regras da jornada</summary><p>Até 30/11/2026, a jornada era de 8h48 com 1h10 de almoço. Desde 01/12/2026, são 8h24 com 1h30 de almoço.</p><p>De segunda a sexta, o intervalo pode variar de 1h a 2h. O limite é de 6h seguidas e 10h totais. O almoço previsto só serve para estimar a saída. O saldo usa as batidas reais.</p><p>No meio período, Descontar lança a diferença entre as horas trabalhadas e a meta. Folga completa a jornada com saldo zero. Falta e compensação descontam a meta da data. Férias, folga, feriado e abono não descontam. Em dias do tipo Extra, todo o período trabalhado entra como crédito.</p></details><input hidden id="file" type="file" accept=".json">`)
 $('#file').onchange=restore
}
function acceptReset(next){
 if(!Number.isSafeInteger(next)||next<=generation)throw Error()
 localStorage.removeItem('gp:log')
 localStorage.removeItem('gp:supabaseSync')
 put('generation',next)
 generation=next
 log=[];index();pendingRemote=[];conflicts={};err=''
 if(dlg.open)dlg.close()
 draw()
}
async function eraseDialog(){
 if(!navigator.onLine)return error('Conecte o aparelho para limpar também os registros do Supabase.')
 if(syncing||clearing)return error('Aguarde a sincronização terminar.')
 if(Object.keys(conflicts).length)return error('Resolva as diferenças em Supabase antes de limpar o histórico.')
 await sync()
 if(!dlg.open||!$('[data-act="erase"]'))return
 if(err||syncing||log.some(pending))return error('Sincronize os registros em Supabase antes de continuar.')
 if(!log.length)return error('O histórico já está vazio.')
 const last=log.at(-1).id,before=generation
 const days=Object.values(db).filter(v=>!v.deleted&&!v.key.startsWith('saldo-')).length
 modal('Limpar todos os registros?',`<p>Isso apagará <b>${days} ${days===1?'dia registrado':'dias registrados'}</b>, incluindo batidas, folgas, ajustes de saldo e versões anteriores de todos os ciclos.</p>
 <p>Os dados serão removidos do Supabase e dos aparelhos quando sincronizarem. As escalas, os lembretes e a conta serão mantidos.</p>
 ${btn('backup','Baixar cópia de segurança','download','btn')}
 <p class="minus">Esta ação é permanente.</p>
 <label>Digite LIMPAR para confirmar<input id="eraseWord" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>`,async()=>{
  if(clearing||$('#eraseWord').value!=='LIMPAR')return
  if(syncing||!navigator.onLine||generation!==before||last!==log.at(-1)?.id||log.some(pending))return error('O histórico mudou ou o aparelho está offline. Reabra a confirmação.')
  clearing=true
  const lock=e=>e.preventDefault()
  dlg.addEventListener('cancel',lock)
  const controls=[...dlg.querySelectorAll('input,button')]
  controls.forEach(el=>el.disabled=true)
  try{
   const data=await portal('clear',{generation,last,confirm:'LIMPAR'})
   if(!data.cleared&&!data.reset)throw Error()
   acceptReset(data.generation)
   toast('Registros de ponto removidos.')
   if(data.reset)queueMicrotask(sync)
  }catch(e){
   error(e.code==='changed'?'Há novos registros em outro aparelho. Sincronize e confira os dados antes de continuar.':'Não foi possível confirmar a limpeza. Sincronize novamente para conferir o histórico.')
  }finally{
   clearing=false;dlg.removeEventListener('cancel',lock);controls.forEach(el=>el.disabled=false)
  }
 },'Apagar tudo')
 const submit=$('dialog .actions .primary')
 submit.classList.add('danger');submit.disabled=true
 $('#eraseWord').oninput=e=>{submit.disabled=e.target.value!=='LIMPAR'}
}
function download(name,content,type){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
async function restore(){
 try{
 const raw=JSON.parse(await $('#file').files[0].text())
 if(raw.app!=='GoPonto'||!Array.isArray(raw.log)||!raw.log.every(valid))throw Error()
 const merged=merge(log,raw.log.map(x=>({...x,dirty:true})))
 if(merged.conflicts.length)return error('Há versões diferentes das mesmas datas. Guarde os dois arquivos e revise os registros antes de importar.')
 modal('Restaurar histórico',`<p>Adicionar ${merged.items.length-log.length} alterações deste arquivo ao histórico?</p>`,()=>{if(commit(merged.items)){dlg.close();draw();toast('Dados restaurados.');sync()}},'Restaurar')
 }catch{error('Não foi possível ler o arquivo do GoPonto.')}
}


function updateSync(){
 if($('#sync'))$('#sync').innerHTML=I('cloud',17)+syncLabel()
 if($('#syncmessage'))$('#syncmessage').textContent=err||syncLabel()
}
async function sync(){
 if(syncing||clearing||!navigator.onLine||Object.keys(conflicts).length)return updateSync()
 syncing=true;err='';updateSync()
 let again=false
 try{
  const events=outgoing(log)
  const result=await portal('sync',{generation,events})
  if(result.reset){
   acceptReset(result.generation)
   toast('Registros limpos em outro aparelho. Atualizando o histórico.')
   again=true
   return
  }
  const m=reconcile(result,log)
  if(m.conflicts.length){
   conflicts=Object.fromEntries(m.conflicts.map(v=>[v.key,v]))
   err='Há edições diferentes para a mesma data. Escolha qual versão manter em Configurações › Supabase.'
   pendingRemote=m.remote
   return
  }
  if(events.some(e=>!m.remote.some(v=>v.id===e.id)))throw Error()
  const refresh=m.items.length!==log.length
  if((refresh||log.some(pending))&&!commit(m.items))throw Error()
  put('supabaseSync',Date.now())
  again=log.some(pending)
  if(refresh)draw()
 }catch{
  err='O Supabase não confirmou a sincronização. Seus registros continuam neste aparelho. Verifique a conexão e tente novamente.'
 }finally{
  syncing=false;updateSync()
  if(again)sync()
  else if(dlg.open&&$('#syncmessage'))connect()
 }
}
let pendingRemote=[]
function resolveConflict(k,useLocal){
 const local=db[k],remote=pendingRemote.filter(v=>v.key===k),keep=log.filter(v=>v.key!==k)
 if(useLocal)remote.push({...local,id:crypto.randomUUID(),prev:remote.at(-1)?.id||'',at:new Date().toISOString(),dirty:true})
 if(commit([...keep,...remote])){delete conflicts[k];draw();connect();if(!Object.keys(conflicts).length){pendingRemote=[];sync()}}
}
const desc=o=>o?esc((o.half?'Meio período · '+o.half:o.kind)+' '+o.t.join(' / ')+' '+o.note):'Sem registro'
function connect(){
 const last=read('supabaseSync',0),count=log.filter(pending).length
 modal('Supabase',`<div class="result" id="syncmessage" role="status">${esc(err||syncLabel())}</div>
 <p>${last?'Última sincronização em '+new Date(last).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+'.':'Aguardando a primeira sincronização.'}</p>
 <p>${count===0?'Nenhum envio pendente.':count===1?'1 alteração pendente.':count+' alterações pendentes.'} Os registros ficam disponíveis neste aparelho mesmo sem internet.</p>
 ${Object.keys(conflicts).map(k=>`<p><b>${br(k.replace('saldo-',''))}</b><br>Aparelho · ${desc(db[k])}<br>Supabase · ${desc(pendingRemote.filter(v=>v.key===k).at(-1))}</p>${btn('local:'+k,'Usar aparelho')} ${btn('remote:'+k,'Usar Supabase')}`).join('')}
 <p>${btn('sync','Sincronizar agora','sync','btn primary')}</p>
 <details><summary>Histórico e cópia de segurança</summary>
 <p>As batidas e edições deste aparelho são enviadas automaticamente ao Supabase. O saldo é recalculado a partir da última versão de cada dia. As preferências de tela e lembretes ficam neste aparelho.</p>
 ${btn('backup','Exportar histórico','download')}</details>
 ${read('connection',null)?.verified?`<details><summary>Planilha anterior</summary>
 <p>Se faltarem registros, carregue o histórico da conexão antiga para revisão. Novos registros são enviados somente ao Supabase.</p>${btn('legacy','Verificar planilha','list')}</details>`:''}`)
}
async function legacy(){
 if(syncing||Object.keys(conflicts).length)return error('Conclua a sincronização primeiro.')
 const old=read('connection',null)
 if(!old?.verified||!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(old.url))return error('Conexão antiga indisponível.')
 const button=$('[data-act="legacy"]')
 button.disabled=true
 try{
  const res=await fetch(old.url,{method:'POST',credentials:'omit',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token:old.token,events:[]}),signal:AbortSignal.timeout(40000)})
  const raw=await res.json()
  if(!dlg.open||!button.isConnected)return
  if(raw.app!=='GoPonto'||!Array.isArray(raw.all))throw Error()
  const incoming=raw.all.map(fromSheet).map(v=>({...v,dirty:true}))
  if(!incoming.every(valid))throw Error()
  const m=merge(log,incoming)
  if(m.conflicts.length)return error('Existem versões conflitantes. Revise essas datas antes de importar. Nenhum registro foi alterado.')
  if(m.items.length===log.length)return error('Todos os registros da planilha já estão no GoPonto.')
  modal('Importar da planilha',`<p>Adicionar ${m.items.length-log.length} alterações ao GoPonto e sincronizar com o Supabase?</p>`,()=>{
   const fresh=merge(log,incoming)
   if(fresh.conflicts.length)return error('Os dados mudaram. Revise a importação.')
   if(commit(fresh.items)){dlg.close();draw();sync()}
  },'Importar')
 }catch{if(button.isConnected)error('Não foi possível consultar a planilha. Os dados existentes foram mantidos.')}
 finally{button.disabled=false}
}
function reminderSettings(){
 modal('Lembretes',`<label class="check"><input type="checkbox" id="enable" ${prefs.enabled?'checked':''}>Lembrar de bater o ponto</label>
 <div class="fields">${labels.map((l,i)=>field(l,'alarm'+i,prefs.times[i],'time','required')).join('')}</div>
 <label class="check"><input type="checkbox" id="adapt" ${prefs.adapt?'checked':''}>Ajustar retorno e saída às batidas reais</label>
 <p>O app avisa sobre a próxima batida e os limites enquanto estiver em execução. Com o app fechado, importe os horários fixos na sua agenda. A agenda não acompanha as batidas.</p>
 <p>${btn('notify',globalThis.Notification?.permission==='granted'?'Testar notificação':'Ativar notificações','bell')}</p>${btn('ics','Exportar para agenda (.ics)','calendar')}`,()=>{
  const times=alarmValues();if(validate(times))return error(validate(times))
  prefs={...prefs,times,adapt:$('#adapt').checked,enabled:$('#enable').checked};put('prefs',prefs);dlg.close();toast('Lembretes salvos.')
 })
}
const alarmValues=()=>labels.map((_,i)=>$('#alarm'+i).value)
function agenda(){
 const times=alarmValues();if(validate(times))return error(validate(times))
 let start=today;while(!weekday(start))start=add(start,1)
 const entries=times.map((t,i)=>['BEGIN:VEVENT','UID:gp'+i+'-'+start+'@goponto','DTSTAMP:'+new Date().toISOString().replace(/[-:]|\.\d{3}/g,''),'DTSTART;TZID=America/Sao_Paulo:'+start.replaceAll('-','')+'T'+t.replace(':','')+'00','DURATION:PT1M','RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR','SUMMARY:GoPonto - '+labels[i],'BEGIN:VALARM','TRIGGER:PT0S','ACTION:DISPLAY','DESCRIPTION:Bater ponto - '+labels[i],'END:VALARM','END:VEVENT'].join('\r\n'))
 download('GoPonto.ics',['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//GoPonto//Jornada//PT',...entries,'END:VCALENDAR',''].join('\r\n'),'text/calendar')
}
async function notify(text){
 toast(text)
 if(globalThis.Notification?.permission==='granted'){
  try{
   const sw=await navigator.serviceWorker?.getRegistration()
   if(sw?.active)await sw.showNotification('GoPonto',{body:text,icon:'icon192.png',tag:'gp'+text})
   else new Notification('GoPonto',{body:text})
  }catch{toast('O dispositivo não permitiu a notificação.')}
 }
}
function tick(){
 const cur=now(),changed=cur.today!==today||time!==cur.time,dayChange=today!==cur.today
 ;({today,time,sec,n}=cur)
 if(dayChange&&mode!=='Personalizado'){period=range(mode,today)}
 if(dayChange||changed&&tab==='home')draw()
 if($('#clock'))$('#clock').innerHTML=time+'<span>:'+sec+'</span>'
 if(!changed)return
 const r=info(today,db,today,n)
 for(const [at,text] of reminders(r,prefs))if(at===n&&read('alarm'+text,'')!==today+at){put('alarm'+text,today+at);notify(text)}
}


document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-act]');if(!b)return
 const [a,arg]=b.dataset.act.split(':')
 if(Object.hasOwn(nav,a))return changeTab(a)
 switch(a){
 case 'batch':importPrompt();break
 case 'new':edit(today,true);break
 case 'edit':edit(arg);break
 case 'half':edit(arg,false,true);break
 case 'punch':punch();break
 case 'clear':modal('Remover registro',`<p>Remover o registro de ${br(arg)}? As versões anteriores continuam no histórico.</p>`,()=>{if(save(arg,{kind:'Removido',deleted:true,t:[],note:''}))dlg.close()},'Remover');break
 case 'close':dlg.close();break
 case 'theme':prefs.dark=!prefs.dark;put('prefs',prefs);header();if(dlg.open)settings();break
 case 'settings':settings();break
 case 'integrations':
  modal('Integrações',`<div class="settings"><button type="button" data-act="scriptable">${I('device')}<span>Scriptable<small>Vincular iPhone, instalar widget e gerenciar acesso</small></span>${I('next',17)}</button></div>${btn('settings','Configurações','prev','text')}`)
  break
 case 'scriptable':scriptable({modal,btn,esc,toast,dlg});break
 case 'erase':eraseDialog();break
 case 'logout':if(!clearing)await logout();break
 case 'reminders':reminderSettings();break
 case 'prev':case 'next':case 'reset':
 if(mode==='Personalizado')mode=tab==='history'?'Mês':'Ciclo'
 period=range(mode,a==='prev'?add(period[0],-1):a==='next'?add(period[1],1):today);draw();break
 case 'view':view=arg;draw();break
 case 'carry':carry();break
 case 'connect':connect();break
 case 'legacy':await legacy();break
 case 'sync':if(!navigator.onLine)error('Conecte o aparelho à internet.');else sync();break
 case 'local':case 'remote':resolveConflict(arg,a==='local');break
 case 'backup':download('GoPonto-'+today+'.json',JSON.stringify({app:'GoPonto',log}),'application/json');break
 case 'restore':$('#file').click();break
 case 'notify':
 try{if(!globalThis.Notification||await Notification.requestPermission()!=='granted')throw Error();await notify('Notificações ativadas.');reminderSettings()}catch{error('Notificações indisponíveis ou bloqueadas. Confira as permissões do navegador ou use a agenda.')}break
 case 'ics':agenda();break
 case 'install':if(installEvent){await installEvent.prompt();installEvent=null}else modal('Instalar GoPonto',`<p>Abra o link do GoPonto no navegador do aparelho.</p><p><b>Android ou computador</b><br>No menu do Chrome ou Edge, procure “Instalar aplicativo” ou “Adicionar à tela inicial”.</p><p><b>iPhone</b><br>No Safari, toque em Compartilhar e em “Adicionar à Tela de Início”.</p><p id="offline">Verificando o acesso offline…</p>`)
 if($('#offline'))$('#offline').textContent=(await navigator.serviceWorker?.getRegistration())?.active?'Aplicativo disponível offline neste navegador.':'Acesso offline ainda não confirmado neste navegador.';break
 }
})
main.onchange=e=>{
 if(e.target.id==='mode'){
 mode=e.target.value;period=range(mode==='Personalizado'?'Mês':mode,today);draw()
 }else if(['from','to'].includes(e.target.id)){
 const dates=[$('#from').value,$('#to').value]
 if(!days(...dates).length){
 if(dates[0]&&dates[1]&&dates[0]>dates[1]){const d=e.target.value;period=[d,d]}
 else toast('Confira as datas. Use um período de até 10 anos.')
 draw();return
 }
 period=dates;draw()
 }
}
main.oninput=e=>{
 if(tab!=='calc')return
 if(Object.hasOwn(recoveryDraft,e.target.id))recoveryDraft[e.target.id]=e.target.value
 if(e.target.id==='simDate'&&e.target.value){
  const shift=schedule(e.target.value)
  if($('#sim1').value)$('#sim2').value=clock(minutes($('#sim1').value)+shift.lunch)
 }
 compute()
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e})
window.addEventListener('online',sync)
window.addEventListener('offline',updateSync)
window.addEventListener('storage',e=>{
 if(e.key==='gp:generation'&&generation!==read('generation',0)){location.reload();return}
 if(e.key==='gp:log'){log=read('log',[]);index();draw();if(log.some(pending))sync()}
 if(e.key==='gp:supabaseSync')updateSync()
 if(e.key==='gp:prefs'){prefs=read('prefs',prefs);header()}
})
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();if(Date.now()-read('supabaseSync',0)>60000)sync()}})
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>console.warn('Modo offline indisponível.'))
draw();sync();setInterval(tick,1000)
setInterval(()=>{if(!document.hidden)sync()},300000)


function importPrompt(text=''){
 modal('Importar em lote',`<p>Cole o bloco inteiro. A data pode ficar na linha de cima e os horários ou o tipo de dia na linha seguinte. O texto após a saída fica em Observação.</p>
 <label for="pasteRows">Registros de ponto</label>
 <textarea id="pasteRows" required spellcheck="false" placeholder="01/12/2026 - ter&#10;08:00   12:00   13:30   17:45   Débito Banco de Horas&#10;02/12/2026 - qua&#10;08:00   12:00   13:30   18:10   Crédito Banco de Horas 50%&#10;03/12/2026 - qui&#10;Feriado"></textarea>
 <div class="pasteHint">${I('info',17)}Você poderá revisar as datas antes de salvar.</div>`,()=>{
  const raw=$('#pasteRows').value
  if(raw.length>1000000)return error('Divida o conteúdo em lotes menores.')
  const rows=parseBatch(raw,db,now())
  if(!rows.length)return error('Cole ao menos uma linha com a data do registro.')
  if(rows.length>1000)return error('Importe até 1.000 registros por vez.')
  importPreview(raw,rows)
 },'Revisar registros')
 $('#pasteRows').value=text
 $('#pasteRows').focus()
}
function previewLine(r,i){
 const disabled=r.error||r.same
 const picked=!disabled&&!r.previous
 const d=r.key?br(r.key):'Linha '+r.line
 const row=`<input type="checkbox" aria-label="${r.previous?'Substituir':'Importar'} ${d}" data-line="${i}" ${disabled?'disabled':picked?'checked':''}>`
 if(r.error)return `<div class="batchLine invalid">${row}<div><b>${d}</b><small>${esc(r.raw.slice(0,100))}</small></div><span class="minus">Linha ${r.line} · ${esc(r.error)}</span></div>`
 const {t,kind,note}=r.record,res=r.result
 const warning=res.warnings.filter(w=>w.sev==='bad').map(w=>w.text).join(' ')
 const pair=t.length===2&&kind==='Trabalho'
 const partial=t.length>0&&t.length<4&&!pair
 const caption=r.same?'Já incluído':r.previous?'Substituir':pair?'Meio período':partial?'Pendente':t.length===4?hours(res.balance,true):kind
 const css=r.same?'':r.previous||partial||pair?'warn':res.balance<0?'bad':'ok'
 const classification=pair&&!disabled?`<div class="batchHalf"><label>Meio período · ${hours(res.worked)} trabalhadas
 <select data-pair="${i}" aria-label="Meio período em ${d}">
 <option value="">Decidir depois</option><option value="Descontar">Descontar · ${hours(res.worked-res.goal,true)}</option>
 <option value="Folga">Folga · ${hours(res.goal)} no dia</option></select></label></div>`:''
 return `<label class="batchLine ${r.same?'repeat':''}">${row}<div><b>${d}</b><span class="batchTimes">${t.join(' · ')}</span>
 ${note?`<small>${t.length===4?'<b>Observação</b> · ':''}${esc(note)}</small>`:''}
 ${partial?`<small class="attention">${res.total?hours(res.total)+' registradas. ':''}Batidas incompletas. Saldo pendente.</small>`:''}
 ${warning?`<small class="minus">${esc(warning)}</small>`:''}
 ${r.previous?`<small class="attention">Atual · ${desc(r.previous)}</small>`:''}
 </div><div class="batchValue">${t.length===4?`<b>${hours(res.total)}</b>`:''}${tag(caption,css)}</div></label>${classification}`
}
function importPreview(raw,rows){
 const count=fn=>rows.filter(fn).length
 const errors=count(r=>r.error),repeated=count(r=>r.same),existing=count(r=>r.previous&&!r.error)
 const pending=count(r=>r.result?.work&&r.record.t.length!==2&&!r.result.complete&&!r.error&&!r.same)
 const notes=[errors&&`${errors} com erro`,repeated&&`${repeated} ${repeated===1?'já incluído':'já incluídos'}`,existing&&`${existing} com registro anterior`,pending&&`${pending} com batidas incompletas`].filter(Boolean)
 modal('Revisar importação',`<div id="batchReview">
 <p>${rows.length} ${rows.length===1?'registro lido':'registros lidos'}${notes.length?' · '+notes.join(' · '):''}</p>
 <div class="batchTotals" aria-live="polite"></div>
 <div class="batchLegend">Meta de 8h48 até 30/11/2026 e de 8h24 desde 01/12/2026. Para duas batidas, escolha Descontar ou Folga. Sem escolha, o saldo fica pendente. DSR e Compensado entram como folga.</div>
 ${existing?'<p class="attention">Marque “Substituir” apenas nas datas que deseja atualizar. A versão anterior fica no histórico.</p>':''}
 <div class="row batchTools"><label class="check"><input type="checkbox" id="allNew">Selecionar novos</label>${btn('revisePaste','Editar texto','','text')}</div>
 <div class="batchRows">${rows.map(previewLine).join('')}</div></div>`,()=>{
  const chosen=selected()
  if(!chosen.length)return error('Selecione pelo menos uma data.')
  let events
  try{events=batchEvents(chosen,db)}catch(e){return error(e.message)}
  if(!commit([...log,...events]))return
  dlg.close()
  const keys=chosen.map(r=>r.key).sort()
  if(keys.length&&days(keys[0],keys.at(-1)).length){
   tab='history';mode='Personalizado';period=[keys[0],keys.at(-1)];view='Lista'
  }
  draw()
  window.scrollTo(0,0)
  toast(`${events.length} ${events.length===1?'registro importado':'registros importados'} no dispositivo.`)
  sync()
 },'Importar')
 const checks=[...dlg.querySelectorAll('[data-line]:not(:disabled)')]
 const newChecks=checks.filter(c=>!rows[c.dataset.line].previous)
 const selected=()=>checks.filter(c=>c.checked).map(c=>rows[c.dataset.line])
 const all=$('#allNew'),submit=$('dialog .actions .primary')
 function update(){
  for(const el of dlg.querySelectorAll('[data-pair]')){
   const line=rows[el.dataset.pair]
   el.disabled=!dlg.querySelector('[data-line="'+el.dataset.pair+'"]').checked
   if(el.value)line.record.half=el.value
   else delete line.record.half
   line.result=info(line.key,{[line.key]:line.record},today)
  }
  const current=selected(),replacing=current.filter(r=>r.previous).length
  const total=current.reduce((s,r)=>s+(r.result.complete?r.result.total:0),0)
  const balance=current.reduce((s,r)=>s+(r.result.balance??0),0)
  const n=newChecks.filter(c=>c.checked).length
  all.checked=n>0&&n===newChecks.length;all.disabled=!newChecks.length
  all.indeterminate=n>0&&n<newChecks.length
  $('.batchTotals').innerHTML=`<span>Selecionados<b>${current.length}</b></span><span>Horas computadas<b>${hours(total)}</b></span><span>Saldo do lote${val(balance)}</span>`
  submit.textContent=replacing?`Importar ${current.length} (substituir ${replacing})`:`Importar (${current.length})`
  submit.disabled=!current.length
 }
 $('#batchReview').onchange=e=>{
  if(e.target===all)for(const check of newChecks)check.checked=all.checked
  update()
 }
 $('[data-act="revisePaste"]').onclick=()=>importPrompt(raw)
 update()
}
