import assert from 'node:assert/strict'
import {daily,range,summary,info,reminders,validate,now,clock,recovery,add,br,hours,schedule,MAX,minutes} from './client/core.js'
import fs from 'node:fs'
import vm from 'node:vm'
import {randomUUID} from 'node:crypto'
const d='2026-12-21',period=['2026-11-26','2027-02-25']
for(const day of [...period,d,'2027-01-01'])assert.deepEqual(range('Ciclo',day),period)
assert.deepEqual(range('Ciclo','2027-02-26'),['2027-02-26','2027-05-25'])
assert.deepEqual(range('Ciclo','2026-11-25'),['2026-08-26','2026-11-25'])
const t=['08:00','12:00','13:30','17:54']
for(let i=0;i<=4;i++){
 const partial=t.slice(0,i)
 const q=daily(partial,[480,720,810,1074,1074][i])
 assert.equal(q.total,[0,240,240,504,504][i])
 if(i)assert.equal(clock(q.exit),'17:54')
 assert.equal(validate(partial),'')
}
assert.ok(validate(['08:00','08:00']))
assert.ok(validate(['08:00','','12:00']))
assert.equal(clock(daily(t).end),'19:30')
assert.equal(clock(daily(['08:00','11:00','12:30']).end),'18:30')
for(const [ret,err] of [['12:59',true],['13:00',false],['14:00',false],['14:01',true]])assert.equal(daily(['08:00','12:00',ret,'17:30']).warnings.some(w=>w.sev==='bad'),err)
for(const [minute,level] of [[829,null],[830,'warn'],[840,'warn'],[841,'bad']])assert.equal(daily(['08:00'],minute).warnings[0]?.sev||null,level)
for(const [minute,level] of [[1074,'ok'],[1160,'warn'],[1170,'warn'],[1171,'bad']])assert.equal(daily(t.slice(0,3),minute).warnings[0].sev,level)
const db={'2026-12-18':{kind:'Trabalho',t:[...t.slice(0,3),'18:30']},'2026-12-17':{kind:'Trabalho',t:['08:00']},'2026-12-16':{kind:'Férias',t:[]}}
let s=summary(period,db,d)
assert.equal(s.balance,36);assert.equal(s.due,65)
db['2026-12-18'].t[3]='17:30';assert.equal(summary(period,db,d).balance,-24)
db['2026-12-17']={kind:'Falta',t:[]};assert.equal(summary(period,db,d).balance,-528)
assert.equal(summary(range('Ciclo','2027-02-26'),db,d).balance,0)
for(let i=0;i<5;i++){
 const r=info(d,{[d]:{kind:'Trabalho',t:t.slice(0,i)}},d)
 const list=reminders(r,{times:t,adapt:true,enabled:true})
 if(i===4)assert.equal(list.length,0);else assert.equal(clock(list[0][0]),t[i])
}
console.log('Ciclos, 4 marcações, horários, alertas, saldos e lembretes OK')
const data=[['Data','Tipo','Entrada','Almoço','Retorno','Saída','Trabalhado','Saldo (min)','Observação','Atualizado','Versão','Anterior']]
const sh={getRange(i,j){return {getFormula:()=>'',setValue:v=>{data[i-1][j-1]=v},getDisplayValues:()=>i===1?[data[0]]:data.slice(1),setNumberFormat(){return this},setValues(rows){data.push(...rows)}}},getLastRow:()=>data.length,getMaxRows:()=>1000}
const sandbox={ContentService:{createTextOutput:x=>({setMimeType:()=>JSON.parse(x)}),MimeType:{JSON:1}},LockService:{getScriptLock:()=>({waitLock(){},hasLock:()=>false})},SpreadsheetApp:{openById:()=>({getSheetByName:()=>sh}),flush(){}}}
const token='0'.repeat(64)
vm.runInNewContext(fs.readFileSync('database/google-legacy.txt','utf8').replace('INSIRA_CHAVE',token),sandbox)
const post=(events,secret=token)=>sandbox.doPost({postData:{contents:JSON.stringify({token:secret,events})}})
let evt={key:d,id:randomUUID(),kind:'Trabalho',t,note:'',at:new Date().toISOString(),prev:''}
assert.ok(post([evt],'incorrect').error);assert.equal(data.length,1)
assert.equal(post([evt]).all.length,1)
assert.equal(post([evt]).all.length,1)
assert.equal(post([{...evt,id:randomUUID()}]).all.length,1)
assert.equal(post([{...evt,id:randomUUID(),prev:evt.id,t:[...t.slice(0,3),'18:30']}]).all.length,2)
assert.equal(data[2][7],'36')
assert.equal(post([]).all[1].t[3],'18:30')
console.log('Simulação local do Apps Script OK (chave, leitura, reenvio, conflito e edição)')


