// Run from a trusted external scheduler. Exit nonzero on failure for alerting.
const url = process.env.HEALTH_READY_URL
const secret = process.env.CRON_SECRET
if (!url || !secret) throw Error('Set HEALTH_READY_URL and CRON_SECRET')
const target = new URL(url)
if (target.protocol !== 'https:' && !(target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname))) throw Error('Health URL must use HTTPS')
async function main() {
  let failure
  try {
    const response = await fetch(target, { headers: { authorization: `Bearer ${secret}` }, redirect: 'error', signal: AbortSignal.timeout(15000) })
    if (!response.ok) failure = `Readiness returned HTTP ${response.status}`
    else {
      const body = await response.json()
      if (body.status !== 'ok') failure = 'Readiness returned an unhealthy status'
      else { console.log('Readiness check passed'); return }
    }
  } catch { failure = 'Readiness endpoint unavailable' }
  console.error(failure)
  if (process.env.HEALTH_ALERT_WEBHOOK) {
    const webhook = new URL(process.env.HEALTH_ALERT_WEBHOOK)
    if (webhook.protocol !== 'https:') throw Error('Alert webhook must use HTTPS')
    const result = await fetch(webhook, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: `DealCRM alert: ${failure}` }), signal: AbortSignal.timeout(15000) })
    if (!result.ok) console.error('Alert delivery failed')
  }
  process.exitCode = 1
}
main().catch(() => { console.error('Health monitoring failed'); process.exitCode = 1 })
