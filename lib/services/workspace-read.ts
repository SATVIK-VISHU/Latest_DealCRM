import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { type Context, HttpError } from '@/lib/security/session'
import { scopedDealWhere } from '@/lib/security/policy'
import { pipelineAccess } from './deals'

const uuid=z.string().uuid()
const date=z.iso.date()
const filters=z.object({pipeline:uuid.optional(),deal:uuid.optional(),stage:uuid.optional(),owner:uuid.optional(),team:uuid.optional(),q:z.string().max(200).optional(),min:z.string().regex(/^\d{1,15}(\.\d{1,4})?$/).optional(),max:z.string().regex(/^\d{1,15}(\.\d{1,4})?$/).optional(),createdFrom:date.optional(),createdTo:date.optional(),closeFrom:date.optional(),closeTo:date.optional(),cursor:z.string().max(500).optional(),limit:z.coerce.number().int().min(1).max(200).default(50),archived:z.enum(['yes','no']).default('no')})
const day=(s:string)=>new Date(s+'T00:00:00Z')
const end=(s:string)=>new Date(day(s).getTime()+86400000)
const admin=(ctx:Context)=>ctx.member.profile?.presetRole==='ADMIN'||(!ctx.member.profileId&&ctx.member.role==='ADMIN')
export async function readWorkspace(ctx:Context,params:URLSearchParams,exporting=false) {
 const parsed=filters.safeParse(Object.fromEntries(params))
 if(!parsed.success) throw new HttpError(400,'Invalid filters')
 const f=parsed.data,org=ctx.organizationId
 const pipelines=await prisma.pipeline.findMany({where:{organizationId:org},include:{inversePipelineTeam_pipeline:true,inversePipelineStage_pipeline:{where:{isActive:true},orderBy:{orderIndex:'asc'}}},orderBy:[{isDefault:'desc'},{name:'asc'}]})
 const visible=pipelines.filter(p=>admin(ctx)||!p.inversePipelineTeam_pipeline.length||p.inversePipelineTeam_pipeline.some(t=>ctx.teamIds.includes(t.teamId)))
 const targetDeal=f.deal?await prisma.deal.findFirst({where:{id:f.deal,organizationId:org,...scopedDealWhere(ctx.grants['deals.view'],ctx.user.id,ctx.teamIds),deletedAt:null}}):null
 if(f.deal&&!targetDeal) throw new HttpError(404,'Deal unavailable')
 const pipelineId=f.pipeline??targetDeal?.pipelineId??visible.find(p=>p.isDefault&&!p.isArchived)?.id
 const p=visible.find(p=>p.id===pipelineId)
 if(pipelineId&&!p) throw new HttpError(404,'Pipeline unavailable')
 const base:Prisma.DealWhereInput={organizationId:org,deletedAt:null,archivedAt:f.deal?(targetDeal?.archivedAt?{not:null}:null):f.archived==='yes'?{not:null}:null,pipelineId:p?.id??'00000000-0000-0000-0000-000000000000',AND:[scopedDealWhere(ctx.grants['deals.view'],ctx.user.id,ctx.teamIds)]}
 if(exporting) {
  if(ctx.grants['deals.export']==='NONE') throw new HttpError(403,'Export permission required')
  base.AND=[...((base.AND as Prisma.DealWhereInput[])??[]),scopedDealWhere(ctx.grants['deals.export'],ctx.user.id,ctx.teamIds)]
 }
 if(f.deal) base.id=f.deal
 if(f.stage) base.stageId=f.stage
 if(f.owner) base.ownerId=f.owner
 if(f.team) base.teamId=f.team
 if(f.q) base.AND=[...((base.AND as Prisma.DealWhereInput[])??[]),{OR:[{name:{contains:f.q,mode:'insensitive'}},{company:{name:{contains:f.q,mode:'insensitive'}}}]}]
 if(f.min||f.max) base.amount={...(f.min?{gte:f.min}:{}),...(f.max?{lte:f.max}:{})}
 if(f.createdFrom||f.createdTo) base.createdAt={...(f.createdFrom?{gte:day(f.createdFrom)}:{}),...(f.createdTo?{lt:end(f.createdTo)}:{})}
 if(f.closeFrom||f.closeTo) base.AND=[...((base.AND as Prisma.DealWhereInput[])??[]),{OR:[{revisedCloseDate:{...(f.closeFrom?{gte:day(f.closeFrom)}:{}),...(f.closeTo?{lt:end(f.closeTo)}:{})}},{revisedCloseDate:null,expectedCloseDate:{...(f.closeFrom?{gte:day(f.closeFrom)}:{}),...(f.closeTo?{lt:end(f.closeTo)}:{})}}]}]
 let cursorWhere:Prisma.DealWhereInput={}
 if(f.cursor) {
  try {
   const [stamp,id]=JSON.parse(Buffer.from(f.cursor,'base64url').toString())
   const at=new Date(stamp)
   if(isNaN(at.getTime())||!uuid.safeParse(id).success) throw Error()
   cursorWhere={OR:[{createdAt:{lt:at}},{createdAt:at,id:{lt:id}}]}
  }catch{throw new HttpError(400,'Invalid cursor')}
 }
 const [rows,groups,members,teams,fields,views,rates]=await Promise.all([
  prisma.deal.findMany({where:{AND:[base,cursorWhere]},orderBy:[{createdAt:'desc'},{id:'desc'}],take:f.limit+1,include:{company:true,owner:{include:{user:{select:{name:true}}}},inverseActivity_deal:{orderBy:[{occurredAt:'desc'},{id:'desc'}],take:100},inverseTask_deal:{orderBy:{dueAt:'asc'},take:100},inverseDealContact_deal:{include:{contact:true}},inverseDealStageHistory_deal:{include:{toStage:true},orderBy:[{enteredAt:'desc'},{id:'desc'}],take:100},inverseCustomFieldValue_deal:true}}),
  prisma.deal.groupBy({by:['stageId','status'],where:base,_count:{_all:true},_sum:{convertedAmount:true,weightedConvertedAmount:true}}),
  prisma.organizationMember.findMany({where:{organizationId:org,isActive:true,user:{isActive:true}},select:{userId:true,user:{select:{name:true}},inverseTeamMember_member:{select:{teamId:true}}}}),
  prisma.team.findMany({where:{organizationId:org,isActive:true},select:{id:true,name:true}}),
  prisma.customFieldDefinition.findMany({where:{organizationId:org},orderBy:{orderIndex:'asc'}}),
  prisma.savedDealView.findMany({where:{organizationId:org,OR:[{shared:true},{ownerId:ctx.user.id}]}}),
  prisma.workspaceExchangeRate.findMany({where:{organizationId:org},orderBy:{effectiveAt:'desc'},take:100})
 ])
 const more=rows.length>f.limit, list=rows.slice(0,f.limit), last=list.at(-1)
 const stages=p?.inversePipelineStage_pipeline??[]
 const iso=(d:Date|null)=>d?.toISOString().slice(0,10)??''
 return {
  pipelineId:p?.id,pipelines:visible.map(x=>({id:x.id,name:x.name,description:x.description,isDefault:x.isDefault,isArchived:x.isArchived,version:x.version,teamIds:x.inversePipelineTeam_pipeline.map(t=>t.teamId),stages:x.inversePipelineStage_pipeline.map(s=>({id:s.id,name:s.name,type:s.stageType,probability:s.defaultProbability,category:s.forecastCategory,staleDays:s.rottingThresholdDays}))})),
  stages:stages.map(s=>s.name),stageMeta:stages.map(s=>({id:s.id,name:s.name,type:s.stageType,probability:s.defaultProbability,category:s.forecastCategory})),
  reportingCurrency:ctx.member.organization.reportingCurrency,defaultCurrency:ctx.member.organization.defaultDealCurrency,
  session:undefined,settings:{organization:ctx.member.organization.name,fields,teams,rules:[]},
  members:members.map(m=>({id:m.userId,name:m.user.name,teamIds:m.inverseTeamMember_member.map(t=>t.teamId)})),views,rates:rates.map(r=>({...r,rate:r.rate.toString()})),
  nextCursor:more&&last?Buffer.from(JSON.stringify([last.createdAt.toISOString(),last.id])).toString('base64url'):null,
  totals:groups.map(g=>({stageId:g.stageId,status:g.status,count:g._count._all,amount:g._sum.convertedAmount?.toString()??'0',weighted:g._sum.weightedConvertedAmount?.toString()??'0'})),
  deals:list.map(d=>({id:d.id,name:d.name,company:d.company.name,companyId:d.companyId,companyDomain:d.company.domain,companySource:d.company.sourceType,companyEnrichment:d.company.enrichmentStatus,pipelineId:d.pipelineId,stageId:d.stageId,stage:stages.findIndex(s=>s.id===d.stageId),status:d.status,forecast:d.forecastCategory,healthScore:d.healthScore,amount:d.amount.toString(),currency:d.currency,reportingCurrency:d.reportingCurrency,convertedAmount:d.convertedAmount.toString(),weightedConvertedAmount:d.weightedConvertedAmount.toString(),probability:d.probability,owner:d.owner.user.name,ownerId:d.ownerId,teamId:d.teamId,description:d.description,close:iso(d.revisedCloseDate??d.expectedCloseDate),expectedCloseDate:iso(d.expectedCloseDate),revisedCloseDate:iso(d.revisedCloseDate),actualCloseAt:d.actualCloseAt,closedById:d.closedById,lostReason:d.lostReason,next:d.nextStep??'',nextStepDueAt:iso(d.nextStepDueAt),created:d.createdAt.toISOString(),version:d.version,archivedAt:d.archivedAt,
   activities:d.inverseActivity_deal.map(a=>({id:a.id,name:a.subject,type:a.type[0]+a.type.slice(1).toLowerCase(),body:a.body,date:a.occurredAt.toISOString()})),
   tasks:d.inverseTask_deal.map(t=>({id:t.id,name:t.title,due:t.dueAt.toISOString(),done:t.status==='COMPLETED',status:t.status,version:t.version,priority:t.priority})),
   contacts:d.inverseDealContact_deal.map(c=>({id:c.contactId,linkId:c.id,name:c.contact.name,email:c.contact.email,title:c.contact.title,phone:c.contact.phone,role:c.buyerRole,primary:c.isPrimary})),
   history:d.inverseDealStageHistory_deal.map(h=>({id:h.id,text:'Stage entered: '+h.toStage.name,date:h.enteredAt.toISOString(),exitedAt:h.exitedAt,durationSeconds:h.durationSeconds})),
   customFields:d.inverseCustomFieldValue_deal.map(v=>({fieldId:v.fieldId,value:v.valueText??v.valueNumber?.toString()??(v.valueDate?iso(v.valueDate):null)??v.valueBoolean??v.valueJson}))
  }))
 }
}


