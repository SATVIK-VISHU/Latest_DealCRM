const { PrismaClient } = require('@prisma/client')
const { randomBytes } = require('node:crypto')
const { spawnSync } = require('node:child_process')
const path = require('node:path')

async function main() {
  const raw = process.env.TEST_DATABASE_URL
  const expected = process.env.TEST_NEON_HOST?.trim().toLowerCase()
  if (!raw || !expected || process.env.ALLOW_NEON_TEST_BRANCH !== 'yes') {
    throw Error('Set TEST_DATABASE_URL, TEST_NEON_HOST and ALLOW_NEON_TEST_BRANCH=yes for the isolated branch.')
  }
  const url = new URL(raw)
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== expected || !url.hostname.endsWith('.neon.tech') || url.hostname.includes('-pooler')) {
    throw Error('Expected the matching direct Neon test-branch hostname.')
  }
  const name = 'dealcrm_security_test_' + randomBytes(5).toString('hex')
  const admin = new PrismaClient({ datasources: { db: { url: raw } } })
  try {
    await admin.$executeRawUnsafe('CREATE DATABASE "' + name + '"')
  } finally {
    await admin.$disconnect()
  }
  url.pathname = '/' + name
  const testUrl = url.toString()
  const env = { ...process.env, DATABASE_URL: testUrl, DIRECT_DATABASE_URL: testUrl, TEST_DATABASE_URL: testUrl, ALLOW_TEST_DATABASE: 'yes' }
  console.log('Using disposable database on the selected Neon branch:', name)
  function run(args) {
    const result = spawnSync(process.execPath, args, { env, stdio: 'inherit' })
    if (result.error) throw result.error
    if (result.status !== 0) throw Error('Test command failed with exit code ' + result.status)
  }
  run([path.join('node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'deploy'])
  run(['--test', 'tests/postgres.test.cjs'])
  run(['tests/security-http.cjs'])
  console.log('Neon tenant isolation and HTTP security checks passed.')
  console.log('The disposable database remains on the test branch until the branch is deleted.')
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
