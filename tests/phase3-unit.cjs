const assert=require('node:assert/strict')
const {publicAddress,validateUrl,resolvePublic,extractMetadata}=require('../lib/website-enrichment.cjs')
const {parseFeed}=require('../lib/ecb-rates.cjs')
const {riskReasons,matchesConditions,backoff}=require('../scripts/worker.cjs')
async function main(){
 for(const ip of ['127.0.0.1','10.0.0.1','169.254.169.254','172.16.0.1','192.168.0.1','100.64.0.1','::1','::ffff:127.0.0.1','fe80::1','2001:db8::1','2002:7f00:1::'])assert.equal(publicAddress(ip),false,ip)
 assert.equal(publicAddress('8.8.8.8'),true)
 for(const url of ['http://127.0.0.1','http://localhost','https://example.com:444','file:///etc/passwd','https://u:p@example.com','http://[::1]'])assert.throws(()=>validateUrl(url))
 await assert.rejects(resolvePublic('example.com',async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]))
 const meta=extractMetadata('<title>Acme</title><meta name="description" content="Sales &amp; service">','https://example.com',new Date('2026-01-01'))
 assert.equal(meta.description,'Sales & service');assert.equal(meta.sourceUrl,'https://example.com')
 const now=new Date('2026-01-10T12:00:00Z')
 const feed='<Cube time="2026-01-09"><Cube currency="USD" rate="1.2"/><Cube currency="INR" rate="90"/><Cube currency="GBP" rate="0.9"/><Cube currency="JPY" rate="160"/></Cube>'
 assert.equal(parseFeed(feed,now).rates.USD.toString(),'1.2');assert.throws(()=>parseFeed(feed,new Date('2026-02-01')))
 const d={status:'OPEN',lastStageChangedAt:new Date('2025-12-01'),expectedCloseDate:new Date('2026-01-01'),nextStep:null}
 assert.equal(riskReasons(d,now,{rottingThresholdDays:7},0).reduce((n,r)=>n+r.points,0),90)
 assert.deepEqual(riskReasons({...d,status:'WON'},now,{},0),[])
 assert.equal(matchesConditions({convertedAmount:'100.25',status:'OPEN'},[{field:'amount',op:'gte',value:'100.2'},{field:'status',op:'eq',value:'OPEN'}]),true)
 assert.equal(matchesConditions(d,[{field:'unknown',op:'eq',value:'OPEN'}]),false)
 assert.ok(backoff(20)<=3601000)
 console.log('Phase 3 unit checks passed')
}
main().catch(e=>{console.error(e);process.exitCode=1})
