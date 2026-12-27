'use strict'
const {PrismaClient}=require('@prisma/client')
const {randomUUID}=require('node:crypto')
const {fetchWebsite,extractMetadata}=require('../lib/website-enrichment.cjs')
const {preset,validateGrants,scopedDealWhere}=require('../lib/security/policy.ts')
const {refreshRates}=require('../lib/ecb-rates.cjs')
const db=new PrismaClient()
const DAY=86400000, LEASE=60000, MAX=5
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const backoff=n=>Math.min(3600000,1000*2**Math.min(n,12))+Math.floor(Math.random()*1000)
async function claimEvent() {
 const token=randomUUID()
 const rows=await db.$queryRaw`
  UPDATE "OutboxEvent" SET status='PROCESSING', "leaseToken"=${token}::uuid,
   "leaseUntil"=now()+interval '60 seconds', attempts=attempts+1, "updatedAt"=now()
  WHERE id IN (SELECT id FROM "OutboxEvent" WHERE
   (status='PENDING' AND "availableAt"<=now()) OR
   (status='PROCESSING' AND "leaseUntil"<now())
   ORDER BY "availableAt", id FOR UPDATE SKIP LOCKED LIMIT 1)
  RETURNING *`
 return rows[0]
}
async function claimCompany() {
 const token=randomUUID()
 const rows=await db.$queryRaw`
  UPDATE "CompanyEnrichmentJob" SET status='RUNNING', "leaseToken"=${token}::uuid,
   "leaseUntil"=now()+interval '60 seconds', attempts=attempts+1, "startedAt"=now(), "updatedAt"=now()
  WHERE id IN (SELECT id FROM "CompanyEnrichmentJob" WHERE
   (status IN ('PENDING','RETRYING') AND "availableAt"<=now()) OR
   (status='RUNNING' AND "leaseUntil"<now())
   ORDER BY "availableAt", id FOR UPDATE SKIP LOCKED LIMIT 1)
  RETURNING *`
 return rows[0]
}
async function enrich(job) {
 try {
  if(job.attempts>MAX)throw Error('Attempts exhausted')
  const company=await db.company.findFirst({where:{id:job.companyId,organizationId:job.organizationId,deletedAt:null}})
  if(!company||company.normalizedDomain!==job.domain) {
   await db.companyEnrichmentJob.updateMany({where:{id:job.id,leaseToken:job.leaseToken},data:{status:'CANCELLED',leaseToken:null,leaseUntil:null}})
   return
  }
  let result
  try {result=await fetchWebsite('https://'+job.domain)} catch(first) {
   // HTTP is never used as an automatic downgrade from HTTPS.
   throw first
  }
  const metadata=extractMetadata(result.body,result.url)
  const status=metadata.description?'COMPLETED':metadata.title?'PARTIAL':'NOT_AVAILABLE'
  await db.$transaction(async tx=>{
   const owned=await tx.companyEnrichmentJob.updateMany({where:{id:job.id,leaseToken:job.leaseToken,status:'RUNNING'},data:{status:status==='NOT_AVAILABLE'?'NOT_AVAILABLE':'COMPLETED',extractor:'HTML',httpStatus:result.status,resultMetadata:metadata,completedAt:new Date(),leaseToken:null,leaseUntil:null}})
   if(!owned.count)return
   const current=await tx.company.findFirst({where:{id:job.companyId,organizationId:job.organizationId,normalizedDomain:job.domain,deletedAt:null}})
   const newest=await tx.companyEnrichmentJob.findFirst({where:{companyId:job.companyId,organizationId:job.organizationId},orderBy:[{generation:'desc'},{createdAt:'desc'}]})
   if(!current||newest?.id!==job.id)return
   const manual=new Set(current.manualFields)
   await tx.company.updateMany({where:{id:current.id,organizationId:job.organizationId,version:current.version},data:{
    enrichmentStatus:status,scrapedMetadata:metadata,confidenceScore:metadata.confidence,sourceType:'PUBLIC_WEBSITE',
    ...(!manual.has('description')&&metadata.description?{description:metadata.description}:{}),
    lastEnrichedAt:new Date(),enrichmentExpiresAt:new Date(Date.now()+30*DAY),version:{increment:1}
   }})
  })
 } catch(e) {
  const dead=job.attempts>=MAX
  await db.$transaction(async tx=>{
   const r=await tx.companyEnrichmentJob.updateMany({where:{id:job.id,leaseToken:job.leaseToken},data:{status:dead?'FAILED':'RETRYING',errorCode:'FETCH_FAILED',errorDetails:'Website fetch or processing failed',availableAt:new Date(Date.now()+backoff(job.attempts)),leaseToken:null,leaseUntil:null,...(dead?{completedAt:new Date()}:{})}})
   if(r.count&&dead) {
    const latest=await tx.companyEnrichmentJob.findFirst({where:{organizationId:job.organizationId,companyId:job.companyId},orderBy:[{generation:'desc'},{createdAt:'desc'}]})
    if(latest?.id===job.id)await tx.company.updateMany({where:{id:job.companyId,organizationId:job.organizationId},data:{enrichmentStatus:'FAILED'}})
   }
  })
 }
}
async function memberCan(tx,org,user,deal,cap) {
 const m=await tx.organizationMember.findFirst({where:{organizationId:org,userId:user,isActive:true,user:{isActive:true}},include:{profile:true,inverseTeamMember_member:{include:{team:true}}}})
 if(!m)return false
 const grants=m.profile?validateGrants(m.profile.grants):preset(m.role)
 if(grants[cap]==='NONE'||grants['deals.view']==='NONE')return false
 const teams=m.inverseTeamMember_member.filter(t=>t.team.isActive).map(t=>t.teamId)
 const matches=s=>s==='ORG'||s==='OWN'&&deal.ownerId===user||s==='TEAM'&&(deal.ownerId===user||teams.includes(deal.teamId))
 if(!matches(grants[cap])||!matches(grants['deals.view']))return false
 const access=await tx.pipelineTeam.findMany({where:{organizationId:org,pipelineId:deal.pipelineId},select:{teamId:true}})
 return m.profile?.presetRole==='ADMIN'||(!m.profileId&&m.role==='ADMIN')||!access.length||access.some(t=>teams.includes(t.teamId))
}
function riskReasons(deal,now,stage,contactCount) {
 if(deal.status!=='OPEN'||deal.archivedAt||deal.deletedAt)return []
 const end=deal.revisedCloseDate||deal.expectedCloseDate
 const stale=stage?.rottingThresholdDays
 return [
  ...(stale && now-deal.lastStageChangedAt>=stale*DAY?[{type:'STALLED',points:25,severity:'WARNING',message:'Deal has exceeded the stage inactivity threshold.'}]:[]),
  ...(!deal.nextStep?.trim()?[{type:'MISSING_NEXT_STEP',points:20,severity:'WARNING',message:'No next step is recorded.'}]:[]),
  ...(end && end.toISOString().slice(0,10)<now.toISOString().slice(0,10)?[{type:'OVERDUE_CLOSE',points:30,severity:'CRITICAL',message:'Expected close date has passed.'}]:[]),
  ...(contactCount<2?[{type:'SINGLE_THREADED',points:15,severity:'INFO',message:'Fewer than two buyer contacts are linked.'}]:[])
 ]
}
async function triggerSnapshot(tx,org,type) {
 if(!['DEAL_CREATED','STAGE_CHANGED','CLOSED_WON','CLOSED_LOST','STALLED','CLOSE_APPROACHING','MISSING_NEXT_STEP'].includes(type))return []
 return tx.workflowRule.findMany({where:{organizationId:org,trigger:type,isActive:true},select:{id:true,version:true,trigger:true,conditions:true,actions:true,activatedById:true}})
}
async function health(tx,deal,now) {
 const [stage,count]=await Promise.all([
  tx.pipelineStage.findFirst({where:{organizationId:deal.organizationId,id:deal.stageId}}),
  tx.dealContact.count({where:{organizationId:deal.organizationId,dealId:deal.id}})
 ])
 const reasons=riskReasons(deal,now,stage,count)
 const existing=await tx.dealAlert.findMany({where:{organizationId:deal.organizationId,dealId:deal.id,status:'OPEN'}})
 for(const a of existing) if(!reasons.some(r=>r.type===a.type)) await tx.dealAlert.update({where:{id:a.id},data:{status:'RESOLVED',resolvedAt:now}})
 for(const r of reasons) if(!existing.some(a=>a.type===r.type)) {
  const a=await tx.dealAlert.create({data:{organizationId:deal.organizationId,dealId:deal.id,type:r.type,severity:r.severity,message:r.message}})
  if(await memberCan(tx,deal.organizationId,deal.ownerId,deal,'deals.view'))
   await tx.notification.create({data:{organizationId:deal.organizationId,userId:deal.ownerId,dealId:deal.id,message:r.message,actionKey:'alert:'+a.id}})
  if(['STALLED','MISSING_NEXT_STEP'].includes(r.type))
   await tx.outboxEvent.create({data:{organizationId:deal.organizationId,aggregateId:deal.id,eventType:r.type,payload:{dealId:deal.id,rules:await triggerSnapshot(tx,deal.organizationId,r.type)},dedupeKey:'alert:'+a.id}})
 }
 const stalled=reasons.some(r=>r.type==='STALLED')
 await tx.deal.updateMany({where:{id:deal.id,organizationId:deal.organizationId},data:{healthScore:Math.max(0,100-reasons.reduce((s,r)=>s+r.points,0)),isStalled:stalled,stalledAt:stalled?(deal.stalledAt||now):null,healthComputedAt:now}})
}
function matchesConditions(deal,conditions) {
 return Array.isArray(conditions)&&conditions.every(c=>{
  if(c.field==='amount') {
   const {Prisma}=require('@prisma/client')
   const a=new Prisma.Decimal(deal.convertedAmount),b=new Prisma.Decimal(c.value)
   return c.op==='gte'?a.gte(b):c.op==='lte'?a.lte(b):c.op==='eq'?a.eq(b):false
  }
  const v=c.field==='stageId'?deal.stageId:c.field==='status'?deal.status:c.field==='forecast'?deal.forecastCategory:null
  return c.op==='eq'&&v!==null&&v===c.value
 })
}
async function workflows(tx,event,deal) {
 if(!['DEAL_CREATED','STAGE_CHANGED','CLOSED_WON','CLOSED_LOST','STALLED','MISSING_NEXT_STEP','CLOSE_APPROACHING'].includes(event.eventType))return
 const snapshots=Array.isArray(event.payload?.rules)?event.payload.rules:[]
 for(const snapshot of snapshots) {
  const rule=await tx.workflowRule.findFirst({where:{id:snapshot.id,organizationId:deal.organizationId,trigger:event.eventType,isActive:true,version:snapshot.version}})
  if(!rule)continue
  if(!rule.activatedById||!await memberCan(tx,deal.organizationId,rule.activatedById,deal,'workflows.activate'))continue
  const prior=await tx.workflowExecutionLog.findUnique({where:{organizationId_ruleId_eventId:{organizationId:deal.organizationId,ruleId:rule.id,eventId:event.id}}})
  if(prior)continue
  const snap={trigger:snapshot.trigger,conditions:snapshot.conditions,actions:snapshot.actions,activatedById:snapshot.activatedById}
  const ok=matchesConditions(deal,snapshot.conditions)&&Array.isArray(snapshot.actions)&&snapshot.actions.length<=5
  const log=await tx.workflowExecutionLog.create({data:{organizationId:deal.organizationId,ruleId:rule.id,eventId:event.id,dealId:deal.id,ruleVersion:rule.version,ruleSnapshot:snap,status:ok?'RUNNING':'SKIPPED',attempts:1}})
  if(!ok)continue
  const results=[]
  for(const [i,action] of snapshot.actions.entries()) {
   const actionKey='workflow:'+log.id+':'+i
   if(!await memberCan(tx,deal.organizationId,deal.ownerId,deal,'deals.view')) {results.push({skipped:'Owner access revoked'});continue}
   if(action.type==='CREATE_TASK'&&typeof action.title==='string'&&action.title.length<=200&&Number.isInteger(action.dueDays)&&action.dueDays>=0&&action.dueDays<=365) {
    const task=await tx.task.create({data:{organizationId:deal.organizationId,dealId:deal.id,assigneeId:deal.ownerId,title:action.title,dueAt:new Date(Date.now()+action.dueDays*DAY),actionKey}})
    results.push({taskId:task.id})
   } else if(action.type==='NOTIFY'&&typeof action.message==='string'&&action.message.length<=500) {
    const n=await tx.notification.create({data:{organizationId:deal.organizationId,userId:deal.ownerId,dealId:deal.id,message:action.message,actionKey}})
    results.push({notificationId:n.id})
   } else throw Error('Invalid published action')
  }
  await tx.workflowExecutionLog.update({where:{id:log.id},data:{status:'COMPLETED',actionResults:results,completedAt:new Date()}})
 }
}
async function processEvent(event) {
 try {
  if(event.attempts>MAX)throw Error('Attempts exhausted after lease expiry')
  await db.$transaction(async tx=>{
   // Hold the lease row lock until all effects and acknowledgement commit.
   const rows=await tx.$queryRaw`SELECT id FROM "OutboxEvent" WHERE id=${event.id}::uuid AND "leaseToken"=${event.leaseToken}::uuid AND status='PROCESSING' FOR UPDATE`
   if(!rows.length)return
   await tx.$queryRaw`SELECT id FROM "Deal" WHERE id=${event.aggregateId}::uuid AND "organizationId"=${event.organizationId}::uuid FOR UPDATE`
   const deal=await tx.deal.findFirst({where:{id:event.aggregateId,organizationId:event.organizationId}})
   if(deal) {
    await health(tx,deal,new Date())
    if(!deal.archivedAt&&!deal.deletedAt)await workflows(tx,event,deal)
   }
   await tx.outboxEvent.update({where:{id:event.id},data:{status:'COMPLETED',processedAt:new Date(),leaseToken:null,leaseUntil:null}})
  },{timeout:30000})
 } catch(e) {
  await db.outboxEvent.updateMany({where:{id:event.id,leaseToken:event.leaseToken},data:{status:event.attempts>=MAX?'DEAD':'PENDING',lastError:'Event processing failed',availableAt:new Date(Date.now()+backoff(event.attempts)),leaseToken:null,leaseUntil:null}})
 }
}
async function schedule() {
 const day=new Date().toISOString().slice(0,10)
 let cursor
 do {
  const rows=await db.deal.findMany({where:{deletedAt:null,archivedAt:null,status:'OPEN',...(cursor?{id:{gt:cursor}}:{})},orderBy:{id:'asc'},take:200})
  for(const d of rows) {
   const close=d.revisedCloseDate||d.expectedCloseDate
   const types=['HEALTH_TICK']
   if(close&&close>=new Date(day+'T00:00:00Z')&&close.getTime()<=Date.now()+7*DAY)types.push('CLOSE_APPROACHING')
   for(const type of types) {
    const key=type+':'+d.id+':'+(type==='CLOSE_APPROACHING'?close.toISOString().slice(0,10):day)
    const rules=await triggerSnapshot(db,d.organizationId,type)
    await db.outboxEvent.createMany({data:[{organizationId:d.organizationId,aggregateId:d.id,eventType:type,dedupeKey:key,payload:{dealId:d.id,rules}}],skipDuplicates:true})
   }
  }
  cursor=rows.length===200?rows.at(-1).id:null
 }while(cursor)
}
// A bounded batch also runs in scheduled serverless invocations.
async function runBatch({maxBatches=20,budgetMs=35000,scheduled=true}={}) {
 const started=Date.now()
 const concurrency=Math.max(1,Math.min(8,Number(process.env.WORKER_CONCURRENCY)||2))
 if(scheduled) {
  await refreshRates(db)
  await schedule()
 }
 let batches=0
 while(batches<maxBatches&&Date.now()-started<budgetMs) {
  const results=await Promise.all(Array.from({length:concurrency},async()=>{
   const e=await claimEvent();if(e)await processEvent(e)
   const j=await claimCompany();if(j)await enrich(j)
   return Number(Boolean(e))+Number(Boolean(j))
  }))
  batches++
  if(!results.some(Boolean))return {batches,drained:true}
 }
 return {batches,drained:false}
}
async function main() {
 const concurrency=Math.max(1,Math.min(8,Number(process.env.WORKER_CONCURRENCY)||2))
 const once=process.argv.includes('--once')
 let stop=false,lastSchedule=0
 process.on('SIGTERM',()=>{stop=true});process.on('SIGINT',()=>{stop=true})
 do {
  if(Date.now()-lastSchedule>3600000) {await refreshRates(db);await schedule();lastSchedule=Date.now()}
  await Promise.all(Array.from({length:concurrency},async()=>{
   const e=await claimEvent();if(e)await processEvent(e)
   const j=await claimCompany();if(j)await enrich(j)
  }))
  if(once) {
   const pending=await db.outboxEvent.count({where:{status:'PENDING',availableAt:{lte:new Date()}}})
   const jobs=await db.companyEnrichmentJob.count({where:{status:{in:['PENDING','RETRYING']},availableAt:{lte:new Date()}}})
   if(!pending&&!jobs)break
  } else await sleep(1000)
 }while(!stop)
}
module.exports={riskReasons,matchesConditions,backoff,runBatch,main,disconnect:()=>db.$disconnect()}
