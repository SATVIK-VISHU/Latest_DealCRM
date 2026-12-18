const {spawnSync}=require('node:child_process')
const result=spawnSync(process.execPath,['scripts/verify-postgres.cjs'],{
 env:{...process.env,RUN_PHASE2_TESTS:'yes'},stdio:'inherit'
})
if(result.error)throw result.error
process.exitCode=result.status??1
