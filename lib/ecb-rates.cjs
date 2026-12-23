'use strict'
const {Prisma}=require('@prisma/client')
const URL='https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'
const DAY=86400000
function parseFeed(xml,now=new Date()) {
 const date=/<Cube time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1]
 const at=date?new Date(date+'T00:00:00Z'):null
 if(!at||isNaN(at.getTime())||at.toISOString().slice(0,10)!==date||at>now||now-at>7*DAY)throw Error('ECB reference date unavailable or stale')
 const rates={EUR:new Prisma.Decimal(1)}
 for(const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"](\d+(?:\.\d+)?)['"]/g)) {
  const rate=new Prisma.Decimal(m[2]);if(rate.gt(0))rates[m[1]]=rate
 }
 if(Object.keys(rates).length<5)throw Error('ECB feed incomplete')
 return {at,rates}
}
async function refreshRates(db) {
 if(process.env.WORKER_FX_ENABLED==='false')return
 const run=await db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('dealcrm:ecb-refresh',0))`
  const last=await tx.fxRefreshRun.findFirst({where:{provider:'ECB'},orderBy:{startedAt:'desc'}})
  if(last&&Date.now()-last.startedAt.getTime()<(last.status==='FAILED'?1800000:21600000))return null
  return tx.fxRefreshRun.create({data:{provider:'ECB',status:'RUNNING'}})
 })
 if(!run)return
 try {
  const response=await fetch(URL,{redirect:'error',signal:AbortSignal.timeout(15000)})
  if(!response.ok)throw Error('ECB HTTP '+response.status)
  let size=0;const chunks=[]
  for await(const chunk of response.body) {size+=chunk.length;if(size>262144)throw Error('ECB response too large');chunks.push(Buffer.from(chunk))}
  const {at,rates}=parseFeed(Buffer.concat(chunks).toString('utf8'))
  const orgs=await db.organization.findMany({where:{deletedAt:null}})
  for(const org of orgs) {
   for(const quote of org.enabledCurrencies) {
    if(!rates[quote])continue
    for(const base of org.enabledCurrencies) {
     if(base===quote||!rates[base])continue
    const rate=rates[quote].div(rates[base]).toDecimalPlaces(8,Prisma.Decimal.ROUND_HALF_UP)
    if(rate.lte(0)||rate.gte('100000000000'))continue
    await db.workspaceExchangeRate.upsert({where:{organizationId_baseCurrency_quoteCurrency_effectiveAt:{organizationId:org.id,baseCurrency:base,quoteCurrency:quote,effectiveAt:at}},create:{organizationId:org.id,baseCurrency:base,quoteCurrency:quote,rate,effectiveAt:at,provider:'ECB'},update:{}})
    }
   }
  }
  await db.fxRefreshRun.update({where:{id:run.id},data:{status:'COMPLETED',completedAt:new Date(),detail:'Reference date '+at.toISOString().slice(0,10)}})
 }catch(e) {
  await db.fxRefreshRun.update({where:{id:run.id},data:{status:'FAILED',completedAt:new Date(),detail:String(e.message).slice(0,200)}})
  console.error('ECB refresh failed:',e.message)
 }
}
module.exports={parseFeed,refreshRates}
