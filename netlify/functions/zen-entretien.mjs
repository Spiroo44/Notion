import {getStore} from '@netlify/blobs'
import {scheduledCleanup} from '../../backend/handler.mjs'

// Netlify only schedules this function for published deploys.
export const config={schedule:'15 * * * *'}
export default async function entretien(req,context){
 await scheduledCleanup(context,()=>getStore({name:'zen-equipe-v1',region:'eu-central-1',consistency:'strong'}))
 return new Response(null,{status:204})
}
