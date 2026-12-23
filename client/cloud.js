import {validate,halfOptions,kinds} from './core.js'
export function valid(v){
 return typeof v?.key==='string'&&/^(saldo-)?\d{4}-\d\d-\d\d$/.test(v.key)&&typeof v.id==='string'&&/^[a-f0-9-]{36}$/.test(v.id)&&typeof v.prev==='string'&&(!v.prev||/^[a-f0-9-]{36}$/.test(v.prev))&&typeof v.note==='string'&&v.note.length<=300&&Number.isFinite(Date.parse(v.at))&&Array.isArray(v.t)&&v.t.every(x=>typeof x==='string')&&!validate(v.t)&&(!v.half||v.kind==='Trabalho'&&v.t.length===2&&halfOptions.includes(v.half))&&[...kinds,'Removido','Transferência'].includes(v.kind)&&(v.key.startsWith('saldo-')?v.kind==='Transferência'&&Number.isInteger(v.value):v.kind!=='Transferência')
}
export function merge(base,incoming){
 const items=[...base],ids=new Set(items.map(o=>o.id)),last=new Map(items.map(o=>[o.key,o.id])),conflicts=[]
 for(const o of incoming){
  if(ids.has(o.id))continue
  if((last.get(o.key)||'')!==o.prev){conflicts.push(o);continue}
  items.push(o);ids.add(o.id);last.set(o.key,o.id)
 }
 return {items,conflicts}
}

// Um registro já enviado ao Google ainda precisa de confirmação no Supabase.
export const pending=v=>v.cloud!=='supabase'||v.dirty
export const outgoing=items=>items.filter(pending).slice(0,500).map(({dirty,cloud,...v})=>v)
export function reconcile(data,local){
 if(data?.app!=='GoPonto'||!Array.isArray(data.all)||!data.all.every(valid))throw Error('Formato inválido')
 const remote=data.all.map(v=>({...v,dirty:false,cloud:'supabase'})),ids=new Set(remote.map(v=>v.id))
 if(local.some(v=>!pending(v)&&!ids.has(v.id)))throw Error('Histórico incompleto')
 const merged=merge(remote,local)
 return {...merged,remote}
}
