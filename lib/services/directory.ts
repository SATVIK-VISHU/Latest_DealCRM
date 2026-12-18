import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { type Context, HttpError } from '@/lib/security/session'
import { scopedDealWhere } from '@/lib/security/policy'
import { getDeal } from './deals'

const params=z.object({kind:z.enum(['companies','contacts','companyContacts','dealSearch','tasks','activities','history']),id:z.string().uuid().optional(),deal:z.string().uuid().optional(),q:z.string().max(200).optional(),cursor:z.string().uuid().optional(),limit:z.coerce.number().int().min(1).max(100).default(50)})
export async function directory(ctx:Context,query:URLSearchParams) {
 const parsed=params.safeParse(Object.fromEntries(query))
 if(!parsed.success) throw new HttpError(400,'Invalid directory filters')
 const f=parsed.data,org=ctx.organizationId
 const pipelines=await prisma.pipeline.findMany({where:{organizationId:org},include:{inversePipelineTeam_pipeline:true}})
 const admin=ctx.member.profile?.presetRole==='ADMIN'||(!ctx.member.profileId&&ctx.member.role==='ADMIN')
 const ids=pipelines.filter(p=>admin||!p.inversePipelineTeam_pipeline.length||p.inversePipelineTeam_pipeline.some(t=>ctx.teamIds.includes(t.teamId))).map(p=>p.id)
 const deals:Prisma.DealWhereInput={organizationId:org,deletedAt:null,archivedAt:null,pipelineId:{in:ids},AND:[scopedDealWhere(ctx.grants['deals.view'],ctx.user.id,ctx.teamIds)]}
 const cursor=f.cursor?{id:{gt:f.cursor}}:{},search=f.q?{contains:f.q,mode:'insensitive' as const}:undefined
 const common={organizationId:org,...cursor}
 let rows:unknown[]
 if(f.kind==='dealSearch') rows=f.q?await prisma.deal.findMany({where:{AND:[deals,{OR:[{name:search},{company:{name:search}},{owner:{user:{name:search}}}]}]},select:{id:true,name:true,company:{select:{name:true}},pipelineId:true},orderBy:[{createdAt:'desc'},{id:'desc'}],take:f.limit}):[]
 else if(f.kind==='companies') rows=await prisma.company.findMany({where:{...common,...(f.id?{id:f.id}:{}),deletedAt:null,...(search?{name:search}:{}),inverseDeal_company:{some:deals}},orderBy:{id:'asc'},take:f.limit+1,include:{inverseDeal_company:{where:deals,select:{id:true,name:true},take:20}}})
 else if(f.kind==='contacts') rows=await prisma.contact.findMany({where:{...common,...(f.id?{id:f.id}:{}),deletedAt:null,...(search?{name:search}:{}),inverseDealContact_contact:{some:{deal:deals}}},orderBy:{id:'asc'},take:f.limit+1,include:{company:{select:{id:true,name:true}},inverseDealContact_contact:{where:{deal:deals},select:{deal:{select:{id:true,name:true}}},take:20}}})
 else if(f.kind==='companyContacts') {
  if(!f.deal) throw new HttpError(400,'Deal required')
  const d=await getDeal(prisma,ctx,f.deal,'deals.edit')
  rows=await prisma.contact.findMany({where:{...common,companyId:d.companyId,deletedAt:null},select:{id:true,name:true,email:true},orderBy:{id:'asc'},take:f.limit+1})
 }
 else if(f.kind==='tasks') rows=await prisma.task.findMany({where:{...common,deal:deals,...(f.deal?{dealId:f.deal}:{}),...(search?{title:search}:{})},orderBy:{id:'asc'},take:f.limit+1,include:{deal:{select:{id:true,name:true}},assignee:{include:{user:{select:{name:true}}}}}})
 else {
  if(!f.deal) throw new HttpError(400,'Deal required')
  await getDeal(prisma,ctx,f.deal,'deals.view')
  if(f.cursor) {
   const where={id:f.cursor,organizationId:org,dealId:f.deal}
   const found=f.kind==='activities'?await prisma.activity.findFirst({where,select:{id:true}}):await prisma.dealStageHistory.findFirst({where,select:{id:true}})
   if(!found) throw new HttpError(400,'Invalid timeline cursor')
  }
  const cursor=f.cursor?{id:f.cursor}:undefined,skip=f.cursor?1:0
  if(f.kind==='activities') rows=await prisma.activity.findMany({where:{organizationId:org,dealId:f.deal},orderBy:[{occurredAt:'desc'},{id:'desc'}],cursor,skip,take:f.limit+1})
  else rows=await prisma.dealStageHistory.findMany({where:{organizationId:org,dealId:f.deal},orderBy:[{enteredAt:'desc'},{id:'desc'}],cursor,skip,take:f.limit+1,include:{toStage:{select:{name:true}}}})
 }
 const list=rows as {id:string}[]
 return {items:list.slice(0,f.limit),nextCursor:list.length>f.limit?list[f.limit-1].id:null}
}

