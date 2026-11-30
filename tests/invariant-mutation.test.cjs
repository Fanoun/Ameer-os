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
function submit(w,name,fields,...args){
 const form=w.document.createElement('form');
 for(const [key,value] of Object.entries(fields)){const input=w.document.createElement('input');input.name=key;input.value=String(value);form.appendChild(input)}
 w.document.body.appendChild(form);w[name]({target:form,currentTarget:form,preventDefault(){}},...args);form.remove();
}
// Seeded randomized prefix must create the habit log before the injected delete defect; detection is expected only at step 6.
function runDelayedRandomMutation(seed){
 let html=source.replace("if(group==='habits'&&(data.habitLogs||[]).some(log=>log.habitId===key)){notify('لا يمكن حذف عادة لها سجلات إنجاز؛ أرشفها بدلاً من ذلك لحماية تاريخها.');return}","");
 const initial=JSON.parse(JSON.stringify(fixture));
 initial.habits=initial.habits.filter(h=>h.id!=='habit-active-01');
 initial.habitLogs=initial.habitLogs.filter(log=>log.habitId!=='habit-active-01');
 const random=mulberry32(seed),fillers=['add-task','add-transaction','add-saving','add-goal'];
 const sequence=['add-habit',...Array.from({length:3},()=>fillers[Math.floor(random()*fillers.length)]),'complete-habit','delete-habit'];
 assert.equal(sequence[0],'add-habit','seeded sequence creates its target record first');
 assert(sequence.slice(1,4).every(op=>fillers.includes(op)),'three intervening operations are selected by the seeded random generator');
 assert.deepEqual(sequence.slice(4),['complete-habit','delete-habit'],'linked history is created before the delayed delete mutation');
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.localStorage.setItem('ameer-os-v1',JSON.stringify(initial));w.confirm=()=>true;w.prompt=()=>null;w.alert=()=>{};w.scrollTo=()=>{};
  w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
  w.URL.createObjectURL=()=>'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
 }});
 const w=dom.window,targetName='delayed-mutation-'+seed;let targetId=null;
 try{
  for(let step=0;step<sequence.length;step++){
   const op=sequence[step],today=w.todayISO(),suffix=seed+'-'+step;
   if(op==='add-habit'){
    submit(w,'addHabit',{name:targetName,targetPerWeek:'3'});
    targetId=JSON.parse(w.localStorage.getItem('ameer-os-v1')).habits.find(h=>h.name===targetName)?.id;
    assert(targetId,'seeded random sequence must create its target habit');
   }else if(op==='add-task'){
    submit(w,'addTask',{title:'random filler '+suffix,due:today,time:'',durationMinutes:'',category:'اختبار',priority:'عادية',note:'',recurrence:''});
   }else if(op==='add-transaction'){
    submit(w,'addTransaction',{title:'random filler '+suffix,amount:'2',date:today,category:'اختبار'},'expense');
   }else if(op==='add-saving'){
    submit(w,'addSaving',{kind:'add',amount:'2',date:today,note:'random filler '+suffix});
   }else if(op==='add-goal'){
    submit(w,'addGoal',{name:'random filler '+suffix,target:'20',deadline:'',category:'ادخار',priority:'متوسطة',note:''});
   }else if(op==='complete-habit'){
    w.toggleHabitToday(targetId);
   }else if(op==='delete-habit'){
    w.del('habits',targetId);
   }
   assert.equal(w.save(),true,'real save() must succeed at delayed mutation step '+step);
   w.eval('data=load()');
   const state=JSON.parse(w.localStorage.getItem('ameer-os-v1'));
   if(step<sequence.length-1){
    assert(validateBackupData(state,'2026-11-30'),'seeded prefix must remain valid before the delayed defect at step '+step);
   }else{
    assert.equal(step,5,'the defect must only surface after five preceding operations');
    assert.equal(sequence.length,6,'the randomized sequence must contain at least six operations');
    assert.equal(validateBackupData(state,'2026-11-30'),false,'production invariant must detect the orphaned habit log only after step six');
   }
  }
  assert.deepEqual(errors,[],'delayed mutation is detected without runtime exceptions');
  return {seed:'0x'+seed.toString(16),sequence,stepsBeforeDetection:5,detectedAtStep:6,detected:true};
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
const delayed=runDelayedRandomMutation(0x5EED2026);
console.log(JSON.stringify({mutationTests:'PASS',results,delayedRandomMutation:delayed,decision:'The production invariant rejects both injected orphan-reference defects. The actual application deletion guards remain enabled.'},null,2));
