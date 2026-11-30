'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json','utf8'));
function make(initial){
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(html,{url:'https://ameer-os.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.localStorage.setItem('ameer-os-v1',JSON.stringify(initial));w.confirm=()=>true;w.prompt=()=> '10';w.alert=()=>{};w.scrollTo=()=>{};
  w.matchMedia=()=>({matches:false,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
  w.URL.createObjectURL=()=> 'blob:https://ameer-os.test/test';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
  class FileReaderStub{readAsText(file){this.result=file.text;queueMicrotask(()=>this.onload&&this.onload())}}
  w.FileReader=FileReaderStub;
 }});
 return {w:dom.window,dom,errors};
}
function state(w){return JSON.parse(w.localStorage.getItem('ameer-os-v1'))}
function submit(w,name,fields,...args){const f=w.document.createElement('form');for(const [k,v] of Object.entries(fields)){const i=w.document.createElement('input');i.name=k;i.value=String(v);f.append(i)}w.document.body.append(f);w[name]({target:f,currentTarget:f,preventDefault(){}},...args);f.remove()}
function roundTrip(w,label){
 assert.equal(w.save(),true,label+': save() failed');
 w.eval('data=load()');
 assert.equal(w.validateBackupData(state(w)),true,label+': production validator rejected state after load()');
}
(async()=>{
 const legacy=JSON.parse(JSON.stringify(fixture));
 const advance=legacy.advances[0];advance.repaid=20;delete advance.repayments;
 legacy.transactions.push({id:'legacy-advance-income',type:'income',title:'سلفة قديمة',amount:100,date:advance.date,category:'سلفة عمل',advanceId:advance.id});
 const h=make(legacy),w=h.w;
 try{
  roundTrip(w,'legacy fixture initialization');
  submit(w,'recordPayroll',{gross:'50',date:w.todayISO(),note:'راتب بعد سلفة قديمة'});
  roundTrip(w,'legacy advance payroll');
  let current=state(w).advances.find(a=>a.id===advance.id);
  assert(current.repayments.some(p=>p.kind==='legacy'&&Number(p.amount)===20),'legacy repaid amount must be normalized into a legacy repayment');
  assert(current.repayments.some(p=>p.kind==='payroll'),'new payroll deduction must be recorded as a payroll repayment');
  w.del('advances',advance.id);
  roundTrip(w,'attempt deleting legacy advance after payroll');
  assert(state(w).advances.some(a=>a.id===advance.id),'advance referenced by its income transaction must remain');
  assert(state(w).transactions.some(t=>t.advanceId===advance.id),'linked transaction must remain');
 }finally{w.close()}
 const h2=make(fixture),w2=h2.w;
 try{
  submit(w2,'addTask',{title:'قبل الاستيراد',due:w2.todayISO(),time:'',durationMinutes:'',category:'اختبار',priority:'عادية',note:'',recurrence:''});
  roundTrip(w2,'operation before import');
  const imported=JSON.parse(JSON.stringify(fixture));imported.settings.currency='$';
  w2.importData({target:{files:[{text:JSON.stringify(imported)}],value:'selected.json'}});
  await new Promise(resolve=>setImmediate(resolve));
  roundTrip(w2,'import mid-sequence');
  assert.equal(state(w2).settings.currency,'$','the imported backup must replace the prior state');
  assert(!state(w2).tasks.some(t=>t.title==='قبل الاستيراد'),'the import must replace prior sequence data');
  assert(Object.keys(w2.localStorage).some(key=>key.startsWith('ameer-os-v1-preimport-')),'a pre-import safety snapshot must be retained');
  assert.deepEqual(h2.errors,[],'import scenario must not throw');
 }finally{w2.close()}
 console.log(JSON.stringify({status:'PASS',scenarios:['legacy repaid-without-repayments → payroll → delete attempt','real save() and load() after each step','real importData() in the middle of a sequence with pre-import snapshot'],runtimeErrors:0},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
