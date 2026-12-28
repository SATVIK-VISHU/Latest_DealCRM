// Creates and removes only two randomly named localhost databases owned by this run.
const { spawnSync } = require('node:child_process')
const { randomBytes, randomUUID } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { PrismaClient } = require('@prisma/client')

const raw = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL
if (!raw) throw Error('Set a local PostgreSQL connection in .env')
const url = new URL(raw)
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw Error('Rehearsal requires localhost')
const suffix = randomBytes(6).toString('hex')
const source = `dealcrm_p4_src_${suffix}`, target = `dealcrm_p4_dst_${suffix}`
const bin = process.env.PG_BIN || (fs.existsSync('E:/software/PostgreSQL/17/bin/psql.exe') ? 'E:/software/PostgreSQL/17/bin' : '')
const exe = name => bin ? path.join(bin, name + (process.platform === 'win32' ? '.exe' : '')) : name
const pgEnv = { ...process.env, PGHOST: url.hostname.replace(/^\[|\]$/g, ''), PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: 'postgres' }
for (const [key, file] of Object.entries({ PRISMA_SCHEMA_ENGINE_BINARY: 'schema-engine-windows.exe', PRISMA_QUERY_ENGINE_LIBRARY: 'query_engine-windows.dll.node' })) {
  const installed = path.resolve('node_modules', '@prisma', 'engines', file)
  if (process.platform === 'win32' && fs.existsSync(installed)) process.env[key] = installed
}
const created = []
let temp, db, restored
function run(command, args, env = pgEnv) {
  const r = spawnSync(command, args, { env, stdio: 'inherit', shell: false })
  if (r.error || r.status !== 0) throw Error(`${path.basename(command)} failed`)
}
function dbUrl(name) { const u = new URL(url); u.pathname = '/' + name; return u.toString() }
function deploy(name) {
  const connection = dbUrl(name)
  run(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
    ...process.env, DATABASE_URL: connection, DIRECT_DATABASE_URL: connection
  })
}
async function main() {
  for (const name of [source, target]) {
    run(exe('psql'), ['-X', '-v', 'ON_ERROR_STOP=1', '-c', `CREATE DATABASE "${name}"`])
    created.push(name)
  }
  deploy(source)
  db = new PrismaClient({ datasources: { db: { url: dbUrl(source) } } })
  const measurements = []
  for (const size of [100, 1000, 10000]) {
    const org = await db.organization.create({ data: { name: `Load ${size}`, slug: `load-${size}-${suffix}` } })
    const user = await db.user.create({ data: { name: 'Load fixture', email: `${suffix}-${size}@example.test` } })
    await db.organizationMember.create({ data: { organizationId: org.id, userId: user.id, role: 'ADMIN' } })
    const pipeline = await db.pipeline.create({ data: { organizationId: org.id, name: 'Default', isDefault: true } })
    const stage = await db.pipelineStage.create({ data: { organizationId: org.id, pipelineId: pipeline.id, name: 'Open', stageType: 'OPEN', defaultProbability: 50, forecastCategory: 'PIPELINE', orderIndex: 0 } })
    const company = await db.company.create({ data: { organizationId: org.id, name: 'Load company', enrichmentStatus: 'NOT_AVAILABLE', sourceType: 'MANUAL_QUICK_ADD' } })
    for (let offset = 0; offset < size; offset += 500) {
      await db.deal.createMany({ data: Array.from({ length: Math.min(500, size - offset) }, (_, i) => ({
        id: randomUUID(), organizationId: org.id, companyId: company.id, pipelineId: pipeline.id,
        stageId: stage.id, ownerId: user.id, name: `Deal ${offset + i}`, probability: 50,
        currency: 'USD', reportingCurrency: 'USD', amount: '100', weightedAmount: '50',
        convertedAmount: '100', weightedConvertedAmount: '50', exchangeRateUsed: '1',
        exchangeRateTimestamp: new Date(), exchangeRateSource: 'FIXTURE'
      })) })
    }
    const queries = {
      list: () => db.deal.findMany({ where: { organizationId: org.id, ownerId: user.id, deletedAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50, select: { id: true, name: true } }),
      search: () => db.deal.findMany({ where: { organizationId: org.id, ownerId: user.id, name: { contains: 'Deal 9', mode: 'insensitive' } }, take: 50, select: { id: true } }),
      boardAndReport: () => db.deal.groupBy({ by: ['stageId', 'status'], where: { organizationId: org.id, pipelineId: pipeline.id, ownerId: user.id, deletedAt: null }, _count: { _all: true }, _sum: { convertedAmount: true, weightedConvertedAmount: true } })
    }
    for (const [name, query] of Object.entries(queries)) {
      const times = []
      for (let i = 0; i < 10; i++) { const start = performance.now(); await query(); times.push(performance.now() - start) }
      times.sort((a, b) => a - b)
      measurements.push({ tenantDeals: size, query: name, medianMs: Math.round(times[4]), p95Ms: Math.round(times[9]), provisionalP95TargetMs: 1000 })
    }
    if (size === 10000) {
      const plan = await db.$queryRaw`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT id FROM "Deal" WHERE "organizationId" = ${org.id}::uuid AND "ownerId" = ${user.id}::uuid AND "deletedAt" IS NULL ORDER BY "createdAt" DESC, id DESC LIMIT 50`
      console.log('List query plan:', JSON.stringify(plan))
    }
  }
  console.log('Measurements:', JSON.stringify(measurements, null, 2))
  const expected = await db.deal.count()
  await db.$disconnect(); db = null
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dealcrm-p4-'))
  const dump = path.join(temp, 'backup.dump')
  run(exe('pg_dump'), ['--format=custom', '--file', dump, '--dbname', source])
  run(exe('pg_restore'), ['--exit-on-error', '--no-owner', '--no-privileges', '--dbname', target, dump])
  deploy(target)
  restored = new PrismaClient({ datasources: { db: { url: dbUrl(target) } } })
  const actual = await restored.deal.count()
  if (actual !== expected) throw Error('Restored deal count differs')
  console.log(`Restore and migration verified for ${actual} fixture deals.`)
  if (process.env.PHASE4_ROLLBACK === 'yes') {
    await require('./phase4-rollback.cjs').verify(dbUrl(target), restored)
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1 }).finally(async () => {
  await db?.$disconnect(); await restored?.$disconnect()
  for (const name of created.reverse()) {
    try { run(exe('psql'), ['-X', '-v', 'ON_ERROR_STOP=1', '-c', `DROP DATABASE "${name}"`]) }
    catch { console.error('Could not remove disposable database:', name); process.exitCode = 1 }
  }
  if (temp) fs.rmSync(temp, { recursive: true, force: true })
})
