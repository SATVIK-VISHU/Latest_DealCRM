const {spawnSync}=require('node:child_process')
const {randomBytes}=require('node:crypto')
const fs=require('node:fs')
const path=require('node:path')
const raw=process.env.DIRECT_DATABASE_URL||process.env.DATABASE_URL
if(!raw)throw Error('Set DIRECT_DATABASE_URL in .env')
const url=new URL(raw)
if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('This helper only creates databases on localhost')
const existing=process.argv[2]
if(existing&&!/^dealcrm_security_test_[a-f0-9]{10}$/.test(existing))throw Error('Invalid test database name')
const name=existing||'dealcrm_security_test_'+randomBytes(5).toString('hex')
const psql=process.env.PSQL_PATH||(fs.existsSync('E:/software/PostgreSQL/17/bin/psql.exe')?'E:/software/PostgreSQL/17/bin/psql.exe':'psql')
const env={...process.env,PGHOST:url.hostname,PGPORT:url.port||'5432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:'postgres'}
function run(exe,args,childEnv){
 const result=spawnSync(exe,args,{env:childEnv,stdio:'inherit',shell:false})
 if(result.error)throw result.error
 if(result.status!==0)throw Error('Command failed with exit code '+result.status)
}
if(!existing)run(psql,['-X','-v','ON_ERROR_STOP=1','-c','CREATE DATABASE "'+name+'"'],env)
url.pathname='/'+name
const testEnv={...process.env,DATABASE_URL:url.toString(),DIRECT_DATABASE_URL:url.toString(),TEST_DATABASE_URL:url.toString(),ALLOW_TEST_DATABASE:'yes'}
for(const [key,file] of Object.entries({PRISMA_SCHEMA_ENGINE_BINARY:'schema-engine-windows.exe',PRISMA_QUERY_ENGINE_LIBRARY:'query_engine-windows.dll.node'})){
 const installed=path.resolve('node_modules','@prisma','engines',file)
 if(process.platform==='win32'&&fs.existsSync(installed))testEnv[key]=installed
}
console.log('Using isolated database:',name)
try {
run(process.execPath,[path.join('node_modules','prisma','build','index.js'),'migrate','deploy'],testEnv)
run(process.execPath,['tests/postgres.test.cjs'],testEnv)
if(process.env.RUN_PHASE3_TESTS==='yes')run(process.execPath,['tests/phase3-http.cjs'],testEnv)
if(process.env.RUN_PHASE2_TESTS==='yes')run(process.execPath,['tests/phase2-http.cjs'],testEnv)
if(process.env.RUN_HTTP_SECURITY_TESTS==='yes')run(process.execPath,['tests/security-http.cjs'],testEnv)
console.log('Test database retained for inspection:',name)
} finally {
 if(!existing && process.env.CLEANUP_TEST_DATABASE==='yes') {
  run(psql,['-X','-v','ON_ERROR_STOP=1','-c','DROP DATABASE "'+name+'"'],env)
  console.log('Removed isolated test database:',name)
 }
}
