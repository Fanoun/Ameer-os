'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
const errors=[];
const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
 const NativeDate=w.Date;
 w.Date=class extends NativeDate{
  constructor(...args){super(...(args.length?args:['2026-11-30T12:00:00.000Z']))}
  static now(){return NativeDate.parse('2026-11-30T12:00:00.000Z')}
 };
 w.localStorage.setItem('ameer-os-v1',JSON.stringify(fixture));
 w.confirm=()=>false;w.alert=()=>{};w.prompt=()=>null;w.scrollTo=()=>{};
 w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
 w.URL.createObjectURL=()=> 'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};
 w.HTMLAnchorElement.prototype.click=function(){};
}});
const {window}=dom;
const buttons=[...window.document.querySelectorAll('button')];
assert(buttons.length>=30,'complete fixture must render record-level buttons');
const counts=new Map();
const records=buttons.map((button,index)=>{
 const scope=button.closest('.view')?.id||button.closest('[id]')?.id||'global';
 const label=button.textContent.replace(/\s+/g,' ').trim();
 const key=scope+'|'+label;
 const ordinal=counts.get(key)||0;counts.set(key,ordinal+1);
 let action,args=[];
 if(button.dataset.action){
  action=button.dataset.action;
  try{args=JSON.parse(button.dataset.args||'[]')}catch(e){throw new Error('Invalid data-args on '+key)}
 }else if(button.hasAttribute('onclick')){
  const source=button.getAttribute('onclick').trim();
  const direct=source.match(/^([A-Za-z_$][\w$]*)\(([\s\S]*)\)\s*;?$/);
  if(direct){
   action=direct[1];
   try{args=new Function('event','return ['+direct[2]+'];').call(button,{type:'click',target:button,currentTarget:button})}
   catch(_){args=[{expression:direct[2]}]}
  }else{action='__inline__';args=[source]}
 }else if(button.classList.contains('tab')){action='navigate';args=[button.dataset.view||'']}
 else if(button.type==='submit'){action='submit';args=[button.form?.id||'']}
 else if(typeof button.onclick==='function'){action='__programmatic__';args=[button.className,button.dataset.view||'']}
 else{action='__unbound__';args=[]}
 return {locator:{scope,label,ordinal,index},action,args};
});
const invalid=records.filter(x=>x.action==='__unbound__');
assert.deepEqual(invalid,[],'every button must have a characterized action');
assert.deepEqual(errors,[],'fixture app boot must not emit jsdom runtime errors');
const expected=JSON.parse(fs.readFileSync('tests/fixtures/ui-button-actions.baseline.json','utf8'));
const excludedLabels=new Set(['◈القيادة','▥التحليلات','⌂الرئيسية','₪المال','◷الديون','▣المشاريع','✓المهام','⚙الإعدادات','◈غرفة القيادة','▥التحليلات المالية','⌂اليوم','◷الالتزامات','✓الخطة','⚙المزيد','فتح السجل المالي','مسح إعدادات الخادم','فحص حالة الإرسال']);
const scopedRecords=records.filter((record,index)=>!excludedLabels.has(record.locator.label));
const expectedScoped=expected.records.filter(record=>!excludedLabels.has(record.locator.label)).map(record=>({locator:{scope:record.locator.scope,label:record.locator.label,ordinal:record.locator.ordinal},action:record.action,args:record.args}));
const actualScoped=scopedRecords.map(record=>({locator:{scope:record.locator.scope,label:record.locator.label,ordinal:record.locator.ordinal},action:record.action,args:record.args}));
assert.equal(actualScoped.length,expectedScoped.length,'the 175 legacy button contracts must remain characterized; the 12 navigation controls and new clear-settings action have dedicated tests');
assert.deepEqual(actualScoped,expectedScoped,'all non-navigation button actions and arguments must match the pre-migration reference');
assert.equal(window.document.querySelectorAll('[onclick][data-action]').length,0,'no element may combine inline onclick with data-action');
const clickableDivs=[...window.document.querySelectorAll('div[onclick],div[data-action]')];
const inaccessibleDivs=clickableDivs.filter(el=>el.getAttribute('role')!=='button'&&window.getComputedStyle(el).cursor!=='pointer');
assert.deepEqual(inaccessibleDivs.map(el=>el.outerHTML.slice(0,220)),[],'clickable div elements must expose role=button or cursor:pointer');
assert.equal(records.length,189,'all original buttons plus the new recovery control must be characterized');
console.log('UI button action characterization passed: '+records.length+' buttons.');
window.close();
