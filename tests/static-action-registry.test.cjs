'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
const errors=[],delegatedListeners=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
 const add=w.Document.prototype.addEventListener;
 w.Document.prototype.addEventListener=function(type,listener,options){
  if(type==='click'&&listener?.name==='dispatchStaticAction')delegatedListeners.push(listener);
  return add.call(this,type,listener,options);
 };
 w.localStorage.setItem('ameer-os-v1',JSON.stringify(fixture));
 w.confirm=()=>false;w.prompt=()=>null;w.alert=()=>{};w.scrollTo=()=>{};
 w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
 w.URL.createObjectURL=()=>'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};
 w.HTMLAnchorElement.prototype.click=function(){};
}});
const w=dom.window;
try{
 const buttons=[...w.document.querySelectorAll('button[data-action]')];
 assert.equal(buttons.length,29,'exactly 29 fixed buttons must use the delegated registry');
 assert.equal(new Set(buttons.map(b=>b.dataset.testid)).size,29,'all migrated buttons need unique stable data-testid references');
 assert(buttons.every(b=>b.dataset.testid&&b.dataset.action&&b.hasAttribute('data-args')&&!b.hasAttribute('onclick')),'each migrated button must have testid/action/args and no inline onclick');
 assert.equal(delegatedListeners.length,1,'one document-level delegated click listener must be installed');
 assert.equal(w.validateStaticActionRegistry(),true,'runtime registry must validate all action IDs, names, and arguments');
 const calls=[],actions=[...new Set(buttons.map(b=>b.dataset.action).filter(a=>a!=='__inline__'))];
 for(const action of actions)w[action]=(...args)=>calls.push({action,args});
 const input=w.document.getElementById('importFile');let pickerClicks=0;input.click=()=>pickerClicks++;
 for(let i=0;i<buttons.length;i++){
  const button=buttons[i],action=button.dataset.action,args=JSON.parse(button.dataset.args||'[]'),wasDisabled=button.disabled;
  button.disabled=false; // The test covers dispatch metadata, not whether a live-state control is currently actionable.
  try{
   if(i===0){const child=w.document.createElement('span');button.appendChild(child);child.click()}else button.click();
   if(action==='__inline__')assert.equal(pickerClicks,1,'the import action must open the file picker without eval');
   else assert.deepEqual(calls.pop(),{action,args},'delegated action must dispatch the exact registered arguments for '+button.dataset.testid);
  }finally{button.disabled=wasDisabled}
 }
 assert.deepEqual(calls,[],'all registered actions must be consumed exactly once');
 const first=buttons[0],second=buttons[1],saved={id:first.dataset.testid,action:first.dataset.action,args:first.dataset.args,secondId:second.dataset.testid};
 first.dataset.args='[999]';assert.throws(()=>w.validateStaticActionRegistry(),/mismatch/,'registry rejects argument mutation');first.dataset.args=saved.args;
 first.dataset.action='unknownAction';assert.throws(()=>w.validateStaticActionRegistry(),/mismatch/,'registry rejects action mutation');first.dataset.action=saved.action;
 first.dataset.testid='unknown-id';assert.throws(()=>w.validateStaticActionRegistry(),/ID mismatch/,'registry rejects unknown test IDs');first.dataset.testid=saved.id;
 second.dataset.testid=saved.id;assert.throws(()=>w.validateStaticActionRegistry(),/ID mismatch/,'registry rejects duplicate test IDs');second.dataset.testid=saved.secondId;
 assert.equal(w.validateStaticActionRegistry(),true,'registry remains valid after restoring the original metadata');
 assert.deepEqual(errors,[],'delegated static actions must not emit runtime errors');
 console.log('Static action registry passed: 29 buttons, 29 unique IDs, 1 delegated closest listener, exact action/args dispatch, and invalid metadata rejection.');
}finally{w.close()}
