import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { hashPassword, verifyPassword, hashToken } from '@/lib/security/crypto'
import { checkOrigin, context, createSession, setCookies, clearCookies, errorResponse, HttpError, throttle, publicContext, SESSION, ORG, requireCapability, assertGrantCeiling, canManage, auditData, roles, presetNames } from '@/lib/security/session'
import { validateGrants, preset } from '@/lib/security/policy'
const login=z.object({email:z.string().email().max(254),password:z.string().min(1).max(128)}).strict()
const invite=z.object({email:z.string().email().max(254),profileId:z.string().uuid()}).strict()
const profile=z.object({name:z.string().trim().min(1).max(100),grants:z.unknown(),id:z.string().uuid().optional(),version:z.number().int().positive().optional()}).strict()
const member=z.object({userId:z.string().uuid(),profileId:z.string().uuid(),isActive:z.boolean(),teamIds:z.array(z.string().uuid()).max(100)}).strict()
const team=z.object({name:z.string().trim().min(1).max(120),id:z.string().uuid().optional(),isActive:z.boolean().default(true)}).strict()
type Params={params:Promise<{action:string[]}>}
async function body(req:NextRequest) {
 const text=await req.text()
 if(text.length>20000) throw new HttpError(413,'Request too large')
 try{return JSON.parse(text)}catch{throw new HttpError(400,'Invalid request')}
}
function parse<T>(schema:z.ZodType<T>,data:unknown):T {
 const result=schema.safeParse(data)
 if(!result.success) throw new HttpError(400,'Invalid input')
 return result.data
}
export async function GET(req:NextRequest,{params}:Params) {
 try {
  const action=(await params).action.join('/')
  if(action!=='session'&&action!=='admin') throw new HttpError(404,'Not found')
  const ctx=await context(req)
  if(action==='session') return NextResponse.json(publicContext(ctx),{headers:{'Cache-Control':'no-store'}})
  if(!(['members.manage','profiles.manage','teams.manage'] as const).some(c=>canManage(ctx,c))) throw new HttpError(403,'Permission required')
  const [members,profiles,teams,invitations]=await Promise.all([
   prisma.organizationMember.findMany({where:{organizationId:ctx.organizationId},include:{user:{select:{id:true,name:true,email:true}},inverseTeamMember_member:true,profile:true}}),
   prisma.permissionProfile.findMany({where:{organizationId:ctx.organizationId},orderBy:{name:'asc'}}),
   prisma.team.findMany({where:{organizationId:ctx.organizationId}}),
   prisma.invitation.findMany({where:{organizationId:ctx.organizationId,usedAt:null,expiresAt:{gt:new Date()}},select:{id:true,email:true,profileId:true,expiresAt:true}})
  ])
  return NextResponse.json({members:canManage(ctx,'members.manage')?members:[],profiles,teams,invitations:canManage(ctx,'members.manage')?invitations:[]},{headers:{'Cache-Control':'no-store'}})
 }catch(e){return errorResponse(e)}
}
export async function POST(req:NextRequest,{params}:Params) {
 try {
  checkOrigin(req)
  const action=(await params).action.join('/')
  const data=await body(req)
  if(action==='login') {
   const input=parse(login,data),email=input.email.trim().toLowerCase()
   await throttle('login:'+email)
   const ip=process.env.VERCEL ? (req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'unknown') : 'local'
   await throttle('login-ip:'+ip,60)
   const user=await prisma.user.findUnique({where:{email}})
   const valid=await verifyPassword(input.password,user?.passwordHash??null)
   if(!valid || !user?.isActive) throw new HttpError(401,'Invalid email or password')
   const m=await prisma.organizationMember.findFirst({where:{userId:user.id,isActive:true,organization:{deletedAt:null}},orderBy:{createdAt:'asc'}})
   if(!m) throw new HttpError(403,'No active workspace')
   const raw=await createSession(user.id),res=NextResponse.json({ok:true})
   setCookies(res,raw,m.organizationId);return res
  }
  if(action==='accept-invitation') {
   const v=parse(z.object({token:z.string().min(32).max(128),password:z.string().min(12).max(128),name:z.string().trim().min(1).max(160)}).strict(),data)
   await throttle('invite:'+hashToken(v.token),10)
   const invitation=await prisma.invitation.findUnique({where:{tokenHash:hashToken(v.token)},include:{profile:true}})
   if(!invitation || invitation.usedAt || invitation.expiresAt<=new Date()) throw new HttpError(400,'Invitation expired or unavailable')
   const existing=await prisma.user.findUnique({where:{email:invitation.email}})
   if(existing && (!existing.isActive || !(await verifyPassword(v.password,existing.passwordHash)))) throw new HttpError(401,'Existing account password required')
   const passwordHash=existing?null:await hashPassword(v.password)
   const user=await prisma.$transaction(async tx=>{
    const used=await tx.invitation.updateMany({where:{id:invitation.id,usedAt:null,expiresAt:{gt:new Date()}},data:{usedAt:new Date()}})
    if(!used.count) throw new HttpError(409,'Invitation already used')
    const u=existing??await tx.user.create({data:{email:invitation.email,name:v.name,passwordHash}})
    const prior=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId:invitation.organizationId,userId:u.id}}})
    if(prior) throw new HttpError(409,'Membership already exists')
    await tx.organizationMember.create({data:{organizationId:invitation.organizationId,userId:u.id,role:invitation.profile.presetRole??'VIEWER',profileId:invitation.profileId}})
    await tx.auditLog.create({data:{organizationId:invitation.organizationId,actorId:u.id,entityType:'Membership',entityId:u.id,action:'INVITATION_ACCEPTED',changes:{},requestId:hashToken(v.token).slice(0,24)}})
    return u
   })
   const raw=await createSession(user.id),res=NextResponse.json({ok:true});setCookies(res,raw,invitation.organizationId);return res
  }
  const ctx=await context(req)
  if(action==='logout') {
   await prisma.session.update({where:{id:ctx.session.id},data:{revokedAt:new Date()}})
   const res=NextResponse.json({ok:true});clearCookies(res);return res
  }
  if(action==='switch') {
   const v=parse(z.object({organizationId:z.string().uuid()}).strict(),data)
   if(!ctx.memberships.some(m=>m.id===v.organizationId)) throw new HttpError(404,'Workspace unavailable')
   const res=NextResponse.json({ok:true});setCookies(res,req.cookies.get(SESSION)!.value,v.organizationId);return res
  }
  if(action==='revoke') {
   await prisma.session.updateMany({where:{userId:ctx.user.id,revokedAt:null},data:{revokedAt:new Date()}})
   const res=NextResponse.json({ok:true});clearCookies(res);return res
  }
  if(action==='currency') {
   requireCapability(ctx,'currency.manage')
  const v=parse(z.object({currency:z.string().length(3),reportingCurrency:z.string().length(3).optional()}).strict(),data)
   const allowed=Intl.supportedValuesOf('currency')
  if(!allowed.includes(v.currency)||(v.reportingCurrency&&!allowed.includes(v.reportingCurrency))) throw new HttpError(400,'Unsupported currency')
  await prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'pipeline:'+ctx.organizationId}, 0))`
    const org=await tx.organization.findUniqueOrThrow({where:{id:ctx.organizationId}})
    if(v.reportingCurrency&&v.reportingCurrency!==org.reportingCurrency&&await tx.deal.count({where:{organizationId:ctx.organizationId}})) throw new HttpError(409,'Reporting currency cannot change after deals exist')
    await tx.organization.update({where:{id:ctx.organizationId},data:{defaultDealCurrency:v.currency,reportingCurrency:v.reportingCurrency,enabledCurrencies:[...new Set([...org.enabledCurrencies,v.currency,v.reportingCurrency??org.reportingCurrency])]}})
    await tx.auditLog.create({data:auditData(ctx,'DEFAULT_CURRENCY_CHANGED',ctx.organizationId,{...v})})
  })
   return NextResponse.json({ok:true})
  }
  if(action==='invite') {
   requireCapability(ctx,'members.manage')
   const v=parse(invite,data),email=v.email.toLowerCase()
   const p=await prisma.permissionProfile.findFirst({where:{id:v.profileId,organizationId:ctx.organizationId}})
   if(!p) throw new HttpError(404,'Profile unavailable')
   assertGrantCeiling(ctx,validateGrants(p.grants))
   const {token}=await import('@/lib/security/crypto'),raw=token()
   await prisma.$transaction([
    prisma.invitation.create({data:{organizationId:ctx.organizationId,email,profileId:p.id,tokenHash:hashToken(raw),expiresAt:new Date(Date.now()+86400000*3)}}),
    prisma.auditLog.create({data:auditData(ctx,'INVITE_CREATED',p.id,{email})})
   ])
   return NextResponse.json({token:raw,expiresInHours:72})
  }
  if(action==='profile') {
   requireCapability(ctx,'profiles.manage')
   const v=parse(profile,data)
   let grants
   try{grants=validateGrants(v.grants)}catch{throw new HttpError(400,'Invalid permissions')}
   assertGrantCeiling(ctx,grants)
   const result=await prisma.$transaction(async tx=>{
    let p
    if(v.id) {
     const old=await tx.permissionProfile.findFirst({where:{id:v.id,organizationId:ctx.organizationId}})
     if(!old) throw new HttpError(404,'Profile unavailable')
     if(old.presetRole || old.id===ctx.member.profileId) throw new HttpError(403,'System and current profiles are protected')
     assertGrantCeiling(ctx,validateGrants(old.grants))
     const count=await tx.permissionProfile.updateMany({where:{id:v.id,organizationId:ctx.organizationId,version:v.version??0},data:{name:v.name,grants,version:{increment:1}}})
     if(!count.count) throw new HttpError(409,'Profile changed. Reload and try again.')
     p=await tx.permissionProfile.findUniqueOrThrow({where:{id:v.id}})
    } else p=await tx.permissionProfile.create({data:{organizationId:ctx.organizationId,name:v.name,grants}})
    await tx.auditLog.create({data:auditData(ctx,'PROFILE_SAVED',p.id,{name:v.name})})
    return p
   })
   return NextResponse.json(result)
  }
  if(action==='team') {
   requireCapability(ctx,'teams.manage')
   const v=parse(team,data)
   const result=await prisma.$transaction(async tx=>{
    const t=v.id?await tx.team.findFirst({where:{id:v.id,organizationId:ctx.organizationId}}):null
    if(v.id&&!t) throw new HttpError(404,'Team unavailable')
    const saved=t?await tx.team.update({where:{id:t.id},data:{name:v.name,isActive:v.isActive}}):await tx.team.create({data:{organizationId:ctx.organizationId,name:v.name,isActive:v.isActive}})
    await tx.auditLog.create({data:auditData(ctx,'TEAM_SAVED',saved.id,{name:v.name})})
    return saved
   });return NextResponse.json(result)
  }
  if(action==='member') {
   requireCapability(ctx,'members.manage')
   const v=parse(member,data)
   await prisma.$transaction(async tx=>{
    const [m,p,teams]=await Promise.all([
     tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId:ctx.organizationId,userId:v.userId}},include:{profile:true}}),
     tx.permissionProfile.findFirst({where:{id:v.profileId,organizationId:ctx.organizationId}}),
     tx.team.count({where:{organizationId:ctx.organizationId,id:{in:[...new Set(v.teamIds)]},isActive:true}})
    ])
    if(!m||!p||teams!==new Set(v.teamIds).size) throw new HttpError(404,'Member, profile or team unavailable')
    if(m.userId===ctx.user.id) throw new HttpError(403,'Ask another administrator to change your membership')
    assertGrantCeiling(ctx,validateGrants(p.grants))
    if(m.profile) assertGrantCeiling(ctx,validateGrants(m.profile.grants))
    const wasAdmin=m.profile?.presetRole==='ADMIN'||(!m.profileId&&m.role==='ADMIN')
    if(wasAdmin && (!v.isActive||p.presetRole!=='ADMIN')) {
     const admins=await tx.organizationMember.count({where:{organizationId:ctx.organizationId,isActive:true,OR:[{profile:{presetRole:'ADMIN'}},{profileId:null,role:'ADMIN'}]}})
     if(admins<=1) throw new HttpError(409,'The last active admin cannot be removed')
    }
    await tx.organizationMember.update({where:{id:m.id},data:{profileId:p.id,role:p.presetRole??'VIEWER',isActive:v.isActive}})
    await tx.teamMember.deleteMany({where:{organizationId:ctx.organizationId,userId:v.userId}})
    if(v.teamIds.length) await tx.teamMember.createMany({data:[...new Set(v.teamIds)].map(teamId=>({organizationId:ctx.organizationId,userId:v.userId,teamId}))})
    await tx.auditLog.create({data:auditData(ctx,'MEMBER_UPDATED',v.userId,{profileId:p.id,isActive:v.isActive,teamIds:v.teamIds})})
   },{isolationLevel:'Serializable'})
   return NextResponse.json({ok:true})
  }
  throw new HttpError(404,'Not found')
 }catch(e){return errorResponse(e)}
}
