'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
 w.localStorage.setItem('ameer-os-v1',JSON.stringify(fixture));
 w.confirm=()=>false;w.prompt=()=>null;w.alert=()=>{};w.scrollTo=()=>{};
 w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
 w.URL.createObjectURL=()=> 'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};
 w.HTMLAnchorElement.prototype.click=function(){};
}});
const {window}=dom;
window.ensureButtonTestIds();
const buttons=[...window.document.querySelectorAll('button')];
const missing=buttons.filter(button=>!button.dataset.testid);
assert.deepEqual(missing.map(button=>button.outerHTML.slice(0,200)),[],'every rendered button has a semantic data-testid');
const byId=new Map();
for(const button of buttons){const key=button.dataset.testid;byId.set(key,[...(byId.get(key)||[]),button])}
const duplicates=[...byId.entries()].filter(([,items])=>items.length>1).map(([testid,items])=>({testid,buttons:items.map(button=>({label:button.textContent.trim(),onclick:button.getAttribute('onclick'),form:button.form?.getAttribute('onsubmit'),owner:button.closest('[data-record-key]')?.getAttribute('data-record-key')||button.closest('[id]')?.id||'global'}))}));
assert.deepEqual(duplicates,[],'every button test ID must be unique without DOM ordinals');
assert.deepEqual(errors,[],'button test ID assignment does not produce runtime errors');
console.log('Button test ID audit passed: '+buttons.length+' buttons; '+byId.size+' unique semantic IDs; no duplicate IDs.');
window.close();
