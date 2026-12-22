import React from 'react'
import {Clock3} from 'lucide-react'
const paris=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',year:'numeric'})
const detailDate=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'long',timeStyle:'short'})
export function CleanupDate({stamp,detail=false}:{stamp?:number|null,detail?:boolean}){
 if(!stamp)return null
 const help='Suppression automatique à partir du '+detailDate.format(stamp)+' (heure de Paris). Rouvrez la tâche pour la conserver.'
 return <span className={'zen-clean '+(detail?'detail-clean':'inline-clean')} title={help}><Clock3 size={detail?16:13}/><span>{detail?help:'Suppression dès le '+paris.format(stamp)}</span></span>
}
