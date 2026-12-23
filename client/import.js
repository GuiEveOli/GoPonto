import {date,iso,info,validate,weekday,plain} from './core.js'

const normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim()
const statuses=new Map([
 ['dsr','Folga'],['descanso semanal remunerado','Folga'],['compensado','Folga'],
 ['folga','Folga'],['folgas','Folga'],['feriado','Feriado'],['ferias','Férias'],
 ['abono','Abono'],['falta','Falta'],['compensacao','Compensação']
])
const start=/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/
const week=/^\s*(?:[-–—]\s*)?(?:seg(?:unda)?|ter(?:ça|ca)?|qua(?:rta)?|qui(?:nta)?|sex(?:ta)?|s[áa]b(?:ado)?|dom(?:ingo)?)(?:-feira)?\.?(?=\s|$)/i
const punch=/^\d{1,2}:\d{2}$/
const canonical=t=>t.padStart(5,'0')
const equal=(a,b)=>a.kind===b.kind&&a.t.join()===b.t.join()&&a.note===b.note

function parse(line,now){
 const sep=line.includes('|')?'|':line.includes('\t')?'\t':line.includes(';')?';':null
 const parts=sep?line.split(sep).map(c=>c.trim()):[line]
 if(!parts[0])parts.shift()
 const first=parts.shift()||'', match=first.match(start)
 if(!match)return {error:'Data ausente ou fora do formato DD/MM/AAAA.'}
 const [,dd,mm,y]=match,key=[y,mm.padStart(2,'0'),dd.padStart(2,'0')].join('-')
 if(+y<1900||+y>2100||!Number.isFinite(+date(key))||iso(date(key))!==key)return {error:'Data inválida.'}
 const fail=error=>({key,error})
 const rest=first.slice(match[0].length).replace(week,'').trim()
 // A cópia pode juntar a saída ao texto, mesmo quando o restante usa colunas.
 const plainText=!sep||!!rest
 const cells=plainText?[rest,...parts].join(' ').trim().split(/\s+/):parts
 // O sistema pode deixar as duas colunas da manhã em branco.
 if(!plainText&&!cells[0]&&!cells[1]&&punch.test(cells[2])&&punch.test(cells[3]))cells.splice(0,2)
 const t=[]
 let note=''
 for(let i=0;i<cells.length;i++){
  const cell=cells[i]
  if(!cell)continue
  if(t.length===4&&/^\d{1,2}:\d{2}\b/.test(cell))
   return fail('Mais de quatro batidas. Revise os horários.')
  const last=t.length===3&&cell.match(/^(\d{1,2}:\d{2})\s*[-–—]?\s*(\p{L}.*)$/u)
  if(t.length<4&&(punch.test(cell)||last)){
   if(i!==t.length)return fail('Há uma lacuna entre as batidas.')
   t.push(canonical(last?last[1]:cell))
   if(!last)continue
  }
  note=[last?last[2]:cell,...cells.slice(i+1)].filter(Boolean).join(plainText?' ':' · ')
  break
 }
 if(t.length<4&&/\d\s*:|:\s*\d/.test(note))return fail('Horário inválido ou fora da coluna.')
 if(note.length>300)return fail('Observação com mais de 300 caracteres.')
 if(validate(t))return fail(validate(t))
 if(t.length&&(key>now.today||key===now.today&&t.at(-1)>now.time))return fail('Batida no futuro.')
 let kind
 if(t.length)kind=weekday(key)?'Trabalho':'Extra'
 else{
  kind=statuses.get(normalize(note))
  if(!kind)return fail(note?'Tipo de dia não reconhecido.':'Nenhuma batida ou tipo de dia.')
 }
 const record={key,t,kind,note}
 const result=info(key,{[key]:record},now.today)
 return {key,record,result}
}

// Quando a data ocupa uma linha, associe somente a próxima linha de dados.
// Uma nova data encerra o registro anterior mesmo quando ele está vazio.
function* records(text){
 let pending=null
 for(const [i,raw] of text.split(/\r\n|[\r\n\u2028\u2029]/).entries()){
  const line=raw.replace(/[\u00a0\u202f]/g,' ').replace(/[\u200b\ufeff]/g,'').trim()
  if(!line||/^[-|:\t ;]+$/.test(line)||/^\|?\s*(?:data|dia)\b/i.test(line))continue
  const head=line.replace(/^\|\s*/,'').replace(/\s*\|$/,'').trim()
  const match=head.match(start)
  if(pending){
   if(!match){
    const delimiter=line.includes('|')?'|':line.includes('\t')?'\t':line.includes(';')?';':' '
    const data=delimiter==='|'?line.replace(/^\|/,''):line
    yield {line:pending.line,raw:pending.raw+delimiter+data}
    pending=null
    continue
   }
   yield pending
   pending=null
  }
  if(match&&!head.slice(match[0].length).replace(week,'').trim()){
   pending={line:i+1,raw:head}
  }else yield {line:i+1,raw:line}
 }
 if(pending)yield pending
}

export function parseBatch(text,db,now){
 const rows=[],seen=new Map()
 for(const entry of records(text)){
  const row={...entry,...parse(entry.raw,now)}
  rows.push(row)
  if(row.error)continue
  const {key,record}=row, prior=seen.get(key)
  if(prior){
   if(!prior.error&&equal(prior.record,record))row.same=true
   else prior.error=row.error='Há registros diferentes para a mesma data. Mantenha apenas um.'
   continue
  }
  seen.set(key,row)
  row.prev=db[key]?.id||''
  const old=plain(db[key])
  if(old&&equal(old,record))row.same=true
  else if(old)row.previous=old
 }
 return rows
}

export function batchEvents(rows,db){
 const keys=new Set()
 for(const row of rows){
  if(row.error||row.same||keys.has(row.key)||(db[row.key]?.id||'')!==row.prev)
   throw new Error('Os registros mudaram. Atualize a prévia antes de confirmar.')
  keys.add(row.key)
 }
 return rows.map(({record,prev})=>({...record,prev,id:crypto.randomUUID(),at:new Date().toISOString(),dirty:true}))
}
