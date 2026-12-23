const {spawnSync}=require('node:child_process')
const r=spawnSync(process.execPath,['scripts/verify-postgres.cjs'],{env:{...process.env,RUN_PHASE3_TESTS:'yes'},stdio:'inherit'})
if(r.error)throw r.error
process.exitCode=r.status??1
