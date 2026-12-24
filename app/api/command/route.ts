import { after, NextRequest, NextResponse } from 'next/server'
import { runBatch } from '@/scripts/worker.cjs'
import { Prisma } from '@prisma/client'
import { checkOrigin, context, errorResponse, HttpError } from '@/lib/security/session'
import { dealCommand } from '@/lib/services/deals'
import { phase3Command } from '@/lib/services/phase3'
import { workspaceCommand } from '@/lib/services/workspace'
export const runtime='nodejs'
export const maxDuration=60
export async function POST(req:NextRequest) {
 try {
  checkOrigin(req)
  const ctx=await context(req)
  const raw=await req.text()
  if(raw.length>100000) throw new HttpError(413,'Request too large')
  let input
  try {input=JSON.parse(raw)} catch {throw new HttpError(400,'Invalid request')}
  const result=['create','update','transition','archive','restoreRevision'].includes(input?.action)?await dealCommand(ctx,input):['workflowPreview','workflowSave','workflowActivate','workflowReplay','currencySettings','quota','notificationRead','enrichmentRetry'].includes(input?.action)?await phase3Command(ctx,input):await workspaceCommand(ctx,input)
  // The durable outbox remains the source of truth if this invocation stops.
  if(['create','update','transition','archive','restoreRevision','enrichmentRetry','workflowReplay'].includes(input?.action)) {
   after(async()=>{
    try {await runBatch({scheduled:false,maxBatches:5,budgetMs:12000})}
    catch {console.error('Post-response worker batch failed; scheduled processing will retry')}
   })
  }
  return NextResponse.json(result,{headers:{'Cache-Control':'no-store'}})
 }catch(e){
  if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002') return errorResponse(new HttpError(409,'A record with these values already exists'))
  return errorResponse(e)
 }
}