const old='2026-11-30',newDate='2026-12-01'
const both={[old]:{kind:'Trabalho',t},[newDate]:{kind:'Trabalho',t}}
const before=JSON.stringify(both)
assert.equal(info(old,both,d).balance,-24)
assert.equal(info(newDate,both,d).balance,0)
assert.equal(summary([old,newDate],both,d).balance,-24)
assert.equal(summary([old,newDate],both,d).expected,1032)
assert.equal(summary([old,newDate],{},old).remainingMinutes,1032)
assert.equal(summary(period,{},d).expected,66*504+3*24)
assert.equal(JSON.stringify(both),before)
for(const [date,target,lunch] of [['2025-11-03',528,70],[old,528,70],[newDate,504,90],['2027-11-30',504,90]]){
 const atBreak=info(date,{[date]:{kind:'Trabalho',t:['08:00','12:00']}},date,720)
 assert.equal(atBreak.exit,480+target+lunch)
 assert.equal(atBreak.lunch,lunch)
 assert.equal(reminders(atBreak,{enabled:true,adapt:true,times:t})[0][0],720+lunch)
 const unplanned=info(date,{[date]:{kind:'Trabalho',t:['08:00','12:00','13:22']}},date,805)
 assert.equal(unplanned.exit,480+target+82)
 for(const k of ['Falta','Compensação','Folga','Férias','Feriado','Abono']){
  assert.equal(info(date,{[date]:{kind:k,t:[]}},d<date?date:d).balance,['Falta','Compensação'].includes(k)?-target:0)
 }
}
assert.equal(info(old,{[old]:{kind:'Extra',t}},d).balance,504)
const oldTimes=['08:00','12:00','13:10','17:58']
assert.equal(daily(oldTimes).total,528)
assert.equal(info(old,{[old]:{kind:'Trabalho',t:oldTimes}},d).balance,0)
assert.equal(clock(info(old,{[old]:{kind:'Trabalho',t:oldTimes.slice(0,2)}},old,720).exit),'17:58')
const nov={...evt,key:old,id:randomUUID()}
const dec={...evt,key:newDate,id:randomUUID()}
const absent={...evt,key:'2026-11-26',id:randomUUID(),kind:'Falta',t:[]}
assert.equal(post([nov,dec,absent]).escala,3)
assert.deepEqual(data.slice(-3).map(row=>row[7]),['-24','0','-528'])
const intact=JSON.stringify(data)
data.at(-3)[7]='-34'
data.at(-1)[7]='-538'
post([])
assert.equal(JSON.stringify(data),intact)
data.at(-3)[7]='0'
data.at(-1)[7]='-504'
assert.equal(post([]).escala,3)
assert.equal(JSON.stringify(data),intact)
post([])
assert.equal(JSON.stringify(data),intact)
console.log('Mudança de escala e atualização retroativa do saldo no simulador da planilha OK')

import {fromSheet,toSheet} from './client/core.js'
const morning={...evt,key:'2026-12-04',id:randomUUID(),t:['08:05','13:55'],note:'Folgas'}
const discounted={...morning,half:'Descontar'}
const excused={...morning,half:'Folga',prev:morning.id,id:randomUUID()}
const daytime=(v,day=d)=>info(v.key,{[v.key]:v},day,1100)
assert.equal(daytime(morning).status,'Meio período')
assert.equal(daytime(morning).balance,null)
assert.equal(daytime(morning,morning.key).status,'Em andamento')
for(const [v,total,balance] of [[discounted,350,-154],[excused,504,0]]){
 const r=daytime(v,v.key)
 assert.deepEqual([r.status,r.worked,r.total,r.balance,r.complete,r.pending],['Meio período',350,total,balance,true,false])
 assert.deepEqual(r.warnings,[])
 assert.deepEqual(reminders(r,{enabled:true,times:t,adapt:true}),[])
 const sums=summary([v.key,v.key],{[v.key]:v},d)
 assert.deepEqual([sums.total,sums.actual,sums.balance,sums.pending],[total,350,balance,0])
 assert.deepEqual(fromSheet(toSheet(v,2)),v)
 assert.deepEqual(toSheet(v,3),v)
 assert.equal(post([v]).all.at(-1).half,v.half)
 assert.equal(data.at(-1)[5],'13:55')
 assert.equal(data.at(-1)[7],String(balance))
 assert.equal(data.at(-1)[6],balance?'5h50':'8h24')
 const restored=post([]).all.at(-1)
 assert.deepEqual([restored.kind,restored.half,...restored.t],['Trabalho',v.half,...v.t])
}
const afternoon={...discounted,key:'2026-12-03',t:['13:30','17:30']}
assert.equal(daytime(afternoon).balance,-264)
assert.equal(daytime({...afternoon,key:old}).balance,-288)
assert.equal(daytime({...afternoon,key:old,half:'Folga'}).total,528)
assert.equal(daytime({...discounted,t}).balance,0)
data.push([afternoon.key,'Trabalho',...afternoon.t,'','','','',toSheet(afternoon,2).note,evt.at,randomUUID(),''])
assert.equal(post([]).all.at(-1).half,'Descontar')
assert.deepEqual(data.at(-1).slice(6,8),['4h00','-264'])
assert.equal(post([]).all.at(-1).note,afternoon.note)
console.log('Meio período, duas escalas, lembretes e compatibilidade com planilhas OK')

