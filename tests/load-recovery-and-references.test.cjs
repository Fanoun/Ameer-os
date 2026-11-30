'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');

const idStart=html.indexOf('function validRecordIds');
const idEnd=html.indexOf('function hasDuplicateRecordIds',idStart);
const duplicateEnd=html.indexOf('function advanceRepaid',idEnd);
const validRecordIds=new Function(html.slice(idStart,idEnd)+';return validRecordIds;')();
const hasDuplicateRecordIds=new Function('moneyRound',html.slice(idEnd,duplicateEnd)+';return hasDuplicateRecordIds;')(v=>v);
const validatorStart=html.indexOf('function validateBackupData');
const validatorEnd=html.indexOf('function monthItems',validatorStart);
const validate=new Function('validRecordIds','hasDuplicateRecordIds',
  'const validCategoryBudgets=()=>true,moneyRound=v=>Math.round((v+Number.EPSILON)*100)/100,todayISO=()=>"2026-11-30";'+
  html.slice(validatorStart,validatorEnd)+';return validateBackupData;')(validRecordIds,hasDuplicateRecordIds);

const base={schemaVersion:1,settings:{currency:'₪',openingBalance:0},transactions:[],debts:[],tasks:[],advances:[]};

const advance={id:'advance-1',amount:100,repaid:0,date:'2026-11-01'};
const tx={id:'tx-1',type:'expense',amount:10,date:'2026-11-30',title:'test'};
for(const value of [undefined,null,'']){
  const row={...tx};
  if(value!==undefined)row.sourceAdvanceId=value;
  assert.equal(validate({...base,transactions:[row]}),true,'optional sourceAdvanceId accepts '+String(value)+' as absent');
}
assert.equal(validate({...base,advances:[advance],transactions:[{...tx,sourceAdvanceId:advance.id}]}),true,'valid sourceAdvanceId reference is accepted');
assert.equal(validate({...base,advances:[advance],transactions:[{...tx,sourceAdvanceId:'missing-advance'}]}),false,'orphan sourceAdvanceId is rejected');
for(const value of [undefined,null,'']){
 const row={id:'advance-row',type:'income',amount:100,date:'2026-11-01',title:'advance receipt'};
 if(value!==undefined)row.advanceId=value;
 assert.equal(validate({...base,transactions:[row]}),true,'optional advanceId accepts '+String(value)+' as absent');
}
assert.equal(validate({...base,advances:[advance],transactions:[{id:'advance-row',type:'income',amount:100,date:'2026-11-01',title:'advance receipt',advanceId:advance.id}]}),true,'advanceId must resolve to an existing advance');
assert.equal(validate({...base,transactions:[{id:'advance-row',type:'income',amount:100,date:'2026-11-01',title:'advance receipt',advanceId:'missing-advance'}]}),false,'orphan advanceId is rejected');

const debt={id:'debt-ref-1',name:'Debt ref',amount:100,due:'2026-12-01',payments:[{id:'payment-ref-1',amount:10,date:'2026-11-30',transactionId:'payment-tx-1'}]};
const paymentTx={id:'payment-tx-1',type:'expense',amount:10,date:'2026-11-30',title:'Debt payment',debtId:debt.id,paymentId:'payment-ref-1'};
assert.equal(validate({...base,debts:[debt],transactions:[paymentTx]}),true,'debtId and paymentId pair must resolve to the same debt payment');
for(const value of [undefined,null,'']){
 const row={...tx};
 if(value!==undefined){row.debtId=value;row.paymentId=value}
 assert.equal(validate({...base,transactions:[row]}),true,'optional debtId/paymentId accepts '+String(value)+' as absent');
}
assert.equal(validate({...base,debts:[debt],transactions:[{...paymentTx,paymentId:'missing-payment'}]}),false,'orphan paymentId is rejected');
assert.equal(validate({...base,debts:[debt],transactions:[{...paymentTx,debtId:'missing-debt'}]}),false,'orphan debtId is rejected');
assert.equal(validate({...base,debts:[debt],transactions:[{...paymentTx,paymentId:undefined}]}),false,'debtId without paymentId is rejected');
assert.equal(validate({...base,debts:[debt],transactions:[{...paymentTx,debtId:undefined}]}),false,'paymentId without debtId is rejected');
assert.equal(validate({...base,debts:[{...debt,payments:[{id:'payment-ref-1',amount:10,date:'2026-11-30'}]}],transactions:[paymentTx]}),true,'legacy debt payment without transactionId remains accepted when the transaction pair is valid');
assert.equal(validate({...base,debts:[{...debt,payments:[{id:'payment-ref-1',amount:10,date:'2026-11-30',transactionId:'missing-tx'}]}],transactions:[]}),false,'orphan payment.transactionId is rejected');
for(const value of [undefined,null,'']){
 const p={id:'payment-ref-1',amount:10,date:'2026-11-30'};
 if(value!==undefined)p.transactionId=value;
 assert.equal(validate({...base,debts:[{...debt,payments:[p]}],transactions:[]}),true,'optional payment.transactionId accepts '+String(value)+' as absent');
}


