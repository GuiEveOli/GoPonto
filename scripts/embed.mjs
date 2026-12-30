import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
const mime={js:'text/javascript; charset=utf-8',html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',png:'image/png',svg:'image/svg+xml',ttf:'font/ttf',webmanifest:'application/manifest+json',txt:'text/plain; charset=utf-8'}
const assets={}
for(const name of readdirSync('client')){
 const type=mime[name.split('.').pop()]
 if(!type||name.startsWith('.'))throw Error(name)
 assets['/'+name]=[type,readFileSync('client/'+name).toString('base64')]
}
// O Worker publicado é um único módulo. A Vercel usa os imports originais.
const core=readFileSync('client/core.js','utf8').replace(/^export /gm,'')
const widget=readFileSync('worker/widget.js','utf8')
 .replace(/^import .* from '\.\.\/client\/core\.js'$/m,()=>core)
 .replace('export async function widget','async function widget')
const devices=readFileSync('worker/devices.js','utf8').replace(/^export /gm,'')
const source=readFileSync('worker/index.js','utf8')
 .replace("import {devices} from './devices.js'",()=>devices)
 .replace("import {widget} from './widget.js'",()=>`const widget=(()=>{
${widget}
return widget
})()`)
writeFileSync('dist/server/index.js',source.replace('/*BUILD_ASSETS*/{}',JSON.stringify(assets)))
