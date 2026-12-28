const { spawnSync } = require('node:child_process')
// The underlying helper refuses non-local database URLs and generates a unique DB.
const result = spawnSync(process.execPath, ['scripts/verify-postgres.cjs'], {
  stdio: 'inherit',
  env: { ...process.env, RUN_PHASE2_TESTS: 'yes', RUN_PHASE3_TESTS: 'yes', RUN_HTTP_SECURITY_TESTS: 'yes', CLEANUP_TEST_DATABASE: 'yes', PHASE4_CAPTURE: process.argv.includes('--visual') ? 'yes' : 'no' }
})
if (result.error) console.error(result.error.message)
process.exitCode = result.status ?? 1
