import { NextRequest, NextResponse } from 'next/server'
import { context,errorResponse } from '@/lib/security/session'
import { readPhase3 } from '@/lib/services/phase3'
export const dynamic='force-dynamic'
export const runtime='nodejs'
export async function GET(req:NextRequest) {
 try {return NextResponse.json(await readPhase3(await context(req),req.nextUrl.searchParams),{headers:{'Cache-Control':'no-store'}})}
 catch(e){return errorResponse(e)}
}
