const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
const {webcrypto}=require('node:crypto')
const {identity,state}=require('./ui-preview.cjs')
const nodes={app:{innerHTML:''},overlay:{innerHTML:''}}
const document={
 addEventListener(){},
 getElementById:id=>nodes[id]||null,querySelector:()=>null,querySelectorAll:()=>[],
 createElement:()=>({}),head:{append(){}},activeElement:null
}
const location={pathname:'/deals',search:'',hash:'',origin:'http://localhost'}
const navigate=(_,__,p)=>{const u=new URL(p,location.origin);location.pathname=u.pathname;location.search=u.search}
const sandbox={document,location,history:{pushState:navigate,replaceState:navigate},window:null,URL,URLSearchParams,crypto:webcrypto,structuredClone,console,setTimeout,clearTimeout,
 fetch:async url=>({ok:true,json:async()=>structuredClone(String(url).includes('/api/identity/session')?identity:String(url).includes('/api/directory')?{items:[],nextCursor:null}:state)})}
sandbox.window=sandbox
vm.createContext(sandbox)
vm.runInContext(fs.readFileSync('public/app.js','utf8'),sandbox)
vm.runInContext(fs.readFileSync('public/phase2.js','utf8'),sandbox)
const run=s=>vm.runInContext(s,sandbox)
async function main(){
 await new Promise(r=>setImmediate(r))
 assert.match(nodes.app.innerHTML,/Test opportunity/)
 assert.match(nodes.app.innerHTML,/Deal name/)
 run('dealForm()');assert.match(nodes.overlay.innerHTML,/Create deal/)
 assert.equal(run(`parseCSV('name,company\\n"Deal, A","Acme ""Co"""')[1][0]`),'Deal, A')
 assert.equal(run(`validColumns('amount,name,amount,invalid').join(',')`),'amount,name')
 await run("go('Deals','44444444-4444-4444-8444-444444444444')")
 assert.match(nodes.app.innerHTML,/Activity timeline/)
 await run("go('Pipelines')")
 assert.match(nodes.app.innerHTML,/Default pipeline/)
 run('pipelineForm()');assert.match(nodes.overlay.innerHTML,/Preview impact/)
 await run("go('Companies')")
 assert.match(nodes.app.innerHTML,/No matching records/)
 await run("go('Overview')")
 assert.match(nodes.app.innerHTML,/Sales overview/)
 console.log('Phase 2 UI rendering smoke checks passed.')
}
main().catch(e=>{console.error(e);process.exitCode=1})

