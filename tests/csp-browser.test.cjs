'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright');
const root=process.cwd();
const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
 const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
 const target=path.resolve(root,'.'+pathname);
 if(!target.startsWith(root)){res.writeHead(403).end();return}
 fs.readFile(target,(err,body)=>{if(err){res.writeHead(404).end();return}
  if(path.extname(target)==='.html'){
   const rendered=body.toString('utf8').replace(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n/,'').replace(/\{\{\s*site\.PUSH_WORKER_ORIGIN\s*\}\}/g,'https://ameer-os.nnpcvqrmsk.workers.dev');
   body=Buffer.from(rendered);
  }
  res.writeHead(200,{'content-type':mime[path.extname(target)]||'application/octet-stream'});res.end(body)});
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const address=server.address(),origin='http://127.0.0.1:'+address.port;
 let browser;
 try{
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage();
  const workerOrigin='https://ameer-os.nnpcvqrmsk.workers.dev';
  let workerRequestSeen=false;
  await page.route(workerOrigin+'/**',route=>{workerRequestSeen=true;return route.fulfill({status:204,body:''})});
  const violations=[];
  page.on('console',msg=>{if(msg.type()==='error')violations.push('console:'+msg.text())});
  await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
  assert.equal(await page.title(),'AMEER OS','the application loads with the partial CSP');
  const result=await page.evaluate(async()=>{
   const policy=document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content||'';
   const violations=[];
   document.addEventListener('securitypolicyviolation',event=>violations.push(event.effectiveDirective));
   const base=document.createElement('base');base.href='https://evil.example/';document.head.appendChild(base);
   const object=document.createElement('object');object.data='data:text/html,blocked';document.body.appendChild(object);
   let httpBlocked=false,httpsBlocked=false,workerAllowed=false;
   try{await fetch('http://evil.example/csp-probe',{mode:'no-cors'})}catch(_){httpBlocked=true}
   try{await fetch('https://evil.example/csp-probe',{mode:'no-cors'})}catch(_){httpsBlocked=true}
   try{await fetch('https://ameer-os.nnpcvqrmsk.workers.dev/csp-probe',{mode:'no-cors'});workerAllowed=true}catch(_){}
   const form=document.createElement('form');form.method='get';form.action='https://evil.example/submit';document.body.appendChild(form);
   try{form.requestSubmit()}catch(_){}
   await new Promise(resolve=>setTimeout(resolve,150));
   return {policy,violations,baseURI:document.baseURI,httpBlocked,httpsBlocked,workerAllowed,objectLoaded:!!object.contentDocument?.body};
  });
  for(const directive of ['connect-src','object-src','base-uri','form-action'])assert(result.policy.includes(directive),directive+' directive is present');
  assert(result.policy.includes('https://ameer-os.nnpcvqrmsk.workers.dev'),'the exact push Worker origin is allowlisted');
  assert(!/connect-src[^;]*\shttps:\s*(?:;|$)/.test(result.policy),'the broad HTTPS wildcard is absent');
  for(const directive of ['connect-src','object-src','base-uri','form-action'])assert(result.violations.includes(directive),'browser enforced '+directive+'; got '+JSON.stringify(result.violations));
  assert.equal(result.httpBlocked,true,'HTTP cross-origin connection is blocked');
  assert.equal(result.httpsBlocked,true,'unrelated HTTPS cross-origin connection is blocked');
  assert.equal(result.workerAllowed,true,'the exact push Worker origin remains connectable');
  assert.equal(workerRequestSeen,true,'the browser actually attempted the allowlisted Worker request');
  assert(!result.baseURI.startsWith('https://evil.example/'),'injected external base URI is ignored');
  assert.equal(result.objectLoaded,false,'object content is not loaded');
  console.log('Worker-scoped CSP enforcement passed: '+JSON.stringify(result.violations));
 }finally{
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
})().catch(error=>{console.error(error);process.exitCode=1});
