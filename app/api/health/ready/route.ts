import { prisma } from '@/lib/db'
import { authorizedWorkerRequest } from '@/lib/security/worker-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'no-store' }

export async function GET(request: Request) {
  if (!authorizedWorkerRequest(request)) return new Response('Unauthorized', { status: 401, headers })
  try {
    const [oldest, oldestJob, expiredLeases, dead, failedJobs, fx] = await Promise.all([
      prisma.outboxEvent.findFirst({ where: { status: 'PENDING' }, orderBy: { availableAt: 'asc' }, select: { availableAt: true } }),
      prisma.companyEnrichmentJob.findFirst({ where: { status: { in: ['PENDING', 'RETRYING'] } }, orderBy: { availableAt: 'asc' }, select: { availableAt: true } }),
      prisma.outboxEvent.count({ where: { status: 'PROCESSING', leaseUntil: { lt: new Date() } } }),
      prisma.outboxEvent.count({ where: { status: 'DEAD' } }),
      prisma.companyEnrichmentJob.count({ where: { status: 'FAILED' } }),
      prisma.fxRefreshRun.findFirst({ where: { provider: 'ECB' }, orderBy: { startedAt: 'desc' }, select: { status: true, startedAt: true } })
    ])
    const queueLagSeconds = Math.max(0, ...[oldest, oldestJob].map(row => row ? Math.floor((Date.now() - row.availableAt.getTime()) / 1000) : 0))
    const fxEnabled = process.env.WORKER_FX_ENABLED !== 'false'
    const fxHealthy = !fxEnabled || Boolean(fx?.status === 'COMPLETED' && Date.now() - fx.startedAt.getTime() < 30 * 3600000)
    const healthy = queueLagSeconds < 26 * 3600 && expiredLeases === 0 && dead === 0 && failedJobs === 0 && fxHealthy
    return Response.json({ status: healthy ? 'ok' : 'degraded', queueLagSeconds, expiredLeases, deadEvents: dead, failedEnrichmentJobs: failedJobs, fxHealthy }, { status: healthy ? 200 : 503, headers })
  } catch {
    return Response.json({ status: 'unavailable' }, { status: 503, headers })
  }
}
