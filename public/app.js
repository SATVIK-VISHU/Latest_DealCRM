const icons={grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',deal:'M3 7h18v14H3z M8 7V4h8v3 M3 12h18',trend:'M3 18l6-7 4 4 8-10 M15 5h6v6',chart:'M4 20V10 M10 20V4 M16 20v-8 M22 20H2',task:'M4 4h16v16H4z M8 12l3 3 6-7',bolt:'M13 2L4 14h7l-1 8 10-13h-8z',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z',search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6',bell:'M5 17h14l-2-4V9a5 5 0 0 0-10 0v4z M10 20h4',plus:'M12 4v16 M4 12h16',table:'M3 4h18v16H3z M3 9h18 M9 9v11',board:'M3 4h18v16H3z M9 4v16 M15 4v16',filter:'M3 6h18 M6 12h12 M9 18h6',chev:'M7 10l5 5 5-5',close:'M5 5l14 14 M19 5L5 19',menu:'M3 6h18 M3 12h18 M3 18h18',clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l4 2',user:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M4 21v-3a8 8 0 0 1 16 0v3',note:'M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5'};
const I=n=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="'+(icons[n]||icons.grid)+'"/></svg>';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=(n,c)=>new Intl.NumberFormat('en-US',{style:'currency',currency:c||db?.reportingCurrency||'USD',maximumFractionDigits:2}).format(n||0);
const initials=s=>String(s).split(' ').map(v=>v[0]).slice(0,2).join('').toUpperCase();
const date=s=>s?new Date(s).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'—';
let railCollapsed=false;
let db, page='Overview', detail=null, view='table', tab='Overview', query='', stageFilter='', sort='Created date', filters=false, selected=new Set(), globalQuery='';
const nav=[['Overview','grid'],['Deals','deal'],['Forecast','trend'],['Analytics','chart'],['Tasks','task'],['Automation','bolt']];
const settings=[['Pipelines','settings'],['Custom fields','note'],['Team & permissions','user'],['Organization','grid']];
const btn=(label,icon,fn,cls='')=>'<button class="'+cls+'" onclick="'+fn+'">'+(icon?I(icon):'')+label+'</button>';
const pill=s=>'<span class="pill '+(s==='Closed Won'?'green':s==='Closed Lost'?'red':s==='Negotiation'?'amber':'')+'">'+esc(s)+'</span>';
const co=s=>'<span class="company"><span class="co">'+esc(s[0]||'?')+'</span>'+esc(s)+'</span>';
const owner=s=>'<span class="owner"><span class="avatar">'+esc(initials(s))+'</span>'+esc(s)+'</span>';
function go(p,id=null){document.getElementById('side')?.classList.remove('open');page=p;detail=id;tab='Overview';query='';stageFilter='';filters=false;selected.clear();globalQuery='';if(p==='Team & permissions')loadAdmin();history.pushState({},'',id?'/deals/'+encodeURIComponent(id):'/'+p.toLowerCase().replaceAll(' ','-'));render()}
function route(){let parts=location.pathname.split('/').filter(Boolean);page=[...nav,...settings].find(a=>a[0].toLowerCase().replaceAll(' ','-')===parts[0])?.[0]||'Overview';detail=parts[0]==='deals'?parts[1]||null:null;render()}
window.onpopstate=()=>{query='';stageFilter='';route()};
function shell(content){return '<div class="shell '+(railCollapsed?'rail-collapsed':'')+'"><aside class="sidebar" id="side"><div class="brand"><img src="/logo.jpeg" alt="INK IT Solutions"></div><div class="nav"><button class="workspace" onclick="go(\'Organization\')"><span class="square">DW</span><span><strong>'+esc(db.settings.organization)+'</strong><span class="sub">Workspace</span></span>'+I('chev')+'</button><div class="navlabel">Workspace</div>'+nav.map(([p,i])=>'<button class="navitem '+(page===p?'active':'')+'" onclick="go(\''+p+'\')">'+I(i)+p+'</button>').join('')+'<div class="navlabel">Settings</div>'+settings.filter(([p])=>p!=='Team & permissions'||identity?.admin).map(([p,i])=>'<button class="navitem '+(page===p?'active':'')+'" onclick="go(\''+p+'\')">'+I(i)+p+'</button>').join('')+'</div><div class="profile"><span class="avatar">'+esc(initials(identity.user.name))+'</span><span><strong>'+esc(identity.user.name)+'</strong><span class="sub">Workspace member</span></span></div></aside><main class="main"><header class="top"><button class="mobile iconbtn" onclick="document.getElementById(\'side\').classList.toggle(\'open\')">'+I('menu')+'</button><button class="rail-toggle iconbtn" aria-label="Toggle navigation" title="Toggle navigation" onclick="toggleRail()">'+I('menu')+'</button><div class="crumb">Workspace / '+esc(page)+'</div><label class="search">'+I('search')+'<input id="global" placeholder="Search workspace" value="'+esc(globalQuery)+'" oninput="globalSearch(this.value)"><kbd>Ctrl K</kbd></label><button class="iconbtn" title="Notifications" aria-label="Notifications" onclick="notifications()">'+I('bell')+'</button><button class="avatar" title="Profile" onclick="go(\'Organization\')">'+esc(initials(identity.user.name))+'</button></header><div class="content">'+content+'</div></main></div>'}
function metrics(items){return '<div class="metrics">'+items.map(([l,v,i])=>'<div class="metric"><div class="label">'+I(i||'chart')+esc(l)+'</div><b>'+esc(v)+'</b></div>').join('')+'</div>'}
function filtered(){return db.deals.filter(d=>(!stageFilter||String(d.stage)===stageFilter)&&[d.name,d.company,d.owner].join(' ').toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==='Deal name'?a.name.localeCompare(b.name):sort==='Amount'?b.amount-a.amount:0)}

function dealPage(){
 const rows=filtered(),open=openDeals(),weighted=open.reduce((n,d)=>n+d.amount*(stageWeights[d.stage]||0),0);
 const header='<div class="heading deals-heading"><div><div class="eyebrow">Sales workspace</div><h1>Deals</h1><p class="description">Manage opportunities across your sales pipeline.</p></div><div class="actions">'+btn('Import CSV','','importCSV()')+btn('Create deal','plus','dealForm()','primary')+'</div></div>';
 const summary='<div class="deal-summary"><div class="summary-item"><span class="summary-label">Open pipeline</span><strong class="num">'+money(sum(open))+'</strong></div><div class="summary-item"><span class="summary-label">Weighted value</span><strong class="num">'+money(weighted)+'</strong></div><div class="summary-item"><span class="summary-label">Open deals</span><strong class="num">'+open.length+'</strong></div><div class="summary-note">USD · All stages</div></div>';
 const tabs='<div class="tabs">'+['Overview','Analytics'].map(t=>'<button class="tab '+(tab===t?'active':'')+'" onclick="tab=\''+t+'\';render()">'+t+'</button>').join('')+'</div>';
 if(tab==='Analytics')return header+tabs+analytics();
 const toolbar='<div class="toolbar"><label class="search">'+I('search')+'<input id="dealSearch" aria-label="Search deals" placeholder="Search deals" value="'+esc(query)+'" oninput="searchDeals(this.value)"></label><button onclick="toggleStages()">'+I('filter')+' '+(stageFilter?'Stage: '+esc(db.stages[+stageFilter]):'All stages')+' '+I('chev')+'</button>'+btn('Filters','filter','filters=!filters;render()')+'<span class="spacer"></span><select aria-label="Sort deals" onchange="sort=this.value;render()">'+['Created date','Deal name','Amount'].map(s=>'<option '+(s===sort?'selected':'')+'>'+s+'</option>').join('')+'</select><div class="seg">'+['table','board'].map(v=>'<button aria-label="'+v+' view" aria-pressed="'+(view===v)+'" class="'+(view===v?'active':'')+'" onclick="view=\''+v+'\';render()">'+I(v)+' '+(v==='table'?'Table':'Board')+'</button>').join('')+'</div></div>';
 const filterPanel=filters?'<div class="filter-panel"><label>Stage <select onchange="stageFilter=this.value;render()"><option value="">All stages</option>'+db.stages.map((s,i)=>'<option value="'+i+'" '+(String(i)===stageFilter?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label> '+btn('Clear filters','','stageFilter=\'\';query=\'\';filters=false;render()')+'</div>':'';
 return header+summary+tabs+'<section class="directory"><div class="directory-head"><div><h2>Deal directory</h2><p class="sub">Your opportunity records</p></div><span class="directory-count">'+rows.length+' records</span></div>'+toolbar+filterPanel+'<div id="results">'+results(rows)+'</div></section>';
}
function results(rows){if(view==='board')return '<div class="board">'+db.stages.map((s,i)=>'<div class="column" ondragover="event.preventDefault()" ondrop="dropDeal(event,'+i+')"><h3>'+esc(s)+' · '+rows.filter(d=>d.stage===i).length+'</h3>'+rows.filter(d=>d.stage===i).map(d=>'<div class="card" draggable="true" ondragstart="event.dataTransfer.setData(\'text/plain\',\''+d.id+'\')"><button class="link" onclick="go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+'</button><p>'+co(d.company)+'</p><p class="num">'+money(d.amount)+'</p>'+owner(d.owner)+'<select aria-label="Move stage" onchange="move(\''+d.id+'\',this.value)">'+db.stages.map((s,j)=>'<option value="'+j+'" '+(j===i?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select></div>').join('')+'</div>').join('')+'</div>';
return '<div class="tablewrap"><table><thead><tr><th><input type="checkbox" aria-label="Select all visible" onchange="selectAll(this.checked)"></th><th>Deal name</th><th>Company</th><th>Amount</th><th>Stage</th><th>Owner</th><th>Close date</th></tr></thead><tbody>'+rows.map(d=>'<tr><td><input type="checkbox" aria-label="Select deal" '+(selected.has(d.id)?'checked':'')+' onchange="this.checked?selected.add(\''+d.id+'\'):selected.delete(\''+d.id+'\')"></td><td><button class="link" onclick="go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+'</button></td><td>'+co(d.company)+'</td><td class="num">'+money(d.amount)+'</td><td>'+pill(db.stages[d.stage])+'</td><td>'+owner(d.owner)+'</td><td class="num">'+date(d.close)+'</td></tr>').join('')+'</tbody></table>'+(rows.length?'':'<div class="empty"><h3>No deals found</h3>Adjust your search or create a deal.</div>')+'</div><div class="foot"><span>'+rows.length+' deals</span><span>Total '+money(rows.reduce((s,d)=>s+d.amount,0))+'</span></div>'}
function searchDeals(v){query=v;document.getElementById('results').innerHTML=results(filtered())}
function selectAll(v){selected=v?new Set(filtered().map(d=>d.id)):new Set();document.getElementById('results').innerHTML=results(filtered())}
function toggleStages(){filters=true;render()}
function render(){if(!db)return;document.getElementById('app').innerHTML=shell(detail?workspace():page==='Deals'?dealPage():other());if(detail)renderTimelineControls()}
async function command(c){let r=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(c)});let j=await r.json();if(!r.ok)throw Error(j.error);db=j;return j}
function toast(s){let el=document.createElement('div');el.className='toast';el.textContent=s;document.body.append(el);setTimeout(()=>el.remove(),3000)}
let previousFocus=null;
function closeDrawer(){
 const overlay=document.getElementById('overlay');
 if(!overlay.firstElementChild)return;
 overlay.innerHTML='';document.querySelector('.shell')?.removeAttribute('inert');previousFocus?.focus();previousFocus=null;
}
function toggleRail(){
 const side=document.getElementById('side');
 if(window.matchMedia('(max-width:767px)').matches)side.classList.toggle('open');
 else {railCollapsed=!railCollapsed;document.querySelector('.shell').classList.toggle('rail-collapsed',railCollapsed)}
}
function drawer(title,body,submit,label='Save'){previousFocus=document.activeElement;document.querySelector('.shell')?.setAttribute('inert','');document.getElementById('overlay').innerHTML='<div class="shade"><form class="drawer" role="dialog" aria-modal="true" aria-label="'+esc(title)+'" onsubmit="event.preventDefault();'+submit+'(this)"><div class="drawerhead"><h2>'+esc(title)+'</h2><button type="button" class="iconbtn" aria-label="Close" onclick="closeDrawer()">'+I('close')+'</button></div><div class="formbody">'+body+'<div class="error" id="formError"></div></div><div class="drawerfoot"><button type="button" onclick="closeDrawer()">Cancel</button><button class="primary" type="submit">'+label+'</button></div></form></div>';document.querySelector('.formbody input,.formbody select,.formbody textarea')?.focus()}
const field=(label,name,value='',type='text',required=false)=>'<label class="field">'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+(required?'required':'')+'></label>';
// Keep native validation and provide a persistent, screen-reader-associated message.
let validationMessageId=0;
document.addEventListener('invalid',event=>{
 const input=event.target;
 if(!input.closest('.drawer'))return;
 const label=input.closest('label');
 if(!label||input.dataset.validationMessage)return;
 const message=document.createElement('span');
 message.id='validation-message-'+(++validationMessageId);
 message.className='field-error';
 message.textContent=input.validity.valueMissing?'This field is required.':input.validationMessage;
 label.insertAdjacentElement('afterend',message);
 input.dataset.validationMessage=message.id;
 input.setAttribute('aria-invalid','true');
 input.setAttribute('aria-describedby',[(input.getAttribute('aria-describedby')||''),message.id].filter(Boolean).join(' '));
},true);
document.addEventListener('input',event=>{
 const input=event.target,id=input.dataset?.validationMessage;
 if(!id||!input.validity?.valid)return;
 document.getElementById(id)?.remove();
 const remaining=(input.getAttribute('aria-describedby')||'').split(' ').filter(v=>v&&v!==id);
 if(remaining.length)input.setAttribute('aria-describedby',remaining.join(' '));else input.removeAttribute('aria-describedby');
 input.removeAttribute('aria-invalid');delete input.dataset.validationMessage;
});
function dealForm(id){let d=db.deals.find(d=>d.id===id)||{};drawer(id?'Edit deal':'Create deal',field('Deal name *','name',d.name,'text',true)+field('Company *','company',d.company,'text',true)+field('Amount (USD) *','amount',d.amount??'','number',true)+'<label class="field">Stage<select name="stage">'+db.stages.map((s,i)=>'<option value="'+i+'" '+(i===(d.stage??0)?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label>'+field('Owner','owner',d.owner||'Satvik Srivastava','text',true)+field('Estimated close date','close',d.close,'date')+field('Next step','next',d.next),id?'saveEdit':'saveDeal');window.editId=id}
async function saveDeal(f){try{let values=Object.fromEntries(new FormData(f));values.stage=+values.stage;await command({action:window.editId?'update':'create',id:window.editId,values});closeDrawer();render();toast('Deal saved')}catch(e){document.getElementById('formError').textContent=e.message}}
const saveEdit=saveDeal;
async function move(id,stage){let d=db.deals.find(x=>x.id===id);try{await command({action:'update',id,values:{...d,stage:+stage}});render();toast('Stage updated')}catch(e){toast(e.message)}}
function dropDeal(e,i){e.preventDefault();move(e.dataTransfer.getData('text/plain'),i)}
function workspace(){let d=db.deals.find(x=>x.id===detail);if(!d)return '<div class="empty">Deal unavailable '+btn('Back to deals','','go(\'Deals\')')+'</div>';
return '<div class="sub"><button class="link" onclick="go(\'Deals\')">Deals</button> / '+esc(d.name)+'</div><div class="heading" style="margin-top:12px"><div><h1>'+esc(d.name)+'</h1><div class="company" style="margin-top:5px">'+co(d.company)+' · '+money(d.amount)+'</div></div><div class="actions">'+btn('Log activity','note','childForm(\'activities\')')+btn('Add task','task','childForm(\'tasks\')')+btn('Edit deal','deal','dealForm(\''+d.id+'\')','primary')+'</div></div><div class="path">'+db.stages.map((s,i)=>'<span title="'+esc(s)+'" class="'+(i<=d.stage?'on':'')+'"></span>').join('')+'</div><div class="detail"><div><section class="panel"><div class="sectiontitle"><h2>Deal information</h2></div>'+[['Company',d.company],['Amount',money(d.amount)],['Currency','USD'],['Estimated close',date(d.close)],['Next step',d.next||'None'],['Owner',d.owner],['Stage',db.stages[d.stage]]].map(([k,v])=>'<div class="property"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('')+'</section>'+childPanel(d,'contacts','Contacts')+childPanel(d,'tasks','Tasks')+'<section class="panel"><h2>Account</h2><p>'+co(d.company)+'</p></section></div><section class="panel"><div class="sectiontitle"><h2>Activities</h2>'+btn('Log activity','plus','childForm(\'activities\')')+'</div><div class="tabs">'+['All','Emails','Calls','Meetings','Notes'].map(t=>'<button class="tab '+((tab==='Overview'&&t==='All')||tab===t?'active':'')+'" onclick="tab=\''+t+'\';render()">'+t+'</button>').join('')+'</div><h2>Upcoming</h2><div class="empty" style="border:1px solid var(--border);border-radius:8px;margin:12px 0 22px">'+I('note')+'<h3>No upcoming activities</h3><span>Scheduled tasks and activities appear here.</span></div><h2>Activity history</h2>'+d.activities.filter(a=>tab==='Overview'||tab==='All'||a.type===({Emails:'Email',Calls:'Call',Meetings:'Meeting',Notes:'Note'})[tab]).map(a=>'<div class="timeline"><strong>'+esc(a.name)+'</strong><div class="sub">'+esc(a.type)+' · '+date(a.date)+'</div><p>'+esc(a.body)+'</p></div>').join('')+(tab==='Overview'||tab==='All'?d.history.map(h=>'<div class="timeline">'+I('clock')+' '+esc(h.text)+' <span class="sub"> · '+date(h.date)+'</span></div>').join(''):'')+'</section></div>'}
function childPanel(d,kind,title){return '<section class="panel"><div class="sectiontitle"><h2>'+title+'</h2>'+btn('Add','plus','childForm(\''+kind+'\')')+'</div>'+(d[kind].length?d[kind].map(x=>'<div class="timeline">'+esc(x.name)+(kind==='tasks'?btn(x.done?'Reopen':'Complete','','completeTask(\''+d.id+'\',\''+x.id+'\')'):'')+'</div>').join(''):'<div class="empty">No '+title.toLowerCase()+' yet.</div>')+'</section>'}
function childForm(kind){let title=kind==='activities'?'Log activity':kind==='tasks'?'Add task':'Add contact';drawer(title,field(kind==='contacts'?'Contact name *':'Title *','name','','text',true)+(kind==='activities'?'<label class="field">Type<select name="type">'+['Note','Call','Email','Meeting'].map(x=>'<option>'+x+'</option>').join('')+'</select></label><label class="field">Notes<textarea name="body"></textarea></label>':kind==='tasks'?field('Due date','due','','date'):field('Email','email','','email')+field('Role','role')), 'saveChild');window.childKind=kind}
async function saveChild(f){try{await command({action:'child',id:detail,kind:window.childKind,value:Object.fromEntries(new FormData(f))});closeDrawer();render();toast('Entry saved')}catch(e){document.getElementById('formError').textContent=e.message}}
async function completeTask(id,taskId){try{await command({action:'complete',id,taskId});render();toast('Task updated')}catch(e){toast(e.message)}}

const stageWeights=[.1,.25,.5,.75];
const openDeals=()=>db.deals.filter(d=>d.stage<4);
const sum=ds=>ds.reduce((n,d)=>n+Number(d.amount||0),0);
function pipelinePanel(){
 const rows=db.stages.map((name,i)=>({name,count:db.deals.filter(d=>d.stage===i).length,value:sum(db.deals.filter(d=>d.stage===i))}));
 const max=Math.max(1,...rows.map(r=>r.value));
 return '<section class="panel pipeline-panel"><div class="sectiontitle"><div><h2>Pipeline composition</h2><p class="sub">Deal value by current stage · USD</p></div><button class="quiet" onclick="go(\'Deals\')">View deals</button></div><div class="stage-bars">'+rows.map(r=>'<div class="stage-line"><span>'+esc(r.name)+'</span><div class="bar-track"><div class="bar-fill" style="width:'+(100*r.value/max)+'%"></div></div><strong class="num">'+money(r.value)+'</strong><span class="sub">'+r.count+' deals</span></div>').join('')+'</div></section>'
}
function dealLinks(ds,empty){
 return ds.length?ds.map(d=>'<div class="record-line"><div><button class="link" onclick="go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+'</button><div class="sub">'+esc(d.company)+'</div></div><strong class="num">'+money(d.amount)+'</strong></div>').join(''):'<div class="empty">'+esc(empty)+'</div>'
}
function dashboard(){
 const open=openDeals(), weighted=open.reduce((n,d)=>n+d.amount*(stageWeights[d.stage]||0),0);
 const upcoming=open.filter(d=>d.close).sort((a,b)=>a.close.localeCompare(b.close)).slice(0,5);
 const recent=[...db.deals].sort((a,b)=>String(b.history?.[0]?.date||b.created).localeCompare(String(a.history?.[0]?.date||a.created))).slice(0,5);
 return '<div class="heading dashboard-heading"><div><div class="eyebrow">Workspace overview</div><h1>Sales overview</h1><p class="description">A live view of your pipeline and recent deal activity.</p></div><div class="actions">'+btn('Create deal','plus','dealForm()','primary')+'</div></div>'+
 '<div class="metrics dashboard-metrics"><div class="metric lead"><div class="label">Open pipeline</div><b>'+money(sum(open))+'</b><span class="sub">'+open.length+' open deals</span></div><div class="metric"><div class="label">Weighted pipeline</div><b>'+money(weighted)+'</b><span class="sub">Stage probability estimate</span></div><div class="metric"><div class="label">Closed won</div><b>'+money(sum(db.deals.filter(d=>d.stage===4)))+'</b><span class="sub">'+db.deals.filter(d=>d.stage===4).length+' deals</span></div><div class="metric"><div class="label">Closed lost</div><b>'+db.deals.filter(d=>d.stage===5).length+'</b><span class="sub">Deals lost</span></div></div>'+
 pipelinePanel()+'<div class="dashboard-grid"><section class="panel"><div class="sectiontitle"><h2>Upcoming closures</h2></div>'+upcoming.map(d=>'<div class="record-line"><div><button class="link" onclick="go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+'</button><div class="sub">'+esc(d.company)+'</div></div><span class="sub num">'+date(d.close)+'</span></div>').join('')+(upcoming.length?'':'<div class="empty">No closing dates recorded.</div>')+'</section><section class="panel"><div class="sectiontitle"><h2>Recent deals</h2></div>'+dealLinks(recent,'No deals yet.')+'</section></div>'
}
function analytics(){
 const won=db.deals.filter(d=>d.stage===4),lost=db.deals.filter(d=>d.stage===5);
 return metrics([['Won revenue',money(sum(won))],['Win rate',won.length+lost.length?Math.round(100*won.length/(won.length+lost.length))+'%':'—'],['Total deals',db.deals.length],['Average won',won.length?money(sum(won)/won.length):'—']])+pipelinePanel()
}
function legacyOther(){
if(page==='Team & permissions')return adminPage();
if(page==='Organization')return accountPage();
if(['Forecast','Analytics','Tasks','Automation','Pipelines','Custom fields'].includes(page)){
 return '<div class="heading"><h1>'+esc(page)+'</h1></div><section class="panel"><p class="description">This module will be available in a later implementation phase.</p></section>';
}
let heading='<div class="heading"><h1>'+esc(page)+'</h1></div>';
if(page==='Overview')return dashboard();
if(page==='Analytics'||page==='Forecast')return heading+analytics()+btn('View deals','deal','go(\'Deals\')');
if(page==='Tasks'){let tasks=db.deals.flatMap(d=>d.tasks.map(t=>({...t,deal:d})));return heading+'<section class="panel">'+(tasks.length?tasks.map(t=>'<div class="timeline">'+esc(t.name)+' · '+esc(t.deal.name)+' · '+date(t.due)+' '+btn(t.done?'Reopen':'Complete','','completeTask(\''+t.deal.id+'\',\''+t.id+'\')')+'</div>').join(''):'<div class="empty"><h3>No tasks yet</h3>Open a deal to add a task.</div>')+'</section>'+btn('View deals','deal','go(\'Deals\')')}
let key=page==='Pipelines'?'stages':page==='Custom fields'?'fields':page==='Team & permissions'?'teams':page==='Automation'?'rules':'organization';
let values=key==='stages'?db.stages:key==='organization'?[db.settings.organization]:db.settings[key]||[];
return heading+'<section class="panel"><div class="sectiontitle"><h2>'+esc(key==='stages'?'Default pipeline':page)+'</h2>'+btn(key==='organization'?'Edit name':'Add','plus','settingForm(\''+key+'\')','primary')+'</div>'+(values.length?values.map(v=>'<div class="property"><strong>'+esc(v)+'</strong></div>').join(''):'<div class="empty">No entries yet.</div>')+'</section>'}
function settingForm(key){window.settingKey=key;drawer(key==='organization'?'Organization name':'Add '+({stages:'stage',fields:'field',teams:'team',rules:'rule'}[key]),field('Name *','name',key==='organization'?db.settings.organization:'','text',true),'saveSetting')}
async function saveSetting(f){try{await command({action:'settings',key:window.settingKey,value:new FormData(f).get('name')});closeDrawer();render();toast('Setting saved')}catch(e){document.getElementById('formError').textContent=e.message}}
function globalSearch(v){globalQuery=v;let old=document.getElementById('searchResults');old?.remove();if(!v.trim())return;let box=document.createElement('div');box.id='searchResults';box.className='searchresults';box.innerHTML=db.deals.filter(d=>(d.name+' '+d.company).toLowerCase().includes(v.toLowerCase())).slice(0,8).map(d=>'<button onclick="go(\'Deals\',\''+d.id+'\')">'+esc(d.name)+' <span class="sub">'+esc(d.company)+'</span></button>').join('')||'<div class="empty">No results</div>';document.querySelector('.top').append(box)}
function notifications(){drawer('Notifications','<div class="empty"><h3>No notifications</h3>Workspace updates will appear here.</div>','dismissNotification','Done')}
function dismissNotification(){closeDrawer()}
function importCSV(){drawer('Import deals from CSV','<label class="field">CSV file<input type="file" name="file" accept=".csv,text/csv" required></label><p class="sub">Columns: name, company, amount, stage, owner, close. Stage is a zero-based index.</p>','saveCSV','Import')}
async function saveCSV(f){try{let text=await new FormData(f).get('file').text();let lines=text.trim().split(/\r?\n/);let keys=lines.shift().split(',').map(s=>s.trim());let count=0;for(let line of lines){let vals=line.split(',');let values=Object.fromEntries(keys.map((k,i)=>[k,vals[i]?.trim()]));values.stage=Number(values.stage||0);await command({action:'create',values});count++}closeDrawer();render();toast(count+' deals imported')}catch(e){document.getElementById('formError').textContent=e.message}}
document.addEventListener('keydown',e=>{
 const dialog=document.querySelector('.drawer');
 if(e.key==='Tab'&&dialog){
  const focusable=[...dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]')];
  const first=focusable[0],last=focusable[focusable.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
 }
 if(e.key==='Escape')document.getElementById('side')?.classList.remove('open');
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();document.getElementById('global')?.focus()}if(e.key==='Escape'){closeDrawer();document.getElementById('searchResults')?.remove()}});


let identity=null,adminData=null;
async function identityCall(action,values){
 const r=await fetch('/api/identity/'+action,{method:values===undefined?'GET':'POST',headers:values===undefined?{}:{'Content-Type':'application/json'},body:values===undefined?undefined:JSON.stringify(values),cache:'no-store'});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Request failed');return data;
}
async function bootstrap(){
 try{
  identity=await identityCall('session');
  const r=await fetch('/api/state',{cache:'no-store'});const state=await r.json();
  if(!r.ok)throw Error(state.error||'Workspace unavailable');
  db=state;route();
  if(page==='Team & permissions')loadAdmin();
 }catch(e){showLogin(e.message==='Sign in required'||e.message==='Session expired'?'':e.message)}
}
function showLogin(error=''){
 const invite=new URLSearchParams(location.hash.slice(1)).get('invite');
 document.getElementById('app').innerHTML='<main class="auth-screen"><div class="auth-box"><img src="/logo.jpeg" alt="INK IT Solutions"><div class="eyebrow">Deal Workspace</div><h1>'+(invite?'Accept invitation':'Sign in')+'</h1><p class="description">'+(invite?'Set up your workspace access.':'Access your sales workspace.')+'</p><form onsubmit="event.preventDefault();submitLogin(this)">'+(invite?field('Full name','name','','text',true):field('Email address','email','','email',true))+field('Password','password','','password',true)+'<div class="error" role="alert">'+esc(error)+'</div><button class="primary" type="submit">'+(invite?'Accept invitation':'Sign in')+'</button></form></div></main>';
}
async function submitLogin(form){
 const button=form.querySelector('button[type=submit]');button.disabled=true;
 const v=Object.fromEntries(new FormData(form)),invite=new URLSearchParams(location.hash.slice(1)).get('invite');
 try{await identityCall(invite?'accept-invitation':'login',invite?{token:invite,name:v.name,password:v.password}:v);
  if(invite)history.replaceState({},'',location.pathname);
  await bootstrap();
 }catch(e){form.querySelector('.error').textContent=e.message;button.disabled=false}
}
async function signOut(all=false){
 try{await identityCall(all?'revoke':'logout',{});identity=null;db=null;adminData=null;closeDrawer();history.replaceState({},'','/');showLogin()}catch(e){toast(e.message)}
}
async function switchOrg(id){
 try{await identityCall('switch',{organizationId:id});adminData=null;db=null;closeDrawer();history.replaceState({},'','/overview');await bootstrap()}catch(e){toast(e.message)}
}
function legacyAccountPage(){
 if(!identity)return '';
 return '<div class="heading"><h1>Workspace account</h1></div><section class="panel"><h2>'+esc(identity.user.name)+'</h2><p class="sub">'+esc(identity.user.email)+'</p><div class="sectiontitle" style="margin-top:20px"><h2>Workspaces</h2></div>'+identity.memberships.map(m=>'<div class="record-line"><strong>'+esc(m.name)+'</strong>'+(m.id===identity.organization.id?'<span class="pill">Current</span>':'<button onclick="switchOrg(\''+m.id+'\')">Switch</button>')+'</div>').join('')+'<div class="property"><span>Default deal currency</span><strong>'+esc(identity.organization.defaultDealCurrency)+'</strong></div>'+(identity.grants['currency.manage']==='ORG'?btn('Change currency','','currencyForm()'):'')+'<div class="actions" style="margin-top:20px">'+btn('Sign out','','signOut()')+btn('Sign out all sessions','','signOut(true)')+'</div></section>';
}
async function loadAdmin(){
 if(!identity?.admin)return;
 try{adminData=await identityCall('admin');if(page==='Team & permissions')render()}catch(e){toast(e.message)}
}
function adminPage(){
 const head='<div class="heading"><h1>Team & permissions</h1></div>';
 if(!identity?.admin)return head+'<div class="panel">Administrator access required.</div>';
 if(!adminData)return head+'<div class="panel">Loading team settings…</div>';
 const {members,profiles,teams,invitations}=adminData;
 return head+'<section class="panel"><div class="sectiontitle"><h2>Members</h2>'+(identity.grants['members.manage']==='ORG'?btn('Invite member','plus','inviteForm()','primary'):'')+'</div>'+members.map(m=>'<div class="record-line"><div><strong>'+esc(m.user.name)+'</strong><div class="sub">'+esc(m.user.email)+' · '+esc(m.profile?.name||m.role)+' · '+(m.isActive?'Active':'Inactive')+'</div></div>'+btn('Manage','','memberForm(\''+m.userId+'\')')+'</div>').join('')+'</section>'+
 '<section class="panel"><div class="sectiontitle"><h2>Permission profiles</h2>'+(identity.grants['profiles.manage']==='ORG'?btn('New profile','plus','profileForm()'):'')+'</div>'+profiles.map(p=>'<div class="record-line"><div><strong>'+esc(p.name)+'</strong><div class="sub">'+(p.presetRole?'System preset':'Custom profile')+'</div></div>'+btn(p.presetRole?'View / copy':'Edit','','profileForm(\''+p.id+'\')')+'</div>').join('')+'</section>'+
 '<section class="panel"><div class="sectiontitle"><h2>Teams</h2>'+(identity.grants['teams.manage']==='ORG'?btn('Add team','plus','teamForm()'):'')+'</div>'+teams.map(t=>'<div class="record-line"><strong>'+esc(t.name)+'</strong>'+btn('Edit','','teamForm(\''+t.id+'\')')+'</div>').join('')+'</section>'+
 '<section class="panel"><h2>Pending invitations</h2>'+invitations.map(i=>'<div class="record-line">'+esc(i.email)+' <span class="sub">Expires '+date(i.expiresAt)+'</span></div>').join('')+(invitations.length?'':'<div class="empty">No pending invitations.</div>')+'</section>';
}
const profileOptions=id=>adminData.profiles.map(p=>'<option value="'+p.id+'" '+(p.id===id?'selected':'')+'>'+esc(p.name)+'</option>').join('');
function inviteForm(){
 drawer('Invite member',field('Email address','email','','email',true)+'<label class="field">Permission profile<select name="profileId">'+profileOptions()+'</select></label>','saveInvite','Create invitation');
}
async function saveInvite(f){
 try{const v=Object.fromEntries(new FormData(f)),r=await identityCall('invite',v);
  const url=location.origin+'/#invite='+r.token;
  closeDrawer();await loadAdmin();
  drawer('Invitation link','<p>Share this single-use link securely with the invited member. It expires in 72 hours.</p><label class="field">Invitation link<input readonly value="'+esc(url)+'"></label>','dismissNotification','Done');
 }catch(e){document.getElementById('formError').textContent=e.message}
}
function profileForm(id){
 const p=adminData.profiles.find(x=>x.id===id);window.editProfile=p;
 const grants=p?.grants||adminData.profiles.find(x=>x.presetRole==='VIEWER')?.grants||{};
 drawer(p?.presetRole?'Copy permission profile':'Permission profile',
 field('Profile name','name',p?.presetRole?p.name+' copy':p?.name||'','text',true)+
 Object.entries(grants).map(([k,v])=>'<label class="field">'+esc(k)+'<select name="grant:'+esc(k)+'">'+['NONE','OWN','TEAM','ORG'].map(x=>'<option '+(x===v?'selected':'')+'>'+x+'</option>').join('')+'</select></label>').join(''),'saveProfile');
}
async function saveProfile(f){
 try{const v=Object.fromEntries(new FormData(f)),grants={};for(const [k,x] of Object.entries(v))if(k.startsWith('grant:'))grants[k.slice(6)]=x;
 const p=window.editProfile;await identityCall('profile',{name:v.name,grants,...(p&&!p.presetRole?{id:p.id,version:p.version}:{})});
 closeDrawer();await loadAdmin();toast('Profile saved')}catch(e){document.getElementById('formError').textContent=e.message}
}
function memberForm(id){
 const m=adminData.members.find(x=>x.userId===id);window.editMember=id;
 drawer('Manage member','<label class="field">Permission profile<select name="profileId">'+profileOptions(m.profileId)+'</select></label><label class="field"><input type="checkbox" name="active" '+(m.isActive?'checked':'')+'> Active</label>'+
 adminData.teams.filter(t=>t.isActive).map(t=>'<label class="field"><input type="checkbox" name="team" value="'+t.id+'" '+(m.inverseTeamMember_member.some(x=>x.teamId===t.id)?'checked':'')+'> '+esc(t.name)+'</label>').join(''),'saveMember');
}
async function saveMember(f){
 try{const v=new FormData(f);await identityCall('member',{userId:window.editMember,profileId:v.get('profileId'),isActive:v.has('active'),teamIds:v.getAll('team')});closeDrawer();await loadAdmin();toast('Member updated')}catch(e){document.getElementById('formError').textContent=e.message}
}
function teamForm(id){
 const t=adminData.teams.find(x=>x.id===id);window.editTeam=id;
 drawer('Team',field('Team name','name',t?.name||'','text',true)+'<label class="field"><input type="checkbox" name="active" '+(!t||t.isActive?'checked':'')+'> Active</label>','saveTeam');
}
async function saveTeam(f){
 try{const v=new FormData(f);await identityCall('team',{...(window.editTeam?{id:window.editTeam}:{}),name:v.get('name'),isActive:v.has('active')});closeDrawer();await loadAdmin();toast('Team saved')}catch(e){document.getElementById('formError').textContent=e.message}
}

function currencyForm(){drawer('Default deal currency',field('ISO currency code','currency',identity.organization.defaultDealCurrency,'text',true),'saveCurrency')}
async function saveCurrency(f){
 try{await identityCall('currency',{currency:String(new FormData(f).get('currency')).toUpperCase()});closeDrawer();await bootstrap();go('Organization');toast('Currency updated')}
 catch(e){document.getElementById('formError').textContent=e.message}
}

const phaseScript=document.createElement('script');phaseScript.src='/phase2.js?v=1';phaseScript.onload=()=>{const script=document.createElement('script');script.src='/phase3.js?v=2';script.onload=()=>{const revisions=document.createElement('script');revisions.src='/revisions.js?v=1';document.head.append(revisions)};document.head.append(script)};document.head.append(phaseScript);
