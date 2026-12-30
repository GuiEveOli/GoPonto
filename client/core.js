
export const MAX=600
const MIN_BREAK=60,MAX_BREAK=120,CONTINUOUS=360,NOTICE=10
export const punchActions=['entry','lunch_start','lunch_end','exit']
const punchLabels=['Registrar entrada','Iniciar almoço','Retornar do almoço','Encerrar jornada']
const prior=Object.freeze({target:528,lunch:70})
const current=Object.freeze({target:504,lunch:90})
// Datas ISO locais. A escala vem da data trabalhada, nunca da data de importação.
export const schedule=d=>d && d<'2026-12-01'?prior:current
export const labels=['Entrada','Saída para almoço','Retorno','Saída'], kinds=['Trabalho','Feriado','Férias','Folga','Abono','Falta','Compensação','Extra']
export const pad=n=>String(n).padStart(2,'0')
export const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5))
export const clock=n=>n==null?'--:--':pad(Math.floor((n+1440)%1440/60))+':'+pad((n+1440)%60)+(n>=1440?' (+1)':'')
export const hours=(n,sign=false)=>(n<0?'−':n>0&&sign?'+':'')+Math.floor(Math.abs(n)/60)+'h'+pad(Math.abs(n)%60)
export const iso=d=>d.toISOString().slice(0,10), date=d=>new Date(d+'T12:00:00Z'), add=(d,n)=>iso(new Date(+date(d)+n*86400000)),day=d=>date(d).getUTCDay()
export const weekday=d=>day(d)>0&&day(d)<6
export const br=d=>d.split('-').reverse().join('/')
export const long=(d,opts)=>date(d).toLocaleDateString('pt-BR',{timeZone:'UTC',...opts})
export const cap=s=>s[0].toUpperCase()+s.slice(1)
export function now(instant=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(instant).map(p=>[p.type,p.value]))
 const {year,month,day,hour,minute,second}=parts
 return {today:[year,month,day].join('-'),time:hour+':'+minute,sec:second,n:+hour*60+(+minute)}
}
export function range(mode,d){
 const [y,m,a]=d.split('-').map(Number)
 const dt=(month,dom)=>iso(new Date(Date.UTC(y,month-1,dom,12)))
 if(mode==='Dia')return [d,d]
 if(mode==='Semana'){const s=add(d,-((day(d)+6)%7));return [s,add(s,6)]}
 if(mode==='Mês')return [dt(m,1),dt(m+1,0)]
 const start=11+Math.floor((m-11-(a<26?1:0))/3)*3
 return [dt(start,26),dt(start+3,25)]
}
export function days(s,e){
 if(!s||!e||s>e||date(e)-date(s)>3660*86400000)return []
 const all=[]
 for(let d=s;d<=e;d=add(d,1))all.push(d)
 return all
}
export function validate(t){
 if(t.length>4||t.some((v,i)=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)||i>0&&v<=t[i-1]))return 'Preencha em ordem, sem lacunas ou horários repetidos.'
 return ''
}
export function daily(t=[],n=null,{target,lunch}=current){
 const [a,b,c,d]=t.map(minutes), len=t.length
 const first=a==null?0:Math.max(0,(b??n??a)-a)
 const second=c==null?0:Math.max(0,(d??n??c)-c)
 const total=first+second
 const pause=b==null?null:Math.max(0,(c??n??b)-b)
 const planned=c!=null?c-b:Math.max(lunch,pause||0)
 const exit=len? a+target+(b!=null&&first>=target?0:planned):null
 const end=len?Math.min(a+MAX+planned,(c??(b!=null?b+planned:a))+CONTINUOUS):null
 const warnings=[]
 function warn(sev,text,short){warnings.push({sev,text,short})}
 // Limites em andamento têm prioridade sobre avisos de um intervalo anterior.
 const active=len===1?first:len===3?second:null
 if(total>MAX)warn('bad','Jornada acima de 10h. Excesso de '+hours(total-MAX)+'.','10h excedidas')
 else if(total===MAX)warn('warn','Limite de 10h atingido. Você completou '+hours(MAX-target)+' extra na jornada padrão.','Limite de 10h')
 else if(total>=MAX-NOTICE&&len<4)warn('warn','Faltam '+(MAX-total)+' min para o limite diário.',(MAX-total)+' min até 10h')
 if(Math.max(first,second)>CONTINUOUS)warn('bad','Você ultrapassou 6h seguidas de trabalho.','Mais de 6h seguidas')
 if(active===CONTINUOUS)warn('warn','Você completou 6h seguidas. Registre a pausa ou a saída.','6h seguidas')
 else if(active>=CONTINUOUS-NOTICE&&active<CONTINUOUS)warn('warn','Faltam '+(CONTINUOUS-active)+' min para o limite de 6h seguidas.',(CONTINUOUS-active)+' min até 6h')
 if(pause!=null){
  if(c!=null&&pause<MIN_BREAK)warn('bad','Intervalo menor que 1h.','Pausa menor que 1h')
  if(pause>MAX_BREAK)warn('bad','Intervalo maior que 2h.','Pausa maior que 2h')
  else if(c==null&&pause>=MAX_BREAK-NOTICE)warn('warn','Retorne até '+clock(b+MAX_BREAK)+' para não ultrapassar 2h de intervalo.','Volte até '+clock(b+MAX_BREAK))
  else if(c==null&&pause>=lunch)warn('ok','Você completou '+hours(lunch)+' de almoço.','Almoço completo')
 }
 if(len===3&&exit>end&&second<CONTINUOUS-NOTICE)
  warn('warn','A meta de '+hours(target)+' fica depois da saída limite de '+clock(end)+'.','Limite '+clock(end))
 if(total>=target&&total<MAX-NOTICE&&len<4)
  warn('ok','Meta de '+hours(target)+' cumprida. Saldo parcial de '+hours(total-target,true)+'.','Meta atingida')
 return {total,pause,exit,end,warnings,first,second,lunch,goal:target}
}
export const plain=r=>r&&!r.deleted?r:null
export const halfOptions=['Descontar','Folga']
export function info(d,db,today,n=null){
 const r=plain(db[d]),t=r?.t||[],kind=r?.kind||(weekday(d)?'Trabalho':'Descanso')
 const shift=schedule(d)
 const work=['Extra','Trabalho'].includes(kind),target=['Trabalho','Falta','Compensação'].includes(kind)?shift.target:0
 const pair=t.length===2&&kind==='Trabalho'
 const half=pair&&halfOptions.includes(r?.half)?r.half:null
 // Duas batidas de hoje também podem ser o início normal do almoço.
 const partial=pair&&(d<today||!!half)
 const calc=daily(t,d===today&&!half?n:null,shift)
 if(partial){
  calc.pause=null
  calc.exit=null
  calc.end=null
 }
 const complete=t.length===4||!!half, settled=d<=today&&(complete||!work)
 const pending=work&&!complete&&(d<today||t.length>0)
 const status=partial?'Meio período':!work?kind:complete?'Concluído':d===today&&t.length?'Em andamento':pending?'Pendente':d>today?'Previsto':'Não iniciado'
 const worked=calc.total
 const total=half==='Folga'?target:worked
 return {...calc,total,worked,half,partial,kind,target,work,complete,pending,settled,status,t,r,d,balance:settled?total-target:null}
}
// O PWA e a API aplicam as mesmas restrições. Os avisos de jornada são informativos.
export function punchPlan(r,time){
 const count=r.t.length
 const blocked=!r.work&&!!r.r
 const closed=r.complete||blocked
 const kind=r.r?.kind||(weekday(r.d)?'Trabalho':'Extra')
 const reason=r.complete?'complete':blocked?'non_working_day':validate([...r.t,time])?'time_order':null
 const onBreak=!closed&&count===2
 const start=onBreak?minutes(r.t[1]):null
 const returnWindow=onBreak?{
  earliest:clock(start+MIN_BREAK),suggested:clock(start+r.lunch),latest:clock(start+MAX_BREAK)
 }:null
 const regular=kind==='Trabalho'
 const maxExtraMinutes=blocked?0:MAX-(regular?r.goal:0)
 const extraMinutes=blocked?0:Math.max(0,r.worked-(regular?r.goal:0))
 // Depois do almoço, o segundo turno pode encerrar antes do teto diário.
 const minute=minutes(time)
 const availableExtraMinutes=!closed&&count===3?
  Math.max(0,r.end-Math.max(minute,minutes(r.t[2]),regular?r.exit:0)):null
 const pauseBy=!closed&&count===1?clock(r.end):null
 const exitBy=!closed&&count>=2?clock(r.end):null
 const expectedExit=!closed&&count?clock(r.exit):null
 const alert=r.warnings.find(w=>w.sev!=='ok')||null
 let hint=null
 if(r.half)hint='Meio período · '+r.half
 else if(!blocked&&!r.complete){
  if(onBreak)hint=r.pause<MIN_BREAK?'A partir de '+returnWindow.earliest:
   r.pause<r.lunch?'Pausa '+hours(r.pause):'Volte até '+returnWindow.latest
  else if(pauseBy)hint='Pausa até '+pauseBy
  else if(exitBy)hint='Saída até '+exitBy
  else if(kind==='Extra')hint='Dia extra'
 }
 // Antecipe a próxima consulta no início de um aviso, mesmo com o intervalo padrão de 15 min.
 const changes=onBreak?[start+MIN_BREAK,start+r.lunch,start+MAX_BREAK-NOTICE,start+MAX_BREAK,start+MAX_BREAK+1]:
  !closed&&count?[r.end-NOTICE,r.end,r.end+1,r.exit]:[]
 const nextCheckMinutes=Math.min(closed?60:reason==='time_order'?1:15,1440-minute,
  ...changes.filter(v=>v>minute).map(v=>v-minute))
 return {
  kind,status:blocked?'blocked':r.complete?'completed':['not_started','working','break','working'][count],
  nextAction:closed?null:punchActions[count],buttonLabel:closed?null:punchLabels[count],
  reason,canPunch:!reason,punches:r.t,half:r.half,workedMinutes:r.worked,creditedMinutes:r.total,
  targetMinutes:blocked?0:r.goal,remainingMinutes:closed?0:Math.max(0,r.goal-r.worked),
  dayBalanceMinutes:r.balance,pauseMinutes:r.pause,plannedLunchMinutes:r.lunch,
  returnWindow,pauseBy,exitBy,expectedExit,extraMinutes,maxExtraMinutes,availableExtraMinutes,
  hint:alert?.short||hint,nextCheckMinutes,warnings:r.warnings
 }
}
export function summary(period,db,today){
 const dates=days(...period),rows=dates.map(d=>info(d,db,today))
 const s={rows,worked:0,due:0,remaining:0,remainingMinutes:0,pending:0,expected:0,total:0,actual:0,plus:0,minus:0,carry:0}
 for(const r of rows){
  if(r.complete){s.worked++;s.total+=r.total;s.actual+=r.worked}
  if(r.target){s.due++;s.expected+=r.target;if(r.d>=today&&!r.settled){s.remaining++;s.remainingMinutes+=r.target}}
  if(r.pending)s.pending++
  if(r.balance>0)s.plus+=r.balance
  if(r.balance<0)s.minus+=r.balance
  if(range('Ciclo',r.d)[0]===r.d)s.carry+=plain(db['saldo-'+r.d])?.value||0
 }
 s.balance=s.plus+s.minus+s.carry
 return s
}
export function reminders(r,prefs){
 if(!prefs.enabled||!r.work||r.complete)return []
 const v=prefs.times.map(minutes),i=r.t.length
 if(prefs.adapt&&i===2)v[2]=minutes(r.t[1])+r.lunch
 if(prefs.adapt&&i===3)v[3]=Math.min(r.end,r.exit)
 const items=[[v[i],labels[i]]]
 if(i===1||i===3)items.push([r.end-NOTICE,'Faltam 10 minutos para o limite de trabalho.'],[r.end,'Limite de trabalho atingido.'])
 if(i===2)items.push([minutes(r.t[1])+MAX_BREAK-NOTICE,'Faltam 10 minutos para completar 2h de intervalo.'])
 return items
}


