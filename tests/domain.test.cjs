const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deal-workspace-test-'));
process.env.DEAL_DATA_FILE=path.join(dir,'data.json');
const domain=require('../domain.cjs');
test('deal creation, stage change and activity persist',()=>{
 const result=domain.execute({action:'create',values:{name:'Test deal',company:'Example',amount:1250,stage:0,owner:'Test User'}});
 assert.equal(result.status,200);
 const id=result.data.deals[0].id;
 const update=domain.execute({action:'update',id,values:{...result.data.deals[0],stage:2}});
 assert.equal(update.status,200);
 assert.match(update.data.deals[0].history[0].text,/Stage changed/);
 const child=domain.execute({action:'child',id,kind:'tasks',value:{name:'Follow up'}});
 assert.equal(child.status,200);
 assert.equal(domain.getState().deals[0].tasks.length,1);
});
test('reject invalid deals',()=>{
 assert.equal(domain.execute({action:'create',values:{name:'',company:'Example',amount:1,stage:0}}).status,400);
});
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
