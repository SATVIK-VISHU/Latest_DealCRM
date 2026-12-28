export const dynamic = 'force-dynamic'

// Process liveness only. Database and queue diagnostics require authorization.
export function GET() {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } })
}
