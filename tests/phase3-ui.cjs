const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict')
const {webcrypto}=require('node:crypto')
const {identity,state}=require('./ui-preview.cjs')
Object.assign(identity.grants,{'workflows.view':'ORG','workflows.draft':'ORG','workflows.activate':'ORG','analytics.view':'ORG'})
const nodes={app:{innerHTML:''},overlay:{innerHTML:''}}
const document={addEventListener(){},getElementById:id=>nodes[id]||null,querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>({}),head:{append(){}},activeElement:null}
const location={pathname:'/deals',search:'',hash:'',origin:'http://localhost'}
const navigate=(_,__,p)=>{const u=new URL(p,location.origin);location.pathname=u.pathname;location.search=u.search}
const report={from:'2026-01-01',to:'2026-12-31',currency:'USD',openAmount:'100',weighted:'50',won:'0',winRate:null,openCount:1,wonCount:0,lostCount:0,averageWon:null,averageCycleDays:null,unscheduled:0,categories:[],owners:[],stages:[],months:[],dwell:[],quotas:[],followups:[]}
const sandbox={document,location,history:{pushState:navigate,replaceState:navigate},window:null,URL,URLSearchParams,crypto:webcrypto,structuredClone,console,setTimeout,clearTimeout,setInterval:()=>0,
 fetch:async url=>{const u=String(url);return {ok:true,json:async()=>structuredClone(u.includes('/api/insights')?(u.includes('workflows')?{rules:[],logs:[],dead:[]}:u.includes('settings')?{organization:{reportingCurrency:'USD',defaultDealCurrency:'USD',enabledCurrencies:['USD']},quotas:[]}:u.includes('notifications')?{rows:[],unread:0}:report):u.includes('/api/identity/session')?identity:u.includes('/api/directory')?{items:[],nextCursor:null}:state)}}}
sandbox.window=sandbox;vm.createContext(sandbox)
for(const file of ['public/app.js','public/phase2.js','public/phase3.js','public/revisions.js'])vm.runInContext(fs.readFileSync(file,'utf8'),sandbox)
const run=s=>vm.runInContext(s,sandbox)
const settle=()=>new Promise(r=>setTimeout(r,30))
async function main(){
 await settle()
 await run("go('Deals','44444444-4444-4444-8444-444444444444')");await settle();assert.match(nodes.app.innerHTML,/Deal version history/)
 await run("go('Forecast')");await settle();assert.match(nodes.app.innerHTML,/Forecast categories/)
 await run("go('Analytics')");await settle();assert.match(nodes.app.innerHTML,/Stage duration/)
 await run("go('Automation')");await settle();assert.match(nodes.app.innerHTML,/Execution history/)
 sandbox.p3AddAction=()=>{};run('p3RuleForm()');assert.match(nodes.overlay.innerHTML,/Preview matches/)
 await run("go('Organization')");await settle();assert.match(nodes.app.innerHTML,/Worker and FX status|Currencies/)
 console.log('Phase 3 UI rendering smoke checks passed')
}
main().catch(e=>{console.error(e);process.exitCode=1})
