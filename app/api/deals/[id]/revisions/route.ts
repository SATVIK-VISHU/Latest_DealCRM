import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { context,errorResponse,HttpError } from '@/lib/security/session'
import { revisionDeal } from '@/lib/services/deals'
export const runtime='nodejs'
export const dynamic='force-dynamic'
export async function GET(req:NextRequest,{params}:{params:Promise<{id:string}>}) {
 try {
  const ctx=await context(req),id=(await params).id
  if(!z.uuid().safeParse(id).success)throw new HttpError(400,'Invalid deal ID')
  const deal=await revisionDeal(prisma,ctx,id,'deals.view')
  const rid=req.nextUrl.searchParams.get('revision'),before=req.nextUrl.searchParams.get('before')
  if(rid&&!z.uuid().safeParse(rid).success||before&&!/^[1-9]\d{0,8}$/.test(before))throw new HttpError(400,'Invalid revision query')
  const where={organizationId:ctx.organizationId,dealId:id}
  if(rid) {
   const [revision,current]=await Promise.all([
    prisma.dealRevision.findFirst({where:{...where,id:rid}}),
    prisma.dealRevision.findUnique({where:{organizationId_dealId_version:{...where,version:deal.version}}})
   ])
   if(!revision)throw new HttpError(404,'Revision unavailable')
   return NextResponse.json({revision,current:current?.snapshot??null,currentVersion:deal.version,canRestore:ctx.grants['deals.edit']!=='NONE'},{headers:{'Cache-Control':'no-store'}})
  }
  const rows=await prisma.dealRevision.findMany({where:{...where,...(before?{version:{lt:Number(before)}}:{})},orderBy:{version:'desc'},take:26,select:{id:true,version:true,actorId:true,reason:true,createdAt:true}})
  const actors=await prisma.organizationMember.findMany({where:{organizationId:ctx.organizationId,userId:{in:[...new Set(rows.flatMap(r=>r.actorId?[r.actorId]:[]))]}},select:{userId:true,user:{select:{name:true}}}})
  return NextResponse.json({currentVersion:deal.version,rows:rows.slice(0,25).map(r=>({...r,actor:actors.find(a=>a.userId===r.actorId)?.user.name??'System / unknown'})),nextBefore:rows.length>25?rows[24].version:null},{headers:{'Cache-Control':'no-store'}})
 }catch(e){return errorResponse(e)}
}
