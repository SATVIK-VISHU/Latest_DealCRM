import { NextRequest, NextResponse } from 'next/server'
import { context, errorResponse, HttpError, throttle } from '@/lib/security/session'
import { readWorkspace } from '@/lib/services/workspace-read'
export const dynamic='force-dynamic'
export const runtime='nodejs'
function cell(value:unknown) {
 let s=String(value??'')
 if(/^[\s]*[=+@\-\t\r]/.test(s)) s="'"+s
 return '"'+s.replaceAll('"','""')+'"'
}
const standardFields = ['name','company','amount','currency','pipeline','stage','owner','close','created','status','forecast','reportingCurrency','convertedAmount','weightedConvertedAmount','description','next'] as const
type StandardField = typeof standardFields[number]
export async function GET(req:NextRequest) {
 try {
  const ctx=await context(req),q=new URLSearchParams(req.nextUrl.searchParams)
  if(ctx.grants['deals.export']==='NONE') throw new HttpError(403,'Export permission required')
  await throttle(`export:${ctx.organizationId}:${ctx.user.id}`, 30)
  q.set('limit','200');q.delete('cursor')
  const requested=q.get('columns')?.split(',').filter(Boolean)
  const lines:string[]=[]
  let columns:string[]=[]
  let cursor:string|null=null
  do {
   if(cursor)q.set('cursor',cursor)
   const page=await readWorkspace(ctx,q,true)
   const fields=page.settings.fields.filter(f=>f.isActive)
   if(!lines.length) {
    const allowed=new Set<string>([...standardFields,...fields.map(f=>'custom:'+f.id)])
    columns=requested?[...new Set(requested)]:[...standardFields,...fields.map(f=>'custom:'+f.id)]
    if(!columns.length||columns.some(c=>!allowed.has(c))) throw new HttpError(400,'Invalid export columns')
    lines.push(columns.map(c=>cell(c.startsWith('custom:')?fields.find(f=>f.id===c.slice(7))?.label:c)).join(','))
   }
   for(const d of page.deals) {
    const values:Record<StandardField,unknown>={...d,stage:page.stageMeta.find(s=>s.id===d.stageId)?.name,pipeline:page.pipelines.find(p=>p.id===d.pipelineId)?.name}
    lines.push(columns.map(c=>{
      if(!c.startsWith('custom:'))return cell(values[c as StandardField])
      const v=d.customFields.find(f=>f.fieldId===c.slice(7))?.value
      return cell(v && typeof v==='object'?JSON.stringify(v):v)
    }).join(','))
    if(lines.length>10001) throw new HttpError(400,'Export exceeds 10,000 rows. Narrow your filters.')
   }
   cursor=page.nextCursor
  }while(cursor)
  return new NextResponse(lines.join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="deals.csv"','Cache-Control':'no-store'}})
 }catch(e){return errorResponse(e)}
}
