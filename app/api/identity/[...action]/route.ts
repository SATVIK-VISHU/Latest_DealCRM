import { GET as getIdentity, POST as postIdentity } from '@/lib/services/identity'
import type { NextRequest } from 'next/server'
export const runtime='nodejs'
export const dynamic='force-dynamic'
type Params={params:Promise<{action:string[]}>}
export async function GET(req:NextRequest,params:Params){return getIdentity(req,params)}
export async function POST(req:NextRequest,params:Params){return postIdentity(req,params)}
