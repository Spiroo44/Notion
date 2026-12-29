'use client'
import {AccountLinks,AccountControls} from './access'
import {version} from '../package.json'
import React,{useState} from 'react'
import {ChevronRight,UsersRound,Bell,Search,CheckCheck,Trash2} from 'lucide-react'
import {clean,type Member,shift} from './model'
import {Dialog,DHeader,useHub,Blank,Avatar,Results,FileRow,Staged,SelectBox,type Panel} from './ui'

function ProfileForm({person:m,close}:{person:Member,close:()=>void}){
 const {busy,send,notice}=useHub()
 const [name,setName]=useState(m.name),[email,setEmail]=useState(m.email||'')
 return <form onSubmit={async e=>{
  e.preventDefault()
  const changed=await send({action:'member',id:m.id,name,email,version:m.version})
  if(changed){notice('Profil enregistré');close()}
 }}>
 <div className="formbody">
 <label className="field">Nom affiché<input data-focus required value={name} onChange={e=>setName(e.target.value)} maxLength={50}/></label>
 <label className="field">Adresse e-mail de connexion<input type="email" placeholder="Facultatif" readOnly={m.linked} value={email} onChange={e=>setEmail(e.target.value)} maxLength={254}/></label>
 <p className="small muted">{m.linked?'Ce profil est lié à un compte connecté.':'Enregistrez l’adresse de votre collègue puis créez son lien d’activation depuis la liste des profils.'}</p>
 </div><div className="modalfoot row"><button type="button" className="btn quiet" onClick={close}>Annuler</button><button disabled={busy||!name.trim()} className="btn primary">Enregistrer</button></div>
 </form>
}

