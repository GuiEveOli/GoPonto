// GoPonto · execute manualmente no Scriptable. Nunca cole o código no editor.
const site = 'https://seu-goponto.example'
const key = 'GoPonto.device.v1'
async function notice(title,message){
 const alert=new Alert()
 alert.title=title
 alert.message=message
 alert.addAction('OK')
 await alert.presentAlert()
}
async function pair(){
 if(!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(site)||site.endsWith('.example'))
  return notice('Confira o endereço','Copie o script na seção Scriptable do seu GoPonto em HTTPS.')
 const dialog=new Alert()
 dialog.title='Vincular ao GoPonto'
 dialog.message='Confira o endereço antes de continuar.\n'+site+
  (Keychain.contains(key)?'\nEsta ação substitui o vínculo local. Revogue o anterior nas configurações.':'')
 dialog.addSecureTextField('Código temporário')
 dialog.addAction('Vincular')
 dialog.addCancelAction('Cancelar')
 if(await dialog.presentAlert()!==0)return
 const request=new Request(site+'/api/portal')
 request.method='POST'
 request.headers={'Content-Type':'application/json','X-GoPonto-Client':'2'}
 request.onRedirect=()=>null
 request.timeoutInterval=20
 request.body=JSON.stringify({op:'device_pair',code:dialog.textFieldValue(0).trim()})
 try{
  const result=await request.loadJSON()
  if(['pairing','invalid'].includes(result.error))
   return notice('Código inválido ou expirado','Gere outro código no GoPonto e tente novamente.')
  if(request.response.statusCode!==200||!result.id||!/^gpdev_[a-f0-9]{64}$/.test(result.deviceToken))throw Error()
  Keychain.set(key,JSON.stringify({site,id:result.id,deviceToken:result.deviceToken}))
  await notice('Aparelho vinculado',result.name+' já pode consultar a jornada e registrar batidas.')
 }catch{
  await notice('Não foi possível confirmar','Confira a conexão e a lista de aparelhos no GoPonto. Se o vínculo surgiu sem confirmação, revogue-o e gere outro código.')
 }
}
await pair()
Script.complete()
