const {spawn}=require('node:child_process')
const {PrismaClient}=require('@prisma/client')
const {randomBytes,scryptSync,createHash}=require('node:crypto')
const assert=require('node:assert/strict')
const url=process.env.TEST_DATABASE_URL
if(!url||!new URL(url).pathname.startsWith('/dealcrm_security_test_')||process.env.ALLOW_TEST_DATABASE!=='yes')throw Error('An isolated security-test database is required')
const db=new PrismaClient({datasources:{db:{url}}})
const origin='http://127.0.0.1:3217'
const password='Test-only-password-12345'
const suffix=randomBytes(6).toString('hex')
const salt=randomBytes(16).toString('hex')
const passwordHash='scrypt:'+salt+':'+scryptSync(password,salt,64).toString('hex')
const hash=s=>createHash('sha256').update(s).digest('hex')
let server
async function main(){
 const a=await db.organization.create({data:{name:'Security test A',slug:'security-a-'+suffix}})
 const b=await db.organization.create({data:{name:'Security test B',slug:'security-b-'+suffix}})
 const admin=await db.user.create({data:{name:'Test admin',email:'admin-'+suffix+'@example.test',passwordHash}})
 const viewer=await db.user.create({data:{name:'Test viewer',email:'viewer-'+suffix+'@example.test',passwordHash}})
 const grants={'deals.view':'ORG','members.manage':'ORG','teams.manage':'ORG','profiles.manage':'ORG','currency.manage':'ORG'}
 const ap=await db.permissionProfile.create({data:{organizationId:a.id,name:'Admin',presetRole:'ADMIN',grants}})
 const vp=await db.permissionProfile.create({data:{organizationId:a.id,name:'Viewer',presetRole:'VIEWER',grants:{'deals.view':'OWN'}}})
 await db.organizationMember.createMany({data:[
  {organizationId:a.id,userId:admin.id,role:'ADMIN',profileId:ap.id},
  {organizationId:a.id,userId:viewer.id,role:'VIEWER',profileId:vp.id}
 ]})
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3217'],{env:{...process.env,DATABASE_URL:url,DIRECT_DATABASE_URL:url,APP_URL:origin,NODE_ENV:'production',CRON_SECRET:'local-security-test-secret'},stdio:['ignore','pipe','pipe']})
 let logs='';server.stdout.on('data',x=>logs+=x);server.stderr.on('data',x=>logs+=x)
 let ready=false
 for(let i=0;i<100;i++){
  if(server.exitCode!==null)throw Error('Next exited: '+logs.slice(-1000))
  try{await fetch(origin);ready=true;break}catch{}
  await new Promise(r=>setTimeout(r,200))
 }
 if(!ready)throw Error('Next startup timed out')
 const live=await fetch(origin+'/api/health')
 assert.equal(live.status,200)
 assert.match(live.headers.get('content-security-policy'),/frame-ancestors 'none'/)
 assert.equal(live.headers.get('x-content-type-options'),'nosniff')
 assert.equal((await fetch(origin+'/api/health/ready')).status,401)
 assert.equal((await fetch(origin+'/api/health/ready',{headers:{authorization:'Bearer wrong'}})).status,401)
 const readiness=await fetch(origin+'/api/health/ready',{headers:{authorization:'Bearer local-security-test-secret'}})
 assert.ok([200,503].includes(readiness.status))
 assert.equal((await fetch(origin+'/api/jobs/process')).status,401)
 async function request(path,{body,cookie,originHeader=origin}={}){
  return fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'content-type':'application/json',origin:originHeader}),...(cookie?{cookie}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual'})
 }
 async function signIn(email){
  const r=await request('/api/identity/login',{body:{email,password}})
  assert.equal(r.status,200)
  return r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')
 }
 assert.equal((await request('/api/state')).status,401)
 const ac=await signIn(admin.email),vc=await signIn(viewer.email)
 const oversized=await request('/api/command',{cookie:ac,body:{action:'create',padding:'x'.repeat(100001)}})
 assert.equal(oversized.status,413)
 const wrongType=await fetch(origin+'/api/command',{method:'POST',headers:{origin,cookie:ac,'content-type':'text/plain'},body:'{}'})
 assert.equal(wrongType.status,415)
 assert.equal((await request('/api/identity/admin',{cookie:ac})).status,200)
 assert.equal((await request('/api/identity/admin',{cookie:vc})).status,403)
 assert.equal((await request('/api/identity/team',{cookie:vc,body:{name:'Unauthorized'}})).status,403)
 assert.equal((await request('/api/identity/switch',{cookie:ac,body:{organizationId:b.id}})).status,404)
 assert.equal((await request('/api/identity/team',{cookie:ac,body:{name:'CSRF'},originHeader:'https://untrusted.example'})).status,403)
 const profile=await request('/api/identity/profile',{cookie:ac,body:{name:'Custom test',grants:{'deals.view':'OWN'}}})
 assert.equal(profile.status,200)
 const self=await request('/api/identity/member',{cookie:ac,body:{userId:admin.id,profileId:vp.id,isActive:false,teamIds:[]}})
 assert.equal(self.status,403)
 const forged=ac.replace('dw_org='+a.id,'dw_org='+b.id)
 assert.equal((await request('/api/state',{cookie:forged})).status,403)
 const invite=await request('/api/identity/invite',{cookie:ac,body:{email:'invite-'+suffix+'@example.test',profileId:vp.id}})
 assert.equal(invite.status,200)
 const invitation=await invite.json()
 const acceptance={token:invitation.token,name:'Invited user',password}
 assert.equal((await request('/api/identity/accept-invitation',{body:acceptance})).status,200)
 assert.equal((await request('/api/identity/accept-invitation',{body:acceptance})).status,400)
 const raw=vc.match(/dw_session=([^;]+)/)[1]
 await db.session.update({where:{tokenHash:hash(raw)},data:{expiresAt:new Date(Date.now()-1000)}})
 assert.equal((await request('/api/state',{cookie:vc})).status,401)
 const fresh=await signIn(viewer.email)
 assert.equal((await request('/api/identity/member',{cookie:ac,body:{userId:viewer.id,profileId:vp.id,isActive:false,teamIds:[]}})).status,200)
 assert.equal((await request('/api/state',{cookie:fresh})).status,403)

 assert.equal((await request('/api/identity/logout',{cookie:ac,body:{}})).status,200)
 assert.equal((await request('/api/state',{cookie:ac})).status,401)
 assert.ok(await db.auditLog.count({where:{organizationId:a.id,action:'PROFILE_SAVED'}}))
 console.log('API security checks passed: authentication, role denial, tenant switching, CSRF, profile audit, self protection, expiry and logout.')
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{if(server)server.kill();await db.$disconnect()})
