import { NextRequest } from 'next/server'
import { context,errorResponse } from '@/lib/security/session'
import { readPhase3 } from '@/lib/services/phase3'
export const dynamic='force-dynamic'
export const runtime='nodejs'
export async function GET(req:NextRequest) {
 try {await context(req)}catch(e){return errorResponse(e)}
 let timer:ReturnType<typeof setTimeout>|undefined
 let closed=false
 const stream=new ReadableStream({
  start(controller) {
   const encoder=new TextEncoder()
   let previous='', started=Date.now()
   const close=()=>{if(closed)return;closed=true;if(timer)clearTimeout(timer);try{controller.close()}catch{}}
   req.signal.addEventListener('abort',close,{once:true})
   const tick=async()=>{
    if(closed)return
    try {
     const ctx=await context(req)
     const data=await readPhase3(ctx,new URLSearchParams({view:'notifications'}))
     if('rows' in data && data.rows) {
      const signature=JSON.stringify([data.unread,data.rows.map(r=>[r.id,r.readAt])])
      if(signature!==previous){previous=signature;controller.enqueue(encoder.encode('event: notifications\ndata: '+JSON.stringify({unread:data.unread})+'\n\n'))}
      else controller.enqueue(encoder.encode(': keepalive\n\n'))
     }
     if(Date.now()-started>25000){close();return}
     timer=setTimeout(tick,5000)
    }catch{close()}
   }
   void tick()
  },
  cancel(){closed=true;if(timer)clearTimeout(timer)}
 })
 return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive'}})
}
