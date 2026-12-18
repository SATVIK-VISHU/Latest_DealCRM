import { NextRequest } from 'next/server'
import { checkOrigin, context, errorResponse, HttpError } from '@/lib/security/session'
export const runtime='nodejs'
export async function POST(req:NextRequest) {
 try {
  checkOrigin(req)
  await context(req)
  throw new HttpError(501,'Deal editing will be enabled with Phase 2 services.')
 }catch(e){return errorResponse(e)}
}
