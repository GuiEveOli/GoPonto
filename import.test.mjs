import assert from 'node:assert/strict'
import {parseBatch,batchEvents} from './client/import.js'
import {summary} from './client/core.js'

const now={today:'2026-12-22',time:'10:00'}
const parse=(text,db={})=>parseBatch(text,db,now)
const lines=[
 ['01/12/2026 - ter','08:00','12:00','13:30','18:04','Crédito Banco de Horas 50%'],
 ['02/12/2026 - qua','08:00','12:00','13:30','17:53','Débito Banco de Horas'],
 ['03/12/2026 - qui','08:00','13:50','','','Folgas'],
 ['04/12/2026 - sex','Feriado','','','',''],
 ['05/12/2026 - sáb','Compensado','','','',''],
 ['06/12/2026 - dom','Dsr','','','','']
]
const md=lines.map(c=>'| '+c.join(' | ')+' |  | | |').join('\n').replace('\n','\n|:---|---|---|---|---|---|\n')
const rows=parse(md)
assert.equal(rows.length,6)
for(const sep of ['\t',';','    ']){
 const text=lines.map(c=>c.join(sep)).join('\r\n')
 assert.deepEqual(parse(text).map(r=>r.record),rows.map(r=>r.record))
}
assert.deepEqual(rows.map(r=>r.result.balance),[10,-1,null,0,0,0])
assert.equal(rows[2].result.total,350)
assert.deepEqual(rows.map(r=>r.record.kind),['Trabalho','Trabalho','Trabalho','Feriado','Folga','Folga'])
const events=batchEvents(rows,{})
const db=Object.fromEntries(events.map(o=>[o.key,o]))
assert.equal(summary(['2026-12-01','2026-12-06'],db,now.today).balance,9)
assert.ok(parse(md,db).every(r=>r.same))
const changed=parse('01/12/2026 8:00 12:00 13:30 18:30',db)
assert.equal(changed[0].previous.id,events[0].id)
assert.equal(batchEvents(changed,db)[0].prev,events[0].id)
assert.throws(()=>batchEvents(changed,{}))
assert.ok(parse('01/12/2026 DSR\n01/12/2026 Feriado').every(r=>r.error))
assert.ok(parse('01/12/2026 DSR\n01/12/2026 DSR')[1].same)
for(const line of ['31/11/2026 08:00','22/12/2026 11:00','23/12/2026 09:00','01/12/2026 25:00','01/12/2026 09:00 08:00','01/12/2026\t08:00\t\t12:00','01/12/2026 08:00 10:00 11:00 12:00 13:00','01/12/2026 Ausente','linha desconhecida']){
 assert.ok(parse(line)[0].error,line)
}
console.log('Importação, formatos, validação, saldo, reimportação e conflitos OK')

// A primeira linha da tabela pode ser um dia de trabalho, não um cabeçalho.
const pasted=[
 '| 02/12/2026 - qua | 08:00 | 11:50 | 13:15 | 17:40 | Débito Banco de Horas |   |   |   |   |   |',
 '| ---------------- | ----- | ----- | ----- | ----- | --------------------- | - | - | - | - | - |',
 '| 03/12/2026 - qui | 07:50 | 12:00 | 13:40 | 17:55 | Crédito Banco de Horas 50% |   |   |   |   |   |'
].join('\n')
const reference=parse(pasted)
assert.equal(reference.length,2)
assert.deepEqual(reference.map(v=>v.record.note),['Débito Banco de Horas','Crédito Banco de Horas 50%'])
assert.deepEqual(reference.map(v=>v.result.total),[495,505])
for(const separator of [' | ',' ','',' – ','\t']){
 const input=pasted.replace(/ \| (?=Débito|Crédito)/g,separator)
 assert.deepEqual(parse(input).map(v=>v.record),reference.map(v=>v.record))
}
for(const delimiter of ['\t',' ',';']){
 const row=parse(['03/12/2026 - qui','7:50','12:00','13:40','17:55Crédito Banco de Horas 50%'].join(delimiter))[0]
 assert.deepEqual(row.record,reference[1].record)
}
assert.equal(parse('03/12/2026 08:00 12:00 13:30 17:40 Débito: 00:14')[0].record.note,'Débito: 00:14')
assert.ok(parse('03/12/2026 | 08:00 | 12:00 | 13:30 | 17:40 | 18:30 | Débito')[0].error)
console.log('Observação após a saída OK')

// O sistema também coloca a data e as marcações em linhas distintas.
for(const sep of ['\n','\r\n','\r','\n\n','\u2028']){
 const twoLines=lines.map(([d,...cells])=>d+sep+cells.join('\t')+'\t\t\t').join(sep)
 const result=parse(twoLines)
 assert.deepEqual(result.map(r=>r.record),rows.map(r=>r.record))
 assert.ok(parse(twoLines,db).every(r=>r.same))
 assert.equal(result[2].result.balance,null)
}
const mixed=parse('01/12/2026 - ter\n02/12/2026 - qua\n08:00 12:00 13:30 17:54\n03/12/2026 Feriado\n04/12/2026 - sex')
assert.equal(mixed.length,4)
assert.ok(mixed[0].error&&mixed[3].error)
assert.equal(mixed[1].result.balance,0)
assert.equal(mixed[2].record.kind,'Feriado')
assert.equal(mixed[3].line,5)
assert.ok(parse('02/12/2026 - qua\n08:00\t\t13:30\t17:54')[0].error)
assert.ok(parse('01/12/2026 - ter\nDSR\n01/12/2026 Feriado').every(r=>r.error))
console.log('Datas separadas das marcações, dias sem batidas e lotes mistos OK')

const mixedSchedules=parse('30/11/2026 - seg\n08:00\t12:00\t13:10\t17:58\n01/12/2026 - ter\n08:00\t12:00\t13:30\t17:54')
assert.deepEqual(mixedSchedules.map(r=>[r.result.target,r.result.lunch,r.result.balance]),[[528,70,0],[504,90,0]])

for(const [raw,times] of [
 ['04/12/2026 - sex\n08:00\t13:50\t\t\tFolgas',['08:00','13:50']],
 ['03/12/2026 - qui\n\t\t13:30\t17:30\tFolgas',['13:30','17:30']],
 ['| 03/12/2026 - qui | | | 13:30 | 17:30 | Folgas |',['13:30','17:30']]
]){
 const [row]=parse(raw)
 assert.deepEqual(row.record.t,times)
 assert.equal(row.result.status,'Meio período')
 assert.equal(row.result.balance,null)
 row.record.half='Folga'
 const [saved]=batchEvents([row],{})
 assert.equal(saved.half,'Folga')
 assert.equal(parse(raw,{[saved.key]:saved})[0].same,true)
}
console.log('Importação de meio período pela manhã e à tarde OK')
