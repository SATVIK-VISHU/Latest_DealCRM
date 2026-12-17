const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const domain=require('./domain.cjs');
const root=path.join(__dirname,'public');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.jpeg':'image/jpeg','.svg':'image/svg+xml'};
http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
 if(url.pathname==='/api/state'&&req.method==='GET')return send(200,domain.getState());
 if(url.pathname==='/api/command'&&req.method==='POST'){
  let body='';for await(const chunk of req){body+=chunk;if(body.length>100000)return send(413,{error:'Too large'})}
  try{const result=domain.execute(JSON.parse(body));return send(result.status,result.data)}catch{return send(400,{error:'Invalid request'})}
 }
 if(url.pathname.startsWith('/api/'))return send(404,{error:'Not found'});
 let file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
 if(!file.startsWith(root+path.sep)&&file!==root)return send(403,{error:'Forbidden'});
 if(!fs.existsSync(file)||!fs.statSync(file).isFile())file=path.join(root,'index.html');
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
}).listen(process.env.PORT||3000,()=>console.log('Deal Workspace: http://localhost:'+(process.env.PORT||3000)));
