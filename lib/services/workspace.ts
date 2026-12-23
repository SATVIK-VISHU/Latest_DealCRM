import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { HttpError, type Context, requireCapability } from '@/lib/security/session'
import { audit, getDeal, pipelineAccess } from './deals'
import { recordRevision } from './deal-revisions'

type Tx=Prisma.TransactionClient
const uuid=z.string().uuid()
const name=z.string().trim().min(1).max(120)
const positive=z.number().int().positive()
const fail=(status:number,message:string):never=>{throw new HttpError(status,message)}
const parse=<T>(s:z.ZodType<T>,v:unknown):T=>{const r=s.safeParse(v);return r.success?r.data:fail(400,'Invalid input')}
const stage=z.object({id:uuid.optional(),name,type:z.enum(['OPEN','WON','LOST']),probability:z.number().int().min(0).max(100),category:z.enum(['PIPELINE','BEST_CASE','COMMIT','CLOSED','OMITTED']),staleDays:positive.nullable().optional()}).strict()
const pipeline=z.object({id:uuid.optional(),version:positive.optional(),name,description:z.string().max(2000).nullable().optional(),isDefault:z.boolean().default(false),isArchived:z.boolean().default(false),teamIds:z.array(uuid).max(100).default([]),stages:z.array(stage).min(3).max(100)}).strict()
async function savePipeline(tx:Tx,ctx:Context,raw:unknown) {
 requireCapability(ctx,'pipelines.manage')
 const v=parse(pipeline,raw)
 if(new Set(v.stages.map(s=>s.name.toLowerCase())).size!==v.stages.length || new Set(v.stages.flatMap(s=>s.id?[s.id]:[])).size!==v.stages.filter(s=>s.id).length) return fail(400,'Stage names and IDs must be unique')
 if(v.stages.filter(s=>s.type==='WON').length!==1||v.stages.filter(s=>s.type==='LOST').length!==1||!v.stages.some(s=>s.type==='OPEN')) return fail(400,'Use at least one open stage and exactly one won and lost stage')
 if(v.stages.some(s=>s.type==='WON'?(s.probability!==100||s.category!=='CLOSED'):s.type==='LOST'?(s.probability!==0||s.category!=='OMITTED'):s.category==='CLOSED')) return fail(400,'Invalid stage probability or forecast category')
 if(v.isArchived&&v.isDefault) return fail(400,'An archived pipeline cannot be default')
 const teams=await tx.team.count({where:{organizationId:ctx.organizationId,isActive:true,id:{in:[...new Set(v.teamIds)]}}})
 if(teams!==new Set(v.teamIds).size) return fail(400,'Team unavailable')
 // Serialize default changes within the organization.
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'pipeline:'+ctx.organizationId}, 0))`
 const old=v.id?await tx.pipeline.findFirst({where:{id:v.id,organizationId:ctx.organizationId},include:{inversePipelineStage_pipeline:true}}):null
 if(v.id&&!old) return fail(404,'Pipeline unavailable')
 if(old&&old.version!==v.version) return fail(409,'Pipeline version conflict. Reload and compare.')
 if(old?.isDefault&&(!v.isDefault||v.isArchived)) return fail(400,'Select another default pipeline first')
 const prior=old?.inversePipelineStage_pipeline??[]
 if(v.stages.some(s=>s.id&&!prior.some(p=>p.id===s.id&&p.isActive))) return fail(400,'Stage unavailable')
 const removed=prior.filter(p=>p.isActive&&!v.stages.some(s=>s.id===p.id))
 if(removed.length && await tx.deal.count({where:{organizationId:ctx.organizationId,stageId:{in:removed.map(s=>s.id)}}})) return fail(409,'Move referenced deals before deactivating a stage')
 if(v.stages.some(s=>s.id&&prior.find(p=>p.id===s.id)?.stageType!==s.type)) return fail(409,'Stage types are immutable. Add a new stage and migrate deals first.')
 if(prior.some(p=>!p.isActive&&v.stages.some(s=>s.name.toLowerCase()===p.name.toLowerCase()))) return fail(409,'An inactive stage already uses this name')
 if(v.isArchived&&old&&await tx.deal.count({where:{organizationId:ctx.organizationId,pipelineId:old.id,status:'OPEN',archivedAt:null,deletedAt:null}})) return fail(409,'Move or close open deals before archiving the pipeline')
 if(v.isDefault) await tx.pipeline.updateMany({where:{organizationId:ctx.organizationId,isDefault:true,...(old?{id:{not:old.id}}:{})},data:{isDefault:false,version:{increment:1}}})
 const p=old?await tx.pipeline.update({where:{id:old.id},data:{name:v.name,description:v.description,isDefault:v.isDefault,isArchived:v.isArchived,version:{increment:1}}}):await tx.pipeline.create({data:{organizationId:ctx.organizationId,name:v.name,description:v.description,isDefault:v.isDefault}})
 if(!await tx.pipeline.count({where:{organizationId:ctx.organizationId,isDefault:true,isArchived:false}})) return fail(400,'An active default pipeline is required')
 // Move existing indices out of the final range before reordering. Retain inactive stage identities.
 const low=Math.min(0,...prior.map(s=>s.orderIndex))-prior.length-1
 for(const [i,s] of prior.filter(s=>s.isActive).entries()) await tx.pipelineStage.update({where:{id:s.id},data:{orderIndex:low-i,name:'__stage_'+s.id}})
 for(const s of removed) await tx.pipelineStage.update({where:{id:s.id},data:{isActive:false,name:s.name}})
 for(const [i,s] of v.stages.entries()) {
  const data={name:s.name,orderIndex:i,stageType:s.type,defaultProbability:s.probability,forecastCategory:s.category,rottingThresholdDays:s.staleDays??null,isActive:true}
  if(s.id) await tx.pipelineStage.update({where:{id:s.id},data})
  else await tx.pipelineStage.create({data:{organizationId:ctx.organizationId,pipelineId:p.id,...data}})
 }
 // Inactive stages keep negative indices, so a later edit must assign unique temporary indices.
 await tx.pipelineTeam.deleteMany({where:{organizationId:ctx.organizationId,pipelineId:p.id}})
 if(v.teamIds.length) await tx.pipelineTeam.createMany({data:[...new Set(v.teamIds)].map(teamId=>({organizationId:ctx.organizationId,pipelineId:p.id,teamId}))})
 await audit(tx,ctx,'Pipeline',p.id,'PIPELINE_SAVED',{version:p.version})
 return {id:p.id,version:p.version}
}
const fieldDef=z.object({id:uuid.optional(),key:z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),label:name,type:z.enum(['TEXT','NUMBER','DATE','BOOLEAN','SELECT','MULTI_SELECT','URL']),options:z.array(name).max(100).optional(),required:z.boolean().default(false),active:z.boolean().default(true),order:z.number().int().min(0).default(0)}).strict()
async function saveField(tx:Tx,ctx:Context,raw:unknown) {
 requireCapability(ctx,'fields.manage')
 const v=parse(fieldDef,raw)
 if(['SELECT','MULTI_SELECT'].includes(v.type)&&(!v.options?.length||new Set(v.options).size!==v.options.length)) return fail(400,'Unique options required')
 const old=v.id?await tx.customFieldDefinition.findFirst({where:{id:v.id,organizationId:ctx.organizationId}}):null
 if(v.id&&!old) return fail(404,'Field unavailable')
 if(old&&(old.key!==v.key||old.type!==v.type)) return fail(400,'Field key and type cannot change')
 if(v.required&&(!old?.isRequired||!old.isActive)&&v.active) {
  const [deals,values]=await Promise.all([tx.deal.count({where:{organizationId:ctx.organizationId,deletedAt:null,archivedAt:null}}),old?tx.customFieldValue.count({where:{organizationId:ctx.organizationId,fieldId:old.id,deal:{deletedAt:null,archivedAt:null}}}):Promise.resolve(0)])
  if(values<deals) return fail(409,'Backfill existing deals before making this field required')
 }
 const data={key:v.key,label:v.label,type:v.type,options:v.options??[],isRequired:v.required,isActive:v.active,orderIndex:v.order}
 const f=old?await tx.customFieldDefinition.update({where:{id:old.id},data}):await tx.customFieldDefinition.create({data:{organizationId:ctx.organizationId,...data}})
 await audit(tx,ctx,'CustomField',f.id,'FIELD_SAVED',{key:f.key});return {id:f.id}
}
async function setField(tx:Tx,ctx:Context,id:string,raw:unknown,expected:number) {
 const d=await getDeal(tx,ctx,id,'deals.edit')
 if(d.version!==expected) return fail(409,'Version conflict. Reload and compare.')
 await recordRevision(tx,ctx.organizationId,id,null,'BASELINE',true)
 const v=parse(z.object({fieldId:uuid,value:z.unknown()}).strict(),raw)
 const f=await tx.customFieldDefinition.findFirst({where:{id:v.fieldId,organizationId:ctx.organizationId,isActive:true}})
 if(!f) return fail(404,'Field unavailable')
 if(v.value===null) {
  if(f.isRequired) return fail(400,'Required field cannot be cleared')
  await tx.customFieldValue.deleteMany({where:{organizationId:ctx.organizationId,dealId:id,fieldId:f.id}})
 } else {
  let data:Prisma.CustomFieldValueUncheckedCreateInput={organizationId:ctx.organizationId,dealId:id,fieldId:f.id}
  const x=v.value
  if(f.type==='TEXT') data.valueText=parse(z.string().max(10000),x)
  if(f.type==='URL') data.valueText=parse(z.url().max(2000).refine(s=>/^https?:/.test(s)),x)
  if(f.type==='NUMBER') data.valueNumber=new Prisma.Decimal(parse(z.string().regex(/^\d{1,15}(\.\d{1,4})?$/),x))
  if(f.type==='DATE') data.valueDate=new Date(parse(z.iso.date(),x)+'T00:00:00Z')
  if(f.type==='BOOLEAN') data.valueBoolean=parse(z.boolean(),x)
  const options=Array.isArray(f.options)?f.options as string[]:[]
  if(f.type==='SELECT') data.valueText=parse(z.string().refine(s=>options.includes(s)),x)
  if(f.type==='MULTI_SELECT') data.valueJson=parse(z.array(z.string().refine(s=>options.includes(s))).max(100),x)
  const {organizationId,dealId,fieldId,...values}=data
  await tx.customFieldValue.upsert({where:{organizationId_dealId_fieldId:{organizationId,dealId,fieldId}},create:data,update:{valueText:null,valueNumber:null,valueDate:null,valueBoolean:null,valueJson:Prisma.DbNull,...values}})
 }
 const result=await tx.deal.updateMany({where:{id,organizationId:ctx.organizationId,version:expected},data:{version:{increment:1}}})
 if(!result.count) return fail(409,'Version conflict. Reload and compare.')
 await recordRevision(tx,ctx.organizationId,id,ctx.user.id,'CUSTOM_FIELD_UPDATED')
 await audit(tx,ctx,'Deal',id,'CUSTOM_FIELD_UPDATED',{fieldId:f.id})
 return {id,version:expected+1}
}
const activity=z.object({type:z.enum(['EMAIL','CALL','MEETING','NOTE']),subject:name,body:z.string().max(10000).optional(),occurredAt:z.iso.datetime().optional()}).strict()
async function child(tx:Tx,ctx:Context,id:string,kind:string,raw:unknown) {
 const d=await getDeal(tx,ctx,id,'deals.edit')
 if(kind==='activity') {
  const v=parse(activity,raw)
  const a=await tx.activity.create({data:{organizationId:ctx.organizationId,dealId:id,actorId:ctx.user.id,type:v.type,subject:v.subject,body:v.body,occurredAt:v.occurredAt?new Date(v.occurredAt):new Date()}})
  await tx.deal.update({where:{id},data:{lastActivityAt:new Date()}})
  await tx.outboxEvent.create({data:{organizationId:ctx.organizationId,aggregateId:id,eventType:'ACTIVITY_CREATED',payload:{dealId:id}}})
  await audit(tx,ctx,'Activity',a.id,'ACTIVITY_CREATED',{dealId:id});return {id:a.id}
 }
 if(kind==='task') {
  const v=parse(z.object({title:name,description:z.string().max(10000).optional(),assigneeId:uuid,dueAt:z.iso.datetime(),priority:z.enum(['LOW','NORMAL','HIGH','URGENT']).default('NORMAL')}).strict(),raw)
  if(!await tx.organizationMember.findFirst({where:{organizationId:ctx.organizationId,userId:v.assigneeId,isActive:true}})) return fail(400,'Assignee unavailable')
  if(v.assigneeId!==ctx.user.id&&ctx.grants['deals.assign']!=='ORG') return fail(403,'Assignment permission required')
  const t=await tx.task.create({data:{organizationId:ctx.organizationId,dealId:id,assigneeId:v.assigneeId,title:v.title,description:v.description,dueAt:new Date(v.dueAt),priority:v.priority}})
  await audit(tx,ctx,'Task',t.id,'TASK_CREATED',{dealId:id});return {id:t.id,version:t.version}
 }
 if(kind==='contact') {
  await recordRevision(tx,ctx.organizationId,id,null,'BASELINE',true)
  const v=parse(z.object({contactId:uuid.optional(),name:name.optional(),email:z.email().max(254).optional(),title:name.optional(),phone:z.string().max(50).optional(),role:z.enum(['CHAMPION','DECISION_MAKER','INFLUENCER','BLOCKER','END_USER']),primary:z.boolean().default(false)}).strict(),raw)
  let contact=v.contactId?await tx.contact.findFirst({where:{id:v.contactId,organizationId:ctx.organizationId,companyId:d.companyId,deletedAt:null}}):null
  if(v.contactId&&!contact) return fail(404,'Contact must belong to the deal company')
  if(!contact) {
   if(!v.name) return fail(400,'Contact name required')
   contact=await tx.contact.create({data:{organizationId:ctx.organizationId,companyId:d.companyId,name:v.name,email:v.email,title:v.title,phone:v.phone}})
  }
  if(v.primary) await tx.dealContact.updateMany({where:{organizationId:ctx.organizationId,dealId:id},data:{isPrimary:false}})
  const link=await tx.dealContact.create({data:{organizationId:ctx.organizationId,dealId:id,contactId:contact.id,buyerRole:v.role,isPrimary:v.primary}})
  await tx.outboxEvent.create({data:{organizationId:ctx.organizationId,aggregateId:id,eventType:'CONTACT_LINKED',payload:{dealId:id}}})
  await bumpContactRevision(tx,ctx,id,d.version,'CONTACT_LINKED')
  await audit(tx,ctx,'DealContact',link.id,'CONTACT_LINKED',{dealId:id});return {id:link.id}
 }
 return fail(400,'Unknown entry type')
}
export async function workspaceCommand(ctx:Context,raw:unknown) {
 const e=parse(z.object({action:z.string(),id:uuid.optional(),values:z.unknown().optional(),expectedVersion:positive.optional()}).strict(),raw)
 return prisma.$transaction(async tx=>{
  if(['fieldValue','contact','unlink'].includes(e.action))await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${ 'pipeline:'+ctx.organizationId }, 0))`
  if(e.action==='pipelinePreview') {
   requireCapability(ctx,'pipelines.manage')
   const v=parse(pipeline,e.values)
   if(!v.id)return {affected:0,stages:[]}
   const p=await tx.pipeline.findFirst({where:{id:v.id,organizationId:ctx.organizationId},include:{inversePipelineStage_pipeline:true}})
   if(!p)return fail(404,'Pipeline unavailable')
   const removed=p.inversePipelineStage_pipeline.filter(s=>s.isActive&&!v.stages.some(x=>x.id===s.id))
   const counts=await tx.deal.groupBy({by:['stageId'],where:{organizationId:ctx.organizationId,stageId:{in:removed.map(s=>s.id)}},_count:{_all:true}})
   const open=await tx.deal.count({where:{organizationId:ctx.organizationId,pipelineId:p.id,status:'OPEN',archivedAt:null,deletedAt:null}})
   return {affected:counts.reduce((n,c)=>n+c._count._all,0),open,stages:removed.map(s=>({name:s.name,count:counts.find(c=>c.stageId===s.id)?._count._all??0}))}
  }
  if(e.action==='pipeline') return savePipeline(tx,ctx,e.values)
  if(e.action==='field') return saveField(tx,ctx,e.values)
  if(e.action==='fieldValue'&&e.id&&e.expectedVersion) return setField(tx,ctx,e.id,e.values,e.expectedVersion)
  if(['activity','task','contact'].includes(e.action)&&e.id) return child(tx,ctx,e.id,e.action,e.values)
  if(e.action==='taskStatus'&&e.id&&e.expectedVersion) {
   const v=parse(z.object({taskId:uuid,status:z.enum(['OPEN','IN_PROGRESS','COMPLETED','CANCELLED'])}).strict(),e.values)
   await getDeal(tx,ctx,e.id,'deals.edit')
   const t=await tx.task.updateMany({where:{id:v.taskId,organizationId:ctx.organizationId,dealId:e.id,version:e.expectedVersion},data:{status:v.status,completedAt:v.status==='COMPLETED'?new Date():null,version:{increment:1}}})
   if(!t.count) return fail(409,'Task unavailable or version conflict')
   await audit(tx,ctx,'Task',v.taskId,'TASK_STATUS_CHANGED',{status:v.status});return {id:v.taskId,version:e.expectedVersion+1}
  }
  if(e.action==='unlink'&&e.id) {
   const v=parse(z.object({linkId:uuid}).strict(),e.values)
   const d=await getDeal(tx,ctx,e.id,'deals.edit')
   await recordRevision(tx,ctx.organizationId,e.id,null,'BASELINE',true)
   const r=await tx.dealContact.deleteMany({where:{id:v.linkId,organizationId:ctx.organizationId,dealId:e.id}})
   if(!r.count) return fail(404,'Link unavailable')
   await tx.outboxEvent.create({data:{organizationId:ctx.organizationId,aggregateId:e.id,eventType:'CONTACT_UNLINKED',payload:{dealId:e.id}}})
   await bumpContactRevision(tx,ctx,e.id,d.version,'CONTACT_UNLINKED')
   await audit(tx,ctx,'DealContact',v.linkId,'CONTACT_UNLINKED',{dealId:e.id});return {id:v.linkId}
  }
  if(e.action==='rate') {
   requireCapability(ctx,'currency.manage')
   const c=z.string().length(3).transform(s=>s.toUpperCase()).refine(s=>Intl.supportedValuesOf('currency').includes(s))
   const v=parse(z.object({base:c,quote:c,rate:z.string().regex(/^\d{1,11}(\.\d{1,8})?$/).refine(s=>new Prisma.Decimal(s).gt(0)),effectiveAt:z.iso.datetime()}).strict(),e.values)
   const r=await tx.workspaceExchangeRate.create({data:{organizationId:ctx.organizationId,baseCurrency:v.base,quoteCurrency:v.quote,rate:v.rate,effectiveAt:new Date(v.effectiveAt)}})
   await audit(tx,ctx,'ExchangeRate',r.id,'RATE_ADDED',{base:v.base,quote:v.quote});return {id:r.id}
  }
  if(e.action==='view') {
   const column=z.enum(['name','company','amount','currency','stage','owner','close','created','forecast','health'])
   const config=z.object({filters:z.partialRecord(z.enum(['stage','owner','team','q','min','max','createdFrom','createdTo','closeFrom','closeTo','archived']),z.string().max(200)),pipeline:uuid,view:z.enum(['table','board']),columns:z.array(column).min(1).max(10).optional()}).strict()
   const v=parse(z.object({id:uuid.optional(),version:positive.optional(),name,shared:z.boolean(),configuration:config}).strict(),e.values)
   if(v.configuration.columns&&new Set(v.configuration.columns).size!==v.configuration.columns.length)return fail(400,'Columns must be unique')
   const old=v.id?await tx.savedDealView.findFirst({where:{id:v.id,organizationId:ctx.organizationId}}):null
   if(v.id&&!old) return fail(404,'View unavailable')
   if(old&&old.ownerId!==ctx.user.id&&ctx.grants['pipelines.manage']!=='ORG') return fail(403,'View permission required')
   if((v.shared||old?.shared)&&ctx.grants['pipelines.manage']!=='ORG') return fail(403,'Shared view permission required')
   if(old&&old.version!==v.version) return fail(409,'View version conflict')
   const data={name:v.name,shared:v.shared,configuration:JSON.parse(JSON.stringify(v.configuration)) as Prisma.InputJsonValue}
   const r=old?await tx.savedDealView.update({where:{id:old.id},data:{...data,version:{increment:1}}}):await tx.savedDealView.create({data:{organizationId:ctx.organizationId,ownerId:ctx.user.id,...data}})
   await audit(tx,ctx,'SavedView',r.id,'VIEW_SAVED',{});return {id:r.id,version:r.version}
  }
  return fail(400,'Unknown workspace action')
 },{maxWait:15000,timeout:60000})
}


async function bumpContactRevision(tx:Tx,ctx:Context,id:string,expected:number,reason:string) {
 const changed=await tx.deal.updateMany({where:{id,organizationId:ctx.organizationId,version:expected},data:{version:{increment:1}}})
 if(!changed.count)return fail(409,'Deal version conflict. Reload and compare.')
 await recordRevision(tx,ctx.organizationId,id,ctx.user.id,reason)
}
