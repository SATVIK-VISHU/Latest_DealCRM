import { NextRequest, NextResponse } from 'next/server'
import { context, errorResponse } from '@/lib/security/session'
import { readWorkspace } from '@/lib/services/workspace-read'
export const dynamic='force-dynamic'
export const runtime='nodejs'
export async function GET(req:NextRequest) {
 try {
  const ctx=await context(req)
  return NextResponse.json(await readWorkspace(ctx,req.nextUrl.searchParams),{headers:{'Cache-Control':'no-store'}})
 }catch(e){return errorResponse(e)}
}
