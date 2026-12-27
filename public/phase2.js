// Phase 2 workspace interactions
let phaseFilters={}, activePipeline='', nextPage=null, boardPages={}, loadSerial=0, pipelineDraft=null, detailMode='overview'
const uuidKey=()=>crypto.randomUUID()
const can=cap=>identity?.grants[cap]&&identity.grants[cap]!=='NONE'
function readUrlFilters(){
 const p=new URLSearchParams(location.search), f={}
 for(const k of ['pipeline','stage','owner','team','q','min','max','createdFrom','createdTo','closeFrom','closeTo','archived'])if(p.has(k))f[k]=p.get(k)
 return f
}
function filterQuery(extra={}){
 const p=new URLSearchParams()
 for(const [k,v] of Object.entries({...phaseFilters,...(activePipeline?{pipeline:activePipeline}:{}),...extra}))if(v!==undefined&&v!==null&&v!=='')p.set(k,String(v))
 return p
}
async function fetchState(extra={}){
 const serial=++loadSerial, p=extra.deal?new URLSearchParams({deal:extra.deal}):filterQuery(extra)
 const r=await fetch('/api/state?'+p,{cache:'no-store'}), data=await r.json()
 if(!r.ok)throw Error(data.error||'Workspace unavailable')
 if(serial!==loadSerial)return false
 db=data;activePipeline=data.pipelineId||'';nextPage=data.nextCursor;return true
}
async function bootstrap(){
 try{
  identity=await identityCall('session')
  const parts=location.pathname.split('/').filter(Boolean)
  page=[...nav,...settings].find(a=>a[0].toLowerCase().replaceAll(' ','-')===parts[0])?.[0]||'Overview'
  detail=parts[0]==='deals'?parts[1]||null:null
  phaseFilters=readUrlFilters();activePipeline=phaseFilters.pipeline||'';delete phaseFilters.pipeline;const urlView=new URLSearchParams(location.search);view=urlView.get('view')==='board'?'board':'table';columns=validColumns(urlView.get('columns')||'')
  await fetchState(detail?{deal:detail}:{})
  render();if(page==='Team & permissions')loadAdmin();if(['Companies','Contacts','Tasks'].includes(page))await loadDirectory();if(page==='Deals'&&!detail&&view==='board')loadBoards()
 }catch(e){if(!identity)showLogin(e.message==='Sign in required'||e.message==='Session expired'?'':e.message);else{toast(e.message);if(!db)showLogin(e.message)}}
}
function setUrl(){
 const params=filterQuery();params.set('view',view);params.set('columns',columns.join(','));const q=params.toString()
 history.replaceState({},'',location.pathname+(q?'?'+q:''))
}
async function go(p,id=null){
 document.getElementById('side')?.classList.remove('open')
 page=p;detail=id;detailMode='overview';tab='Overview';query='';stageFilter='';filters=false;selected.clear();globalQuery=''
 phaseFilters={};boardPages={};directoryData=null;directoryCursor=null;directoryQuery=''
 history.pushState({},'',id?'/deals/'+encodeURIComponent(id):'/'+p.toLowerCase().replaceAll(' ','-'))
 try{await fetchState(id?{deal:id}:{});render();if(p==='Team & permissions')loadAdmin();if(['Companies','Contacts','Tasks'].includes(p))await loadDirectory();if(p==='Deals'&&!id&&view==='board')loadBoards()}catch(e){toast(e.message)}
}
window.onpopstate=()=>bootstrap()
async function command(c){
 const r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(c)})
 const j=await r.json()
 if(!r.ok){const e=Error(j.error||'Request failed');e.status=r.status;e.currentVersion=j.currentVersion;throw e}
 return j
}
async function refresh(){
 await fetchState(detail?{deal:detail}:{});boardPages={};render();if(page==='Deals'&&!detail&&view==='board')loadBoards()
}
async function switchPipeline(id){
 activePipeline=id;phaseFilters={};selected.clear();boardPages={};setUrl()
 try{await fetchState();render();if(view==='board')loadBoards()}catch(e){toast(e.message)}
}
function selectOptions(items,value,label=x=>x.name,id=x=>x.id){
 return items.map(x=>'<option value="'+esc(id(x))+'" '+(id(x)===value?'selected':'')+'>'+esc(label(x))+'</option>').join('')
}
function selectField(label,name,options){return '<label class="field">'+esc(label)+'<select name="'+name+'">'+options+'</select></label>'}
function pipelinePicker(){
 return '<select aria-label="Pipeline" onchange="switchPipeline(this.value)">'+selectOptions(db.pipelines.filter(p=>!p.isArchived),activePipeline)+'</select>'
}
function filtered(){return db.deals}
function totalCount(){return db.totals.reduce((n,g)=>n+g.count,0)}
function totalAmount(status,weighted=false){return db.totals.filter(g=>!status||g.status===status).reduce((n,g)=>n+Number(weighted?g.weighted:g.amount),0)}
function totalStatus(s){return db.totals.filter(g=>g.status===s).reduce((n,g)=>n+g.count,0)}
function dealPage(){
 const header='<div class="heading"><div><div class="eyebrow">Sales workspace</div><h1>Deals</h1><p class="description">Manage opportunities across your sales pipelines.</p></div><div class="actions">'+(can('deals.create')?btn('Import CSV','','importCSV()'):'')+(can('deals.create')?btn('Create deal','plus','dealForm()','primary'):'')+'</div></div>'
 const toolbar='<div class="toolbar">'+pipelinePicker()+'<label class="search">'+I('search')+'<input id="dealSearch" placeholder="Search deals" value="'+esc(phaseFilters.q||'')+'" oninput="queueSearch(this.value)"></label>'+btn('Filters','filter','filterForm()')+btn('Views','','viewForm()')+'<span class="spacer"></span>'+(can('deals.export')?btn('Export CSV','','exportCSV()'):'')+'<div class="seg">'+['table','board'].map(v=>'<button class="'+(view===v?'active':'')+'" onclick="changeView(\''+v+'\')">'+I(v)+' '+(v==='table'?'Table':'Board')+'</button>').join('')+'</div></div>'
 return header+'<div class="deal-summary"><div class="summary-item"><span class="summary-label">Open pipeline</span><strong>'+money(totalAmount('OPEN'))+'</strong></div><div class="summary-item"><span class="summary-label">Weighted value</span><strong>'+money(totalAmount('OPEN',true))+'</strong></div><div class="summary-item"><span class="summary-label">Open deals</span><strong>'+totalStatus('OPEN')+'</strong></div><div class="summary-note">'+esc(db.reportingCurrency)+'</div></div><section class="directory">'+toolbar+'<div id="results">'+results(db.deals)+'</div></section>'
}
let searchTimer
function queueSearch(v){clearTimeout(searchTimer);searchTimer=setTimeout(async()=>{phaseFilters.q=v;setUrl();try{await fetchState();boardPages={};document.getElementById('results').innerHTML=results(db.deals);if(view==='board')loadBoards()}catch(e){toast(e.message)}},300)}
function changeView(v){view=v;boardPages={};setUrl();render();if(v==='board')loadBoards()}
async function loadBoards(){
 const serial=loadSerial
 try{
  const pages=await Promise.all(db.stageMeta.filter(s=>!phaseFilters.stage||s.id===phaseFilters.stage).map(async s=>{
   const r=await fetch('/api/state?'+filterQuery({stage:s.id,limit:25}),{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);return [s.id,{deals:j.deals,cursor:j.nextCursor}]
  }))
  if(serial!==loadSerial||view!=='board'||page!=='Deals'||detail)return
  boardPages=Object.fromEntries(pages);document.getElementById('results').innerHTML=results(db.deals)
 }catch(e){toast(e.message)}
}
async function moreBoard(id){
 const b=boardPages[id];if(!b?.cursor)return
 try{const r=await fetch('/api/state?'+filterQuery({stage:id,cursor:b.cursor,limit:25}),{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);b.deals.push(...j.deals);b.cursor=j.nextCursor;document.getElementById('results').innerHTML=results(db.deals)}catch(e){toast(e.message)}
}
async function moreList(){
 if(!nextPage)return
 try{const r=await fetch('/api/state?'+filterQuery({cursor:nextPage}),{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);db.deals.push(...j.deals);nextPage=j.nextCursor;document.getElementById('results').innerHTML=results(db.deals)}catch(e){toast(e.message)}
}
function results(rows){
 if(view==='board')return '<div class="board">'+db.stageMeta.filter(s=>!phaseFilters.stage||s.id===phaseFilters.stage).map(s=>{
  const b=boardPages[s.id],g=db.totals.find(g=>g.stageId===s.id),ds=b?.deals||rows.filter(d=>d.stageId===s.id)
  return '<div class="column" ondragover="event.preventDefault()" ondrop="dropDeal(event,\''+s.id+'\')"><h3>'+esc(s.name)+' · '+(g?.count||0)+'</h3><p class="sub">'+money(g?.amount||0)+'</p>'+ds.map(d=>'<div class="card" '+(can('deals.transition')?'draggable="true" ondragstart="event.dataTransfer.setData(\'text/plain\',\''+d.id+'\')"':'')+'><button class="link" onclick="go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+'</button><p>'+co(d.company)+'</p><strong>'+money(d.amount,d.currency)+'</strong><p>'+owner(d.owner)+'</p>'+(can('deals.transition')?'<button onclick="transitionForm(\''+d.id+'\')">Move stage</button>':'')+'</div>').join('')+(b?.cursor?btn('Load more','','moreBoard(\''+s.id+'\')'):'')+'</div>'
 }).join('')+'</div>'
 return tableResults(rows)
 /* const selectedActions=selected.size?'<div class="toolbar"><span>'+selected.size+' selected</span>'+ (can('deals.archive')?btn('Archive selected','','bulkAction(\'archive\')'):'')+(can('deals.assign')?btn('Reassign selected','','bulkAssign()'):'')+'</div>':''
 return selectedActions+'<div class="tablewrap"><table><thead><tr><th><input type="checkbox" aria-label="Select visible page" onchange="selectAll(this.checked)"></th><th>Deal name</th><th>Company</th><th>Amount</th><th>Stage</th><th>Owner</th><th>Close date</th></tr></thead><tbody>'+rows.map(d=>'<tr><td><input type="checkbox" aria-label="Select deal" '+(selected.has(d.id)?'checked':'')+' onchange="selectDeal(\''+d.id+'\',this.checked)"></td><td><button class="link" onclick="go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+'</button></td><td>'+co(d.company)+'</td><td>'+money(d.amount,d.currency)+'</td><td>'+pill(db.stageMeta.find(s=>s.id===d.stageId)?.name||'')+'</td><td>'+owner(d.owner)+'</td><td>'+date(d.close)+'</td></tr>').join('')+'</tbody></table>'+(rows.length?'':'<div class="empty">No matching deals.</div>')+'</div><div class="foot"><span>'+rows.length+' of '+totalCount()+' deals</span>'+(nextPage?btn('Load more','','moreList()'):'')+'</div>' */
}
function selectDeal(id,on){on?selected.add(id):selected.delete(id);document.getElementById('results').innerHTML=results(db.deals)}
function selectAll(on){selected=on?new Set(db.deals.map(d=>d.id)):new Set();document.getElementById('results').innerHTML=results(db.deals)}
function filterForm(){
 const f=phaseFilters
 drawer('Filter deals',selectField('Stage','stage','<option value="">All stages</option>'+selectOptions(db.stageMeta,f.stage))+selectField('Owner','owner','<option value="">All owners</option>'+selectOptions(db.members,f.owner))+selectField('Team','team','<option value="">All teams</option>'+selectOptions(db.settings.teams,f.team))+field('Minimum amount','min',f.min||'','number')+field('Maximum amount','max',f.max||'','number')+['createdFrom','createdTo','closeFrom','closeTo'].map(k=>field(({createdFrom:'Created from',createdTo:'Created to',closeFrom:'Close from',closeTo:'Close to'})[k],k,f[k]||'','date')).join('')+selectField('Archive','archived','<option value="no">Active</option><option value="yes" '+(f.archived==='yes'?'selected':'')+'>Archived</option>'),'saveFilters','Apply filters')
}
async function saveFilters(form){
 const values=Object.fromEntries(new FormData(form));phaseFilters=Object.fromEntries(Object.entries(values).filter(([,v])=>v!==''));selected.clear();boardPages={};setUrl()
 try{await fetchState();closeDrawer();render();if(view==='board')loadBoards()}catch(e){document.getElementById('formError').textContent=e.message}
}
function dealForm(id){
 const d=db.deals.find(x=>x.id===id), p=db.pipelines.find(p=>p.id===(d?.pipelineId||activePipeline))
 window.dealEdit=id;window.dealVersion=d?.version;window.dealKey=uuidKey()
 const members=db.members, ownerId=d?.ownerId||identity.user.id
 const body=field('Deal name','name',d?.name||'','text',true)+field('Company name','company',d?.company||'','text',true)+field('Company domain (optional)','domain',d?.companyDomain||'')+'<p class="sub">Quick Add creates a company without visiting its website.</p>'+
 (!d?selectField('Pipeline','pipelineId',selectOptions(db.pipelines.filter(p=>!p.isArchived),p?.id||activePipeline)): '')+
 (!d?selectField('Initial stage','stageId',selectOptions((p?.stages||[]).filter(s=>s.type==='OPEN'),p?.stages.find(s=>s.type==='OPEN')?.id)): '')+
 selectField('Owner','ownerId',selectOptions(members,ownerId))+
 selectField('Team','teamId','<option value="">No team</option>'+selectOptions(db.settings.teams,d?.teamId))+
 field('Amount','amount',d?.amount||'','text',true)+field('ISO currency','currency',d?.currency||db.defaultCurrency,'text',true)+
 field('Expected close date','expectedCloseDate',d?.expectedCloseDate||'','date')+(d?field('Revised close date','revisedCloseDate',d.revisedCloseDate||'','date'):'')+
 field('Next step','nextStep',d?.next||'')+field('Next step date','nextStepDueAt',d?.nextStepDueAt||'','date')+'<label class="field">Description<textarea name="description">'+esc(d?.description||'')+'</textarea></label>'
 drawer(d?'Edit deal':'Create deal',body+(!d?creationFields():''),'saveDeal')
 const select=document.querySelector('.drawer select[name=pipelineId]')
 if(select)select.onchange=()=>{const p=db.pipelines.find(p=>p.id===select.value);document.querySelector('.drawer select[name=stageId]').innerHTML=selectOptions(p.stages.filter(s=>s.type==='OPEN'),p.stages.find(s=>s.type==='OPEN')?.id)}
}
async function saveDeal(form){
 const v=Object.fromEntries(new FormData(form)),d=db.deals.find(x=>x.id===window.dealEdit)
 const company=v.company===d?.company&&v.domain===(d?.companyDomain||'')?{id:d.companyId}:{name:v.company,...(v.domain?{domain:v.domain}:{})}
 const values={name:v.name,company,ownerId:v.ownerId,teamId:v.teamId||null,amount:v.amount,currency:v.currency.toUpperCase(),description:v.description,nextStep:v.nextStep,expectedCloseDate:v.expectedCloseDate||null,nextStepDueAt:v.nextStepDueAt||null}
 if(d){
  // Avoid requiring assignment permission for unchanged ownership.
  if(values.ownerId===d.ownerId)delete values.ownerId
  if(values.teamId===d.teamId)delete values.teamId
  values.revisedCloseDate=v.revisedCloseDate||null
  if(values.amount===d.amount)delete values.amount
  if(values.currency===d.currency)delete values.currency
  if(v.company===d.company&&v.domain===(d.companyDomain||''))delete values.company
 }else{values.pipelineId=v.pipelineId;values.stageId=v.stageId;values.idempotencyKey=window.dealKey;values.customFields=creationFieldValues(form)}
 try{
  const r=await command({action:d?'update':'create',...(d?{id:d.id,expectedVersion:window.dealVersion}:{}),values})
  closeDrawer();activePipeline=values.pipelineId||activePipeline;phaseFilters={};await refresh();toast('Deal saved')
 }catch(e){showSaveError(e)}
}
function showSaveError(e){
 if(e.status===409&&document.querySelector('.drawer')?.getAttribute('aria-label')==='Edit deal'){compareDraft(e);return}
 const el=document.getElementById('formError');if(!el)return
 el.textContent=e.message+(e.currentVersion?' (current version '+e.currentVersion+')':'')
 if(e.status===409){const b=document.createElement('button');b.type='button';b.textContent='Reload latest record';b.onclick=async()=>{closeDrawer();await refresh();toast('Latest record loaded')};el.append(document.createElement('br'),b)}
}
function transitionForm(id,target){
 const d=db.deals.find(x=>x.id===id)||Object.values(boardPages).flatMap(p=>p.deals).find(x=>x.id===id)
 if(!d)return
 window.transitionDeal=d;window.transitionKey=uuidKey()
 drawer('Change stage',selectField('Destination stage','stageId',selectOptions(db.stageMeta.filter(s=>s.id!==d.stageId),target))+field('Loss reason (required for closed lost)','lostReason','','text'),'saveTransition','Update stage')
}
async function saveTransition(form){
 const v=Object.fromEntries(new FormData(form)),d=window.transitionDeal
 try{await command({action:'transition',id:d.id,values:{stageId:v.stageId,lostReason:v.lostReason,expectedVersion:d.version,idempotencyKey:window.transitionKey}});closeDrawer();await refresh();if(view==='board')loadBoards();toast('Stage updated')}catch(e){showSaveError(e)}
}
function move(id,stageId){transitionForm(id,stageId)}
function dropDeal(e,id){e.preventDefault();transitionForm(e.dataTransfer.getData('text/plain'),id)}
async function archiveDeal(id){
 const d=db.deals.find(x=>x.id===id);if(!d||!confirm('Archive this deal?'))return
 try{await command({action:'archive',id,expectedVersion:d.version});await go('Deals');toast('Deal archived')}catch(e){toast(e.message)}
}
async function bulkAction(action,ownerId){
 if(action==='archive'&&!confirm('Archive selected deals?'))return
 const errors=[]
 for(const id of selected){const d=db.deals.find(x=>x.id===id);if(!d)continue
  try{await command({action:action==='archive'?'archive':'update',id,expectedVersion:d.version,...(action==='archive'?{}:{values:{ownerId}})})}catch(e){errors.push(d.name+': '+e.message)}
 }
 closeDrawer();selected.clear();await refresh();toast(errors.length?errors.join(' · '):'Bulk update complete')
}
function bulkAssign(){drawer('Reassign selected',selectField('Owner','ownerId',selectOptions(db.members,identity.user.id)),'saveBulk')}
function saveBulk(f){return bulkAction('assign',new FormData(f).get('ownerId'))}

function workspace(){
 const d=db.deals.find(x=>x.id===detail)
 if(!d)return '<div class="empty">Deal unavailable. '+btn('Back to deals','','go(\'Deals\')')+'</div>'
 if(detailMode==='fields')return '<div class="heading"><div><div class="sub">Deals / '+esc(d.name)+'</div><h1>'+esc(d.name)+'</h1></div>'+(can('deals.edit')?btn('Edit deal','','dealForm(\''+d.id+'\')','primary'):'')+'</div>'+detailTabs()+'<section class="panel"><h2>All fields</h2>'+[['Name',d.name],['Company',d.company],['Amount',d.amount],['Currency',d.currency],['Reporting currency',d.reportingCurrency],['Reporting amount',d.convertedAmount],['Probability',d.probability],['Owner',d.owner],['Status',d.status],['Expected close',date(d.expectedCloseDate)],['Revised close',date(d.revisedCloseDate)],['Actual close',date(d.actualCloseAt)],['Next step',d.next],['Next step date',date(d.nextStepDueAt)],['Description',d.description],['Loss reason',d.lostReason],['Version',d.version]].map(([k,v])=>'<div class="property"><span>'+esc(k)+'</span><strong>'+esc(v??'—')+'</strong></div>').join('')+db.settings.fields.filter(f=>f.isActive).map(f=>'<div class="property"><span>'+esc(f.label)+'</span><strong>'+esc(JSON.stringify(d.customFields.find(v=>v.fieldId===f.id)?.value)??'—')+'</strong>'+(can('deals.edit')?btn('Edit','','fieldValueForm(\''+f.id+'\')'):'')+'</div>').join('')+'</section>'
 const stage=db.stageMeta.find(s=>s.id===d.stageId)
 return '<div class="sub"><button class="link" onclick="go(\'Deals\')">Deals</button> / '+esc(d.name)+'</div><div class="heading"><div><h1>'+esc(d.name)+'</h1><p>'+co(d.company)+' · '+money(d.amount,d.currency)+'</p></div><div class="actions">'+(can('deals.transition')?btn('Change stage','','transitionForm(\''+d.id+'\')'):'')+(can('deals.transition')&&can('deals.edit')?btn('Move pipeline','','migrationForm(\''+d.id+'\')'):'')+(can('deals.edit')?btn('Edit deal','','dealForm(\''+d.id+'\')','primary'):'')+(can('deals.archive')?btn('Archive','','archiveDeal(\''+d.id+'\')'):'')+'</div></div>'+
 detailTabs()+'<div class="detail"><div><section class="panel"><h2>Deal information</h2>'+[['Company',d.company],['Domain',d.companyDomain||'—'],['Source',d.companySource],['Enrichment',d.companyEnrichment],['Amount',money(d.amount,d.currency)],['Reporting value',money(d.convertedAmount,d.reportingCurrency)],['Pipeline',db.pipelines.find(p=>p.id===d.pipelineId)?.name],['Stage',stage?.name||'Archived stage'],['Owner',d.owner],['Expected close',date(d.expectedCloseDate)],['Revised close',date(d.revisedCloseDate)],['Actual close',date(d.actualCloseAt)],['Loss reason',d.lostReason||'—'],['Next step',d.next||'—'],['Next step date',date(d.nextStepDueAt)],['Version',d.version]].map(([k,v])=>'<div class="property"><span>'+esc(k)+'</span><strong>'+esc(v||'—')+'</strong></div>').join('')+'</section>'+
 '<section class="panel"><div class="sectiontitle"><h2>Contacts</h2>'+(can('deals.edit')?btn('Add contact','','childForm(\'contact\')'):'')+'</div>'+d.contacts.map(c=>'<div class="record-line"><div><strong>'+esc(c.name)+'</strong><div class="sub">'+esc(c.email)+' · '+esc(c.role)+(c.primary?' · Primary':'')+'</div></div>'+(can('deals.edit')?btn('Unlink','','unlinkContact(\''+c.linkId+'\')'):'')+'</div>').join('')+(d.contacts.length?'':'<div class="empty">No contacts linked.</div>')+'</section>'+
 '<section class="panel"><div class="sectiontitle"><h2>Tasks</h2>'+(can('deals.edit')?btn('Add task','','childForm(\'task\')'):'')+'</div>'+d.tasks.map(t=>'<div class="record-line"><div>'+esc(t.name)+'<div class="sub">'+date(t.due)+' · '+esc(t.priority)+'</div></div>'+ (can('deals.edit')?btn(t.done?'Reopen':'Complete','','taskStatus(\''+t.id+'\')'):'')+'</div>').join('')+'</section>'+
 '<section class="panel"><h2>Custom fields</h2>'+db.settings.fields.filter(f=>f.isActive).map(f=>'<div class="property"><span>'+esc(f.label)+'</span><strong>'+esc(JSON.stringify(d.customFields.find(v=>v.fieldId===f.id)?.value)??'—')+'</strong>'+(can('deals.edit')?btn('Edit','','fieldValueForm(\''+f.id+'\')'):'')+'</div>').join('')+'</section></div>'+
 '<section class="panel"><div class="sectiontitle"><h2>Activity timeline</h2>'+(can('deals.edit')?btn('Log activity','','childForm(\'activity\')'):'')+'</div><div class="tabs">'+['All','Emails','Calls','Meetings','Notes','Stage history'].map(t=>'<button class="tab '+((tab==='Overview'&&t==='All')||tab===t?'active':'')+'" onclick="tab=\''+t+'\';render()">'+t+'</button>').join('')+'</div>'+
 (tab==='Overview'||tab==='All'||tab==='Stage history'?d.history.map(h=>'<div class="timeline">'+esc(h.text)+' <span class="sub">'+date(h.date)+'</span></div>').join(''):'')+
 (tab==='Stage history'?'':d.activities.filter(a=>tab==='Overview'||tab==='All'||a.type===({Emails:'Email',Calls:'Call',Meetings:'Meeting',Notes:'Note'})[tab]).map(a=>'<div class="timeline"><strong>'+esc(a.name)+'</strong><div class="sub">'+esc(a.type)+' · '+date(a.date)+'</div><p>'+esc(a.body)+'</p></div>').join(''))+'</section></div>'
}
function childForm(kind){
 window.phaseChild=kind
 let body=''
 if(kind==='activity')body=field('Subject','subject','','text',true)+selectField('Type','type',['NOTE','CALL','MEETING','EMAIL'].map(t=>'<option>'+t+'</option>').join(''))+'<label class="field">Notes<textarea name="body"></textarea></label>'
 if(kind==='task')body=field('Task title','title','','text',true)+field('Due date','due','','date',true)+selectField('Assignee','assigneeId',selectOptions(db.members,identity.user.id))+selectField('Priority','priority',['NORMAL','LOW','HIGH','URGENT'].map(t=>'<option>'+t+'</option>').join(''))+'<label class="field">Description<textarea name="description"></textarea></label>'
 if(kind==='contact')body='<button type="button" onclick="loadContactChoices()">Link existing contact</button><div id="contactChoices"></div>'+field('Contact name','name','','text',true)+field('Email','email','','email')+field('Title','title')+field('Phone','phone','','tel')+selectField('Buyer role','role',['DECISION_MAKER','CHAMPION','INFLUENCER','BLOCKER','END_USER'].map(t=>'<option>'+t+'</option>').join(''))+'<label><input type="checkbox" name="primary"> Primary contact</label>'
 drawer({activity:'Log activity',task:'Add task',contact:'Add contact'}[kind],body,'saveChild')
}
async function saveChild(form){
 const v=Object.fromEntries(new FormData(form)),kind=window.phaseChild
 if(kind==='task'){v.dueAt=new Date(v.due+'T12:00:00Z').toISOString();delete v.due}
 if(kind==='contact'){if(!v.contactId)delete v.contactId;else {delete v.name;delete v.email;delete v.title;delete v.phone}v.primary=!!v.primary;for(const k of ['email','title','phone'])if(!v[k])delete v[k]}
 try{await command({action:kind,id:detail,values:v});closeDrawer();await refresh();toast('Entry saved')}catch(e){showSaveError(e)}
}
async function taskStatus(id){
 const t=db.deals[0]?.tasks.find(t=>t.id===id);if(!t)return
 try{await command({action:'taskStatus',id:detail,expectedVersion:t.version,values:{taskId:id,status:t.done?'OPEN':'COMPLETED'}});await refresh();toast('Task updated')}catch(e){toast(e.message)}
}
async function unlinkContact(linkId){
 if(!confirm('Unlink this contact? The contact record will be kept.'))return
 try{await command({action:'unlink',id:detail,values:{linkId}});await refresh();toast('Contact unlinked')}catch(e){toast(e.message)}
}
function fieldValueForm(id){
 const f=db.settings.fields.find(f=>f.id===id),d=db.deals.find(d=>d.id===detail),v=d.customFields.find(x=>x.fieldId===id)?.value
 window.fieldTarget=id
 const input=f.type==='BOOLEAN'?selectField(f.label,'value',['true','false'].map(x=>'<option '+(String(v)===x?'selected':'')+'>'+x+'</option>').join('')):f.type==='SELECT'?selectField(f.label,'value',(f.options||[]).map(x=>'<option '+(v===x?'selected':'')+'>'+esc(x)+'</option>').join('')):field(f.label,'value',Array.isArray(v)?v.join(','):v??'',f.type==='DATE'?'date':'text',f.isRequired)
 drawer(f.label,input+'<p class="sub">'+(f.type==='MULTI_SELECT'?'Enter options separated by commas.':'')+'</p>','saveFieldValue')
}
async function saveFieldValue(form){
 const f=db.settings.fields.find(x=>x.id===window.fieldTarget),d=db.deals.find(x=>x.id===detail),s=new FormData(form).get('value')
 const value=s===''?null:f.type==='BOOLEAN'?s==='true':f.type==='MULTI_SELECT'?s.split(',').map(x=>x.trim()).filter(Boolean):s
 try{await command({action:'fieldValue',id:d.id,expectedVersion:d.version,values:{fieldId:f.id,value}});closeDrawer();await refresh();toast('Field saved')}catch(e){showSaveError(e)}
}
function pipelineAdmin(){
 return '<div class="heading"><h1>Pipelines</h1>'+(can('pipelines.manage')?btn('New pipeline','plus','pipelineForm()','primary'):'')+'</div>'+db.pipelines.map(p=>'<section class="panel"><div class="sectiontitle"><h2>'+esc(p.name)+'</h2>'+(can('pipelines.manage')?btn('Edit','','pipelineForm(\''+p.id+'\')'):'')+'</div><p class="sub">'+(p.isDefault?'Default · ':'')+(p.isArchived?'Archived · ':'')+'Version '+p.version+'</p>'+p.stages.map(s=>'<div class="property"><span>'+esc(s.name)+'</span><strong>'+esc(s.type)+' · '+s.probability+'%</strong></div>').join('')+'</section>').join('')
}
function pipelineForm(id){
 const p=db.pipelines.find(p=>p.id===id)
 pipelineDraft=p?structuredClone(p):{name:'',description:'',isDefault:false,isArchived:false,teamIds:[],stages:[{name:'Open',type:'OPEN',probability:10,category:'PIPELINE'},{name:'Closed won',type:'WON',probability:100,category:'CLOSED'},{name:'Closed lost',type:'LOST',probability:0,category:'OMITTED'}]}
 drawPipelineForm()
}
function drawPipelineForm(){
 const p=pipelineDraft
 const stageRows=p.stages.map((s,i)=>'<div class="stage-editor" data-index="'+i+'">'+field('Stage name','stageName'+i,s.name,'text',true)+selectField('Type','stageType'+i,['OPEN','WON','LOST'].map(t=>'<option '+(s.type===t?'selected':'')+'>'+t+'</option>').join(''))+field('Probability','probability'+i,s.probability,'number',true)+selectField('Forecast category','category'+i,['PIPELINE','BEST_CASE','COMMIT','CLOSED','OMITTED'].map(t=>'<option '+(s.category===t?'selected':'')+'>'+t+'</option>').join(''))+field('Stale after days','stale'+i,s.staleDays||'','number')+'<div class="actions"><button type="button" onclick="stageEdit('+i+',-1)">Move up</button><button type="button" onclick="stageEdit('+i+',1)">Move down</button><button type="button" onclick="stageEdit('+i+',0)">Remove</button></div></div>').join('')
 drawer(p.id?'Edit pipeline':'New pipeline',field('Pipeline name','name',p.name,'text',true)+field('Description','description',p.description||'')+'<label><input type="checkbox" name="default" '+(p.isDefault?'checked':'')+'> Default pipeline</label><label><input type="checkbox" name="archived" '+(p.isArchived?'checked':'')+'> Archived</label><p class="sub">Team visibility (no selection means all teams)</p>'+db.settings.teams.map(t=>'<label><input type="checkbox" name="team" value="'+t.id+'" '+(p.teamIds.includes(t.id)?'checked':'')+'> '+esc(t.name)+'</label>').join('')+'<h3>Stages</h3><p class="sub">Reorder with the buttons. Referenced stages must be migrated before removal.</p>'+stageRows+'<button type="button" onclick="stageEdit(-1,2)">Add open stage</button><button type="button" onclick="previewPipeline()">Preview impact</button><p class="sub" id="pipelineImpact"></p>','savePipeline')
}
function capturePipeline(){
 const f=new FormData(document.querySelector('.drawer')),p=pipelineDraft
 p.name=f.get('name');p.description=f.get('description');p.isDefault=f.has('default');p.isArchived=f.has('archived');p.teamIds=f.getAll('team')
 p.stages=p.stages.map((s,i)=>({...s,name:f.get('stageName'+i),type:f.get('stageType'+i),probability:Number(f.get('probability'+i)),category:f.get('category'+i),staleDays:f.get('stale'+i)?Number(f.get('stale'+i)):null}))
}
function stageEdit(i,delta){
 capturePipeline();const a=pipelineDraft.stages
 if(i===-1)a.splice(Math.max(0,a.findIndex(s=>s.type==='WON')),0,{name:'',type:'OPEN',probability:10,category:'PIPELINE'})
 else if(delta===0)a.splice(i,1)
 else if(i+delta>=0&&i+delta<a.length)[a[i],a[i+delta]]=[a[i+delta],a[i]]
 closeDrawer();drawPipelineForm()
}
async function savePipeline(){
 capturePipeline()
 try{await command({action:'pipeline',values:pipelineDraft});closeDrawer();await refresh();toast('Pipeline saved')}catch(e){showSaveError(e)}
}
function customFieldAdmin(){
 return '<div class="heading"><h1>Custom fields</h1>'+(can('fields.manage')?btn('New field','plus','fieldDefinition()','primary'):'')+'</div><section class="panel">'+db.settings.fields.map(f=>'<div class="record-line"><div><strong>'+esc(f.label)+'</strong><div class="sub">'+esc(f.key)+' · '+esc(f.type)+(f.isActive?'':' · Inactive')+'</div></div>'+(can('fields.manage')?btn('Edit','','fieldDefinition(\''+f.id+'\')'):'')+'</div>').join('')+'</section>'
}
function fieldDefinition(id){
 const f=db.settings.fields.find(x=>x.id===id);window.fieldEdit=id
 drawer('Custom field',field('Label','label',f?.label||'','text',true)+field('Immutable key','key',f?.key||'','text',true)+selectField('Type','type',['TEXT','NUMBER','DATE','BOOLEAN','SELECT','MULTI_SELECT','URL'].map(t=>'<option '+(f?.type===t?'selected':'')+'>'+t+'</option>').join(''))+field('Options (comma separated)','options',(f?.options||[]).join(','))+'<label><input name="required" type="checkbox" '+(f?.isRequired?'checked':'')+'> Required</label><label><input name="active" type="checkbox" '+(!f||f.isActive?'checked':'')+'> Active</label>','saveFieldDefinition')
}
async function saveFieldDefinition(form){
 const f=new FormData(form),v={...(window.fieldEdit?{id:window.fieldEdit}:{}),key:f.get('key'),label:f.get('label'),type:f.get('type'),options:String(f.get('options')).split(',').map(s=>s.trim()).filter(Boolean),required:f.has('required'),active:f.has('active')}
 try{await command({action:'field',values:v});closeDrawer();await refresh();toast('Field saved')}catch(e){showSaveError(e)}
}
const baseOther=legacyOther
function other(){
 if(['Companies','Contacts','Tasks'].includes(page))return directoryPage()
 if(page==='Pipelines')return pipelineAdmin()
 if(page==='Custom fields')return customFieldAdmin()
 if(page==='Overview')return phaseDashboard()
 if(page==='Tasks'){
  const tasks=db.deals.flatMap(d=>d.tasks.map(t=>({...t,deal:d})))
  return '<div class="heading"><h1>Tasks</h1></div><section class="panel"><p class="sub">Tasks in the current pipeline page</p>'+tasks.map(t=>'<div class="record-line">'+esc(t.name)+' · '+date(t.due)+' '+btn('Open deal','','go(\'Deals\',\''+t.deal.id+'\')')+'</div>').join('')+'</section>'
 }
 return baseOther()
}
function phaseDashboard(){
 const recent=db.deals.slice(0,5),upcoming=db.deals.filter(d=>d.status==='OPEN'&&d.close).sort((a,b)=>a.close.localeCompare(b.close)).slice(0,5)
 return '<div class="heading"><div><div class="eyebrow">Workspace overview</div><h1>Sales overview</h1><p class="description">Pipeline performance and recent deals.</p></div>'+(can('deals.create')?btn('Create deal','plus','dealForm()','primary'):'')+'</div><div class="metrics dashboard-metrics">'+[['Open pipeline',money(totalAmount('OPEN'))],['Weighted pipeline',money(totalAmount('OPEN',true))],['Closed won',money(totalAmount('WON'))],['Closed lost',totalStatus('LOST')]].map(([k,v])=>'<div class="metric"><div class="label">'+k+'</div><b>'+esc(v)+'</b></div>').join('')+'</div>'+
 '<section class="panel"><div class="sectiontitle"><h2>Pipeline composition</h2>'+pipelinePicker()+'</div>'+db.stageMeta.map(s=>{const g=db.totals.find(g=>g.stageId===s.id),max=Math.max(1,...db.totals.map(g=>Number(g.amount)));return '<div class="stage-line"><span>'+esc(s.name)+'</span><div class="bar-track"><div class="bar-fill" style="width:'+100*Number(g?.amount||0)/max+'%"></div></div><strong>'+money(g?.amount||0)+'</strong><span class="sub">'+(g?.count||0)+' deals</span></div>'}).join('')+'</section><div class="dashboard-grid"><section class="panel"><h2>Upcoming closures</h2>'+dealLinks(upcoming,'No closing dates on this page.')+'</section><section class="panel"><h2>Recent deals</h2>'+dealLinks(recent,'No deals yet.')+'</section></div>'
}

function importCSV(){
 drawer('Import deals','<label class="field">CSV file<input name="file" type="file" accept=".csv,text/csv" required></label><p class="sub">Choose a file to map columns and preview records before importing.</p>','previewCSV','Preview')
}
function parseCSV(text){
 const rows=[];let row=[],cell='',quoted=false
 for(let i=0;i<text.length;i++){
  const c=text[i]
  if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=false;else cell+=c}
  else if(c==='"'&&cell==='')quoted=true
  else if(c===','){row.push(cell);cell=''}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))rows.push(row);row=[];cell=''}
  else cell+=c
 }
 if(quoted)throw Error('Unclosed CSV quotation')
 row.push(cell);if(row.some(Boolean))rows.push(row)
 return rows
}
let importRows=[],importHeaders=[],importMap={},importKeys=[],importFingerprint=''
async function fingerprint(s){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))
 return [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('')
}
async function previewCSV(form){
 try{
  const file=new FormData(form).get('file')
  if(file.size>2000000)throw Error('File must be under 2 MB')
  const content=(await file.text()).replace(/^\uFEFF/,'')
  const [headers,...rows]=parseCSV(content)
  if(!headers?.length||!rows.length||rows.length>500)throw Error('Use a header and 1–500 data rows')
  importHeaders=headers;importRows=rows;importFingerprint=await fingerprint(content)
  const fields=['name','company','amount','currency','stage','owner','close',...db.settings.fields.filter(f=>f.isActive).map(f=>'custom:'+f.id)]
  drawer('Map CSV columns',fields.map(k=>{const label=k.startsWith('custom:')?db.settings.fields.find(f=>f.id===k.slice(7))?.label:k;return selectField(label,k,'<option value="">Unmapped</option>'+headers.map((h,i)=>'<option value="'+i+'" '+(h.trim().toLowerCase()===String(label).toLowerCase()?'selected':'')+'>'+esc(h)+'</option>').join(''))}).join('')+'<p class="sub">'+rows.length+' rows · '+esc(db.pipelines.find(p=>p.id===activePipeline)?.name)+'</p>','previewMapped','Validate')
 }catch(e){showSaveError(e)}
}
function mappedRows(){
 return importRows.map((row,i)=>{
  const v=Object.fromEntries(Object.entries(importMap).map(([k,n])=>[k,n===''?'':(row[Number(n)]||'').trim()]))
  const stage=v.stage?db.stageMeta.find(s=>s.name.toLowerCase()===v.stage.toLowerCase()&&s.type==='OPEN'):db.stageMeta.find(s=>s.type==='OPEN')
  const matches=v.owner?db.members.filter(m=>m.name.toLowerCase()===v.owner.toLowerCase()):[{id:identity.user.id}]
  const error=!v.name||!v.company?'Name and company required':!/^\d{1,15}(\.\d{1,4})?$/.test(v.amount||'')?'Invalid amount':!stage?'Open stage not found':matches.length!==1?'Owner missing or ambiguous':v.close&&!/^\d{4}-\d{2}-\d{2}$/.test(v.close)?'Invalid close date':''
  const customFields={};let fieldError=''
  for(const f of db.settings.fields.filter(f=>f.isActive)){
   const s=v['custom:'+f.id]
   if(s){
    if(f.type==='BOOLEAN'&&!['true','false'].includes(s.toLowerCase()))fieldError='Invalid '+f.label
    customFields[f.id]=f.type==='BOOLEAN'?s.toLowerCase()==='true':f.type==='MULTI_SELECT'?s.split('|').map(x=>x.trim()):s
    if(f.type==='SELECT'&&!f.options.includes(s)||f.type==='MULTI_SELECT'&&customFields[f.id].some(x=>!f.options.includes(x)))fieldError='Invalid '+f.label
   }
  }
  const missing=db.settings.fields.some(f=>f.isActive&&f.isRequired&&customFields[f.id]===undefined)
  return {error:error||fieldError||(missing?'Required custom field missing':''),values:{name:v.name,company:{name:v.company},amount:v.amount,currency:(v.currency||db.defaultCurrency).toUpperCase(),pipelineId:activePipeline,stageId:stage?.id,ownerId:matches[0]?.id,expectedCloseDate:v.close||null,customFields,idempotencyKey:importKeys[i]}}
 })
}
async function previewMapped(form){
 importMap=Object.fromEntries(new FormData(form))
 const key=await fingerprint(importFingerprint+activePipeline+JSON.stringify(importMap))
 importKeys=importRows.map((_,i)=>'csv-'+key+'-'+i)
 const rows=mappedRows()
 drawer('Import preview','<p class="sub">'+rows.length+' rows · '+rows.filter(r=>r.error).length+' with errors</p>'+rows.slice(0,50).map((r,i)=>'<div class="property"><span>Row '+(i+2)+'</span><strong>'+esc(r.error||r.values.name)+'</strong></div>').join('')+'<p class="sub">Invalid rows will be skipped. Server validation still applies.</p>','runImport','Import valid rows')
}
async function runImport(){
 const rows=mappedRows(),errors=[];let count=0
 for(const [i,r] of rows.entries()){
  if(r.error){errors.push('Row '+(i+2)+': '+r.error);continue}
  try{await command({action:'create',values:r.values});count++}catch(e){errors.push('Row '+(i+2)+': '+e.message)}
 }
 closeDrawer();await refresh()
 drawer('Import results','<p>'+count+' imported or previously imported.</p>'+errors.map(e=>'<div class="timeline">'+esc(e)+'</div>').join(''),'dismissNotification','Done')
}
function exportCSV(){
 const fields=[['name','Deal name'],['company','Company'],['amount','Amount'],['currency','Currency'],['pipeline','Pipeline'],['stage','Stage'],['owner','Owner'],['close','Close date'],['created','Created date'],['status','Status'],['forecast','Forecast'],['reportingCurrency','Reporting currency'],['convertedAmount','Reporting value'],['weightedConvertedAmount','Weighted value'],['description','Description'],['next','Next step'],...db.settings.fields.filter(f=>f.isActive).map(f=>['custom:'+f.id,f.label])]
 drawer('Export deal fields',fields.map(([key,label])=>'<label class="field"><input type="checkbox" name="columns" value="'+esc(key)+'" checked> '+esc(label)+'</label>').join(''),'downloadDealCSV','Export')
}
async function downloadDealCSV(form){
 try{
  const selected=new FormData(form).getAll('columns')
  if(!selected.length){document.getElementById('formError').textContent='Select at least one field.';return}
  const query=filterQuery();query.set('columns',selected.join(','))
  const r=await fetch('/api/deals/export?'+query,{cache:'no-store'})
  if(!r.ok){const j=await r.json();throw Error(j.error||'Export failed')}
  const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='deals.csv';a.click();URL.revokeObjectURL(url)
  closeDrawer()
 }catch(e){document.getElementById('formError').textContent=e.message}
}
function viewForm(){
 drawer('Saved views',selectField('Load view','viewId','<option value="">Choose a view</option>'+selectOptions(db.views,undefined))+field('Save current view as','name')+field('Columns in order','columns',columns.join(','))+'<label><input name="shared" type="checkbox"> Shared with workspace</label>','saveView','Apply')
}
async function saveView(form){
 const f=new FormData(form),id=f.get('viewId'),name=f.get('name')
 try{
  if(id&&!name){const v=db.views.find(v=>v.id===id);phaseFilters=v.configuration.filters||{};activePipeline=v.configuration.pipeline||activePipeline;view=v.configuration.view==='board'?'board':'table';columns=validColumns((v.configuration.columns||[]).join(','));setUrl();closeDrawer();await refresh();if(view==='board')loadBoards();return}
  if(!name)throw Error('Choose a view or enter a name')
  await command({action:'view',values:{name,shared:f.has('shared'),configuration:{filters:phaseFilters,pipeline:activePipeline,view,columns:validColumns(f.get('columns')||'')}}})
  closeDrawer();await refresh();toast('View saved')
 }catch(e){showSaveError(e)}
}
function rateForm(){
 drawer('Add exchange rate',field('Base currency','base','','text',true)+field('Quote currency','quote',db.reportingCurrency,'text',true)+field('Rate','rate','','text',true)+field('Effective date','effective','','date',true),'saveRate')
}
async function saveRate(form){
 const v=Object.fromEntries(new FormData(form))
 try{await command({action:'rate',values:{base:v.base,quote:v.quote,rate:v.rate,effectiveAt:new Date(v.effective+'T00:00:00Z').toISOString()}});closeDrawer();await refresh();toast('Rate saved')}catch(e){showSaveError(e)}
}





