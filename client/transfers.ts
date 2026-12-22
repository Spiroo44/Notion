import {gunzipSync, Zip, ZipPassThrough} from 'fflate'
const chunk=3*1024*1024
type Attachment={id:string,size:number}
function post(path:string,body:object,bytes=false){
 return fetch('/api/'+path,{method:'POST',headers:{'Content-Type':bytes?'application/octet-stream':'application/json','x-zen-client':'1'},
 body:bytes?body as Blob:JSON.stringify(body),signal:AbortSignal.timeout(60000)})
}
export async function uploadFile(item:string|null,file:File,onProgress:(percent:number)=>void,notion=false){
 const start=await post('begin',{item,name:file.name,size:file.size,notion})
 if(!start.ok)return start
 const {id,block}=await start.json()
 if(block!==chunk)throw Error('Actualisez l’application avant de réessayer.')
 for(let pos=0;pos<file.size;pos+=block){
  const piece=file.slice(pos,pos+block)
  const path='part?id='+id+'&part='+pos/block
  const result=await post(path,piece,true).catch(()=>post(path,piece,true))
  if(!result.ok)return result
  onProgress(Math.round((pos+piece.size)*99/file.size))
 }
 return post('finish',{id,notion})
}
export async function readWorkspace(response:Response){
 if(response.headers.get('x-zen-pack')==='gzip'){
  return JSON.parse(new TextDecoder().decode(gunzipSync(new Uint8Array(await response.arrayBuffer()))))
 }
 return response.json()
}
async function eachPart(file:Attachment,onBytes:(part:Uint8Array,last:boolean)=>void){
 for(let pos=0;pos<file.size;pos+=chunk){
  const r=await fetch('/api/espace?file='+file.id+'&part='+pos/chunk,{cache:'no-store',signal:AbortSignal.timeout(60000)})
  if(!r.ok)throw new Error('Un fichier a été retiré ou la session a expiré. Actualisez la page.')
  const piece=new Uint8Array(await r.arrayBuffer())
  if(piece.length!==Math.min(chunk,file.size-pos))throw new Error('Fichier incomplet. Réessayez.')
  onBytes(piece,pos+piece.length===file.size)
 }
}
function save(parts:BlobPart[],name:string,kind='application/octet-stream'){
 const url=URL.createObjectURL(new Blob(parts,{type:kind}))
 const a=document.createElement('a')
 a.href=url
 a.download=name
 document.body.appendChild(a)
 a.click()
 a.remove()
 setTimeout(()=>URL.revokeObjectURL(url),120000)
}
export async function takeFile(file:Attachment&{name:string}){
 const parts:BlobPart[]=[]
 await eachPart(file,b=>parts.push(new Blob([b as Uint8Array<ArrayBuffer>])))
 save(parts,file.name)
}
export async function teamBackup(onProgress:(s:string)=>void){
 onProgress('Préparation de la copie…')
 const r=await fetch('/api/backup',{cache:'no-store'})
 if(!r.ok)throw new Error('Sauvegarde inaccessible. Vérifiez votre connexion.')
 const data=gunzipSync(new Uint8Array(await r.arrayBuffer()))
 const end=4+new DataView(data.buffer,data.byteOffset).getUint32(0)
 const index=JSON.parse(new TextDecoder().decode(data.subarray(4,end))) as {version:number,files:Attachment[]}
 const parts:BlobPart[]=[]
 let error=false,finished=false
 const zip=new Zip((err,part,last)=>{
  if(err)error=true
  else parts.push(new Blob([part as Uint8Array<ArrayBuffer>]))
  if(last)finished=true
 })
 const put=(name:string,bytes:Uint8Array)=>{
  const f=new ZipPassThrough(name);zip.add(f);f.push(bytes,true)
 }
 put('index.json',data.subarray(4,end))
 put('equipe.sqlite',data.subarray(end))
 let n=0
 for(const file of index.files){
  onProgress('Copie du fichier '+(++n)+' sur '+index.files.length+'…')
  const f=new ZipPassThrough('pieces/'+file.id)
  zip.add(f)
  await eachPart(file,(b,last)=>f.push(b,last))
 }
 zip.end()
 if(error||!finished)throw new Error('La copie n’a pas pu être terminée.')
 save(parts,'Zen-equipe-'+new Date().toISOString().slice(0,10)+'.zip','application/zip')
}
