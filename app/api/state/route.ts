import domain from '../../../domain.cjs'
export const dynamic='force-dynamic'
export const runtime='nodejs'
export async function GET(){return Response.json(domain.getState())}
