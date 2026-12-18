import { NextRequest, NextResponse } from 'next/server'
import { context, errorResponse } from '@/lib/security/session'
import { directory } from '@/lib/services/directory'
export const dynamic='force-dynamic'
export const runtime='nodejs'
export async function GET(req:NextRequest) {
 try {return NextResponse.json(await directory(await context(req),req.nextUrl.searchParams),{headers:{'Cache-Control':'no-store'}})}
 catch(e){return errorResponse(e)}
}