function People({settings,close}:{settings:boolean,close:()=>void}){
 const {data,user,panel,confirm,send,notice,go}=useHub()
 const [m,set]=useState<Member|null>(null)
 const n=data.items.filter(i=>i.sample).length
 const owner=user.id==='m1'
 const label=m?'Modifier le profil':settings?'Paramètres':'Gérer l’équipe'
 return <Dialog label={label} close={close} cls="settings">
  <DHeader title={label} close={close}/>
  {m?<ProfileForm person={m} close={()=>set(null)}/>:settings?<div className="formbody">
   <div className="row profile"><Avatar id={user.id} size={43}/><div className="grow"><b>{user.name}</b><div className="muted small">{user.email}</div></div><button className="btn compact" onClick={()=>set(user)}>Modifier</button></div>
   <button className="settingrow row" onClick={()=>panel('team')}><UsersRound size={18}/>Gérer les quatre profils<ChevronRight className="end" size={18}/></button>
   <div className="examplesettings"><strong>Données d’exemple</strong>
    <p className="muted">{n?'Les six projets de départ et leurs tâches sont des exemples. Les fiches que vous avez modifiées et les projets contenant vos ajouts seront conservés.':'Les exemples non modifiés ont été retirés.'}</p>
    {!!n&&owner&&<button className="btn dangertext" onClick={()=>confirm('Retirer les exemples ?','Seuls les projets et tâches d’exemple non modifiés seront supprimés. Les profils et vos fichiers seront conservés.',async()=>{if(await send({action:'clear-examples'})){close();notice('Exemples retirés')}},'Retirer les exemples')}><Trash2 size={16}/>Retirer les exemples</button>}
   </div>
   <AccountControls/>
   <div className="zen-version">Zen Projets · Version {version}</div>
  </div>:<div className="formbody">
   <p className="muted">Les quatre profils sont partagés par toute l’équipe. Chaque personne invitée retrouve ses tâches en se connectant à son compte.</p>
   <div>{data.members.map(u=><div key={u.id} className="accessrow"><div className="row memberrow"><Avatar id={u.id} size={38}/><button className="grow namebutton" onClick={()=>go('member',u.id)}><b>{u.name}{u.id===user.id?' (vous)':''}</b><div className="small muted">{u.linked?'Compte associé':u.email?'Adresse réservée':'Profil disponible'}</div></button>
    {(owner||user.id===u.id)&&<button className="btn compact" onClick={()=>set(u)}>Modifier</button>}</div><AccountLinks key={u.version} m={u}/></div>)}</div>
   <div className="info"><strong>Accès à l’application</strong><p>Le responsable enregistre l’adresse de chaque personne puis crée un lien à usage unique et le lui transmet en privé. Aucun message n’est envoyé automatiquement.</p></div>
  </div>}
 </Dialog>
}
function SearchPanel({close}:{close:()=>void}){
 const {data}=useHub()
 const [q,set]=useState('')
 const val=clean(q)
 const list=data.items.filter(t=>clean([t.title,t.category,t.notes,...(t.subtasks||[]).map(s=>s.title),...t.people.map(id=>data.members.find(u=>u.id===id)?.name),...data.messages.filter(m=>m.item===t.id).map(m=>m.body)].join(' ')).includes(val))
 const files=data.files.filter(f=>clean(f.name).includes(val))
 return <Dialog label="Rechercher" close={close} cls="finder"><DHeader title="Rechercher" close={close}/>
  <div className="formbody"><div className="searchfield"><Search size={20}/><input data-focus placeholder="Projet, tâche, personne, document…" value={q} aria-label="Rechercher" onChange={e=>set(e.target.value)}/></div>
   {val?<>{(['project','task'] as const).map(k=><div key={k}><h3>{k==='project'?'Projets':'Tâches'}</h3><Results records={list.filter(t=>t.kind===k)} empty="Aucun résultat"/></div>)}
   {files.length>0&&<div><h3>Fichiers</h3>{files.map(f=><FileRow key={f.id} file={f}/>)}</div>}</>:<div><h3>Projets récents</h3><Results records={list.filter(t=>t.kind==='project').sort((a,b)=>b.updated-a.updated).slice(0,5)} empty="Aucun projet"/></div>}
  </div></Dialog>
}
export function activity(data:ReturnType<typeof useHub>['data'],day:string){
 const tagged=data.messages.filter(m=>m.mentions.includes(data.me)).reverse()
 const upcoming=data.items.filter(t=>t.people.includes(data.me)&&t.due&&t.due<=shift(day,6)&&t.status!=='done').sort((a,b)=>a.due.localeCompare(b.due))
 return {tagged,upcoming,stamp:[...tagged.map(m=>m.id),...upcoming.map(t=>t.id+t.due)].join(',')+day}
}
function Inbox({close,mark,read}:{close:()=>void,mark:()=>void,read:boolean}){
 const {data,day,open}=useHub()
 const {tagged,upcoming}=activity(data,day)
 return <Dialog label="Notifications" close={close}><DHeader title="Notifications" close={close}/><div className="formbody">
 {tagged.length+upcoming.length===0?<Blank icon={<Bell/>} title="Tout est à jour" copy="Vos mentions et échéances proches apparaîtront ici."/>:<>
 {!!tagged.length&&<div><h3>Mentions</h3>{tagged.map(m=>{
  const target=data.items.find(t=>t.id===m.item)
  return target&&<button key={m.id} className="row notif" onClick={()=>{mark();open(target,'comments')}}><Avatar id={m.author}/><div><b>{target.title}</b><p>{m.body}</p></div></button>
 })}</div>}
 <div><h3>Échéances à suivre</h3><p className="small muted">Retards et échéances des sept prochains jours.</p><Results records={upcoming} empty="Aucune échéance proche."/></div>
 <button className="btn" disabled={read} onClick={mark}><CheckCheck size={18}/>{read?'Notifications lues':'Tout marquer comme lu'}</button>
 </>}
 </div></Dialog>
}
function AddFiles({close}:{close:()=>void}){
 const {busy,upload,projects,tasks}=useHub()
 const [id,setId]=useState(''),[files,setFiles]=useState<File[]>([])
 const [saving,setSaving]=useState(false)
 return <Dialog label="Ajouter des fichiers" close={()=>{if(!saving)close()}}><DHeader title="Ajouter des fichiers" close={()=>{if(!saving)close()}}/>
  <div className="formbody"><label className="field">Associer à<SelectBox label="Fiche" value={id} onChange={setId} options={ [['','Espace commun'],...[...projects,...tasks].map(t=>[(t.id),(t.kind==='project'?'Projet · ':'Tâche · ')+t.title] as [string,string])]}/></label>
   <Staged files={files} set={setFiles}/>
  </div>
  <div className="modalfoot row"><button className="btn quiet" onClick={close} disabled={saving}>Annuler</button><button className="btn primary" disabled={!files.length||busy||saving} onClick={async()=>{setSaving(true);await upload(files,id||null);setSaving(false);close()}}>{saving?'Envoi…':'Ajouter'}</button></div>
 </Dialog>
}
export function Panels({which,mark,read}:{which:Panel,mark:()=>void,read:boolean}){
 const {panel}=useHub()
 const close=()=>panel(null)
 switch(which){
  case 'team':case 'settings':return <People key={which} settings={which==='settings'} close={close}/>
  case 'search':return <SearchPanel close={close}/>
  case 'upload':return <AddFiles close={close}/>
  case 'inbox':return <Inbox close={close} mark={mark} read={read}/>
  case 'help':return <Dialog label="Aide" close={close}><DHeader title="Prendre en main Zen Projets" close={close}/><div className="formbody help">
    <h3>Constituer l’équipe</h3><p>Dans Équipe, renommez les quatre profils de départ et réservez-les avec les adresses de connexion. Le responsable crée les liens d’activation et les transmet en privé.</p>
    <h3>Utiliser mon espace</h3><p>Vos tâches d’équipe et vos éléments privés se retrouvent dans Mon espace. Créez une note ou une tâche privée, puis cliquez sur « Lier une tâche ». Le lien apparaît aussi dans l’onglet Mon espace de la tâche partagée, uniquement pour votre compte. Le calendrier de Mon espace réunit les échéances. L’icône d’archive permet de sauvegarder vos éléments personnels.</p>
    <h3>Organiser le travail</h3><p>Créez un projet ou ouvrez une fiche pour ajouter des tâches. Le menu Toutes les tâches permet aussi de créer une tâche hors projet. Cochez les tâches réalisées pour actualiser la progression.</p>
    <h3>Réorganiser les projets</h3><p>Dans Projets, choisissez « Ordre manuel » dans Trier. Faites glisser la poignée à six points jusqu’au trait bleu ou cliquez dessus pour choisir une position. Au clavier, utilisez les flèches sur la poignée. L’ordre est partagé avec l’équipe. Les projets masqués par les filtres gardent leur place.</p>
    <h3>Combiner les filtres</h3><p>Dans Mes tâches ou Toutes les tâches, cochez « À faire » et « En cours » au-dessus de la liste. Dans Filtrer, ajoutez une ou plusieurs priorités. Chaque fiche doit correspondre à un choix dans chacune des rubriques utilisées. Décochez une option ou effacez tous les filtres.</p>
    <h3>Suppression des tâches terminées</h3><p>Un mois après leur clôture, les tâches partagées et privées sont supprimées automatiquement avec leurs commentaires. Leur réouverture annule la suppression. Les projets, les notes privées et les fichiers restent disponibles. Les tâches déjà terminées lors de la mise à jour disposent d’un mois entier.</p>
    <h3>Prioriser et échanger</h3><p>Déplacez les fiches dans le tableau pour changer leur statut. Dans Discussion, utilisez @ pour ajouter une mention dans les notifications d’un collègue. Les documents joints sont partagés avec les quatre membres.</p>
    <h3>Analyser les projets</h3><p>Dans Statistiques, sélectionnez un mois ou une période, puis une date de référence. Un projet partagé compte une seule fois dans le total et une fois par personne impliquée. Le bouton CSV exporte les projets affichés.</p>
    <h3>Retrouver une information</h3><p>Utilisez Ctrl K ou ⌘ K pour chercher dans les fiches, les discussions et les noms de fichiers. Le calendrier indique les dates de début et les échéances.</p>
   </div></Dialog>
  default:return null
 }
}
