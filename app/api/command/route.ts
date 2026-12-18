import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { checkOrigin, context, errorResponse, HttpError } from '@/lib/security/session'
import { dealCommand } from '@/lib/services/deals'
import { workspaceCommand } from '@/lib/services/workspace'
export const runtime='nodejs'
export async function POST(req:NextRequest) {
 try {
  checkOrigin(req)
  const ctx=await context(req)
  const raw=await req.text()
  if(raw.length>100000) throw new HttpError(413,'Request too large')
  let input
  try {input=JSON.parse(raw)} catch {throw new HttpError(400,'Invalid request')}
  const result=['create','update','transition','archive'].includes(input?.action)?await dealCommand(ctx,input):await workspaceCommand(ctx,input)
  return NextResponse.json(result,{headers:{'Cache-Control':'no-store'}})
 }catch(e){
  if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002') return errorResponse(new HttpError(409,'A record with these values already exists'))
  return errorResponse(e)
 }
}
