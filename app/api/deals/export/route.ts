import { NextRequest, NextResponse } from 'next/server'
import { context, errorResponse, HttpError } from '@/lib/security/session'
import { readWorkspace } from '@/lib/services/workspace-read'
export const dynamic='force-dynamic'
export const runtime='nodejs'
function cell(value:unknown) {
 let s=String(value??'')
 if(/^[\s]*[=+@\-\t\r]/.test(s)) s="'"+s
 return '"'+s.replaceAll('"','""')+'"'
}
export async function GET(req:NextRequest) {
 try {
  const ctx=await context(req),q=new URLSearchParams(req.nextUrl.searchParams)
  q.set('limit','200');q.delete('cursor')
  const lines=[['name','company','amount','currency','stage','owner','close'].map(cell).join(',')]
  let cursor:string|null=null
  do {
   if(cursor)q.set('cursor',cursor)
   const page=await readWorkspace(ctx,q,true)
   for(const d of page.deals) {
    lines.push([d.name,d.company,d.amount,d.currency,page.stageMeta.find(s=>s.id===d.stageId)?.name,d.owner,d.close].map(cell).join(','))
    if(lines.length>10001) throw new HttpError(400,'Export exceeds 10,000 rows. Narrow your filters.')
   }
   cursor=page.nextCursor
  }while(cursor)
  return new NextResponse(lines.join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="deals.csv"','Cache-Control':'no-store'}})
 }catch(e){return errorResponse(e)}
}
