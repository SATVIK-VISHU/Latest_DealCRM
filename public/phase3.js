// Phase 3 reporting, automation and notifications
const p3PreviousOther=window.other, p3PreviousRender=window.render, p3PreviousWorkspace=window.workspace, p3PreviousGo=window.go
let p3Report=null,p3Rules=null,p3Settings=null,p3Period={},p3Loading={},p3Errors={},p3Stream=null,p3Unread=0,p3Session='',p3Timer=null
async function p3Read(view,params={}) {
 const r=await fetch('/api/insights?'+new URLSearchParams({view,...params}),{cache:'no-store'}),j=await r.json()
 if(!r.ok)throw Error(j.error||'Request failed')
 return j
}
function p3Load(kind) {
 if(p3Loading[kind])return
 p3Loading[kind]=true;delete p3Errors[kind]
 const params=kind==='reports'?p3Period:{}
 p3Read(kind,params).then(data=>{
  if(kind==='reports')p3Report=data
  if(kind==='workflows')p3Rules=data
  if(kind==='settings')p3Settings=data
 }).catch(e=>{p3Errors[kind]=e.message;p3Loading[kind]=false;toast(e.message)}).finally(()=>{
  p3Loading[kind]=false
  if(db&&((kind==='reports'&&(['Forecast','Analytics'].includes(page)||tab==='Analytics'))||(kind==='workflows'&&page==='Automation')||(kind==='settings'&&page==='Organization')))p3PreviousRender()
 })
}
function p3Table(head,rows) {
 return '<div class="tablewrap"><table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
 (rows.length?rows.map(r=>'<tr>'+r.map(c=>'<td>'+esc(c??'—')+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+head.length+'">No matching records.</td></tr>')+'</tbody></table></div>'
}
function p3ReportView(mode) {
 const r=p3Report
 if(!r&&p3Errors.reports)return '<div class="empty">'+esc(p3Errors.reports)+' <button onclick="p3Load(\'reports\')">Retry</button></div>'
 if(!r){if(!p3Loading.reports)setTimeout(()=>p3Load('reports'),0);return '<div class="empty">Loading report…</div>'}
 const filters='<form class="toolbar" onsubmit="event.preventDefault();p3ApplyPeriod(this)">'+
 '<label class="field">From<input type="date" name="from" value="'+esc(r.from)+'" required></label><label class="field">To<input type="date" name="to" value="'+esc(r.to)+'" required></label>'+
 '<label class="field">Pipeline<select name="pipeline"><option value="">All permitted</option>'+selectOptions(db.pipelines,p3Period.pipeline||'')+'</select></label>'+
 '<label class="field">Owner<select name="owner"><option value="">All permitted</option>'+selectOptions(db.members,p3Period.owner||'')+'</select></label>'+
 '<label class="field">Team<select name="team"><option value="">All permitted</option>'+selectOptions(db.settings.teams,p3Period.team||'')+'</select></label><button class="primary">Apply</button></form>'
 const kpis=metrics([['Open forecast',money(r.openAmount,r.currency)],['Weighted forecast',money(r.weighted,r.currency)],['Won revenue',money(r.won,r.currency)],['Win rate',r.winRate===null?'N/A':(r.winRate*100).toFixed(1)+'%']])
 const section=(title,body)=>'<section class="panel"><h2>'+esc(title)+'</h2>'+body+'</section>'
 const drill='<div class="actions">'+btn('Explore matching deals','','p3Drill()')+'</div>'
 const categories=section('Forecast categories',p3Table(['Category','Deals','Value'],r.categories.map(c=>[c.category,c.count,money(c.amount,r.currency)])))
 if(mode==='Forecast')return filters+kpis+drill+categories+section('Quotas',p3Table(['Period start','Period end','Currency','Target','Won','Attainment'],r.quotas.map(q=>[date(q.periodStart),date(q.periodEnd),q.currency,money(q.targetAmount,q.currency),q.actual===null?'N/A':money(q.actual,q.currency),q.attainment===null?'N/A':(q.attainment*100).toFixed(1)+'%']))+'<p class="sub">Attainment requires the full quota period, matching currency and no pipeline or team filter.</p>')+'<p class="sub">Unscheduled open deals · '+r.unscheduled+' · Reporting period uses UTC.</p>'
 return filters+kpis+drill+categories+
 section('Stage volume',p3Table(['Stage','Deals','Value'],r.stages.map(s=>[s.name,s.count,money(s.amount,r.currency)])))+
 section('Won revenue by month',p3Table(['Month','Revenue'],r.months.map(m=>[m.month,money(m.amount,r.currency)])))+
 section('Owner leaderboard',p3Table(['Owner','Won deals','Revenue'],r.owners.map(o=>[o.name,o.count,money(o.won,r.currency)])))+
 section('Stage duration',p3Table(['Stage','Average days'],[...new Set(r.dwell.map(d=>d.stageId))].map(id=>{const a=r.dwell.filter(d=>d.stageId===id);return [db.pipelines.flatMap(p=>p.stages).find(s=>s.id===id)?.name||id,(a.reduce((n,x)=>n+x.seconds,0)/a.length/86400).toFixed(1)]})))+
 section('Follow-ups',r.followups.map(d=>'<div class="record-line"><button class="link" onclick="go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+'</button><span>Health '+d.healthScore+'</span></div>').join('')||'<p class="sub">No follow-ups in this period.</p>')+
 '<p class="sub">UTC · Closed cohort uses actual close date. Open forecast uses expected or revised close date. Average cycle '+(r.averageCycleDays===null?'N/A':r.averageCycleDays.toFixed(1)+' days')+' · Average won deal '+(r.averageWon===null?'N/A':money(r.averageWon,r.currency))+'</p>'
}
function p3ApplyPeriod(form) {
 p3Period=Object.fromEntries([...new FormData(form)].filter(([,v])=>v));p3Report=null;p3Load('reports');render()
}
function p3WorkflowView() {
 if(!can('workflows.view'))return '<div class="empty">Workflow access is unavailable.</div>'
 if(!p3Rules&&p3Errors.workflows)return '<div class="empty">'+esc(p3Errors.workflows)+' <button onclick="p3Load(\'workflows\')">Retry</button></div>'
 if(!p3Rules){if(!p3Loading.workflows)setTimeout(()=>p3Load('workflows'),0);return '<div class="empty">Loading workflows…</div>'}
 return '<div class="heading"><div><h1>Automation</h1><p class="description">Manage bounded deal workflows.</p></div>'+
 (can('workflows.draft')?btn('New workflow','plus','p3RuleForm()','primary'):'')+'</div><section class="panel"><h2>Workflows</h2>'+
 (p3Rules.rules.length?p3Rules.rules.map(r=>'<div class="record-line"><div><strong>'+esc(r.name)+'</strong><div class="sub">'+esc(r.trigger)+' · '+(r.isActive?'Active':'Draft')+' · v'+r.version+'</div></div><div class="actions">'+
 (!r.isActive&&can('workflows.draft')?btn('Edit','','p3RuleForm(\''+r.id+'\')'):'')+
 (can('workflows.activate')?btn(r.isActive?'Disable':'Publish','','p3Activate(\''+r.id+'\','+r.version+','+(!r.isActive)+')'):'')+'</div></div>').join(''):'<p class="sub">No workflows yet.</p>')+
 '</section><section class="panel"><h2>Execution history</h2>'+p3Table(['Rule','Status','Created'],p3Rules.logs.map(l=>[p3Rules.rules.find(r=>r.id===l.ruleId)?.name||'Workflow',l.status,date(l.createdAt)]))+ (p3Rules.dead?.length?'<h3>Dead events</h3>'+p3Rules.dead.map(d=>'<div class="record-line"><span>'+esc(d.eventType)+' · '+esc(d.lastError||'')+'</span>'+btn('Replay','','p3Replay(\''+d.id+'\')')+'</div>').join(''):'')+'</section>'
}
function p3RuleForm(id) {
 const r=p3Rules?.rules.find(x=>x.id===id)
 window.p3Editing=r||null
 drawer(r?'Edit workflow':'New workflow',field('Name','name',r?.name||'','text',true)+
 selectField('Trigger','trigger',['DEAL_CREATED','STAGE_CHANGED','CLOSED_WON','CLOSED_LOST','STALLED','CLOSE_APPROACHING','MISSING_NEXT_STEP'].map(t=>'<option '+(r?.trigger===t?'selected':'')+'>'+t+'</option>').join(''))+
 '<h3>Conditions</h3><div id="p3Conditions"></div><button type="button" onclick="p3AddCondition()">Add condition</button><h3>Actions</h3><div id="p3Actions"></div><button type="button" onclick="p3AddAction()">Add action</button><button type="button" onclick="p3Preview(this.form)">Preview matches</button><div id="p3Preview"></div><p class="sub">Actions target the deal owner. Conditions are combined with AND.</p>',
 'p3SaveRule')
 for(const c of r?.conditions||[])p3AddCondition(c)
 for(const a of r?.actions||[{type:'CREATE_TASK',title:'Follow up',dueDays:1}])p3AddAction(a)
}
function p3AddCondition(c={field:'status',op:'eq',value:'OPEN'}) {
 const el=document.createElement('div');el.className='p3-row'
 el.innerHTML='<select class="p3-field">'+['status','forecast','stageId','amount'].map(v=>'<option '+(c.field===v?'selected':'')+'>'+v+'</option>').join('')+'</select>'+
 '<select class="p3-op">'+['eq','gte','lte'].map(v=>'<option '+(c.op===v?'selected':'')+'>'+v+'</option>').join('')+'</select>'+
 '<input class="p3-value" aria-label="Condition value" value="'+esc(c.value)+'" required><button type="button" onclick="this.parentElement.remove()">Remove</button>'
 document.getElementById('p3Conditions').append(el)
}
function p3AddAction(a={type:'NOTIFY',message:'Review deal'}) {
 const el=document.createElement('div');el.className='p3-row'
 el.innerHTML='<select class="p3-type" onchange="p3ActionType(this)">'+['CREATE_TASK','NOTIFY'].map(v=>'<option '+(a.type===v?'selected':'')+'>'+v+'</option>').join('')+'</select>'+
 '<input class="p3-text" aria-label="Task title or notification message" required value="'+esc(a.title||a.message||'')+'">'+
 '<input class="p3-days" type="number" min="0" max="365" value="'+(a.dueDays??1)+'" aria-label="Due in days"><button type="button" onclick="this.parentElement.remove()">Remove</button>'
 document.getElementById('p3Actions').append(el);p3ActionType(el.querySelector('select'))
}
function p3ActionType(el){el.parentElement.querySelector('.p3-days').hidden=el.value!=='CREATE_TASK'}
function p3RuleValues(form) {
 const f=new FormData(form),old=window.p3Editing
 const conditions=[...document.querySelectorAll('#p3Conditions .p3-row')].map(e=>({field:e.querySelector('.p3-field').value,op:e.querySelector('.p3-op').value,value:e.querySelector('.p3-value').value}))
 const actions=[...document.querySelectorAll('#p3Actions .p3-row')].map(e=>e.querySelector('.p3-type').value==='CREATE_TASK'?{type:'CREATE_TASK',title:e.querySelector('.p3-text').value,dueDays:Number(e.querySelector('.p3-days').value)}:{type:'NOTIFY',message:e.querySelector('.p3-text').value})
 return {...(old?{id:old.id,version:old.version}:{}),name:f.get('name'),trigger:f.get('trigger'),conditions,actions}
}
async function p3Preview(form) {
 try{const r=await command({action:'workflowPreview',values:p3RuleValues(form)});document.getElementById('p3Preview').textContent=r.count+' matching deals. '+r.examples.map(d=>d.name).join(', ')}catch(e){showSaveError(e)}
}
async function p3SaveRule(form) {
 try{await command({action:'workflowSave',values:p3RuleValues(form)});closeDrawer();p3Rules=null;p3Load('workflows');render();toast('Workflow saved')}catch(e){showSaveError(e)}
}
async function p3Activate(id,version,active) {
 try{await command({action:'workflowActivate',id,expectedVersion:version,values:{active}});p3Rules=null;p3Load('workflows');render();toast(active?'Workflow published':'Workflow disabled')}catch(e){toast(e.message)}
}
function p3Organization() {
 if(!p3Settings&&p3Errors.settings)return p3PreviousOther()+'<p>'+esc(p3Errors.settings)+'</p>'
 if(!p3Settings){if(!p3Loading.settings)setTimeout(()=>p3Load('settings'),0);return p3PreviousOther()+'<p class="sub">Loading currency settings…</p>'}
 const o=p3Settings.organization
 return p3PreviousOther()+'<section class="panel"><div class="sectiontitle"><h2>Currencies</h2>'+
 (can('currency.manage')?btn('Edit currencies','','p3CurrencyForm()'):'')+'</div><div class="property"><span>Reporting</span><strong>'+esc(o.reportingCurrency)+'</strong></div><div class="property"><span>Default deal currency</span><strong>'+esc(o.defaultDealCurrency)+'</strong></div><p class="sub">Enabled · '+esc(o.enabledCurrencies.join(', '))+'</p></section>'+
 '<section class="panel"><div class="sectiontitle"><h2>Quotas</h2>'+(can('currency.manage')?btn('Add quota','plus','p3QuotaForm()'):'')+'</div>'+
 p3Table(['Owner','Period','Currency','Target'],p3Settings.quotas.map(q=>[db.members.find(m=>m.id===q.ownerId)?.name||q.ownerId,date(q.periodStart)+' – '+date(q.periodEnd),q.currency,q.targetAmount]))+'</section>'+
 (can('currency.manage')||can('workflows.replay')?'<section class="panel"><div class="sectiontitle"><h2>Worker and FX status</h2>'+btn('View status','','p3Operations()')+'</div></section>':'')+
 (can('currency.manage')?'<section class="panel"><div class="sectiontitle"><h2>Exchange rates</h2>'+btn('Add manual rate','plus','rateForm()')+'</div><p class="sub">ECB reference rates refresh through the worker. Manual rates are also supported.</p></section>':'')
}
function p3CurrencyForm() {
 const o=p3Settings.organization
 drawer('Workspace currencies',field('Reporting currency','reporting',o.reportingCurrency,'text',true)+field('Default deal currency','defaultCurrency',o.defaultDealCurrency,'text',true)+field('Enabled currencies (comma separated)','enabled',o.enabledCurrencies.join(', '),'text',true)+'<p class="sub">Changing reporting currency revalues existing deals using available rates.</p><label><input type="checkbox" name="confirm"> Confirm revaluation if reporting currency changes</label>','p3SaveCurrency')
}
async function p3SaveCurrency(form) {
 const f=new FormData(form),up=x=>String(x).trim().toUpperCase()
 try{await command({action:'currencySettings',values:{reporting:up(f.get('reporting')),defaultCurrency:up(f.get('defaultCurrency')),enabled:String(f.get('enabled')).split(',').map(up).filter(Boolean),confirmRevalue:f.has('confirm')}});closeDrawer();p3Settings=null;await bootstrap();p3Load('settings');toast('Currencies saved')}catch(e){showSaveError(e)}
}
function p3QuotaForm() {
 drawer('Create quota',selectField('Owner','ownerId',selectOptions(db.members,identity.user.id))+field('Period start','start','','date',true)+field('Period end','end','','date',true)+field('Currency','currency',db.reportingCurrency,'text',true)+field('Target amount','amount','','text',true),'p3SaveQuota')
}
async function p3SaveQuota(form) {
 const v=Object.fromEntries(new FormData(form));v.currency=v.currency.toUpperCase()
 try{await command({action:'quota',values:v});closeDrawer();p3Settings=null;p3Load('settings');toast('Quota created')}catch(e){showSaveError(e)}
}
window.other=function(){
 if(['Forecast','Analytics'].includes(page))return '<div class="heading"><div><h1>'+esc(page)+'</h1><p class="description">Scoped sales performance and forecasting.</p></div></div>'+p3ReportView(page)
 if(page==='Automation')return p3WorkflowView()
 if(page==='Organization')return p3Organization()
 return p3PreviousOther()
}
window.analytics=function(){return p3ReportView('Analytics')}
window.workspace=function(){
 const base=p3PreviousWorkspace(),d=db.deals.find(x=>x.id===detail)
 if(!d)return base
 return base+'<section class="panel"><div class="sectiontitle"><h2>Deal health</h2><strong>'+esc(d.healthScore)+' / 100</strong></div><p class="sub">Calculated by the background worker. Open the health details for reasons.</p>'+
 btn('Health details','','p3Health(\''+d.id+'\')')+'</section><section class="panel"><div class="sectiontitle"><h2>Company enrichment</h2><span class="pill">'+esc(d.companyEnrichment)+'</span></div>'+btn('Enrichment history','','p3Enrichment(\''+d.id+'\')')+'</section>'
}
async function p3Health(id) {
 try{const r=await p3Read('health',{deal:id});drawer('Deal health','<h2>'+esc(r.score)+' / 100</h2><p class="sub">Calculated '+esc(r.computedAt||'Not yet calculated')+'</p>'+r.alerts.map(a=>'<div class="record-line"><strong>'+esc(a.type)+'</strong><span>'+esc(a.message)+'</span></div>').join('')+(r.alerts.length?'':'<p>No open alerts.</p>'),'dismissNotification','Done')}catch(e){toast(e.message)}
}
async function p3Enrich(id) {
 try{await command({action:'enrichmentRetry',id});closeDrawer();await refresh();toast('Enrichment queued')}catch(e){toast(e.message)}
}
window.notifications=async function(){
 try{
  const n=await p3Read('notifications');p3Unread=n.unread
  drawer('Notifications',n.rows.map(x=>'<div class="record-line"><div><strong>'+esc(x.message)+'</strong><div class="sub">'+esc(x.deal.name)+' · '+date(x.createdAt)+'</div></div><div class="actions"><button type="button" onclick="p3ReadOne(\''+x.id+'\')">Mark read</button><button type="button" onclick="closeDrawer();go(\'Deals\',\''+x.dealId+'\')">Open</button></div></div>').join('')+
   (n.rows.length?'<button type="button" onclick="p3MarkRead()">Mark all read</button>':'<p class="sub">No notifications yet.</p>'),'dismissNotification','Done')
 }catch(e){toast(e.message)}
}
async function p3MarkRead() {
 try{await command({action:'notificationRead',values:{}});closeDrawer();p3Unread=0;render();toast('Notifications marked read')}catch(e){toast(e.message)}
}
function p3Connect() {
 const session=identity?.organization?.id&&identity.organization.id+':'+identity.user.id
 if(!session||session===p3Session)return
 p3Stream?.close();if(p3Timer)clearInterval(p3Timer);p3Session=session;p3Report=null;p3Rules=null;p3Settings=null
 const update=async()=>{
  try{const n=await p3Read('notifications');p3Unread=n.unread;const b=document.querySelector('[title="Notifications"]');if(b){b.setAttribute('data-unread',String(p3Unread));b.setAttribute('aria-label','Notifications, '+p3Unread+' unread')}}catch{}
 }
 if('EventSource' in window){p3Stream=new EventSource('/api/notifications/stream');p3Stream.addEventListener('notifications',update)}
 p3Timer=setInterval(update,30000);void update()
}
window.render=function(){p3PreviousRender();if(db)p3Connect()}
window.go=async function(p,id=null){await p3PreviousGo(p,id);if(p==='Organization'){p3Settings=null;p3Load('settings')}if(p==='Automation'){p3Rules=null;p3Load('workflows')}}
if(db)render()

async function p3Replay(id) {
 try{await command({action:'workflowReplay',id});p3Rules=null;p3Load('workflows');render();toast('Event queued for replay')}catch(e){toast(e.message)}
}
async function p3Enrichment(id) {
 try {
  const r=await p3Read('enrichment',{deal:id})
  drawer('Company enrichment','<div class="property"><span>Status</span><strong>'+esc(r.status)+'</strong></div>'+
   (r.metadata?'<div class="property"><span>Source</span><strong>'+esc(r.metadata.sourceUrl)+'</strong></div><p>'+esc(r.metadata.description||'')+'</p>':'')+
   '<h3>Job history</h3>'+r.jobs.map(j=>'<div class="property"><span>'+date(j.createdAt)+'</span><strong>'+esc(j.status)+' · '+j.attempts+' attempts</strong></div>').join('')+
   (can('deals.edit')&&db.deals.find(d=>d.id===id)?.companyDomain?'<button type="button" onclick="p3Enrich(\''+id+'\')">Retry enrichment</button>':''),
   'dismissNotification','Done')
 }catch(e){toast(e.message)}
}

function p3Drill() {
 drawer('Explore report deals',selectField('Cohort','cohort',['open','won','lost','unscheduled'].map(x=>'<option>'+x+'</option>').join(''))+
  selectField('Forecast category','category','<option value="">All</option>'+['PIPELINE','BEST_CASE','COMMIT','CLOSED','OMITTED'].map(x=>'<option>'+x+'</option>').join(''))+
  selectField('Stage','stage','<option value="">All</option>'+selectOptions(db.pipelines.flatMap(p=>p.stages),'',x=>x.name))+
  '<p class="sub">Uses the report period and workspace filters.</p><div id="p3DrillResults"></div>','p3DrillSubmit','Search')
}
async function p3DrillSubmit(form) {
 const r=p3Report,f=Object.fromEntries([...new FormData(form)].filter(([,v])=>v))
 window.p3DrillQuery={...p3Period,from:r.from,to:r.to,...f}
 await p3DrillFetch()
}
async function p3DrillFetch(cursor) {
 try {
  const r=await p3Read('reportDeals',{...window.p3DrillQuery,...(cursor?{cursor}:{})})
  const box=document.getElementById('p3DrillResults')
  box.innerHTML=r.items.map(d=>'<div class="record-line"><div><strong>'+esc(d.name)+'</strong><div class="sub">'+esc(d.owner.user.name)+' · '+money(d.convertedAmount,d.reportingCurrency)+'</div></div><button type="button" onclick="closeDrawer();go(\'Deals\',\''+d.id+'\')">Open</button></div>').join('')+
   (r.nextCursor?'<button type="button" onclick="p3DrillFetch(\''+r.nextCursor+'\')">Next page</button>':'')||'<p>No matching deals.</p>'
 }catch(e){showSaveError(e)}
}
async function p3Operations() {
 try {
  const r=await p3Read('operations')
  drawer('Worker and FX status',p3Table(['Outbox status','Count'],r.events.map(x=>[x.status,x._count._all]))+
   p3Table(['Enrichment status','Count'],r.jobs.map(x=>[x.status,x._count._all]))+
   '<h3>Latest ECB refresh</h3><p>'+esc(r.fx?r.fx.status+' · '+r.fx.startedAt+' · '+(r.fx.detail||''):'No refresh recorded')+'</p>',
   'dismissNotification','Done')
 }catch(e){toast(e.message)}
}

async function p3ReadOne(id) {
 try{await command({action:'notificationRead',values:{id}});await notifications()}catch(e){toast(e.message)}
}
const p3PreviousSignOut=window.signOut
window.signOut=async function(all=false){
 await p3PreviousSignOut(all)
 if(!db){p3Stream?.close();if(p3Timer)clearInterval(p3Timer);p3Session='';p3Report=null;p3Rules=null;p3Settings=null}
}