// Workspace directories and extended controls
nav.splice(2,0,['Companies','grid'],['Contacts','user'])
let directoryData=null, directoryQuery='', directoryCursor=null
async function loadDirectory(kind=page.toLowerCase(),append=false){
 const p=new URLSearchParams({kind,q:directoryQuery,limit:'50'})
 if(append&&directoryCursor)p.set('cursor',directoryCursor)
 const r=await fetch('/api/directory?'+p,{cache:'no-store'}),j=await r.json()
 if(!r.ok)throw Error(j.error)
 directoryData=append?[...(directoryData||[]),...j.items]:j.items;directoryCursor=j.nextCursor
 if(['Companies','Contacts','Tasks'].includes(page))render()
}
function directoryPage(){
 const kind=page.toLowerCase(),items=directoryData
 return '<div class="heading"><h1>'+esc(page)+'</h1></div><section class="directory"><div class="toolbar"><label class="search">'+I('search')+'<input id="directorySearch" placeholder="Search '+kind+'" value="'+esc(directoryQuery)+'" oninput="searchDirectory(this.value)"></label></div>'+
 (items===null?'<div class="empty">Loading…</div>':items.length?items.map(x=>'<div class="record-line"><div><strong>'+esc(x.name||x.title)+'</strong><div class="sub">'+esc(x.domain||x.email||x.deal?.name||x.company?.name||'')+'</div></div>'+
 (kind==='tasks'?btn('Open deal','','go(\'Deals\',\''+x.dealId+'\')'):btn('View profile','','directoryProfile(\''+kind+'\',\''+x.id+'\')'))+'</div>').join(''):'<div class="empty">No matching records.</div>')+
 (directoryCursor?btn('Load more','','loadDirectory(\''+kind+'\',true).catch(e=>toast(e.message))'):'')+'</section>'
}
function searchDirectory(v){directoryQuery=v;clearTimeout(searchTimer);searchTimer=setTimeout(()=>loadDirectory().catch(e=>toast(e.message)),300)}
async function directoryProfile(kind,id){
 try{
  const r=await fetch('/api/directory?'+new URLSearchParams({kind,id}),{cache:'no-store'}),j=await r.json()
  if(!r.ok||!j.items.length)throw Error('Profile unavailable')
  const x=j.items[0],links=kind==='companies'?x.inverseDeal_company:x.inverseDealContact_contact.map(v=>v.deal)
  drawer(kind==='companies'?'Company profile':'Contact profile','<h2>'+esc(x.name)+'</h2>'+[['Domain',x.domain],['Email',x.email],['Title',x.title],['Phone',x.phone],['Company',x.company?.name],['Source',x.sourceType],['Enrichment',x.enrichmentStatus]].filter(([,v])=>v).map(([k,v])=>'<div class="property"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('')+'<h3>Related deals</h3>'+links.map(d=>'<button type="button" class="link" onclick="closeDrawer();go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+'</button>').join(''),'dismissNotification','Done')
 }catch(e){toast(e.message)}
}
async function moreTimeline(kind){
 try{
  const d=db.deals.find(x=>x.id===detail),key=kind==='activities'?'activityCursor':'historyCursor'
  const items=kind==='activities'?d.activities:d.history,cursor=d[key]||items.at(-1)?.id
  if(!cursor)return
  const r=await fetch('/api/directory?'+new URLSearchParams({kind,deal:detail,cursor})),j=await r.json()
  if(!r.ok)throw Error(j.error)
  if(kind==='activities')d.activities.push(...j.items.map(a=>({id:a.id,name:a.subject,type:a.type[0]+a.type.slice(1).toLowerCase(),body:a.body,date:a.occurredAt})))
  else d.history.push(...j.items.map(h=>({id:h.id,text:'Stage entered: '+h.toStage.name,date:h.enteredAt})))
  d[key]=j.nextCursor||'end'
  d.activities.sort((a,b)=>b.date.localeCompare(a.date));d.history.sort((a,b)=>b.date.localeCompare(a.date));render();renderTimelineControls()
 }catch(e){toast(e.message)}
}
function renderTimelineControls(){
 if(!detail)return
 const panel=[...document.querySelectorAll('.panel')].find(p=>p.querySelector('h2')?.textContent==='Activity timeline')
 if(!panel)return
 for(const kind of ['activities','history']){
  const d=db.deals.find(x=>x.id===detail),key=kind==='activities'?'activityCursor':'historyCursor'
  if(d[key]!=='end'&&(d[key]||(kind==='activities'?d.activities:d.history).length>=100))panel.insertAdjacentHTML('beforeend',btn('Load '+kind+' page','','moreTimeline(\''+kind+'\')'))
 }
}
function migrationForm(id){
 const d=db.deals.find(x=>x.id===id);window.migrationDeal=d;window.transitionKey=uuidKey()
 const ps=db.pipelines.filter(p=>!p.isArchived)
 drawer('Move to pipeline',selectField('Pipeline','pipelineId',selectOptions(ps,d.pipelineId))+selectField('Stage','stageId',selectOptions(ps.find(p=>p.id===d.pipelineId).stages.filter(s=>s.type==='OPEN')))+field('Loss reason','lostReason'),'saveMigration','Move deal')
 const sel=document.querySelector('.drawer select[name=pipelineId]')
 sel.onchange=()=>{const p=ps.find(p=>p.id===sel.value);document.querySelector('.drawer select[name=stageId]').innerHTML=selectOptions(p.stages.filter(s=>s.type==='OPEN'))}
}
async function saveMigration(form){
 const v=Object.fromEntries(new FormData(form)),d=window.migrationDeal
 try{await command({action:'transition',id:d.id,values:{...v,expectedVersion:d.version,idempotencyKey:window.transitionKey}});closeDrawer();activePipeline=v.pipelineId;await refresh();toast('Deal moved')}catch(e){showSaveError(e)}
}
function compareDraft(e){
 const el=document.getElementById('formError'),form=el?.closest('form')
 if(!el||!form)return
 el.textContent=e.message
 if(e.status===409){
  const b=document.createElement('button');b.type='button';b.textContent='Compare with latest'
  b.onclick=async()=>{
   try{
    const r=await fetch('/api/state?'+new URLSearchParams({deal:window.dealEdit})),j=await r.json()
    if(!r.ok||!j.deals.length)throw Error('Record unavailable')
    const d=j.deals[0],pre=document.createElement('pre')
    pre.textContent='Current version '+d.version+'\n'+JSON.stringify({name:d.name,amount:d.amount,currency:d.currency,owner:d.owner,close:d.close,next:d.next},null,2)+'\nYour draft remains in the form.'
    el.append(pre)
   }catch(err){el.append(' '+err.message)}
  };el.append(document.createElement('br'),b)
 }
}
function accountPage(){
 return legacyAccountPage()+'<section class="panel"><div class="sectiontitle"><h2>Exchange rates</h2>'+(can('currency.manage')?btn('Add rate','','rateForm()'):'')+'</div>'+db.rates.map(r=>'<div class="property"><span>'+esc(r.baseCurrency)+' / '+esc(r.quoteCurrency)+'</span><strong>'+esc(r.rate)+' · '+date(r.effectiveAt)+'</strong></div>').join('')+'</section>'
}


function creationFields(){
 return db.settings.fields.filter(f=>f.isActive).map(f=>{
  const label=f.label+(f.isRequired?' *':''),n='cf_'+f.id
  if(f.type==='BOOLEAN')return selectField(label,n,'<option value="">Choose</option><option value="true">Yes</option><option value="false">No</option>')
  if(f.type==='SELECT')return selectField(label,n,'<option value="">Choose</option>'+(f.options||[]).map(o=>'<option>'+esc(o)+'</option>').join(''))
  return field(label,n,'',f.type==='DATE'?'date':'text',f.isRequired)
 }).join('')
}
function creationFieldValues(form){
 const data=new FormData(form),out={}
 for(const f of db.settings.fields.filter(f=>f.isActive)){
  const s=data.get('cf_'+f.id)
  if(s!==null&&s!=='')out[f.id]=f.type==='BOOLEAN'?s==='true':f.type==='MULTI_SELECT'?s.split(',').map(x=>x.trim()).filter(Boolean):s
 }
 return out
}




const columnLabels={name:'Deal name',company:'Company',amount:'Amount',currency:'Currency',stage:'Stage',owner:'Owner',close:'Close date',created:'Created',forecast:'Forecast',health:'Health'}
const defaultColumns=['name','company','amount','stage','owner','close']
function validColumns(s){
 const a=[...new Set(String(s||'').split(',').map(v=>v.trim()).filter(v=>Object.hasOwn(columnLabels,v)))]
 return a.length?a:defaultColumns.slice()
}
let columns=defaultColumns.slice()
function tableResults(rows){
 const selectedActions=selected.size?'<div class="toolbar"><span>'+selected.size+' selected</span>'+(can('deals.archive')?btn('Archive selected','','bulkAction(\'archive\')'):'')+(can('deals.assign')?btn('Reassign selected','','bulkAssign()'):'')+'</div>':''
 const value=(d,k)=>({
  name:'<button class="link" onclick="go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+'</button>',
  company:co(d.company),amount:money(d.amount,d.currency),currency:esc(d.currency),
  stage:pill(db.stageMeta.find(s=>s.id===d.stageId)?.name||''),owner:owner(d.owner),
  close:date(d.close),created:date(d.created),forecast:esc(db.stageMeta.find(s=>s.id===d.stageId)?.category||'—'),health:esc(d.healthScore??'—')
 })[k]
 return selectedActions+'<div class="tablewrap"><table><thead><tr><th><input type="checkbox" aria-label="Select visible page" onchange="selectAll(this.checked)"></th>'+columns.map(k=>'<th>'+esc(columnLabels[k])+'</th>').join('')+'</tr></thead><tbody>'+rows.map(d=>'<tr><td><input type="checkbox" aria-label="Select deal" '+(selected.has(d.id)?'checked':'')+' onchange="selectDeal(\''+d.id+'\',this.checked)"></td>'+columns.map(k=>'<td>'+value(d,k)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+(rows.length?'':'<div class="empty">No matching deals.</div>')+'</div><div class="foot"><span>'+rows.length+' of '+totalCount()+' deals · Created date ↓</span>'+(nextPage?btn('Load more','','moreList()'):'')+'</div>'
}

bootstrap();
async function previewPipeline(){
 capturePipeline()
 try{
  const r=await command({action:'pipelinePreview',values:pipelineDraft})
  const el=document.getElementById('pipelineImpact')
  el.textContent='Open deals: '+(r.open||0)+'. Referenced deals in removed stages: '+r.affected+'. '+(r.stages||[]).map(s=>s.name+': '+s.count).join(', ')
 }catch(e){showSaveError(e)}
}
async function loadContactChoices(){
 try{
  const contacts=[];let cursor
  do{
   const p=new URLSearchParams({kind:'companyContacts',deal:detail,limit:'100'});if(cursor)p.set('cursor',cursor)
   const r=await fetch('/api/directory?'+p),j=await r.json();if(!r.ok)throw Error(j.error)
   contacts.push(...j.items);cursor=j.nextCursor
  }while(cursor)
  const target=document.getElementById('contactChoices')
  target.innerHTML=selectField('Existing company contact','contactId','<option value="">Create new contact</option>'+selectOptions(contacts))
  target.querySelector('select').onchange=e=>{const name=document.querySelector('.drawer input[name=name]');name.required=!e.target.value}
 }catch(e){showSaveError(e)}
}


let globalSearchTimer,globalSearchSerial=0
function globalSearch(v){
 globalQuery=v;clearTimeout(globalSearchTimer);const serial=++globalSearchSerial
 document.getElementById('searchResults')?.remove()
 if(!v.trim())return
 globalSearchTimer=setTimeout(async()=>{
  try{
   const r=await fetch('/api/directory?'+new URLSearchParams({kind:'dealSearch',q:v,limit:'10'})),j=await r.json()
   if(!r.ok)throw Error(j.error)
   if(serial!==globalSearchSerial||!document.querySelector('.top'))return
   const box=document.createElement('div');box.id='searchResults';box.className='searchresults'
   box.innerHTML=j.items.map(d=>'<button onclick="go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+' <span class="sub">'+esc(d.company.name)+'</span></button>').join('')||'<div class="empty">No results</div>'
   document.querySelector('.top').append(box)
  }catch(e){toast(e.message)}
 },250)
}

function currencyForm(){
 drawer('Workspace currencies',field('Default deal currency','currency',identity.organization.defaultDealCurrency,'text',true)+field('Reporting currency','reportingCurrency',identity.organization.reportingCurrency||db.reportingCurrency,'text',true)+'<p class="sub">Reporting currency can be changed before the first deal is created.</p>','saveCurrency')
}
async function saveCurrency(form){
 const v=Object.fromEntries(new FormData(form))
 try{await identityCall('currency',{currency:v.currency.toUpperCase(),reportingCurrency:v.reportingCurrency.toUpperCase()});closeDrawer();await bootstrap();toast('Currency settings saved')}catch(e){showSaveError(e)}
}

function detailTabs(){
 return '<div class="tabs">'+[['overview','Overview'],['fields','All fields']].map(([v,label])=>'<button class="tab '+(detailMode===v?'active':'')+'" onclick="setDetailMode(\''+v+'\')">'+label+'</button>').join('')+'</div>'
}
function setDetailMode(mode){detailMode=mode;render()}
