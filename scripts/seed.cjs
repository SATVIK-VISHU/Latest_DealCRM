const {PrismaClient}=require('@prisma/client')
const {randomBytes,scryptSync}=require('node:crypto')
const db=new PrismaClient()
const caps=['deals.view','deals.create','deals.edit','deals.transition','deals.reopen','deals.archive','deals.assign','deals.export','currency.manage','pipelines.manage','fields.manage','members.manage','teams.manage','profiles.manage','analytics.view','workflows.view','workflows.draft','workflows.activate','workflows.replay']
const roles={ADMIN:'Admin',MANAGER:'Sales Manager',ACCOUNT_EXECUTIVE:'Account Executive',VIEWER:'Viewer'}
function grants(role){
 const g=Object.fromEntries(caps.map(c=>[c,'NONE']))
 if(role==='ADMIN')for(const c of caps)g[c]='ORG'
 if(role==='MANAGER')for(const c of ['deals.view','deals.create','deals.edit','deals.transition','deals.reopen','deals.archive','deals.assign','deals.export','analytics.view','workflows.view','workflows.draft'])g[c]='TEAM'
 if(role==='ACCOUNT_EXECUTIVE'){g['deals.view']='TEAM';g['analytics.view']='OWN';for(const c of ['deals.create','deals.edit','deals.transition'])g[c]='OWN'}
 if(role==='VIEWER'){g['deals.view']='TEAM';g['analytics.view']='TEAM'}
 return g
}
async function main(){
 const email=process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase(), password=process.env.SEED_ADMIN_PASSWORD
 if(!email||!email.includes('@')||!password||password.length<12||password.length>128)throw Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (12–128 characters).')
 const slug=process.env.SEED_ORG_SLUG||'deal-workspace'
 const salt=randomBytes(16).toString('hex'),hash='scrypt:'+salt+':'+scryptSync(password,salt,64).toString('hex')
 await db.$transaction(async tx=>{
  if(await tx.organization.findUnique({where:{slug}}))throw Error('Organization already exists. Seed refuses to overwrite it.')
  let user=await tx.user.findUnique({where:{email}})
  if(!user)user=await tx.user.create({data:{email,name:process.env.SEED_ADMIN_NAME||'Workspace Admin',passwordHash:hash}})
  else throw Error('User already exists. Seed refuses to change credentials.')
  const org=await tx.organization.create({data:{slug,name:process.env.SEED_ORG_NAME||'Deal Workspace',reportingCurrency:'USD'}})
  let admin
  for(const [role,name] of Object.entries(roles)){
   const p=await tx.permissionProfile.create({data:{organizationId:org.id,name,presetRole:role,grants:grants(role)}})
   if(role==='ADMIN')admin=p
   await tx.rolePermission.createMany({data:Object.entries(grants(role)).filter(([,scope])=>scope!=='NONE').map(([permission,scope])=>({organizationId:org.id,role,permission,scope}))})
  }
  await tx.organizationMember.create({data:{organizationId:org.id,userId:user.id,role:'ADMIN',profileId:admin.id}})
  const pipeline=await tx.pipeline.create({data:{organizationId:org.id,name:'Default pipeline',isDefault:true}})
  const stages=[['Meeting Booked',10,'OPEN','PIPELINE'],['Qualified',25,'OPEN','PIPELINE'],['Proposal Sent',50,'OPEN','BEST_CASE'],['Negotiation',75,'OPEN','COMMIT'],['Closed Won',100,'WON','CLOSED'],['Closed Lost',0,'LOST','OMITTED']]
  await tx.pipelineStage.createMany({data:stages.map(([name,prob,type,category],i)=>({organizationId:org.id,pipelineId:pipeline.id,name,orderIndex:i,defaultProbability:prob,stageType:type,forecastCategory:category}))})
  await tx.auditLog.create({data:{organizationId:org.id,actorId:user.id,entityType:'Organization',entityId:org.id,action:'WORKSPACE_BOOTSTRAPPED',changes:{},requestId:randomBytes(16).toString('hex')}})
 },{maxWait:15000,timeout:60000})
 console.log('Workspace created. Sign in using the supplied administrator credentials.')
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect())
