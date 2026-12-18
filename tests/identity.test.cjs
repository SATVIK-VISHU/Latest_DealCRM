const test=require('node:test')
const assert=require('node:assert/strict')
let policy,crypto
test.before(async()=>{
 policy=await import('../lib/security/policy.ts')
 crypto=await import('../lib/security/crypto.ts')
})
test('presets deny viewer writes and protect admin settings',()=>{
 assert.equal(policy.preset('VIEWER')['deals.edit'],'NONE')
 assert.equal(policy.preset('MANAGER')['deals.edit'],'TEAM')
 assert.equal(policy.preset('ADMIN')['profiles.manage'],'ORG')
 assert.equal(policy.preset('ACCOUNT_EXECUTIVE')['deals.edit'],'OWN')
})
test('permission validation rejects unknown keys and scopes',()=>{
 assert.throws(()=>policy.validateGrants({'deals.view':'ALL'}))
 assert.throws(()=>policy.validateGrants({'unknown':'ORG'}))
 assert.equal(policy.validateGrants({'deals.view':'OWN'})['deals.edit'],'NONE')
})
test('scope filters include ownership and team boundaries',()=>{
 assert.deepEqual(policy.scopedDealWhere('OWN','user',['team']),{ownerId:'user'})
 assert.deepEqual(policy.scopedDealWhere('TEAM','user',['team']),{OR:[{ownerId:'user'},{teamId:{in:['team']}}]})
 assert.deepEqual(policy.scopedDealWhere('ORG','user',[]),{})
 assert.equal(policy.scopedDealWhere('NONE','user',[]).id,'00000000-0000-0000-0000-000000000000')
})
test('password hashing and token handling',async()=>{
 const hash=await crypto.hashPassword('a sufficiently long test password')
 assert.equal(await crypto.verifyPassword('a sufficiently long test password',hash),true)
 assert.equal(await crypto.verifyPassword('incorrect',hash),false)
 assert.equal(await crypto.verifyPassword('incorrect',null),false)
 await assert.rejects(()=>crypto.hashPassword('short'))
 const raw=crypto.token()
 assert.notEqual(raw,crypto.hashToken(raw))
 assert.notEqual(crypto.token(),raw)
})
