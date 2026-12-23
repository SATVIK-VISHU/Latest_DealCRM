// Deal revision viewer
const previousRevisionTabs=window.detailTabs
window.detailTabs=function(){
 return previousRevisionTabs()+'<div class="actions revision-action"><button type="button" onclick="openRevisions()">Deal version history</button></div>'
}
let revisionDealId=null,revisionCurrent=null,revisionSelected=null,revisionCursor=null
const revisionLabels={
 name:'Deal name',description:'Description',companyId:'Company',pipelineId:'Pipeline',stageId:'Stage',status:'Status',
 ownerId:'Owner',teamId:'Team',amount:'Amount',currency:'Currency',reportingCurrency:'Reporting currency',
 convertedAmount:'Reporting amount',weightedConvertedAmount:'Weighted amount',probability:'Probability',
 exchangeRateUsed:'Exchange rate',exchangeRateTimestamp:'Rate timestamp',exchangeRateSource:'Rate source',
 expectedCloseDate:'Expected close',revisedCloseDate:'Revised close',actualCloseAt:'Actual close',
 nextStep:'Next step',nextStepDueAt:'Next step date',lostReason:'Loss reason',closedById:'Closed by',
 forecastCategory:'Forecast category',archivedAt:'Archived at'
}
async function revisionFetch(query={}) {
 const r=await fetch('/api/deals/'+encodeURIComponent(revisionDealId)+'/revisions?'+new URLSearchParams(query),{cache:'no-store'})
 const j=await r.json();if(!r.ok)throw Error(j.error||'Version history unavailable');return j
}
async function openRevisions(){
 revisionDealId=detail;revisionCurrent=null;revisionSelected=null;revisionCursor=null
 drawer('Deal version history','<div id="revisionList">Loading versions…</div><div id="revisionDetail"></div>','dismissNotification','Close')
 await loadRevisions()
}
async function loadRevisions(before){
 try{
  const r=await revisionFetch(before?{before:String(before)}:{})
  revisionCurrent=r.currentVersion;revisionCursor=r.nextBefore
  const list=document.getElementById('revisionList');if(!list)return
  const html=r.rows.map(v=>'<div class="record-line"><div><strong>Version '+v.version+(v.version===r.currentVersion?' · Current':'')+'</strong><div class="sub">'+esc(v.reason.replaceAll('_',' '))+' · '+esc(v.actor)+' · '+esc(new Date(v.createdAt).toLocaleString())+'</div></div><button type="button" onclick="viewRevision(\''+v.id+'\')">View</button></div>').join('')
  if(before)list.querySelector('[data-more-revisions]')?.remove()
  else list.innerHTML=''
  list.insertAdjacentHTML('beforeend',html||'<p>No versions available.</p>')
  if(r.nextBefore)list.insertAdjacentHTML('beforeend','<button type="button" data-more-revisions onclick="loadRevisions('+r.nextBefore+')">Older versions</button>')
 }catch(e){const el=document.getElementById('revisionList');if(el)el.textContent=e.message}
}
function revisionValues(snapshot){
 const values={...snapshot.deal}
 values.customFields=Object.fromEntries((snapshot.customFields||[]).map(f=>[f.fieldId,f.valueText??f.valueNumber??f.valueDate??f.valueBoolean??f.valueJson]))
 values.contacts=(snapshot.contacts||[]).map(c=>c.contactId+' · '+c.buyerRole+(c.isPrimary?' · Primary':'')).sort()
 return values
}
function revisionDisplay(key,value){
 if(value===null||value===undefined||value==='')return '—'
 if(key==='companyId'){const d=db.deals.find(x=>x.id===detail);return d?.companyId===value?d.company:value}
 if(key==='pipelineId')return db.pipelines.find(p=>p.id===value)?.name||value
 if(key==='stageId')return db.pipelines.flatMap(p=>p.stages).find(s=>s.id===value)?.name||value
 if(key==='ownerId'||key==='closedById')return db.members.find(m=>m.id===value)?.name||value
 if(key==='teamId')return db.settings.teams.find(t=>t.id===value)?.name||value
 return typeof value==='object'?JSON.stringify(value):String(value)
}
async function viewRevision(id){
 try{
  const r=await revisionFetch({revision:id});revisionSelected={id,version:r.revision.version,expected:r.currentVersion}
  const old=revisionValues(r.revision.snapshot),current=r.current?revisionValues(r.current):null
  const rows=Object.entries(revisionLabels).map(([k,label])=>({label,old:revisionDisplay(k,old[k]),current:current?revisionDisplay(k,current[k]):null,changed:current&&JSON.stringify(old[k])!==JSON.stringify(current[k])}))
  const fieldIds=new Set([...Object.keys(old.customFields||{}),...Object.keys(current?.customFields||{})])
  for(const id of fieldIds)rows.push({label:db.settings.fields.find(f=>f.id===id)?.label||'Custom field '+id,old:revisionDisplay('',old.customFields[id]),current:current?revisionDisplay('',current.customFields[id]):null,changed:current&&JSON.stringify(old.customFields[id])!==JSON.stringify(current.customFields[id])})
  rows.push({label:'Linked contacts',old:revisionDisplay('',old.contacts),current:current?revisionDisplay('',current.contacts):null,changed:current&&JSON.stringify(old.contacts)!==JSON.stringify(current.contacts)})
  const el=document.getElementById('revisionDetail');if(!el)return
  el.innerHTML='<h3>Version '+r.revision.version+' details</h3><p class="sub">Values that differ from the current version are highlighted.</p>'+
   '<div class="tablewrap"><table><thead><tr><th>Field</th><th>Selected version</th><th>Current</th></tr></thead><tbody>'+
   rows.map(x=>'<tr class="'+(x.changed?'revision-changed':'')+'"><td>'+esc(x.label)+'</td><td>'+esc(x.old)+'</td><td>'+esc(x.current??'—')+'</td></tr>').join('')+'</tbody></table></div>'+
   (r.canRestore&&r.revision.version!==r.currentVersion?'<button type="button" class="primary" onclick="restoreSelectedRevision()">Restore this version</button>':'')
  el.scrollIntoView({block:'nearest'})
 }catch(e){toast(e.message)}
}
async function restoreSelectedRevision(){
 const r=revisionSelected;if(!r)return
 if(!window.confirm('Restore version '+r.version+'? This creates a new version and keeps the existing history.'))return
 try{
  await command({action:'restoreRevision',id:revisionDealId,values:{revisionId:r.id,expectedVersion:r.expected,idempotencyKey:crypto.randomUUID()}})
  closeDrawer();await refresh();toast('Deal version restored')
 }catch(e){toast(e.message);if(e.status===409)await openRevisions()}
}
