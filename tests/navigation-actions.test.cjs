'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
const reference=JSON.parse(fs.readFileSync('tests/fixtures/navigation-actions.json','utf8')).records;
const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
let scrolls=0;
const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
 const NativeDate=w.Date;
 w.Date=class extends NativeDate{
  constructor(...args){super(...(args.length?args:['2026-11-30T12:00:00.000Z']))}
  static now(){return NativeDate.parse('2026-11-30T12:00:00.000Z')}
 };
 w.localStorage.setItem('ameer-os-v1',JSON.stringify(fixture));w.confirm=()=>true;w.prompt=()=>null;w.alert=()=>{};w.scrollTo=()=>{};
 w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
 w.HTMLElement.prototype.scrollIntoView=function(){scrolls++};
 w.URL.createObjectURL=()=> 'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
}});
const {window}=dom;
try{
 const nav=[['nav-cockpit','cockpit'],['nav-insights','insights'],['nav-home','home'],['nav-money','money'],['nav-debts','debts'],['nav-projects','projects'],['nav-tasks','tasks'],['nav-settings','settings']];
 for(const [testid,view] of nav){
  const button=window.document.querySelector('[data-testid="'+testid+'"]');
  assert(button,'missing stable nav control '+testid);
  button.click();
  assert(window.document.getElementById(view).classList.contains('active'),'tab '+view+' must display its matching section');
  assert(button.classList.contains('active'),'tab '+view+' must be marked active');
 }
 const agenda=[...window.document.querySelectorAll('[data-testid^="agenda-open-transaction-"]')];
 assert.equal(agenda.length,4,'fixture must expose all four financial agenda actions');
 const actual=[];
 for(const button of agenda){
  const match=(button.getAttribute('onclick')||'').match(/^openTransactionRecord\('([^']+)'\)$/);
  assert(match,'agenda action must call openTransactionRecord with an explicit record ID');
  const id=match[1],testid=button.dataset.testid;
  assert.equal(testid,'agenda-open-transaction-'+window.stableTestIdHash(id),'agenda test ID must derive from stable record ID, not DOM order');
  actual.push({testid,action:'openTransactionRecord',args:[id]});
  button.click();
  assert(window.document.getElementById('money').classList.contains('active'),'opening a financial agenda item must navigate to money');
  const row=window.document.getElementById((id.startsWith('recurrence-')?'recurrence-':'transaction-')+id);
  assert(row,'opening agenda record '+id+' must render the exact referenced record');
  assert.equal(row.getAttribute('aria-current'),'true','the exact target record must be focused');
 }
 const actualReference=[...nav.map(([testid,view])=>({testid,action:'navigate',args:[view]})),...actual].sort((a,b)=>a.testid.localeCompare(b.testid));
 const expectedReference=reference.slice().sort((a,b)=>a.testid.localeCompare(b.testid));
 assert.deepEqual(actualReference,expectedReference,'navigation contract must match (testid, action, args) reference');
 assert.equal(new Set(actualReference.map(x=>x.testid)).size,12,'all 12 control test IDs must be unique');
 assert.equal(scrolls,4,'each agenda action must scroll to its exact record');
 assert.deepEqual(errors,[],'navigation and record-opening actions must not throw');
 console.log(JSON.stringify({status:'PASS',controls:actualReference.length,navTabs:nav.length,financialRecords:agenda.length,contract:'(testid, action, args)',effects:'tab visibility + active state; exact financial record rendered and focused'},null,2));
}finally{window.close()}
