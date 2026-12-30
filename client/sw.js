
const CACHE='goponto-13'
const files=['./','./index.html','./app.js','./devices.js','./GoPonto-Vincular.js','./GoPonto-Widget.js','./auth.js','./cloud.js','./import.js','./icons.js','./core.js','./style.css','./regular.ttf','./bold.ttf','./logo.svg','./icon192.png','./icon512.png','./icon180.png','./manifest.webmanifest']
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(files)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('goponto-')&&k!==CACHE)await caches.delete(k)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(u.searchParams.has('code')||u.searchParams.has('error'))return
 if(e.request.method!=='GET'||u.origin!==location.origin||!files.some(f=>new URL(f,self.location).pathname===u.pathname))return
 e.respondWith((async()=>{
  const c=await caches.open(CACHE)
  try{
   const r=await fetch(e.request)
   if(r.ok&&!r.redirected)await c.put(e.request,r.clone())
   return r
  }catch{return await c.match(e.request,{ignoreSearch:true})||Response.error()}
 })())
})
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window'}).then(w=>w[0]?w[0].focus():clients.openWindow('./')))})

