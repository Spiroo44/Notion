import {getStore} from '@netlify/blobs'
import {main} from '../../backend/handler.mjs'

export const config={path:'/api/*'}
export default async function zen(req,context) {
 return main(req,context,()=>getStore({name:'zen-equipe-v1',region:'eu-central-1',consistency:'strong'}))
}
