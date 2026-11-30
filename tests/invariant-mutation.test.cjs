'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const source=fs.readFileSync('index.html','utf8');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
function extract(html,start,end){const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a,'missing production source '+start);return html.slice(a,b)}
const moneyRound=v=>Math.round((Number(v)+Number.EPSILON)*100)/100;
const validRecordIds=new Function(extract(source,'function validRecordIds','function hasDuplicateRecordIds')+';return validRecordIds;')();
const hasDuplicateRecordIds=new Function('moneyRound',extract(source,'function hasDuplicateRecordIds','function advanceRepaid')+';return hasDuplicateRecordIds;')(moneyRound);
const validCategoryBudgets=new Function(extract(source,'function validCategoryBudgets','function captureRawLoadSnapshot')+';return validCategoryBudgets;')();
const validateBackupData=new Function('validRecordIds','hasDuplicateRecordIds','validCategoryBudgets','moneyRound','todayISO',extract(source,'function validateBackupData','function monthItems')+';return validateBackupData;')(validRecordIds,hasDuplicateRecordIds,validCategoryBudgets,moneyRound,()=> '2026-11-30');
function mulberry32(seed){return function(){let t=seed+=0x6D2B79F5;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
function runMutation(kind,seed){
 let html=source,group,key,operation;
 if(kind==='habit'){
  html=html.replace("if(group==='habits'&&(data.habitLogs||[]).some(log=>log.habitId===key)){notify('لا يمكن حذف عادة لها سجلات إنجاز؛ أرشفها بدلاً من ذلك لحماية تاريخها.');return}","");
  group='habits';key='habit-active-01';operation='delete-habit-with-existing-logs';
 }else{
  html=html.replace("if(group==='advances'&&(data.transactions||[]).some(tx=>tx.advanceId===key||tx.sourceAdvanceId===key)){notify('لا يمكن حذف سلفة مرتبطة بحركات مالية؛ احتفظ بها لحماية سجل الرواتب والمصروفات.');return}","");
  group='advances';key='advance-01';operation='delete-advance-with-linked-transaction';
 }
 const mutatedFixture=JSON.parse(JSON.stringify(fixture));
 const nonce=Math.floor(mulberry32(seed)()*1e9).toString(36);
 if(kind==='habit')mutatedFixture.habits.find(h=>h.id==='habit-active-01').name+=' mutation-'+nonce;
 if(kind==='advance')mutatedFixture.transactions.push({id:'mutation-advance-tx-'+nonce,type:'income',title:'سلفة مرتبطة',amount:100,date:'2026-11-01',category:'سلفة عمل',advanceId:'advance-01'});
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.localStorage.setItem('ameer-os-v1',JSON.stringify(mutatedFixture));w.confirm=()=>true;w.prompt=()=>null;w.alert=()=>{};w.scrollTo=()=>{};
  w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
  w.URL.createObjectURL=()=> 'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
 }});
 const w=dom.window;
 try{
  w.del(group,key);
  const state=JSON.parse(w.localStorage.getItem('ameer-os-v1'));
  const rejected=!validateBackupData(state,'2026-11-30');
  assert.equal(rejected,true,'invariant must detect injected '+kind+' deletion defect');
  assert.deepEqual(errors,[],'mutation must be detected without a runtime exception');
  return {seed:'0x'+seed.toString(16),operation,originalSteps:1,minimizedSteps:1,minimizedSequence:[operation],detected:true};
 }finally{w.close()}
}
function verifyProductionGuards(){
 const linkedFixture=JSON.parse(JSON.stringify(fixture));
 linkedFixture.transactions.push({id:'guard-advance-tx',type:'income',title:'سلفة مرتبطة',amount:100,date:'2026-11-01',category:'سلفة عمل',advanceId:'advance-01'});
 const dom=new JSDOM(source,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){
  w.localStorage.setItem('ameer-os-v1',JSON.stringify(linkedFixture));w.confirm=()=>true;w.prompt=()=>null;w.alert=()=>{};w.scrollTo=()=>{};
  w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
  w.URL.createObjectURL=()=> 'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
 }});
 try{
  const w=dom.window;
  w.del('habits','habit-active-01');
  w.del('advances','advance-01');
  const state=JSON.parse(w.localStorage.getItem('ameer-os-v1'));
  assert(state.habits.some(h=>h.id==='habit-active-01'),'production deletion guard must preserve a habit with logs');
  assert(state.advances.some(a=>a.id==='advance-01'),'production deletion guard must preserve an advance with linked transactions');
  assert(state.habitLogs.some(l=>l.habitId==='habit-active-01'),'production deletion guard must preserve habit history');
  assert(validateBackupData(state,'2026-11-30'),'protected records must remain validator-valid');
 }finally{dom.window.close()}
}
verifyProductionGuards();
const results=[runMutation('habit',0x48414217),runMutation('advance',0xADA011CE)];
console.log(JSON.stringify({mutationTests:'PASS',results,decision:'The production invariant rejects both injected orphan-reference defects. The actual application deletion guards remain enabled.'},null,2));
