// Local, synthetic UI fixture for visual regression checks. Never deployed as application data.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../public')
const pipeline='11111111-1111-4111-8111-111111111111'
const stage='22222222-2222-4222-8222-222222222222'
const user='33333333-3333-4333-8333-333333333333'
const identity={user:{id:user,name:'Test User',email:'test@example.test'},organization:{id:'test',name:'Test Workspace',defaultDealCurrency:'USD'},memberships:[],admin:true,grants:Object.fromEntries(['deals.view','deals.create','deals.edit','deals.transition','deals.assign','deals.archive','deals.export','pipelines.manage','fields.manage','currency.manage'].map(k=>[k,'ORG']))}
const state={pipelineId:pipeline,pipelines:[{id:pipeline,name:'Default pipeline',isDefault:true,isArchived:false,version:1,teamIds:[],stages:[{id:stage,name:'Qualified',type:'OPEN',probability:25,category:'PIPELINE'}]}],stages:['Qualified'],stageMeta:[{id:stage,name:'Qualified',type:'OPEN',probability:25,category:'PIPELINE'}],reportingCurrency:'USD',defaultCurrency:'USD',settings:{organization:'Test Workspace',fields:[],teams:[],rules:[]},members:[{id:user,name:'Test User'}],views:[],rates:[],nextCursor:null,totals:[{stageId:stage,status:'OPEN',count:1,amount:'12500',weighted:'3125'}],deals:[{id:'44444444-4444-4444-8444-444444444444',name:'Test opportunity',company:'Test company',companyId:'55555555-5555-4555-8555-555555555555',pipelineId:pipeline,stageId:stage,status:'OPEN',amount:'12500',currency:'USD',reportingCurrency:'USD',convertedAmount:'12500',owner:'Test User',ownerId:user,version:1,created:'2026-12-18T00:00:00Z',close:'2027-01-20',expectedCloseDate:'2027-01-20',activities:[],tasks:[],contacts:[],history:[],customFields:[]}]}
const html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="app"></div><div id="overlay"></div><script>window.fetch=async function(url){let data=String(url).includes("/api/identity/session")?'+JSON.stringify(identity)+':String(url).includes("/api/directory")?{items:[],nextCursor:null}:'+JSON.stringify(state)+';return {ok:true,json:async()=>structuredClone(data)}};</script><script src="/app.js"></script></body></html>'
const assets={'/app.js':'text/javascript','/phase2.js':'text/javascript','/style.css':'text/css','/logo.jpeg':'image/jpeg'}
module.exports={identity,state}
if(require.main===module)http.createServer((req,res)=>{
 const p=new URL(req.url,'http://127.0.0.1').pathname
 if(assets[p]){res.writeHead(200,{'Content-Type':assets[p]});fs.createReadStream(path.join(root,p.slice(1))).pipe(res)}
 else {res.writeHead(200,{'Content-Type':'text/html'});res.end(html)}
}).listen(3231,'127.0.0.1',()=>console.log('Synthetic UI preview: http://127.0.0.1:3231/deals'))