const habit={id:'habit-1',name:'Walk',targetPerWeek:3,createdAt:'2026-11-01'};
assert.equal(validate({...base,habits:[habit],habitLogs:[{id:'log-1',habitId:habit.id,date:'2026-11-30',done:true}]}),true,'valid required habitId is accepted');
for(const value of [undefined,null,'','missing-habit']){
  const log={id:'log-1',date:'2026-11-30',done:true};
  if(value!==undefined)log.habitId=value;
  assert.equal(validate({...base,habits:[habit],habitLogs:[log]}),false,'required habitId rejects '+String(value));
}
for(const value of [undefined,null,'']){
  const task={id:'task-1',title:'Series',due:'2026-11-30'};
  if(value!==undefined)task.seriesId=value;
  assert.equal(validate({...base,tasks:[task]}),true,'optional seriesId accepts '+String(value)+' as absent');
}
// seriesId is a recurrence-family key, not a foreign key: old series may outlive their root task.
assert.equal(validate({...base,tasks:[{id:'task-1',title:'Series child',due:'2026-11-30',seriesId:'deleted-root'}]}),true,'orphan seriesId is intentionally allowed as a stable grouping key');

const duplicate={...base,transactions:[{...tx,id:'dup'},{...tx,id:'dup'}]};
assert.equal(validate(duplicate),false,'duplicate IDs across transaction records are rejected');
assert.equal(hasDuplicateRecordIds({debts:[{id:'debt-1',payments:[{id:'payment-1'},{id:'payment-1'}]}]}),true,'duplicate nested payment IDs are rejected');
assert.equal(hasDuplicateRecordIds({transactions:[{id:'same'}],tasks:[{id:'same'}]}),true,'duplicate IDs across record collections are rejected');

const loadStart=html.indexOf('function captureRawLoadSnapshot');
const loadEnd=html.indexOf('function logActivity',loadStart);
assert(loadStart>=0&&loadEnd>loadStart,'raw snapshot and load functions exist');
function loadHarness(rawText){
  const map=new Map([['ameer-os-v1',rawText]]);
  const storage={getItem:key=>map.has(key)?map.get(key):null,setItem:(key,value)=>map.set(key,String(value)),map};
  const source=html.slice(loadStart,loadEnd);
  const factory=new Function('localStorage','validRecordIds','hasDuplicateRecordIds','validCategoryBudgets',
    'const KEY="ameer-os-v1";let loadError=false,rawLoadSnapshot=null,rawLoadSnapshotKey="";'+
    'function blank(){return {transactions:[],debts:[],tasks:[],settings:{}}}'+
    source+';const data=load();return {data,loadError,rawLoadSnapshot,rawLoadSnapshotKey,map:localStorage.map};');
  return factory(storage,validRecordIds,hasDuplicateRecordIds,()=>true);
}

const completeFixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
assert.equal(validate(completeFixture),true,'complete UI fixture passes the production backup validator');
const loadedComplete=loadHarness(JSON.stringify(completeFixture));
assert.equal(loadedComplete.loadError,false,'complete UI fixture loads without entering protected mode');
for(const collection of ['transactions','debts','tasks','commitments','habits','habitLogs','recurrences','goals','savings','advances','activityLog','projects','inbox'])
  assert(Array.isArray(loadedComplete.data[collection]),'fixture includes '+collection);
const rawMalformed='{ "transactions": [broken <&> ';
const failed=loadHarness(rawMalformed);
assert.equal(failed.loadError,true,'malformed JSON sets loadError');
assert.equal(failed.rawLoadSnapshot,rawMalformed,'in-memory raw snapshot is byte-for-byte the original string');
assert.equal(failed.map.get(failed.rawLoadSnapshotKey),rawMalformed,'persistent snapshot is byte-for-byte the original string');
assert.equal(failed.map.get('ameer-os-v1'),rawMalformed,'the original storage key is never overwritten on failed load');
const duplicateRaw=JSON.stringify({...base,transactions:[{id:'same',type:'income',amount:1,date:'2026-11-30',title:'one'},{id:'same',type:'expense',amount:2,date:'2026-11-30',title:'two'}]});
const duplicateLoad=loadHarness(duplicateRaw);
assert.equal(duplicateLoad.loadError,true,'duplicate record IDs reject localStorage load');
assert.equal(duplicateLoad.rawLoadSnapshot,duplicateRaw,'duplicate-ID load failure captures exact raw source');
assert.equal(duplicateLoad.map.get('ameer-os-v1'),duplicateRaw,'duplicate-ID load failure never overwrites original storage');


const exportStart=html.indexOf('function exportRawLoadSnapshot');
const exportEnd=html.indexOf('function validISODate',exportStart);
assert(exportStart>=0&&exportEnd>exportStart,'raw export function exists');
let capturedBlob=null,clicked=false,revoked='';
const fakeAnchor={click(){clicked=true}};
const exportFn=new Function('rawLoadSnapshot','todayISO','Blob','document','URL','setTimeout','notify',
  'let rawLoadSnapshotExported=false;'+html.slice(exportStart,exportEnd)+';return {exportRawLoadSnapshot,get exported(){return rawLoadSnapshotExported}};')(
    rawMalformed,()=> '2026-11-30',class BlobMock{constructor(parts,options){capturedBlob={parts,options}}},
    {createElement:()=>fakeAnchor},{createObjectURL:()=> 'blob:raw',revokeObjectURL:url=>{revoked=url}},fn=>fn(),()=>{});
exportFn.exportRawLoadSnapshot();
assert.equal(exportFn.exported,true,'raw export marks the snapshot as externally exported');
assert.equal(clicked,true,'raw export triggers a download');
assert.equal(capturedBlob.parts[0],rawMalformed,'download content exactly matches the malformed original string');
assert.equal(capturedBlob.options.type,'text/plain;charset=utf-8');
assert.equal(fakeAnchor.download,'ameer-os-raw-recovery-2026-11-30.txt');
assert.equal(revoked,'blob:raw');

