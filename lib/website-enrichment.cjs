'use strict'
const dns = require('node:dns').promises
const net = require('node:net')
const http = require('node:http')
const https = require('node:https')
const {URL} = require('node:url')

// Only globally routable unicast addresses. Reject mapped IPv6 altogether.
function publicAddress(ip) {
 if (net.isIPv4(ip)) {
  const [a,b,c] = ip.split('.').map(Number)
  return !(a===0 || a===10 || a===127 || a>=224 || (a===100&&b>=64&&b<=127) ||
   (a===169&&b===254) || (a===172&&b>=16&&b<=31) || (a===192&&b===168) ||
   (a===192&&b===0&&c===0) || (a===192&&b===0&&c===2) || (a===192&&b===88&&c===99) ||
   (a===198&&(b===18||b===19||b===51&&c===100)) || (a===203&&b===0&&c===113))
 }
 if (net.isIPv6(ip)) {
  const n=new URL('http://['+ip+']').hostname.slice(1,-1).toLowerCase()
  // Limit to 2000::/3, excluding documentation and transition mechanisms.
  return /^[23][0-9a-f]{3}:/.test(n) && !/^2001:(?:0:|db8:|2:|10:|20:)/.test(n) && !/^2002:/.test(n) && !n.includes('%') && !n.includes('.')
 }
 return false
}
function validateUrl(value) {
 const u=new URL(value)
 if (!['http:','https:'].includes(u.protocol) || u.username || u.password || u.port || u.hostname.length>253)
  throw Error('URL not permitted')
 const host=u.hostname.replace(/^\[|\]$/g,'').toLowerCase()
 if (!host || host==='localhost' || /\.(localhost|local|internal|test|invalid|onion)$/.test(host)) throw Error('Host not permitted')
 if (net.isIP(host) && !publicAddress(host)) throw Error('Address not permitted')
 return u
}
async function resolvePublic(host, lookup=dns.lookup) {
 const address=host.replace(/^\[|\]$/g,'')
 const rows=net.isIP(address)?[{address,family:net.isIP(address)}]:await lookup(address,{all:true,verbatim:true})
 if (!rows.length || rows.some(r=>!publicAddress(r.address))) throw Error('Address not permitted')
 return rows[0]
}
async function fetchWebsite(value, options={}) {
 let url=validateUrl(value)
 const deadline=Date.now()+15000
 for (let i=0;i<=3;i++) {
  const host=url.hostname.replace(/^\[|\]$/g,'')
  const address=await Promise.race([resolvePublic(host,options.lookup),new Promise((_,reject)=>{
   const t=setTimeout(()=>reject(Error('DNS timeout')),Math.max(1,deadline-Date.now())); t.unref()
  })])
  const result=await new Promise((resolve,reject)=>{
   const req=(url.protocol==='https:'?https:http).request(url,{
    method:'GET', agent:false, servername:net.isIP(host)?undefined:host,
    lookup:(_host,opts,cb)=>opts.all?cb(null,[address]):cb(null,address.address,address.family),
    headers:{'User-Agent':'DealCRM-Enrichment/1.0','Accept':'text/html,application/xhtml+xml','Accept-Encoding':'identity'}
   },res=>{
    const status=res.statusCode||0
    if ([301,302,303,307,308].includes(status)) {res.resume();resolve({redirect:res.headers.location});return}
    if (status<200||status>=300) {res.resume();reject(Error('HTTP '+status));return}
    if (!/^text\/html|^application\/xhtml\+xml/i.test(res.headers['content-type']||'')) {res.resume();reject(Error('Unsupported content type'));return}
    let size=0;const chunks=[]
    res.on('data',chunk=>{size+=chunk.length;if(size>1048576) req.destroy(Error('Response too large'));else chunks.push(chunk)})
    res.on('end',()=>resolve({body:Buffer.concat(chunks).toString('utf8'),status}))
    res.on('error',reject)
   })
   const timer=setTimeout(()=>req.destroy(Error('Request timeout')),Math.max(1,deadline-Date.now()))
   req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end()
  })
  if ('redirect' in result) {
   if(!result.redirect)throw Error('Invalid redirect')
   const next=validateUrl(new URL(result.redirect,url))
   if(url.protocol==='https:'&&next.protocol!=='https:')throw Error('HTTPS downgrade blocked')
   url=next;continue
  }
  return {...result,url:url.href}
 }
 throw Error('Too many redirects')
}
function extractMetadata(html,url,observedAt=new Date()) {
 const decode=s=>s.replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/\s+/g,' ').trim().slice(0,1000)
 const metas={}
 for(const match of html.matchAll(/<meta\b[^>]{0,3000}>/gi)) {
  const attrs={}
  for(const a of match[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) attrs[a[1].toLowerCase()]=a[2]??a[3]??a[4]
  const key=(attrs.property||attrs.name||'').toLowerCase()
  if(key&&attrs.content&&!metas[key])metas[key]=decode(attrs.content)
 }
 const description=metas.description||metas['og:description']||null
 const title=metas['og:site_name']||decode((html.match(/<title[^>]*>([^<]{1,1000})<\/title>/i)||[])[1]||'')||null
 return {description,title,sourceUrl:url,observedAt:observedAt.toISOString(),confidence:description?'0.70':title?'0.40':'0.00'}
}
module.exports={publicAddress,validateUrl,resolvePublic,fetchWebsite,extractMetadata}
