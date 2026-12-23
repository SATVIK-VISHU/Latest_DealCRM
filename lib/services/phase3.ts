import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { type Context, HttpError, requireCapability } from '@/lib/security/session'
import { scopedDealWhere } from '@/lib/security/policy'
import { audit, getDeal } from './deals'
import { recordRevision } from './deal-revisions'

const fail=(s:number,m:string):never=>{throw new HttpError(s,m)}
const parse=<T>(schema:z.ZodType<T>,input:unknown):T=>{const r=schema.safeParse(input);return r.success?r.data:fail(400,'Invalid input')}
const uuid=z.string().uuid()
const currency=z.string().length(3).refine(s=>Intl.supportedValuesOf('currency').includes(s))
const amount=z.string().regex(/^\d{1,15}(\.\d{1,4})?$/)
const trigger=z.enum(['DEAL_CREATED','STAGE_CHANGED','CLOSED_WON','CLOSED_LOST','STALLED','CLOSE_APPROACHING','MISSING_NEXT_STEP'])
const condition=z.discriminatedUnion('field',[
 z.object({field:z.literal('amount'),op:z.enum(['gte','lte','eq']),value:amount}).strict(),
 z.object({field:z.literal('stageId'),op:z.literal('eq'),value:uuid}).strict(),
 z.object({field:z.literal('status'),op:z.literal('eq'),value:z.enum(['OPEN','WON','LOST'])}).strict(),
 z.object({field:z.literal('forecast'),op:z.literal('eq'),value:z.enum(['PIPELINE','BEST_CASE','COMMIT','CLOSED','OMITTED'])}).strict()
])
const action=z.discriminatedUnion('type',[
 z.object({type:z.literal('CREATE_TASK'),title:z.string().trim().min(1).max(200),dueDays:z.number().int().min(0).max(365)}).strict(),
 z.object({type:z.literal('NOTIFY'),message:z.string().trim().min(1).max(500)}).strict()
])
const rule=z.object({id:uuid.optional(),version:z.number().int().positive().optional(),name:z.string().trim().min(1).max(120),trigger,conditions:z.array(condition).max(10),actions:z.array(action).min(1).max(5)}).strict()
export async function phase3Command(ctx:Context,raw:unknown) {
 const e=parse(z.object({action:z.string(),id:uuid.optional(),values:z.unknown().optional(),expectedVersion:z.number().int().positive().optional()}).strict(),raw)
 return prisma.$transaction(async tx=>{
  const org=ctx.organizationId
  if(e.action==='workflowPreview') {
   if(ctx.grants['workflows.draft']==='NONE')return fail(403,'Permission required')
   const v=parse(rule,e.values)
   const rows=await tx.deal.findMany({where:{organizationId:org,archivedAt:null,deletedAt:null,pipelineId:{in:await visiblePipelines(ctx)},AND:[scopedDealWhere(ctx.grants['deals.view'],ctx.user.id,ctx.teamIds),scopedDealWhere(ctx.grants['workflows.draft'],ctx.user.id,ctx.teamIds)]},take:1001,select:{id:true,name:true,convertedAmount:true,stageId:true,status:true,forecastCategory:true}})
   if(rows.length>1000)return fail(400,'Preview exceeds 1,000 visible deals')
   const matches=rows.filter(d=>v.conditions.every(c=>{
    if(c.field==='amount'){const n=new Prisma.Decimal(c.value);return c.op==='gte'?d.convertedAmount.gte(n):c.op==='lte'?d.convertedAmount.lte(n):d.convertedAmount.eq(n)}
    return (c.field==='stageId'?d.stageId:c.field==='status'?d.status:d.forecastCategory)===c.value
   }))
   return {count:matches.length,examples:matches.slice(0,10).map(d=>({id:d.id,name:d.name}))}
  }
  if(e.action==='workflowSave') {
   if(ctx.grants['workflows.draft']==='NONE')return fail(403,'Permission required')
   const v=parse(rule,e.values)
   const old=v.id?await tx.workflowRule.findFirst({where:{id:v.id,organizationId:org}}):null
   if(v.id&&!old)return fail(404,'Rule unavailable')
   if(old&&ctx.grants['workflows.draft']!=='ORG'&&old.createdById!==ctx.user.id)return fail(403,'Rule unavailable')
   if(old&&old.version!==v.version)return fail(409,'Rule version conflict')
   if(old?.isActive)return fail(409,'Disable the rule before editing')
   for(const c of v.conditions)if(c.field==='stageId'&&!await tx.pipelineStage.findFirst({where:{id:c.value,organizationId:org}}))return fail(400,'Stage unavailable')
   const data={name:v.name,trigger:v.trigger,conditions:v.conditions,actions:v.actions}
   const r=old?await tx.workflowRule.updateMany({where:{id:old.id,organizationId:org,version:old.version,isActive:false},data:{...data,version:{increment:1}}}):null
   if(r&&!r.count)return fail(409,'Rule version conflict')
   const id=old?old.id:(await tx.workflowRule.create({data:{organizationId:org,createdById:ctx.user.id,...data}})).id
   await audit(tx,ctx,'Workflow',id,'WORKFLOW_SAVED',{})
   return {id}
  }
  if(e.action==='workflowActivate'&&e.id) {
   requireCapability(ctx,'workflows.activate')
   const v=parse(z.object({active:z.boolean()}).strict(),e.values)
   const r=await tx.workflowRule.updateMany({where:{id:e.id,organizationId:org,version:e.expectedVersion},data:{isActive:v.active,activatedById:v.active?ctx.user.id:null,version:{increment:1}}})
   if(!r.count)return fail(409,'Rule version conflict')
   await audit(tx,ctx,'Workflow',e.id,v.active?'WORKFLOW_PUBLISHED':'WORKFLOW_DISABLED',{})
   return {id:e.id}
  }
  if(e.action==='workflowReplay'&&e.id) {
   requireCapability(ctx,'workflows.replay')
   const event=await tx.outboxEvent.findFirst({where:{id:e.id,organizationId:org,status:'DEAD'}})
   if(!event)return fail(404,'Dead event unavailable')
   await getDeal(tx,ctx,event.aggregateId,'deals.view')
   // Requeue the original event. Existing successful executions remain deduplicated.
   const r=await tx.outboxEvent.updateMany({where:{id:event.id,organizationId:org,status:'DEAD'},data:{status:'PENDING',attempts:0,availableAt:new Date(),leaseToken:null,leaseUntil:null}})
   if(!r.count)return fail(409,'Only dead events can be replayed')
   await audit(tx,ctx,'OutboxEvent',event.id,'WORKFLOW_REPLAYED',{eventId:event.id});return {id:event.id}
  }
  if(e.action==='currencySettings') {
   requireCapability(ctx,'currency.manage')
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'pipeline:'+org},0))`
   const v=parse(z.object({reporting:currency,defaultCurrency:currency,enabled:z.array(currency).min(1).max(20),confirmRevalue:z.boolean().optional()}).strict(),e.values)
   const enabled=[...new Set(v.enabled)]
   if(!enabled.includes(v.reporting)||!enabled.includes(v.defaultCurrency))return fail(400,'Include both default currencies')
   const current=await tx.organization.findUniqueOrThrow({where:{id:org}})
   if(current.reportingCurrency!==v.reporting) {
    const deals=await tx.deal.findMany({where:{organizationId:org},take:2001})
    if(deals.length&&!v.confirmRevalue)return fail(409,'Confirm revaluation of existing deals')
    if(deals.length>2000)return fail(409,'Large workspaces require an assisted financial migration')
    for(const d of deals) {
     const fx=d.currency===v.reporting?null:await tx.workspaceExchangeRate.findFirst({where:{organizationId:org,baseCurrency:d.currency,quoteCurrency:v.reporting,effectiveAt:{lte:new Date()}},orderBy:{effectiveAt:'desc'}})
     if(d.currency!==v.reporting&&!fx)return fail(400,'A rate is missing for the new reporting currency')
     if(fx?.provider==='ECB'&&Date.now()-fx.effectiveAt.getTime()>7*86400000)return fail(400,'An exchange rate is stale')
     const rate=fx?.rate??new Prisma.Decimal(1), converted=d.amount.mul(rate).toDecimalPlaces(4,Prisma.Decimal.ROUND_HALF_UP)
     if(converted.gte('1000000000000000'))return fail(400,'Converted amount exceeds supported precision')
     await recordRevision(tx,org,d.id,null,'BASELINE',true)
     await tx.deal.update({where:{id:d.id},data:{reportingCurrency:v.reporting,exchangeRateUsed:rate,exchangeRateTimestamp:fx?.effectiveAt??new Date(),exchangeRateSource:fx?.provider??'IDENTITY',convertedAmount:converted,weightedConvertedAmount:converted.mul(d.probability).div(100).toDecimalPlaces(4,Prisma.Decimal.ROUND_HALF_UP),version:{increment:1}}})
     await recordRevision(tx,org,d.id,ctx.user.id,'REPORTING_CURRENCY_REVALUED')
     await audit(tx,ctx,'Deal',d.id,'REPORTING_CURRENCY_REVALUED',{previousCurrency:d.reportingCurrency,previousAmount:d.convertedAmount.toString(),currency:v.reporting,amount:converted.toString()})
    }
   }
   const used=await tx.deal.findMany({where:{organizationId:org},distinct:['currency'],select:{currency:true}})
   if(used.some(d=>!enabled.includes(d.currency)))return fail(400,'A currency used by existing deals cannot be disabled')
   await tx.organization.update({where:{id:org},data:{reportingCurrency:v.reporting,defaultDealCurrency:v.defaultCurrency,enabledCurrencies:enabled}})
   await audit(tx,ctx,'Organization',org,'CURRENCY_SETTINGS_CHANGED',v);return {id:org}
  }
  if(e.action==='quota') {
   requireCapability(ctx,'currency.manage')
   const v=parse(z.object({ownerId:uuid,start:z.iso.date(),end:z.iso.date(),currency,amount}).strict().refine(v=>v.start<=v.end&&new Prisma.Decimal(v.amount).gt(0)),e.values)
   const member=await tx.organizationMember.findFirst({where:{organizationId:org,userId:v.ownerId,isActive:true}})
   if(!member)return fail(400,'Owner unavailable')
   if(await tx.salesQuota.findFirst({where:{organizationId:org,ownerId:v.ownerId,periodStart:{lte:new Date(v.end)},periodEnd:{gte:new Date(v.start)}}}))return fail(409,'Quota periods overlap')
   const r=await tx.salesQuota.create({data:{organizationId:org,ownerId:v.ownerId,periodStart:new Date(v.start),periodEnd:new Date(v.end),currency:v.currency,targetAmount:v.amount}})
   await audit(tx,ctx,'Quota',r.id,'QUOTA_CREATED',v);return {id:r.id}
  }
  if(e.action==='notificationRead') {
   const v=parse(z.object({id:uuid.optional()}).strict(),e.values)
   const scope=scopedDealWhere(ctx.grants['deals.view'],ctx.user.id,ctx.teamIds)
   await tx.notification.updateMany({where:{organizationId:org,userId:ctx.user.id,readAt:null,...(v.id?{id:v.id}:{}),deal:{...scope,pipelineId:{in:await visiblePipelines(ctx)},archivedAt:null,deletedAt:null}},data:{readAt:new Date()}})
   return {ok:true}
  }
  if(e.action==='enrichmentRetry'&&e.id) {
   const d=await getDeal(tx,ctx,e.id,'deals.edit')
   const c=await tx.company.findFirst({where:{id:d.companyId,organizationId:org,deletedAt:null}})
   if(!c?.normalizedDomain)return fail(400,'Company has no website domain')
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${org+':enrich:'+c.id}, 0))`
   const last=await tx.companyEnrichmentJob.findFirst({where:{organizationId:org,companyId:c.id},orderBy:{generation:'desc'}})
   const j=await tx.companyEnrichmentJob.create({data:{organizationId:org,companyId:c.id,domain:c.normalizedDomain,generation:(last?.generation??0)+1}})
   await tx.company.update({where:{id:c.id},data:{enrichmentStatus:'PENDING',version:{increment:1}}})
   await audit(tx,ctx,'Company',c.id,'ENRICHMENT_REQUESTED',{});return {id:j.id}
  }
  return fail(400,'Unknown Phase 3 action')
 },{timeout:30000})
}
export async function readPhase3(ctx:Context,params:URLSearchParams) {
 const org=ctx.organizationId,view=params.get('view')||'reports'
 if(view==='health'||view==='enrichment') {
  const id=parse(uuid,params.get('deal'))
  const d=await getDeal(prisma,ctx,id,'deals.view')
  if(view==='health') {
   const alerts=await prisma.dealAlert.findMany({where:{organizationId:org,dealId:id},orderBy:{createdAt:'desc'},take:50})
   return {score:d.healthScore,computedAt:d.healthComputedAt,alerts}
  }
  const company=await prisma.company.findFirstOrThrow({where:{organizationId:org,id:d.companyId}})
  const jobs=await prisma.companyEnrichmentJob.findMany({where:{organizationId:org,companyId:company.id},orderBy:[{generation:'desc'},{createdAt:'desc'}],take:20,select:{id:true,status:true,attempts:true,createdAt:true,completedAt:true,errorCode:true,resultMetadata:true}})
  return {status:company.enrichmentStatus,metadata:company.scrapedMetadata,expiresAt:company.enrichmentExpiresAt,jobs}
 }
 if(view==='notifications') {
  const where={organizationId:org,userId:ctx.user.id,deal:{...scopedDealWhere(ctx.grants['deals.view'],ctx.user.id,ctx.teamIds),pipelineId:{in:await visiblePipelines(ctx)},archivedAt:null,deletedAt:null}}
  const [rows,unread]=await Promise.all([prisma.notification.findMany({where,orderBy:{createdAt:'desc'},take:100,include:{deal:{select:{name:true,pipelineId:true}}}}),prisma.notification.count({where:{...where,readAt:null}})])
  return {rows,unread}
 }
 if(view==='workflows') {
  if(ctx.grants['workflows.view']==='NONE')return fail(403,'Permission required')
  
  const allowed=await visiblePipelines(ctx)
  const dealScope={...scopedDealWhere(ctx.grants['deals.view'],ctx.user.id,ctx.teamIds),pipelineId:{in:allowed},archivedAt:null,deletedAt:null}
  const [rules,logs]=await Promise.all([prisma.workflowRule.findMany({where:{organizationId:org,...(ctx.grants['workflows.view']==='ORG'?{}:{createdById:ctx.user.id})},orderBy:{createdAt:'desc'}}),prisma.workflowExecutionLog.findMany({where:{organizationId:org,deal:dealScope},orderBy:{createdAt:'desc'},take:50})])
  const dead=ctx.grants['workflows.replay']==='ORG'?await prisma.outboxEvent.findMany({where:{organizationId:org,status:'DEAD',aggregateId:{in:(await prisma.deal.findMany({where:{organizationId:org,...dealScope},select:{id:true}})).map(d=>d.id)}},take:50,orderBy:{createdAt:'desc'},select:{id:true,eventType:true,createdAt:true,lastError:true}}):[]
  return {rules,logs,dead}
 }
 if(view==='settings') {
  const [organization,quotas]=await Promise.all([prisma.organization.findUniqueOrThrow({where:{id:org}}),prisma.salesQuota.findMany({where:{organizationId:org,...(ctx.grants['analytics.view']==='ORG'||ctx.grants['currency.manage']==='ORG'?{}:{ownerId:ctx.user.id})}})])
  return {organization:{reportingCurrency:organization.reportingCurrency,defaultDealCurrency:organization.defaultDealCurrency,enabledCurrencies:organization.enabledCurrencies},quotas}
 }
 if(view==='operations') {
  if(ctx.grants['workflows.replay']!=='ORG'&&ctx.grants['currency.manage']!=='ORG')return fail(403,'Permission required')
  const [events,jobs,fx]=await Promise.all([
   prisma.outboxEvent.groupBy({by:['status'],where:{organizationId:org},_count:{_all:true}}),
   prisma.companyEnrichmentJob.groupBy({by:['status'],where:{organizationId:org},_count:{_all:true}}),
   prisma.fxRefreshRun.findFirst({where:{provider:'ECB'},orderBy:{startedAt:'desc'}})
  ])
  return {events,jobs,fx}
 }
 if(ctx.grants['analytics.view']==='NONE')return fail(403,'Permission required')
 const now=new Date()
 const from=params.get('from')||now.getUTCFullYear()+'-01-01',to=params.get('to')||(now.getUTCFullYear()+'-12-31')
 if(!z.iso.date().safeParse(from).success||!z.iso.date().safeParse(to).success||from>to)return fail(400,'Invalid reporting period')
 const pipeline=params.get('pipeline'),owner=params.get('owner'),team=params.get('team')
 if([pipeline,owner,team].some(v=>v&&!uuid.safeParse(v).success))return fail(400,'Invalid report filter')
 const allowed=await visiblePipelines(ctx)
 const where:Prisma.DealWhereInput={organizationId:org,deletedAt:null,archivedAt:null,pipelineId:{in:pipeline?[...allowed.filter(p=>p===pipeline)]:allowed},AND:[scopedDealWhere(ctx.grants['analytics.view'],ctx.user.id,ctx.teamIds),scopedDealWhere(ctx.grants['deals.view'],ctx.user.id,ctx.teamIds)],...(owner?{ownerId:owner}:{}),...(team?{teamId:team}:{})}
 if(view==='reportDeals') {
  const cohort=params.get('cohort')||'open',stage=params.get('stage'),category=params.get('category')
  if(!['open','won','lost','unscheduled'].includes(cohort)||stage&&!uuid.safeParse(stage).success||category&&!['PIPELINE','BEST_CASE','COMMIT','CLOSED','OMITTED'].includes(category))return fail(400,'Invalid drill-down filter')
  const start=new Date(from+'T00:00:00Z'),end=new Date(new Date(to+'T00:00:00Z').getTime()+86400000)
  const dateRange={gte:start,lt:end}
  const cohortWhere:Prisma.DealWhereInput=cohort==='won'||cohort==='lost'?{status:cohort==='won'?'WON':'LOST',actualCloseAt:dateRange}:
   cohort==='unscheduled'?{status:'OPEN',expectedCloseDate:null,revisedCloseDate:null}:
   {status:'OPEN',OR:[{revisedCloseDate:dateRange},{revisedCloseDate:null,expectedCloseDate:dateRange}]}
  const cursor=params.get('cursor')
  if(cursor&&!uuid.safeParse(cursor).success)return fail(400,'Invalid cursor')
  const rows=await prisma.deal.findMany({where:{AND:[where,cohortWhere,...(stage?[{stageId:stage}]:[]),...(category?[{forecastCategory:category as Prisma.EnumForecastCategoryFilter['equals']}]:[]),...(cursor?[{id:{gt:cursor}}]:[])]},orderBy:{id:'asc'},take:51,select:{id:true,name:true,status:true,currency:true,amount:true,reportingCurrency:true,convertedAmount:true,weightedConvertedAmount:true,owner:{select:{user:{select:{name:true}}}}}})
  return {items:rows.slice(0,50).map(d=>({...d,amount:d.amount.toString(),convertedAmount:d.convertedAmount.toString(),weightedConvertedAmount:d.weightedConvertedAmount.toString()})),nextCursor:rows.length>50?rows[49].id:null}
 }
 const rows=await prisma.deal.findMany({where,take:20001,include:{owner:{include:{user:{select:{name:true}}}},stage:true,inverseDealStageHistory_deal:true}})
 if(rows.length>20000)return fail(400,'Narrow the reporting filters')
 const start=new Date(from+'T00:00:00Z'),end=new Date(new Date(to+'T00:00:00Z').getTime()+86400000)
 const inPeriod=(d:Date|null)=>!!d&&d>=start&&d<end
 const closed=rows.filter(d=>d.status!=='OPEN'&&inPeriod(d.actualCloseAt))
 const open=rows.filter(d=>d.status==='OPEN'&&inPeriod(d.revisedCloseDate??d.expectedCloseDate))
 const won=closed.filter(d=>d.status==='WON'),lost=closed.filter(d=>d.status==='LOST')
 const sum=(ds:typeof rows,field:'convertedAmount'|'weightedConvertedAmount')=>ds.reduce((n,d)=>n.add(d[field]),new Prisma.Decimal(0)).toFixed(4)
 const categories=['PIPELINE','BEST_CASE','COMMIT','CLOSED','OMITTED'].map(category=>({category,count:open.filter(d=>d.forecastCategory===category).length,amount:sum(open.filter(d=>d.forecastCategory===category),'convertedAmount')}))
 const owners=[...new Set([...open,...closed].map(d=>d.ownerId))].map(id=>{const ds=won.filter(d=>d.ownerId===id);return {id,name:rows.find(d=>d.ownerId===id)?.owner.user.name,count:ds.length,won:sum(ds,'convertedAmount')}})
 const stages=[...new Set(open.map(d=>d.stageId))].map(id=>{const ds=open.filter(d=>d.stageId===id);return {id,name:ds[0].stage.name,count:ds.length,amount:sum(ds,'convertedAmount')}})
 const months=[...new Set(won.map(d=>d.actualCloseAt!.toISOString().slice(0,7)))].sort().map(month=>({month,amount:sum(won.filter(d=>d.actualCloseAt!.toISOString().startsWith(month)),'convertedAmount')}))
 const durations=closed.map(d=>Math.max(0,(d.actualCloseAt!.getTime()-d.createdAt.getTime())/86400000))
 const dwell=rows.flatMap(d=>d.inverseDealStageHistory_deal).filter(h=>h.exitedAt&&inPeriod(h.exitedAt)).map(h=>({stageId:h.toStageId,seconds:h.durationSeconds??0}))
 const quotas=await prisma.salesQuota.findMany({where:{organizationId:org,periodStart:{lte:new Date(to)},periodEnd:{gte:new Date(from)},...(ctx.grants['analytics.view']==='ORG'?{}:{ownerId:{in:[...new Set(rows.map(d=>d.ownerId))]}})}})
 const quotaRows=quotas.map(q=>{
  const comparable=!pipeline&&!team&&q.currency===ctx.member.organization.reportingCurrency&&q.periodStart>=start&&q.periodEnd<end
  const actual=comparable?sum(won.filter(d=>d.ownerId===q.ownerId&&d.actualCloseAt!>=q.periodStart&&d.actualCloseAt!.getTime()<q.periodEnd.getTime()+86400000),'convertedAmount'):null
  return {...q,targetAmount:q.targetAmount.toString(),actual,attainment:actual===null?null:new Prisma.Decimal(actual).div(q.targetAmount).toNumber()}
 })
 return {from,to,timezone:'UTC',currency:ctx.member.organization.reportingCurrency,openCount:open.length,openAmount:sum(open,'convertedAmount'),weighted:sum(open.filter(d=>d.forecastCategory!=='OMITTED'),'weightedConvertedAmount'),wonCount:won.length,lostCount:lost.length,won:sum(won,'convertedAmount'),winRate:closed.length?won.length/closed.length:null,averageWon:won.length?new Prisma.Decimal(sum(won,'convertedAmount')).div(won.length).toFixed(4):null,averageCycleDays:durations.length?durations.reduce((a,b)=>a+b,0)/durations.length:null,unscheduled:rows.filter(d=>d.status==='OPEN'&&!d.revisedCloseDate&&!d.expectedCloseDate).length,categories,owners,stages,months,dwell,quotas:quotaRows,followups:open.filter(d=>!d.nextStep||((d.revisedCloseDate??d.expectedCloseDate)?.getTime()??Infinity)<Date.now()).slice(0,50).map(d=>({id:d.id,name:d.name,healthScore:d.healthScore}))}
}
async function visiblePipelines(ctx:Context) {
 const ps=await prisma.pipeline.findMany({where:{organizationId:ctx.organizationId},include:{inversePipelineTeam_pipeline:true}})
 const admin=ctx.member.profile?.presetRole==='ADMIN'||(!ctx.member.profileId&&ctx.member.role==='ADMIN')
 return ps.filter(p=>admin||!p.inversePipelineTeam_pipeline.length||p.inversePipelineTeam_pipeline.some(t=>ctx.teamIds.includes(t.teamId))).map(p=>p.id)
}
