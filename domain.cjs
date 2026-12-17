const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const file=process.env.DEAL_DATA_FILE || path.join(process.cwd(),'data.json');
const stages = ['Meeting Booked','Qualified','Proposal Sent','Negotiation','Closed Won','Closed Lost'];
const seed = () => ({stages, deals:[['Enterprise Platform License','Google',50000,0,'Satvik Srivastava','2027-03-31'],['Cloud Migration','Microsoft',84000,2,'Alex Morgan','2027-02-28'],['Analytics Suite','Figma',32500,1,'Jamie Chen','2027-04-15'],['Security Expansion','Stripe',62000,3,'Satvik Srivastava','2027-01-30'],['Team Workspace','Notion',18500,0,'Taylor Reed','2027-05-12'],['Data Infrastructure','Databricks',112000,2,'Alex Morgan','2027-03-20']].map((a,i)=>({id:String(i+1),name:a[0],company:a[1],amount:a[2],stage:a[3],owner:a[4],close:a[5],created:'2026-12-15',next:'',activities:[],tasks:[],contacts:[],history:[{text:'Deal created',date:'2026-12-15T11:09:00Z'}]})), settings:{organization:'Deal Workspace',fields:[],teams:[],rules:[]}});
let db = fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):seed();
function save(){fs.writeFileSync(file+'.tmp',JSON.stringify(db,null,2));fs.renameSync(file+'.tmp',file)}


function getState(){return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):db}
function execute(input){
 if(process.env.VERCEL)return {status:503,data:{error:"This preview is read-only on Vercel. Persistent database storage is required to save changes."}};
 db=getState();
 const json=(status,data)=>({status,data});
 try{
 const c=input;let d=db.deals.find(x=>x.id===c.id);
 if(c.action==='create'||c.action==='update'){
 if(c.action==='update'&&!d)return json(404,{error:'Deal unavailable'});
 const v=c.values;if(!v||!String(v.name||'').trim()||!String(v.company||'').trim()||!Number.isFinite(Number(v.amount))||Number(v.amount)<0||!Number.isInteger(Number(v.stage))||!db.stages[Number(v.stage)])return json(400,{error:'Enter a name, company, valid amount and stage.'});
 if(!d){d={id:crypto.randomUUID(),activities:[],tasks:[],contacts:[],history:[],created:new Date().toISOString()};db.deals.unshift(d)}
 const old=d.stage;Object.assign(d,{name:String(v.name).trim(),company:String(v.company).trim(),amount:Number(v.amount),stage:Number(v.stage),owner:String(v.owner||'Satvik Srivastava'),close:String(v.close||''),next:String(v.next||'')});
 d.history.unshift({text:old===undefined?'Deal created':old!==d.stage?'Stage changed to '+db.stages[d.stage]:'Deal updated',date:new Date().toISOString()});
 }else if(c.action==='delete'){if(!d)return json(404,{error:'Deal unavailable'});db.deals=db.deals.filter(x=>x!==d)}
 else if(c.action==='child'){if(!d||!['activities','tasks','contacts'].includes(c.kind)||!String(c.value?.name||'').trim())return json(400,{error:'Invalid entry'});d[c.kind].unshift({...c.value,id:crypto.randomUUID(),date:new Date().toISOString()});d.history.unshift({text:c.kind==='activities'?'Activity logged':c.kind==='tasks'?'Task added':'Contact added',date:new Date().toISOString()})}
 else if(c.action==='complete'){const t=d?.tasks.find(x=>x.id===c.taskId);if(!t)return json(404,{error:'Task unavailable'});t.done=!t.done}
 else if(c.action==='settings'){if(!['fields','teams','rules','organization','stages'].includes(c.key))return json(400,{error:'Invalid setting'});if(c.key==='stages'){if(typeof c.value!=='string'||!c.value.trim())return json(400,{error:'Name required'});db.stages.push(c.value.trim())}else if(c.key==='organization')db.settings.organization=String(c.value);else db.settings[c.key].push(String(c.value))}
 else return json(400,{error:'Unknown command'});
 save();return json(200,db);

 }catch(e){return json(400,{error:'Invalid request'})}
}
module.exports={getState,execute};
