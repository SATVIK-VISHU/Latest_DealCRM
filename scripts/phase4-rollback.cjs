const { spawn, spawnSync } = require('node:child_process')
const { randomBytes, scryptSync } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

// Only invoked with the restored disposable localhost database.
async function verify(url, db) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname) || !/^\/dealcrm_p4_dst_[a-f0-9]+$/.test(new URL(url).pathname)) throw Error('Disposable restore required')
  const ref = process.env.PHASE4_BASELINE_REF || 'HEAD'
  if (!/^[a-zA-Z0-9_./-]+$/.test(ref) || ref.startsWith('-')) throw Error('Invalid baseline ref')
  // Keep the build on the same drive as node_modules for Windows webpack paths.
  const artifactRoot = path.resolve('.phase4-artifacts')
  fs.mkdirSync(artifactRoot, { recursive: true })
  const dir = fs.mkdtempSync(path.join(artifactRoot, 'rollback-'))
  let server
  try {
    const archive = spawnSync('git', ['archive', '--format=tar', ref], { maxBuffer: 100 * 1024 * 1024 })
    if (archive.status !== 0) throw Error('Could not archive baseline')
    const extract = spawnSync('tar', ['-xf', '-', '-C', dir], { input: archive.stdout })
    if (extract.status !== 0) throw Error('Could not extract baseline')
    fs.symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
    const origin = 'http://127.0.0.1:3237'
    const env = { ...process.env, DATABASE_URL: url, DIRECT_DATABASE_URL: url, APP_URL: origin, NODE_ENV: 'production' }
    const next = path.resolve('node_modules/next/dist/bin/next')
    const build = spawnSync(process.execPath, [next, 'build'], { cwd: dir, env, stdio: 'inherit' })
    if (build.status !== 0) throw Error('Baseline build failed')
    const user = await db.user.findFirstOrThrow({ where: { email: { endsWith: '@example.test' } } })
    const password = randomBytes(24).toString('hex'), salt = randomBytes(16).toString('hex')
    await db.user.update({ where: { id: user.id }, data: { passwordHash: `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}` } })
    server = spawn(process.execPath, [next, 'start', '-H', '127.0.0.1', '-p', '3237'], { cwd: dir, env, stdio: 'ignore' })
    let ready = false
    for (let i = 0; i < 150; i++) {
      if (server.exitCode !== null) throw Error('Baseline server exited')
      try { await fetch(origin); ready = true; break } catch {}
      await new Promise(r => setTimeout(r, 200))
    }
    if (!ready) throw Error('Baseline server timed out')
    const login = await fetch(origin + '/api/identity/login', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ email: user.email, password }) })
    if (!login.ok) throw Error('Baseline sign-in failed')
    const cookie = login.headers.getSetCookie().map(s => s.split(';')[0]).join('; ')
    const state = await fetch(origin + '/api/state', { headers: { cookie } })
    if (!state.ok) throw Error('Baseline read failed against restored schema')
    const data = await state.json()
    if (!data.deals?.length) throw Error('Baseline did not read restored deals')
    console.log('Baseline application sign-in and deal read passed against restored schema.')
  } finally {
    if (server) { server.kill(); await new Promise(r => { if (server.exitCode !== null) r(); else { server.once('exit', r); setTimeout(r, 3000).unref() } }) }
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { console.error('Temporary rollback directory cleanup failed:', dir) }
  }
}
module.exports = { verify }
