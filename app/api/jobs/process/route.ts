import { timingSafeEqual } from 'node:crypto'
import { runBatch } from '@/scripts/worker.cjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const supplied = request.headers.get('authorization') || ''
  const expected = secret ? `Bearer ${secret}` : ''
  const a = Buffer.from(supplied)
  const b = Buffer.from(expected)
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) {
    return new Response('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } })
  }
  try {
    const result = await runBatch({ maxBatches: 10, budgetMs: 25000 })
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Scheduled worker failed', error instanceof Error ? error.name : 'Unknown error')
    return Response.json({ error: 'Worker failed' }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}