// As versões anteriores do Apps Script não possuem uma coluna para a decisão.
// O prefixo preserva a escolha na observação até o usuário atualizar o script.
export function toSheet(v,version){
 if(!v.half||version>=3)return v
 const note='[GoPonto: '+v.half+'] '+v.note
 if(note.length>300)throw Object.assign(new Error('Atualize o script da planilha para sincronizar observações longas de meio período.'),{code:'UPDATE_SCRIPT'})
 return {...v,note}
}
export function fromSheet(v){
 if(v?.kind!=='Trabalho'||v.t?.length!==2||typeof v.note!=='string')return v
 const m=v.note.match(/^\[GoPonto: (Descontar|Folga)\]\s?/)
 return m?{...v,half:m[1],note:v.note.slice(m[0].length)}:v
}

// Previsão independente dos registros: faltas primeiro, extras nos dias seguintes.
export function recovery({balance,start,cycleEnd,full=0,partial=0,partialWork=252,extra=30,db={},skipHolidays=true}){
 const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(+date(start))||
  !integer(full,0,366)||!integer(partial,0,366)||!integer(partialWork,0,schedule(start).target-1)||
  !integer(extra,0,MAX-schedule(start).target)||!Number.isInteger(balance))return null
 let after=balance,cycleBalance=balance,missing=0,extraDays=0,extraNeeded=0,zeroDate=null,lastAbsence=null
 let planned=0,eligible=0,cycleExtra=0,firstExtra=null,recovered=0
 const absences=full+partial
 for(let i=0;i<=3660;i++){
  const d=add(start,i)
  if(d>cycleEnd&&planned===absences&&(after>=0||!extra||zeroDate))break
  const r=plain(db[d])
  if(!weekday(d)||['Feriado','Folga','Férias','Abono','Falta','Compensação'].includes(r?.kind)||
    (skipHolidays&&['12-25','01-01'].includes(d.slice(5))))continue
  const target=schedule(d).target
  if(planned<absences){
   const lost=planned<full?target:target-partialWork
   after-=lost;missing+=lost;planned++;lastAbsence=d
   if(d<=cycleEnd)cycleBalance-=lost
   if(planned===absences)extraNeeded=Math.max(0,-after)
   continue
  }
  if(extra){
   const gain=Math.min(extra,MAX-target)
   firstExtra ||= d
   if(d<=cycleEnd){cycleBalance+=gain;cycleExtra+=gain;eligible++}
   if(after<0&&!zeroDate){
    extraDays++
    if(extraDays===1)extraNeeded=-after
    // Comparar o crédito acumulado sem alterar o saldo após as faltas.
    recovered+=gain
    if(recovered>=-after)zeroDate=d
   }
  }
 }
 if(planned!==absences)return null
 return {after,missing,extraDays,extraNeeded,zeroDate,lastAbsence,cycleBalance,cycleExtra,eligible,firstExtra,
  outsideCycle:!!zeroDate&&zeroDate>cycleEnd}
}
