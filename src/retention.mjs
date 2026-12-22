import {all,run,transaction} from './storage.mjs'

const day=86_400_000
const paris=new Intl.DateTimeFormat('en-GB',{
 timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',
 hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
})
function wall(ms){
 const parts=Object.fromEntries(paris.formatToParts(ms).map(p=>[p.type,+p.value]))
 return Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second,ms%1000)
}
// Add a calendar month in Paris. Clamp a missing day to the last day of the
// destination month. For an ambiguous or missing hour, err on the later side.
export function deleteAt(ms){
 if(!Number.isSafeInteger(ms)||ms<=0||ms>8.63e15)return null
 const from=new Date(wall(ms))
 const year=from.getUTCFullYear(),month=from.getUTCMonth()+1
 const last=new Date(Date.UTC(year,month+1,0)).getUTCDate()
 const target=Date.UTC(year,month,Math.min(last,from.getUTCDate()),from.getUTCHours(),from.getUTCMinutes(),from.getUTCSeconds(),from.getUTCMilliseconds())
 const early=target-day,late=target+day
 const a=target-(wall(early)-early),b=target-(wall(late)-late)
 if(a===b)return a
 const valid=[a,b].filter(t=>wall(t)===target)
 return valid.length?Math.max(...valid):Math.max(a,b)
}

export function pruneCompleted(now=Date.now()){
 // Shortlist via the indexed server timestamps. Only a full calendar month
 // can trigger deletion. Re-check status and timestamp on the actual write.
 const cutoff=now-27*day
 const shared=all("SELECT id,completedAt FROM items WHERE kind='task' AND status='done' AND completedAt<=?",cutoff)
 const personal=all("SELECT id,owner,completedAt FROM personal WHERE kind='todo' AND done=1 AND completedAt<=?",cutoff)
 const expired=r=>{const time=deleteAt(r.completedAt);return time!==null&&time<=now}
 if(!shared.length&&!personal.length)return 0
 return transaction(()=>{
  let total=0
  const removed=new Set()
  for(const entry of shared.filter(expired)){
   // The existing foreign keys cascade discussion messages and detach files.
   const result=run("DELETE FROM items WHERE id=? AND kind='task' AND status='done' AND completedAt=?",entry.id,entry.completedAt)
   if(result.changes){removed.add(entry.id);total++}
  }
  for(const entry of personal.filter(expired)){
   total+=Number(run("DELETE FROM personal WHERE id=? AND owner=? AND kind='todo' AND done=1 AND completedAt=?",entry.id,entry.owner,entry.completedAt).changes)
  }
  if(removed.size){
   // Drop stale references even if the same Notion record is imported again.
   for(const p of all("SELECT id,owner,links FROM personal WHERE links<>'[]'")){
    const prev=JSON.parse(p.links),kept=prev.filter(id=>!removed.has(id))
    if(kept.length!==prev.length)run('UPDATE personal SET links=?,version=version+1 WHERE id=? AND owner=?',JSON.stringify(kept),p.id,p.owner)
   }
  }
  return total
 })
}
