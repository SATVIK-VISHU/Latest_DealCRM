import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '../db'
import { hashToken, token } from './crypto'
import { validateGrants, preset, type Grants, type Capability, scopes } from './policy'
import type { MemberRole } from '@prisma/client'

export const SESSION='dw_session', ORG='dw_org'
export class HttpError extends Error { constructor(public status:number,message:string,public details?:Record<string,unknown>){super(message)} }
export function checkOrigin(req:NextRequest) {
 const origin=req.headers.get('origin')
 const expected=process.env.APP_URL ? new URL(process.env.APP_URL).origin : req.nextUrl.origin
 if(!origin || origin!==expected) throw new HttpError(403,'Invalid request origin')
}
export function setCookies(res:NextResponse,session:string,org:string) {
 const options={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax' as const,path:'/',maxAge:60*60*24*7}
 res.cookies.set(SESSION,session,options);res.cookies.set(ORG,org,options)
}
export function clearCookies(res:NextResponse) {res.cookies.delete(SESSION);res.cookies.delete(ORG)}
export async function createSession(userId:string) {
 const raw=token()
 await prisma.session.create({data:{userId,tokenHash:hashToken(raw),expiresAt:new Date(Date.now()+7*86400000)}})
 return raw
}
export async function context(req:NextRequest) {
 const raw=req.cookies.get(SESSION)?.value
 if(!raw) throw new HttpError(401,'Sign in required')
 const session=await prisma.session.findUnique({where:{tokenHash:hashToken(raw)},include:{user:true}})
 if(!session || session.revokedAt || session.expiresAt<=new Date() || !session.user.isActive) throw new HttpError(401,'Session expired')
 const memberships=await prisma.organizationMember.findMany({where:{userId:session.userId,isActive:true,organization:{deletedAt:null}},include:{organization:true,profile:true, inverseTeamMember_member:{include:{team:true}}}})
 const selected=req.cookies.get(ORG)?.value
 const member=selected ? memberships.find(m=>m.organizationId===selected) : memberships[0]
 if(!member) throw new HttpError(403,'Workspace unavailable')
 const grants=member.profile ? validateGrants(member.profile.grants) : preset(member.role)
 return {session,user:session.user,member,organizationId:member.organizationId,grants,
  teamIds:member.inverseTeamMember_member.filter(t=>t.team.isActive).map(t=>t.teamId),
  memberships:memberships.map(m=>({id:m.organizationId,name:m.organization.name}))}
}
export type Context=Awaited<ReturnType<typeof context>>
export function requireAdmin(ctx:Context) {
 // Reserved identity administration cannot be delegated by editing a custom profile.
 if(ctx.member.profile?.presetRole!=='ADMIN' && !(ctx.member.profileId===null && ctx.member.role==='ADMIN')) throw new HttpError(403,'Administrator access required')
}
export function canManage(ctx:Context, capability:Capability) {
 return ctx.grants[capability]==='ORG'
}
export function requireCapability(ctx:Context,capability:Capability) {
 if(!canManage(ctx,capability)) throw new HttpError(403,'Permission required')
}
export function assertGrantCeiling(ctx:Context,grants:Grants) {
 for(const key of Object.keys(grants) as Capability[]) {
  if(scopes.indexOf(grants[key])>scopes.indexOf(ctx.grants[key])) throw new HttpError(403,'Cannot grant permissions beyond your own')
 }
}
export async function throttle(key:string,limit=10) {
 const id=hashToken(key),now=new Date(),resetAt=new Date(Date.now()+15*60000)
 const row=await prisma.authThrottle.upsert({where:{key:id},create:{key:id,count:1,resetAt},update:{count:{increment:1}}})
 if(row.resetAt<=now) {
  await prisma.authThrottle.updateMany({where:{key:id,resetAt:{lte:now}},data:{count:1,resetAt}})
 } else if(row.count>limit) throw new HttpError(429,'Too many attempts. Try again in 15 minutes.')
}
export function publicContext(ctx:Context) {
 return {user:{id:ctx.user.id,name:ctx.user.name,email:ctx.user.email},organization:{id:ctx.organizationId,name:ctx.member.organization.name,defaultDealCurrency:ctx.member.organization.defaultDealCurrency,reportingCurrency:ctx.member.organization.reportingCurrency},
  memberships:ctx.memberships,grants:ctx.grants,admin:['members.manage','profiles.manage','teams.manage'].some(c=>ctx.grants[c as Capability]==='ORG')}
}
export function errorResponse(e:unknown) {
 if(e instanceof HttpError) return NextResponse.json({error:e.message,...e.details},{status:e.status})
 console.error('Identity request failed',e instanceof Error ? e.name : 'unknown')
 return NextResponse.json({error:'Request could not be completed'},{status:500})
}
export function auditData(ctx:Context,action:string,id:string,changes:object) {
 return {organizationId:ctx.organizationId,actorId:ctx.user.id,entityType:'Identity',entityId:id,action,changes,requestId:token()}
}
export const roles:MemberRole[]=['ADMIN','MANAGER','ACCOUNT_EXECUTIVE','VIEWER']
export const presetNames:Record<MemberRole,string>={ADMIN:'Admin',MANAGER:'Sales Manager',ACCOUNT_EXECUTIVE:'Account Executive',VIEWER:'Viewer'}
export function grantsJson(g:Grants) {return g}