// Saldo positivo, faltas, meios períodos, dias úteis e recuperação cruzando ciclos.
const simulation={balance:91,start:'2026-12-24',cycleEnd:'2027-02-25',full:1,partial:1,partialWork:360,extra:30}
const forecast=recovery(simulation)
assert.equal(forecast.missing,648)
assert.equal(forecast.after,-557)
assert.equal(forecast.extraDays,19)
assert.equal(forecast.zeroDate,'2027-01-25')
assert.equal(forecast.firstExtra,'2026-12-29')
assert.equal(forecast.cycleBalance, forecast.after+forecast.cycleExtra)
assert.equal(recovery({...simulation,extra:0}).zeroDate,null)
assert.equal(recovery({...simulation,extra:97}),null)
assert.equal(recovery({...simulation,full:0,partial:0}).after,91)
assert.equal(recovery({...simulation,cycleEnd:'2027-01-15'}).outsideCycle,true)
assert.equal(recovery({...simulation,db:{'2027-01-04':{kind:'Feriado'}}}).zeroDate,'2027-01-26')
assert.equal(recovery({...simulation,balance:0,full:0,partial:1,partialWork:252}).missing,252)
assert.equal(recovery({...simulation,full:0,partial:0,extra:0}).cycleBalance,91)
assert.equal(recovery({...simulation,partialWork:504}),null)
console.log('Simulação de recuperação, faltas, feriados, limites e projeção do ciclo OK')

// Renderização da lista completa e atualização da previsão pelo controle deslizante.
const appSource=fs.readFileSync(new URL('./client/app.js',import.meta.url),'utf8')
const historyContext={summary,period:['2026-11-26','2027-02-25'],db:{},today:'2026-12-23',view:'Lista',intro:()=>'',newBtn:()=>'',filters:()=>'',btn:()=>'',row:r=>'<i data-date="'+r.d+'"></i>',val:()=>''}
const historyHtml=vm.runInNewContext(appSource.slice(appSource.indexOf('function historyPage(){'),appSource.indexOf('function calendar(rows){'))+'\nhistoryPage()',historyContext)
assert.equal((historyHtml.match(/data-date=/g)||[]).length,92)
assert.match(historyHtml,/data-date="2027-02-25"/)
assert.match(historyHtml,/data-date="2026-11-26"/)
assert.doesNotMatch(historyHtml,/class="row pages"/)
const sliderNodes=Object.fromEntries(Object.entries({recFull:'1',recPartial:'1',recWork:'06:00',recExtra:'30',recStart:'2026-12-24',recResult:'',recExtraValue:'',recExtraScale:''}).map(([k,v])=>['#'+k,{value:v,validity:{valid:true},innerHTML:'',setAttribute(){}}]))
const sliderDraft={recFull:'1',recPartial:'1',recWork:'06:00',recExtra:'30',recStart:'2026-12-24'}
const sliderContext={range,summary,add,br,hours,minutes,schedule,MAX,recovery,today:'2026-12-23',db:{'saldo-2026-11-26':{value:91}},recoveryDraft:sliderDraft,$:id=>sliderNodes[id],val:n=>hours(n,true),field:()=>'',title:()=>'',esc:String}
vm.createContext(sliderContext)
vm.runInContext(appSource.slice(appSource.indexOf('const number=id=>'),appSource.indexOf('function compute(){')),sliderContext)
const sliderHtml=vm.runInContext('recoveryCard({balance:91})',sliderContext)
assert.match(sliderHtml,/id="recExtra" type="range" min="0" max="96" step="1"/)
vm.runInContext('computeRecovery()',sliderContext)
assert.equal(sliderNodes['#recExtraValue'].textContent,'30 min')
assert.match(sliderNodes['#recResult'].innerHTML,/25\/01\/2027/)
sliderNodes['#recExtra'].value='96'
vm.runInContext('computeRecovery()',sliderContext)
assert.equal(sliderNodes['#recExtraValue'].textContent,'1h36 (96 min)')
assert.match(sliderNodes['#recResult'].innerHTML,/6 dias úteis/)
sliderNodes['#recExtra'].value='0'
vm.runInContext('computeRecovery()',sliderContext)
assert.match(sliderNodes['#recResult'].innerHTML,/Sem previsão/)
assert.equal(sliderDraft.recExtra,'0')
console.log('Histórico completo e controle deslizante da recuperação OK')
