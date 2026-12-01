'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
function mulberry32(seed){return function(){let t=seed+=0x6D2B79F5;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
const random=mulberry32(0xD311E7E5);
const initial=JSON.parse(JSON.stringify(fixture));
const candidates={transactions:[],debts:[],habits:[],advances:[]};
for(let i=0;i<20;i++){
 const debtId='rd-debt-'+i,paymentId='rd-payment-'+i,txId='rd-payment-tx-'+i;
 initial.debts.push({id:debtId,name:'Random linked debt '+i,kind:'test',amount:10,due:'2026-12-15',payments:[{id:paymentId,amount:1,date:'2026-11-30',transactionId:txId}],note:''});
 initial.transactions.push({id:txId,type:'expense',title:'Linked debt payment '+i,amount:1,date:'2026-11-30',category:'اختبار',debtId,paymentId});
 candidates.transactions.push(txId);candidates.debts.push(debtId);
 const habitId='rd-habit-'+i,logId='rd-habit-log-'+i;
 initial.habits.push({id:habitId,name:'Random linked habit '+i,targetPerWeek:3,createdAt:'2026-11-01',archived:false});
 initial.habitLogs.push({id:logId,habitId,date:'2026-11-30',done:true});
 candidates.habits.push(habitId);
 const advanceId='rd-advance-'+i,advanceTxId='rd-advance-tx-'+i;
 initial.advances.push({id:advanceId,amount:10,date:'2026-11-01',note:'Random linked advance '+i});
 initial.transactions.push({id:advanceTxId,type:'expense',title:'Expense from linked advance '+i,amount:1,date:'2026-11-02',category:'اختبار',sourceAdvanceId:advanceId});
 candidates.advances.push(advanceId);candidates.transactions.push(advanceTxId);
}
const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.stack||e.message));
const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
 w.localStorage.setItem('ameer-os-v1',JSON.stringify(initial));w.confirm=()=>true;w.prompt=()=>null;w.alert=()=>{};w.scrollTo=()=>{};
 w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
 w.URL.createObjectURL=()=>'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
}});
const w=dom.window;
function shuffle(values){const out=values.slice();for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}return out}
try{
 const rawStart=w.localStorage.getItem('ameer-os-v1');
 assert.equal(w.validateBackupData(JSON.parse(rawStart),w.todayISO()),true,'generated linked fixture must satisfy the production validator before deletion');
 const groups=['transactions','debts','habits','advances'],results={};
 for(const group of groups){
  const selected=shuffle(candidates[group]).slice(0,20);
  assert.equal(selected.length,20,group+' must receive at least 20 randomized linked-delete attempts');
  let rejected=0,accepted=0;
  for(const key of selected){
   const before=w.localStorage.getItem('ameer-os-v1');
   w.del(group,key);
   const after=w.localStorage.getItem('ameer-os-v1');
   if(after===before){rejected++;assert.equal(after,before,group+' rejected deletion must preserve the raw storage string byte-for-byte')}
   else{accepted++;assert.equal(w.validateBackupData(JSON.parse(after),w.todayISO()),true,group+' successful deletion must leave production-validator-accepted data')}
  }
  results[group]={attempts:selected.length,rejected,accepted};
 }
 assert.deepEqual(errors,[],'randomized linked deletion must not throw runtime errors');
 console.log(JSON.stringify({status:'PASS',seed:'0xD311E7E5',selection:'seeded randomized linked records',results,rawPreservation:'byte-for-byte on every rejected deletion',acceptedDeletion:'production validateBackupData checked after every successful deletion'},null,2));
}finally{w.close()}
