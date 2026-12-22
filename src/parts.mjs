import {randomUUID} from 'node:crypto'
import {all,one,run,workspace,failure,transaction} from './storage.mjs'

const block=3*1024*1024
const maximum=25*1024*1024
const life=24*3600000
const address=(id,index)=>'pieces/'+id+'/'+index
const parts=n=>Array.from({length:Math.ceil(n/block)},(_,i)=>i)
const expected=(n,i)=>Math.min(block,n-block*i)
const goodId=id=>typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id)

export function markRemoval(id,size){
 const {store,after}=workspace()
 after.push(async()=>{await Promise.all(parts(size).map(i=>store.delete(address(id,i))))})
}

export async function begin(data,account){
 const name=typeof data.name==='string'?data.name.trim().replace(/[\x00-\x1f\x7f/\\]/g,'-'):''
 const parent=data.item||null
 if(!name||name.length>240||!Number.isInteger(data.size)||data.size<1||data.size>maximum)return failure('Choisissez un fichier non vide de 25 Mo maximum.',413)
 if(parent&&(typeof parent!=='string'||!one('SELECT id FROM items WHERE id=?',parent)))return failure('La fiche a été supprimée.',404)
 const n=Date.now()
 for(const f of all('SELECT id,size FROM transfers WHERE created<? ORDER BY created LIMIT 4',n-life)){
  run('DELETE FROM transfers WHERE id=?',f.id)
  markRemoval(f.id,f.size)
 }
 if(one('SELECT count(*) AS n FROM transfers WHERE owner=? AND created>=?',account.id,n-life).n>=32)return failure('Trop de transferts incomplets. Réessayez plus tard.',429)
 const id=randomUUID()
 run('INSERT INTO transfers(id,owner,item,name,size,created) VALUES(?,?,?,?,?,?)',id,account.id,parent,name,data.size,n)
 return Response.json({id,block})
}

export async function receive(data,search,account){
 const id=search.get('id')
 const i=Number(search.get('part'))
 if(!goodId(id)||!search.has('part')||!Number.isInteger(i)||i<0)return failure('Fragment incorrect.')
 const pending=one('SELECT size FROM transfers WHERE id=? AND owner=? AND created>=?',id,account.id,Date.now()-life)
 if(!pending)return failure('Ce transfert a expiré.',404)
 if(expected(pending.size,i)!==data.byteLength||!data.byteLength)return failure('Taille de fragment incorrecte.',413)
 const {store}=workspace()
 const key=address(id,i)
 const res=await store.set(key,data,{onlyIfNew:true,metadata:{bytes:data.byteLength}})
 if(!res.modified){
  const old=await store.get(key,{type:'arrayBuffer'})
  if(!old||!Buffer.from(old).equals(Buffer.from(data)))return failure('Un autre fragment existe déjà.',409)
 }
 return Response.json({ok:true})
}

export async function finish(data,account){
 const {store}=workspace()
 if(!goodId(data.id))return failure('Transfert incorrect.')
 const f=one('SELECT * FROM transfers WHERE id=? AND owner=? AND created>=?',data.id,account.id,Date.now()-life)
 if(!f)return failure('Ce transfert a expiré.',404)
 if(f.item&&!one('SELECT id FROM items WHERE id=?',f.item))return failure('La fiche a été supprimée.',404)
 const check=await Promise.all(parts(f.size).map(async i=>{
  const p=await store.getMetadata(address(f.id,i))
  return p?.metadata?.bytes===expected(f.size,i)
 }))
 if(!check.every(Boolean))return failure('Envoi incomplet. Sélectionnez à nouveau ce fichier.',409)
 transaction(()=>{
  run('INSERT INTO uploads(id,item,name,size,author,created) VALUES(?,?,?,?,?,?)',f.id,f.item,f.name,f.size,account.seat,Date.now())
  run('UPDATE items SET sample=0 WHERE id=?',f.item)
  run('DELETE FROM transfers WHERE id=?',f.id)
 })
 return null
}

export async function download(search){
 const id=search.get('file'),i=Number(search.get('part')||0)
 if(!goodId(id)||!Number.isInteger(i)||i<0)return failure('Fichier invalide.')
 const row=one('SELECT name,size FROM uploads WHERE id=?',id)
 if(!row||expected(row.size,i)<1)return failure('Ce fichier a été retiré.',404)
 if(!search.has('part')&&row.size>block)return failure('Ouvrez le téléchargement depuis Zen Projets.',400)
 const bytes=await workspace().store.get(address(id,i),{type:'arrayBuffer'})
 if(!bytes||bytes.byteLength!==expected(row.size,i))return failure('Fichier indisponible.',404)
 const filename=encodeURIComponent(row.name).replace(/['()*]/g,s=>'%'+s.charCodeAt(0).toString(16))
 return new Response(bytes,{headers:{'Content-Type':'application/octet-stream',
 'Content-Disposition':"attachment; filename*=UTF-8''"+filename,'Content-Security-Policy':"default-src 'none'; sandbox"}})
}
