'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const origin='https://ameer-os.nnpcvqrmsk.workers.dev';
const config=fs.readFileSync('_config.yml','utf8');
const rawHtml=fs.readFileSync('index.html','utf8');
assert(config.includes('PUSH_WORKER_ORIGIN: "'+origin+'"'),'canonical Worker origin exists in Jekyll config');
assert(rawHtml.includes("const PUSH_WORKER_ORIGIN='{{ site.PUSH_WORKER_ORIGIN }}'"),'runtime validator derives its constant from the canonical config');
assert(rawHtml.includes("connect-src 'self' {{ site.PUSH_WORKER_ORIGIN }}"),'CSP derives its allowlist from the canonical config');
const html=rawHtml.replace(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n/,'').replaceAll('{{ site.PUSH_WORKER_ORIGIN }}',origin);
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
const stored=JSON.parse(JSON.stringify(fixture));
stored.settings.pushWorkerUrl='https://ameer-os.nnpcvqrmsk.workers.dev.evil.com';
stored.settings.pushToken='z'.repeat(40);
const errors=[],messages=[],requests=[];
let unsubscribeCalls=0;
const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
 w.localStorage.setItem('ameer-os-v1',JSON.stringify(stored));
 w.confirm=()=>true;w.prompt=()=>null;w.alert=()=>{};w.scrollTo=()=>{};
 w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
 w.URL.createObjectURL=()=>'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};
 w.HTMLAnchorElement.prototype.click=function(){};
 class NotificationStub{static permission='granted';static async requestPermission(){return 'granted'}}
 w.Notification=NotificationStub;w.PushManager=function(){};
 const subscription={toJSON(){return {endpoint:'https://push.example/subscription',keys:{p256dh:'test',auth:'test'}}},async unsubscribe(){unsubscribeCalls++;return true}};
 const registration={pushManager:{async getSubscription(){return subscription},async subscribe(){return subscription}},async showNotification(){}};
 Object.defineProperty(w.navigator,'serviceWorker',{configurable:true,value:{ready:Promise.resolve(registration),async register(){return registration}}});
 w.fetch=async url=>{requests.push(String(url));return {ok:true,status:200,async json(){return String(url).endsWith('/config')?{publicKey:'AQID'}:{ok:true}}}};
}});
const {window}=dom;
window.notify=message=>messages.push(String(message));
const input=window.document.getElementById('pushWorkerUrl');
const token=window.document.getElementById('pushToken');
const allowed=origin;
assert(window.document.getElementById('pushStatus').textContent.includes('رابط Worker مرفوض'),'legacy invalid stored Worker must show an Arabic warning');
(async()=>{
 const beforeRequests=requests.length;
 await assert.rejects(()=>window.pushRequest('/config'),/غير مسموح/,'pushRequest must reject invalid stored origin');
 assert.equal(requests.length,beforeRequests,'invalid stored origin must send no network request');
 await window.disablePushNotifications();
 assert.equal(unsubscribeCalls,1,'stop notifications must unsubscribe locally even with an invalid stored Worker');
 assert.equal(requests.length,beforeRequests,'invalid origin must not be contacted while stopping notifications');
 window.clearPushSettings();
 assert.equal(window.pushConfig().base,'','clear settings must remove the invalid stored Worker URL');
 assert.equal(window.pushConfig().token,'','clear settings must remove the stored token');
 assert(messages.some(x=>x.includes('تم مسح عنوان Worker')),'clearing settings must provide visible feedback');
 const rejected=[
  'https://ameer-os.nnpcvqrmsk.workers.dev.evil.com',
  'https://ameer-os.nnpcvqrmsk.workers.dev@evil.com',
  'http://ameer-os.nnpcvqrmsk.workers.dev',
  'https://ameer-os.nnpcvqrmsk.workers.dev:8443',
  'https://AMEER-OS.nnpcvqrmsk.workers.dev',
  'https://ameer-os.nnpcvqrmsk.workers.dev/extra'
 ];
 for(const bad of rejected){
  input.value=bad;token.value='x'.repeat(40);window.savePushSettings();
  assert.equal(window.pushConfig().base,'','must reject URL: '+bad);
  assert(messages.some(x=>x.includes('رابط Worker غير مسموح')),'must show Arabic rejection for '+bad);
 }
 input.value=allowed;token.value='t'.repeat(40);window.savePushSettings();
 assert.equal(window.pushConfig().base,allowed,'the exact allowlisted Worker origin must be accepted');
 await window.enableNotifications();
 for(const endpoint of ['/config','/subscribe','/schedule','/alerts']){
  assert(requests.some(url=>url===allowed+endpoint),'push flow must reach '+endpoint+' through the allowlisted Worker');
 }
 assert(requests.every(url=>url.startsWith(allowed+'/')),'no push request may target another origin');
 assert(messages.some(x=>x.includes('تم ربط الإشعارات')),'the enable-and-test flow must complete');
 assert.deepEqual(errors,[],'push settings and subscription flow must not throw in jsdom');
 console.log(JSON.stringify({status:'PASS',rejected,accepted:allowed,storedInvalidOrigin:'warning shown; no request sent; local unsubscribe and clear succeeded',enableAndTest:['/config','/subscribe','/schedule','/alerts']},null,2));
 window.close();
})().catch(error=>{window.close();console.error(error);process.exitCode=1});
