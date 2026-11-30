'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
const seeds=[0xA11CE,0xBADC0DE,0xC0FFEE,0x51A7E,0x20261130,0x83,0x82,0x77];
function rng(seed){return()=>{let t=seed+=0x6D2B79F5;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
function make(seed){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.Math.random=rng(seed);w.localStorage.setItem('ameer-os-v1',JSON.stringify(fixture));
  w.confirm=()=>true;w.prompt=()=> '1';w.alert=()=>{};w.scrollTo=()=>{};
  w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
  w.URL.createObjectURL=()=> 'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
 }});
 const counts={save:0,load:1}; // one startup load occurs before instrumentation.
 const realSave=dom.window.save,realLoad=dom.window.load;
 dom.window.save=function(...args){counts.save++;return realSave.apply(this,args)};
 dom.window.load=function(...args){counts.load++;return realLoad.apply(this,args)};
 dom.window.__saveLoadCounts=counts;
 return {w:dom.window,dom,errors,counts};
}
function state(w){return JSON.parse(w.localStorage.getItem('ameer-os-v1'))}
function submit(w,name,fields,...args){const f=w.document.createElement('form');for(const [k,v] of Object.entries(fields)){const i=w.document.createElement('input');i.name=k;i.value=String(v);f.append(i)}w.document.body.append(f);w[name]({target:f,currentTarget:f,preventDefault(){}},...args);f.remove()}
function persistAndReload(w,seed,step){
 const counts=w.__saveLoadCounts,beforeSave=counts.save,beforeLoad=counts.load;
 assert.equal(w.save(),true,'save() must succeed after seed '+seed+' step '+step);
 w.eval('data=load()');
 assert(counts.save-beforeSave>=1,'real save() call missing after seed '+seed+' step '+step);
 assert(counts.load-beforeLoad>=1,'real load() call missing after seed '+seed+' step '+step);
 const x=state(w);
 assert.equal(w.validateBackupData(x),true,'production validator rejected persisted state at seed '+seed+' step '+step);
 assert.deepEqual(w.__testErrors||[],[]);
 return x;
}
const coverageCounts={save:0,load:0,operations:0,bootstrapLoads:0};
const counts={
 'add:advances':0,'payroll:advance-linked':0,'delete:advances-with-incoming-refs':0,
 'add:debts':0,'pay:debts':0,'delete:debts-after-payments':0,
 'add:habits':0,'complete:habits':0,'delete:habits-with-logs':0,
 'add:projects':0,'delete:projects':0,'add:goals':0,'delete:goals':0
};
for(const seed of seeds){
 const {w,dom,errors,counts:callCounts}=make(seed);let step=0;
 try{
  for(let n=0;n<4;n++){
   const today=w.todayISO();
   submit(w,'addAdvance',{amount:'25',date:today,note:'coverage advance '+seed+' '+n});
   let x=persistAndReload(w,seed,++step),advance=x.advances.at(-1);assert(advance,'advance add operation did not execute');counts['add:advances']++;
   submit(w,'recordPayroll',{gross:'1000',date:today,note:'coverage payroll '+n});
   x=persistAndReload(w,seed,++step);const paid=x.advances.find(a=>a.id===advance.id);assert(paid&&Number(paid.repaid)>0,'payroll did not deduct the linked advance');counts['payroll:advance-linked']++;
   w.del('advances',advance.id);x=persistAndReload(w,seed,++step);assert(x.advances.some(a=>a.id===advance.id),'advance with incoming transaction reference must not be deleted');counts['delete:advances-with-incoming-refs']++;
   submit(w,'addDebt',{name:'coverage debt '+n,amount:'10',due:'',frequency:'once',installmentAmount:'',kind:'دين',priority:'متوسطة',note:''});
   x=persistAndReload(w,seed,++step);const debt=x.debts.at(-1);assert(debt,'debt add operation did not execute');counts['add:debts']++;
   w.payDebt(debt.id);x=persistAndReload(w,seed,++step);const paidDebt=x.debts.find(d=>d.id===debt.id);assert(paidDebt.payments.length>0,'debt payment operation did not execute');counts['pay:debts']++;
   w.del('debts',debt.id);x=persistAndReload(w,seed,++step);assert(x.debts.some(d=>d.id===debt.id),'debt with payments must not be deleted');counts['delete:debts-after-payments']++;
   submit(w,'addHabit',{name:'coverage habit '+n,targetPerWeek:'3'});
   x=persistAndReload(w,seed,++step);const habit=x.habits.at(-1);assert(habit,'habit add operation did not execute');counts['add:habits']++;
   w.toggleHabitToday(habit.id);x=persistAndReload(w,seed,++step);assert(x.habitLogs.some(l=>l.habitId===habit.id),'habit completion operation did not execute');counts['complete:habits']++;
   w.del('habits',habit.id);x=persistAndReload(w,seed,++step);assert(x.habits.some(h=>h.id===habit.id),'habit with logs must not be deleted');counts['delete:habits-with-logs']++;
   submit(w,'saveProjectForm',{name:'coverage project '+n,description:'coverage',startDate:today,deadline:'',budget:'10',priority:'متوسطة',status:'نشط'},undefined);
   x=persistAndReload(w,seed,++step);const project=x.projects.at(-1);assert(project,'project add operation did not execute');counts['add:projects']++;
   w.del('projects',project.id);x=persistAndReload(w,seed,++step);assert(!x.projects.some(p=>p.id===project.id),'unlinked project delete operation did not execute');counts['delete:projects']++;
   submit(w,'addGoal',{name:'coverage goal '+n,target:'200',deadline:'',category:'ادخار',priority:'متوسطة',note:''});
   x=persistAndReload(w,seed,++step);const goal=x.goals.at(-1);assert(goal,'goal add operation did not execute');counts['add:goals']++;
   w.deleteGoal(goal.id);x=persistAndReload(w,seed,++step);assert(!x.goals.some(g=>g.id===goal.id),'empty goal delete operation did not execute');counts['delete:goals']++;
  }
  assert.deepEqual(errors,[],'runtime errors on seed '+seed);
  coverageCounts.save+=callCounts.save;coverageCounts.load+=callCounts.load;coverageCounts.operations+=step;coverageCounts.bootstrapLoads++;
 }catch(e){console.error(JSON.stringify({seed:'0x'+seed.toString(16),step,error:e.stack||String(e),counts},null,2));process.exitCode=1;break}
 finally{w.close();dom.window.close()}
}
if(!process.exitCode){
 const critical=Object.entries(counts).filter(([k])=>k.startsWith('delete:')||k==='payroll:advance-linked');
 for(const [category,count] of critical)assert(count>=20,'critical operation coverage below 20: '+category+'='+count);
 console.log(JSON.stringify({status:'PASS',seeds:seeds.length,cyclesPerSeed:4,counts,minimumCriticalCoverage:20,saveCalls:coverageCounts.save,loadCalls:coverageCounts.load,bootstrapLoads:coverageCounts.bootstrapLoads,operationCount:coverageCounts.operations,saveLoad:'instrumented real application calls after each critical operation'},null,2));
}
