import { Prisma, type Deal, type PipelineStage } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { HttpError, type Context, requireCapability } from '@/lib/security/session'
import { scopedDealWhere, type Capability, type Scope } from '@/lib/security/policy'
import { createHash, randomUUID } from 'node:crypto'

type Tx = Prisma.TransactionClient
Prisma.Decimal.set({precision:40,rounding:Prisma.Decimal.ROUND_HALF_UP})
const uuid = z.string().uuid()
const text = z.string().trim().min(1).max(200)
const currency = z.string().length(3).transform(s=>s.toUpperCase()).refine(s=>Intl.supportedValuesOf('currency').includes(s))
const decimal = z.string().regex(/^\d{1,15}(\.\d{1,4})?$/)
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T00:00:00Z');return !isNaN(d.getTime())&&d.toISOString().slice(0,10)===s})
const key = z.string().min(8).max(128)
const fail = (status:number,message:string):never=>{throw new HttpError(status,message)}
const parse = <T>(schema:z.ZodType<T>,value:unknown):T=>{const r=schema.safeParse(value);return r.success?r.data:fail(400,'Invalid input')}
const date = (s:string|null|undefined)=>s?new Date(s+'T00:00:00Z'):null
const isoDate = (d:Date|null)=>d?.toISOString().slice(0,10)??null
const money4 = (n:Prisma.Decimal)=>n.toDecimalPlaces(4,Prisma.Decimal.ROUND_HALF_UP)
const digest = (s:string)=>createHash('sha256').update(s).digest('hex')
const scopeFor = (ctx:Context,cap:Capability):Scope=>ctx.grants[cap]
function scoped(ctx:Context,cap:Capability):Prisma.DealWhereInput {
  return {organizationId:ctx.organizationId,...scopedDealWhere(scopeFor(ctx,cap),ctx.user.id,ctx.teamIds)}
}
export async function pipelineAccess(tx:Tx,ctx:Context,id:string,allowArchived=false) {
  const p=await tx.pipeline.findFirst({where:{id,organizationId:ctx.organizationId,...(allowArchived?{}:{isArchived:false})},include:{inversePipelineTeam_pipeline:true,inversePipelineStage_pipeline:{where:{isActive:true},orderBy:{orderIndex:'asc'}}}})
  if(!p) return fail(404,'Pipeline unavailable')
  const admin=ctx.member.profile?.presetRole==='ADMIN'||(!ctx.member.profileId&&ctx.member.role==='ADMIN')
  if(!admin&&p.inversePipelineTeam_pipeline.length&&!p.inversePipelineTeam_pipeline.some(t=>ctx.teamIds.includes(t.teamId))) return fail(404,'Pipeline unavailable')
  return p
}
export async function getDeal(tx:Tx,ctx:Context,id:string,cap:Capability) {
  if(scopeFor(ctx,cap)==='NONE') return fail(403,'Permission required')
  const d=await tx.deal.findFirst({where:{AND:[scoped(ctx,'deals.view'),scoped(ctx,cap),{id,deletedAt:null,archivedAt:null}]}})
  if(!d) return fail(404,'Deal unavailable')
  await pipelineAccess(tx,ctx,d.pipelineId,true)
  return d
}
async function ownerAllowed(tx:Tx,ctx:Context,ownerId:string,teamId:string|null) {
  const m=await tx.organizationMember.findFirst({where:{organizationId:ctx.organizationId,userId:ownerId,isActive:true,user:{isActive:true}}})
  if(!m) return fail(400,'Owner must be an active workspace member')
  if(teamId && !await tx.team.findFirst({where:{id:teamId,organizationId:ctx.organizationId,isActive:true}})) return fail(400,'Team unavailable')
  if(teamId && ctx.grants['deals.assign']!=='ORG'&&!ctx.teamIds.includes(teamId)) return fail(403,'Team assignment is not permitted')
  if(teamId && !await tx.teamMember.findFirst({where:{organizationId:ctx.organizationId,teamId,userId:ownerId}})) return fail(400,'Owner must belong to the selected team')
}
async function assignAllowed(tx:Tx,ctx:Context,ownerId:string,teamId:string|null) {
  await ownerAllowed(tx,ctx,ownerId,teamId)
  if(ownerId===ctx.user.id) return
  const s=ctx.grants['deals.assign']
  if(s==='ORG') return
  if(s==='TEAM' && await tx.teamMember.findFirst({where:{organizationId:ctx.organizationId,userId:ownerId,teamId:{in:ctx.teamIds}}})) return
  return fail(403,'Owner assignment is not permitted')
}
async function companyFor(tx:Tx,ctx:Context,input:{id?:string;name?:string;domain?:string}) {
  if(input.id) {
    const c=await tx.company.findFirst({where:{id:input.id,organizationId:ctx.organizationId,deletedAt:null}})
    return c??fail(404,'Company unavailable')
  }
  if(!input.name) return fail(400,'Company name required')
  let domain:string|null=null
  if(input.domain) {
    try {
      const u=new URL(input.domain.includes('://')?input.domain:'https://'+input.domain)
      if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash) throw Error()
      domain=u.hostname.toLowerCase().replace(/^www\./,'').replace(/\.$/,'')
      if(!/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(domain)) throw Error()
    } catch {return fail(400,'Invalid company domain')}
  }
  if(domain) {
    // Serialize creation for this tenant/domain, including concurrent Quick Add requests.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${ctx.organizationId+':'+domain}, 0))`
    const found=await tx.company.findFirst({where:{organizationId:ctx.organizationId,normalizedDomain:domain,deletedAt:null}})
    if(found) return found
  }
  return tx.company.create({data:{organizationId:ctx.organizationId,name:input.name,domain,normalizedDomain:domain,enrichmentStatus:'NOT_AVAILABLE',sourceType:'MANUAL_QUICK_ADD',isQuickAdd:true}})
}
async function finance(tx:Tx,ctx:Context,amount:string|Prisma.Decimal,code:string,probability:number,reporting?:string) {
  const org=reporting?null:await tx.organization.findUniqueOrThrow({where:{id:ctx.organizationId}})
  const target=reporting??org!.reportingCurrency
  const fx=code===target?null:await tx.workspaceExchangeRate.findFirst({where:{organizationId:ctx.organizationId,baseCurrency:code,quoteCurrency:target,effectiveAt:{lte:new Date()}},orderBy:{effectiveAt:'desc'}})
  if(code!==target&&!fx) return fail(400,'No exchange rate configured for this currency pair')
  const rate=fx?.rate??new Prisma.Decimal(1), a=new Prisma.Decimal(amount), converted=money4(a.mul(rate))
  if(converted.gte('1000000000000000')) return fail(400,'Converted amount exceeds supported precision')
  return {amount:a,currency:code,reportingCurrency:target,probability,exchangeRateUsed:rate,exchangeRateTimestamp:fx?.effectiveAt??new Date(),exchangeRateSource:fx?'WORKSPACE':'IDENTITY',weightedAmount:money4(a.mul(probability).div(100)),convertedAmount:converted,weightedConvertedAmount:money4(converted.mul(probability).div(100))}
}
export async function audit(tx:Tx,ctx:Context,entityType:string,id:string,action:string,changes:Prisma.InputJsonValue) {
  await tx.auditLog.create({data:{organizationId:ctx.organizationId,actorId:ctx.user.id,entityType,entityId:id,action,changes,requestId:randomUUID()}})
}
async function event(tx:Tx,ctx:Context,id:string,type:string) {
  await tx.outboxEvent.create({data:{organizationId:ctx.organizationId,aggregateId:id,eventType:type,payload:{dealId:id,actorId:ctx.user.id}}})
}
async function history(tx:Tx,ctx:Context,d:Deal,stage:PipelineStage,from:string|null,now:Date) {
  if(from) {
    const current=await tx.dealStageHistory.findFirst({where:{organizationId:ctx.organizationId,dealId:d.id,exitedAt:null}})
    if(!current) return fail(409,'Current stage history is missing')
    await tx.dealStageHistory.update({where:{id:current.id},data:{exitedAt:now,durationSeconds:Math.max(0,Math.floor((now.getTime()-current.enteredAt.getTime())/1000))}})
  }
  await tx.dealStageHistory.create({data:{organizationId:ctx.organizationId,dealId:d.id,fromStageId:from,toStageId:stage.id,changedById:ctx.user.id,enteredAt:now,stageTypeSnapshot:stage.stageType,amountSnapshot:d.amount,ownerIdSnapshot:d.ownerId,reportingCurrency:d.reportingCurrency}})
}
function version(actual:number,expected:number) {if(actual!==expected) throw new HttpError(409,'Version conflict. Reload and compare your changes.',{currentVersion:actual})}
async function updateVersion(tx:Tx,ctx:Context,d:Deal,data:Prisma.DealUncheckedUpdateManyInput) {
  const changed=await tx.deal.updateMany({where:{id:d.id,organizationId:ctx.organizationId,version:d.version},data:{...data,version:{increment:1}}})
  if(!changed.count) {const current=await tx.deal.findUnique({where:{id:d.id},select:{version:true}});throw new HttpError(409,'Version conflict. Reload and compare your changes.',{currentVersion:current?.version})}
  return tx.deal.findUniqueOrThrow({where:{id:d.id}})
}
const companyInput=z.object({id:uuid.optional(),name:text.optional(),domain:z.string().max(300).optional()}).strict()
const createInput=z.object({name:text,company:companyInput,pipelineId:uuid,stageId:uuid,ownerId:uuid.optional(),teamId:uuid.nullable().optional(),description:z.string().max(10000).optional(),amount:decimal,currency,expectedCloseDate:dateOnly.nullable().optional(),nextStep:z.string().max(2000).optional(),nextStepDueAt:dateOnly.nullable().optional(),customFields:z.record(uuid,z.unknown()).optional(),idempotencyKey:key}).strict()
const editInput=z.object({name:text.optional(),company:companyInput.optional(),ownerId:uuid.optional(),teamId:uuid.nullable().optional(),description:z.string().max(10000).nullable().optional(),amount:decimal.optional(),currency:currency.optional(),expectedCloseDate:dateOnly.nullable().optional(),revisedCloseDate:dateOnly.nullable().optional(),nextStep:z.string().max(2000).nullable().optional(),nextStepDueAt:dateOnly.nullable().optional()}).strict()
const transitionInput=z.object({stageId:uuid,pipelineId:uuid.optional(),lostReason:z.string().trim().max(2000).optional(),expectedVersion:z.number().int().positive(),idempotencyKey:key}).strict()
async function idempotent(tx:Tx,ctx:Context,k:string,request:unknown,fn:()=>Promise<{id:string;version:number}>) {
  const requestHash=digest(JSON.stringify(request))
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${ctx.organizationId+':'+ctx.user.id+':'+k}, 0))`
  const prior=await tx.idempotencyRecord.findUnique({where:{organizationId_actorId_key:{organizationId:ctx.organizationId,actorId:ctx.user.id,key:k}}})
  if(prior && prior.expiresAt>new Date()) {
    if(prior.requestHash!==requestHash) return fail(409,'Idempotency key reused for a different request')
    return prior.response
  }
  if(prior) await tx.idempotencyRecord.delete({where:{id:prior.id}})
  const result=await fn()
  await tx.idempotencyRecord.create({data:{organizationId:ctx.organizationId,actorId:ctx.user.id,key:k,requestHash,response:result,expiresAt:new Date(Date.now()+86400000)}})
  return result
}
async function lockPipelines(tx:Tx,ctx:Context) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${'pipeline:'+ctx.organizationId}, 0))`
}
export async function dealCommand(ctx:Context,raw:unknown) {
  const envelope=parse(z.object({action:z.string(),id:uuid.optional(),values:z.unknown().optional(),expectedVersion:z.number().int().positive().optional()}).strict(),raw)
  const {action,id,values,expectedVersion}=envelope
  return prisma.$transaction(async tx=>{
    if(action==='create') {
      if(ctx.grants['deals.create']==='NONE'||ctx.grants['deals.view']==='NONE') return fail(403,'Permission required')
      const v=parse(createInput,values)
      return idempotent(tx,ctx,v.idempotencyKey,{action,values:v},async()=>{
        await lockPipelines(tx,ctx)
        const p=await pipelineAccess(tx,ctx,v.pipelineId)
        const s=p.inversePipelineStage_pipeline.find(s=>s.id===v.stageId&&s.stageType==='OPEN')
        if(!s) return fail(400,'Choose an active open stage')
        const ownerId=v.ownerId??ctx.user.id,teamId=v.teamId??null
        if(ctx.grants['deals.create']==='OWN'&&ownerId!==ctx.user.id) return fail(403,'Create scope exceeded')
        if(ctx.grants['deals.create']==='TEAM'&&ownerId!==ctx.user.id&&(!teamId||!ctx.teamIds.includes(teamId))) return fail(403,'Create scope exceeded')
        await assignAllowed(tx,ctx,ownerId,teamId)
        const company=await companyFor(tx,ctx,v.company)
        const f=await finance(tx,ctx,v.amount,v.currency,s.defaultProbability)
        const d=await tx.deal.create({data:{organizationId:ctx.organizationId,name:v.name,companyId:company.id,pipelineId:p.id,stageId:s.id,ownerId,teamId,description:v.description,expectedCloseDate:date(v.expectedCloseDate),nextStep:v.nextStep,nextStepDueAt:date(v.nextStepDueAt),forecastCategory:s.forecastCategory,...f}})
        const definitions=await tx.customFieldDefinition.findMany({where:{organizationId:ctx.organizationId,isActive:true}})
        const supplied=v.customFields??{}
        if(Object.keys(supplied).some(id=>!definitions.some(f=>f.id===id))||definitions.some(f=>f.isRequired&&(supplied[f.id]===undefined||supplied[f.id]===null))) return fail(400,'Complete all required custom fields')
        for(const f of definitions) if(supplied[f.id]!==undefined&&supplied[f.id]!==null) {
          const x=supplied[f.id], data:Prisma.CustomFieldValueUncheckedCreateInput={organizationId:ctx.organizationId,dealId:d.id,fieldId:f.id}
          const options=Array.isArray(f.options)?f.options as string[]:[]
          if(f.type==='TEXT') data.valueText=parse(z.string().max(10000),x)
          if(f.type==='URL') data.valueText=parse(z.url().max(2000).refine(s=>/^https?:/.test(s)),x)
          if(f.type==='NUMBER') data.valueNumber=new Prisma.Decimal(parse(decimal,x))
          if(f.type==='DATE') data.valueDate=date(parse(dateOnly,x))
          if(f.type==='BOOLEAN') data.valueBoolean=parse(z.boolean(),x)
          if(f.type==='SELECT') data.valueText=parse(z.string().refine(s=>options.includes(s)),x)
          if(f.type==='MULTI_SELECT') data.valueJson=parse(z.array(z.string().refine(s=>options.includes(s))).max(100),x)
          await tx.customFieldValue.create({data})
        }
        await history(tx,ctx,d,s,null,d.createdAt)
        await audit(tx,ctx,'Deal',d.id,'DEAL_CREATED',{version:d.version})
        await event(tx,ctx,d.id,'DEAL_CREATED')
        return {id:d.id,version:d.version}
      })
    }
    if(!id) return fail(400,'Deal ID required')
    if(action==='transition') {
      const v=parse(transitionInput,values)
      return idempotent(tx,ctx,v.idempotencyKey,{action,id,values:v},async()=>{
        await lockPipelines(tx,ctx)
        const d=await getDeal(tx,ctx,id,'deals.transition')
        version(d.version,v.expectedVersion)
        if(d.status!=='OPEN') {
          const can=await getDeal(tx,ctx,id,'deals.reopen')
          if(can.status!=='OPEN' && !v.stageId) return fail(400,'Stage required')
        }
        const pipelineId=v.pipelineId??d.pipelineId
        if(pipelineId!==d.pipelineId) {
          await getDeal(tx,ctx,id,'deals.edit')
        }
        const p=await pipelineAccess(tx,ctx,pipelineId)
        const s=p.inversePipelineStage_pipeline.find(s=>s.id===v.stageId)
        if(!s) return fail(400,'Stage does not belong to pipeline')
        if(s.id===d.stageId) return fail(400,'Deal is already in this stage')
        if(d.status!=='OPEN'&&s.stageType!=='OPEN') return fail(400,'Reopen into an open stage first')
        if(s.stageType==='LOST'&&!v.lostReason?.trim()) return fail(400,'Loss reason required')
        const now=new Date(),prob=s.defaultProbability
        const f={probability:prob,weightedAmount:money4(d.amount.mul(prob).div(100)),weightedConvertedAmount:money4(d.convertedAmount.mul(prob).div(100))}
        const result=await updateVersion(tx,ctx,d,{...f,pipelineId,stageId:s.id,status:s.stageType,forecastCategory:s.forecastCategory,probabilityOverride:null,actualCloseAt:s.stageType==='OPEN'?null:now,closedById:s.stageType==='OPEN'?null:ctx.user.id,lostReason:s.stageType==='LOST'?v.lostReason:null,lastStageChangedAt:now,reopenedCount:d.status==='OPEN'?d.reopenedCount:{increment:1}})
        await history(tx,ctx,result,s,d.stageId,now)
        await audit(tx,ctx,'Deal',id,'STAGE_CHANGED',{from:d.stageId,to:s.id,version:result.version,status:result.status,lossReason:result.lostReason,closedById:result.closedById,actualCloseAt:result.actualCloseAt?.toISOString()??null})
        await event(tx,ctx,id,s.stageType==='WON'?'CLOSED_WON':s.stageType==='LOST'?'CLOSED_LOST':'STAGE_CHANGED')
        return {id,version:result.version}
      })
    }
    if(action==='update') {
      const d=await getDeal(tx,ctx,id,'deals.edit')
      version(d.version,expectedVersion??0)
      const v=parse(editInput,values)
      if(d.status!=='OPEN'&&(v.amount!==undefined||v.currency!==undefined)) {
        if(ctx.grants['deals.reopen']!=='ORG') return fail(403,'Closed financial corrections require organization permission')
      }
      const data:Prisma.DealUncheckedUpdateManyInput={}
      if(v.name!==undefined)data.name=v.name
      if(v.description!==undefined)data.description=v.description
      if(v.nextStep!==undefined)data.nextStep=v.nextStep
      if(v.nextStepDueAt!==undefined)data.nextStepDueAt=date(v.nextStepDueAt)
      if(v.expectedCloseDate!==undefined) {
        const next=date(v.expectedCloseDate)
        if(d.expectedCloseDate&&d.expectedCloseDate.getTime()!==next?.getTime()) return fail(400,'Preserve the baseline close date. Use the revised close date.')
        data.expectedCloseDate=next
      }
      if(v.revisedCloseDate!==undefined)data.revisedCloseDate=date(v.revisedCloseDate)
      if(v.company)data.companyId=(await companyFor(tx,ctx,v.company)).id
      if(v.ownerId!==undefined||v.teamId!==undefined) {
        await getDeal(tx,ctx,id,'deals.assign')
        const ownerId=v.ownerId??d.ownerId,teamId=v.teamId===undefined?d.teamId:v.teamId
        await assignAllowed(tx,ctx,ownerId,teamId);data.ownerId=ownerId;data.teamId=teamId
      }
      if(v.amount!==undefined||v.currency!==undefined) Object.assign(data,await finance(tx,ctx,v.amount??d.amount,v.currency??d.currency,d.probability,d.reportingCurrency))
      const result=await updateVersion(tx,ctx,d,data)
      const changed:Record<string,unknown>={}
      for(const k of Object.keys(data)) {
        const field=k as keyof Deal
        if(field in d) changed[k]={before:d[field],after:result[field]}
      }
      await audit(tx,ctx,'Deal',id,'DEAL_UPDATED',{changes:JSON.parse(JSON.stringify(changed)),version:result.version})
      await event(tx,ctx,id,'DEAL_UPDATED')
      return {id,version:result.version}
    }
    if(action==='archive') {
      const d=await getDeal(tx,ctx,id,'deals.archive');version(d.version,expectedVersion??0)
      const result=await updateVersion(tx,ctx,d,{archivedAt:new Date()})
      await audit(tx,ctx,'Deal',id,'DEAL_ARCHIVED',{version:result.version});await event(tx,ctx,id,'DEAL_ARCHIVED')
      return {id,version:result.version}
    }
    return fail(400,'Unknown deal action')
  },{maxWait:15000,timeout:60000})
}

