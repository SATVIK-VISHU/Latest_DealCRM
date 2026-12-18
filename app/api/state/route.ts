import { NextRequest, NextResponse } from 'next/server'
import { context, errorResponse, HttpError, publicContext } from '@/lib/security/session'
import { scopedDealWhere } from '@/lib/security/policy'
import { prisma } from '@/lib/db'
export const dynamic='force-dynamic'
export const runtime='nodejs'
export async function GET(req:NextRequest) {
 try {
  const ctx=await context(req),scope=ctx.grants['deals.view']
  const pipeline=await prisma.pipeline.findFirst({where:{organizationId:ctx.organizationId,isDefault:true,isArchived:false},include:{inversePipelineTeam_pipeline:true,inversePipelineStage_pipeline:{where:{isActive:true},orderBy:{orderIndex:'asc'}}}})
  const isAdmin=ctx.member.profile?.presetRole==='ADMIN'||(!ctx.member.profileId&&ctx.member.role==='ADMIN')
  const permitted=pipeline && (isAdmin||!pipeline.inversePipelineTeam_pipeline.length||pipeline.inversePipelineTeam_pipeline.some(t=>ctx.teamIds.includes(t.teamId)))
  const stages=permitted?pipeline.inversePipelineStage_pipeline:[]

  const deals=scope==='NONE'||!pipeline||!permitted?[]:await prisma.deal.findMany({
   where:{organizationId:ctx.organizationId,pipelineId:pipeline.id,deletedAt:null,archivedAt:null,...scopedDealWhere(scope,ctx.user.id,ctx.teamIds)},
   include:{company:true,owner:{include:{user:true}},inverseActivity_deal:true,inverseTask_deal:true,inverseDealContact_deal:{include:{contact:true}},inverseDealStageHistory_deal:true},
   orderBy:{createdAt:'desc'},take:500
  })
  const data={stages:stages.map(s=>s.name),pipelineId:pipeline?.id,session:publicContext(ctx),
   deals:deals.map(d=>({id:d.id,name:d.name,company:d.company.name,amount:d.amount.toNumber(),stage:stages.findIndex(s=>s.id===d.stageId),owner:d.owner.user.name,close:(d.revisedCloseDate??d.expectedCloseDate)?.toISOString().slice(0,10)??'',next:d.nextStep??'',created:d.createdAt.toISOString(),version:d.version,
    activities:d.inverseActivity_deal.map(a=>({id:a.id,name:a.subject,type:a.type[0]+a.type.slice(1).toLowerCase(),body:a.body,date:a.occurredAt.toISOString()})),
    tasks:d.inverseTask_deal.map(t=>({id:t.id,name:t.title,due:t.dueAt.toISOString(),done:t.status==='COMPLETED'})),
    contacts:d.inverseDealContact_deal.map(c=>({id:c.contactId,name:c.contact.name,email:c.contact.email,role:c.buyerRole})),
    history:d.inverseDealStageHistory_deal.map(h=>({text:'Stage entered',date:h.enteredAt.toISOString()})).sort((a,b)=>b.date.localeCompare(a.date))
   })),settings:{organization:ctx.member.organization.name,fields:[],teams:[],rules:[]}}
  return NextResponse.json(data,{headers:{'Cache-Control':'no-store'}})
 }catch(e){return errorResponse(e)}
}