const importStart=html.indexOf('function importData(e)');
const resetStart=html.indexOf('function resetData()',importStart);
const checkStart=html.indexOf('async function checkStorageProtection()',resetStart);
assert(importStart>=0&&resetStart>importStart&&checkStart>resetStart,'import and reset functions exist');
const importSource=html.slice(importStart,resetStart);
const resetSource=html.slice(resetStart,checkStart);
function runImportRecovery(){
  const original='{"transactions":[BROKEN]}';
  const map=new Map([['ameer-os-v1',original],['ameer-os-v1-load-error-raw-1',original]]);
  const storage={getItem:key=>map.has(key)?map.get(key):null,setItem:(key,value)=>map.set(key,String(value)),removeItem:key=>map.delete(key),key:i=>[...map.keys()][i]??null,get length(){return map.size}};
  const notices=[];
  let data={settings:{pushToken:'local'},transactions:[]},loadError=true,rawLoadSnapshot=original,lastSavedData=original;
  const backup={schemaVersion:1,settings:{currency:'₪'},transactions:[{id:'new',type:'income',amount:1,date:'2026-11-30',title:'restored'}],debts:[],tasks:[]};
  const factory=new Function('storage','backup','notices',
    'const KEY="ameer-os-v1",localStorage=storage;let data={settings:{pushToken:"local"},transactions:[]},loadError=true,rawLoadSnapshot='+JSON.stringify(original)+',rawLoadSnapshotKey="ameer-os-v1-load-error-raw-1",rawLoadSnapshotExported=false,lastSavedData='+JSON.stringify(original)+';'+
    'function blank(){return {settings:{pushToken:""},transactions:[],debts:[],tasks:[],advances:[],categoryBudgets:{}}}'+
    'function validateBackupData(){return true}function createPreimportSnapshot(storage,current){storage.setItem("ameer-os-v1-preimport-1",current);return true}function notify(m){notices.push(m)}function confirm(){return true}function save(){const current=localStorage.getItem(KEY);if(current!==lastSavedData)return false;localStorage.setItem(KEY,JSON.stringify(data));lastSavedData=localStorage.getItem(KEY);return true}'+
    'class FileReader{readAsText(){this.result=JSON.stringify(backup);this.onload()}}'+
    importSource+';return {run(){const input={target:{files:[{}],value:"selected"}};importData(input);return input.target.value},get data(){return data},get loadError(){return loadError},get rawLoadSnapshot(){return rawLoadSnapshot},get rawLoadSnapshotKey(){return rawLoadSnapshotKey}};');
  const h=factory(storage,backup,notices);
  h.run();
  assert.equal(h.data.transactions[0].id,'new','validated import replaces corrupt data');
  assert.equal(h.loadError,false,'successful import clears loadError only after save');
  assert.equal(map.get('ameer-os-v1-load-error-raw-1'),original,'import preserves the exact raw recovery snapshot');
  assert([...map.keys()].some(key=>key.startsWith('ameer-os-v1-preimport-')&&map.get(key)===original),'import creates a separate preimport snapshot without overwriting the raw recovery snapshot');
  return h;
}
runImportRecovery();

function runResetRecovery(hasSnapshot,exported=false){
  const notices=[];
  const factory=new Function('notices','hasSnapshot','exported',
    'let loadError=true,rawLoadSnapshot="RAW-ORIGINAL",rawLoadSnapshotKey=hasSnapshot?"raw-key":"",rawLoadSnapshotExported=exported,data={old:true},saved=false;'+
    'const localStorage={getItem:key=>key==="raw-key"&&hasSnapshot?"RAW-ORIGINAL":null};'+
    'function confirm(){return true}function blank(){return {transactions:[],debts:[],tasks:[]}}function save(){saved=true;return true}function notify(m){notices.push(m)}'+
    resetSource+';return {resetData,get state(){return {loadError,rawLoadSnapshot,data,saved,notices}}};');
  const h=factory(notices,hasSnapshot,exported);h.resetData();return h.state;
}
const resetWithSnapshot=runResetRecovery(true);
assert.equal(resetWithSnapshot.saved,true,'manual reset is allowed after a persistent raw snapshot exists');
assert.equal(resetWithSnapshot.loadError,false,'successful manual reset clears loadError');
const resetWithoutSnapshot=runResetRecovery(false);
assert.equal(resetWithoutSnapshot.saved,false,'manual reset is blocked when neither persistent nor exported raw snapshot exists');
assert.equal(resetWithoutSnapshot.loadError,true,'failed snapshot leaves loadError protection enabled');
const resetAfterExport=runResetRecovery(false,true);
assert.equal(resetAfterExport.saved,true,'manual reset requires explicit confirmation after raw export when storage snapshot could not be persisted');
assert.equal(resetAfterExport.loadError,false,'confirmed exported recovery permits manual reset');

console.log('Load recovery and reference integrity tests passed: raw preservation/export, import/reset recovery, optional refs, duplicates, and orphan handling.');
