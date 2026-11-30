'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
const errors=[],messages=[],requests=[];
const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
 w.localStorage.setItem('ameer-os-v1',JSON.stringify(fixture));
 w.confirm=()=>true;w.prompt=()=>null;w.alert=()=>{};w.scrollTo=()=>{};
 w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
 w.URL.createObjectURL=()=>'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};
 w.HTMLAnchorElement.prototype.click=function(){};
 class NotificationStub{static permission='granted';static async requestPermission(){return 'granted'}}
 w.Notification=NotificationStub;w.PushManager=function(){};
 const subscription={toJSON(){return {endpoint:'https://push.example/subscription',keys:{p256dh:'test',auth:'test'}}}};
 const registration={pushManager:{async getSubscription(){return subscription},async subscribe(){return subscription}},async showNotification(){}};
 Object.defineProperty(w.navigator,'serviceWorker',{configurable:true,value:{ready:Promise.resolve(registration),async register(){return registration}}});
 w.fetch=async url=>{requests.push(String(url));return {ok:true,status:200,async json(){return String(url).endsWith('/config')?{publicKey:'AQID'}:{ok:true}}}};
}}
);
const {window}=dom;
window.notify=message=>messages.push(String(message));
const input=window.document.getElementById('pushWorkerUrl');
const token=window.document.getElementById('pushToken');
const before=window.pushConfig();
input.value='https://evil.example.workers.dev';token.value='x'.repeat(40);
window.savePushSettings();
assert.equal(window.pushConfig().base,before.base,'an unrelated HTTPS Worker must not be persisted');
assert(messages.some(x=>x.includes('رابط Worker غير مسموح')),'the rejected Worker URL must show a clear Arabic error');
input.value='https://ameer-os.nnpcvqrmsk.workers.dev';token.value='t'.repeat(40);
window.savePushSettings();
assert.equal(window.pushConfig().base,'https://ameer-os.nnpcvqrmsk.workers.dev','the exact allowlisted Worker origin must be accepted');
(async()=>{
 await window.enableNotifications();
 for(const endpoint of ['/config','/subscribe','/schedule','/alerts']){
  assert(requests.some(url=>url==='https://ameer-os.nnpcvqrmsk.workers.dev'+endpoint),'push flow must reach '+endpoint+' through the allowlisted Worker');
 }
 assert(requests.every(url=>url.startsWith('https://ameer-os.nnpcvqrmsk.workers.dev/')),'no push request may target another origin');
 assert(messages.some(x=>x.includes('تم ربط الإشعارات')),'the enable-and-test flow must complete');
 assert.deepEqual(errors,[],'push settings and subscription flow must not throw in jsdom');
 console.log('Push Worker policy passed: unrelated HTTPS rejected with Arabic feedback; exact origin accepted; enable-and-test reached config, subscribe, schedule, and alerts.');
 window.close();
})().catch(error=>{window.close();console.error(error);process.exitCode=1});
