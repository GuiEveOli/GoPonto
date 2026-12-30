// Executa o arquivo copiado pelo usuário, substituindo somente as APIs do iOS.
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor
const source=readFileSync('client/GoPonto-Widget.js','utf8')
const run=new AsyncFunction('config','args','Script','Keychain','Request','ListWidget','Color','Font','SFSymbol','Size','UUID',source)
class Color{static dynamic(light){return light}}
const Font={mediumSystemFont:n=>n,boldSystemFont:n=>n}
const SFSymbol={named:image=>({image})}
class Size{constructor(width,height){Object.assign(this,{width,height})}}

export function scriptableTest(device,respond){
 const storage=new Map()
 if(device)storage.set('GoPonto.device.v1',JSON.stringify(device))
 const keys={contains:k=>storage.has(k),get:k=>storage.get(k),set:(k,v)=>storage.set(k,v),remove:k=>storage.delete(k)}
 const calls=[]
 async function render(action=null,family='medium',app=false){
  const result={texts:[],buttons:[],progress:[],preview:false}
  class Widget{
   addStack(){return new Widget()}
   addSpacer(){}
   setPadding(){}
   layoutHorizontally(){}
   layoutVertically(){}
   centerAlignContent(){}
   addImage(){return {}}
   addText(str){result.texts.push(str);return {}}
   addProgress(value){result.progress.push(value);return new Widget()}
   setAction(title,{id}){result.buttons.push({title,id})}
   addButton(title,options){this.setAction(title,options)}
   addRefreshButton(title){this.setAction(title,{id:'refresh'})}
   async presentMedium(){result.preview=true}
  }
  class WidgetRequest{
   constructor(url){this.url=url}
   async loadJSON(){
    const body=JSON.parse(this.body)
    calls.push(body)
    assert.equal(this.method,'POST')
    assert.equal(this.url,device.site+'/api/portal')
    assert.equal(this.headers['X-GoPonto-Client'],'2')
    assert.equal(this.onRedirect(),null)
    const response=await respond(body)
    this.response={statusCode:response.status}
    return response.json()
   }
  }
  const Script={setWidget:w=>{result.widget=w},complete:()=>{result.complete=true}}
  const config={widgetFamily:app?null:family,runsInWidget:!app,runsInApp:app}
  await run(config,{widgetAction:action?{id:action}:null},Script,keys,WidgetRequest,Widget,Color,Font,SFSymbol,Size,{string:randomUUID})
  assert.equal(result.complete,true)
  assert.ok(result.widget.refreshAfterDate instanceof Date)
  result.punch=result.buttons.find(b=>b.id.startsWith('punch|'))
  result.text=result.texts.join(' ')
  if(device){
   assert.ok(!JSON.stringify(result).includes(device.deviceToken))
   assert.ok(!String(storage.get('GoPonto.summary.v1')).includes(device.deviceToken))
  }
  return result
 }
 return {render,calls,storage}
}
