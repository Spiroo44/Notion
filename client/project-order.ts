import type {Item,Stage} from './model'

export type ProjectMove={
 id:string,version:number,visible:string[],index:number,lane?:Stage
}

// Only the slots shown in the current view participate. Never accept a
// replacement order for the whole workspace from a stale browser.
export function reorder(order:string[],{visible,id,index}:ProjectMove){
 const included=new Set(visible)
 const from=visible.indexOf(id)
 if(from<0||!Number.isInteger(index)||index<0||index>=visible.length||included.size!==visible.length)return null
 const current=order.filter(key=>included.has(key))
 if(current.length!==visible.length||current.some((key,i)=>key!==visible[i]))return null
 current.splice(from,1)
 current.splice(index,0,id)
 let next=0
 return order.map(key=>included.has(key)?current[next++]:key)
}

// In a board only the destination column plus the dragged project participate.
export function projectMove(rows:Item[],item:Item,index:number,lane?:Stage):ProjectMove{
 const visible=rows.filter(p=>!lane||p.status===lane||p.id===item.id).map(p=>p.id)
 return {id:item.id,version:item.version,visible,index,lane}
}
