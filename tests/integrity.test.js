const assert=require('node:assert/strict'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
const html=fs.readFileSync('index.html','utf8'),today='2026-11-29';
const vs=html.indexOf('function validateBackupData'),ve=html.indexOf('function monthItems',vs);
assert(vs>=0&&ve>vs,'backup validator exists');
const ids=html.indexOf('function validRecordIds'),ide=html.indexOf('function hasDuplicateRecordIds',ids);assert(ids>=0&&ide>ids,'record ID validator exists');
const validate=new Function("const validCategoryBudgets=()=>true,hasDuplicateRecordIds=()=>false,moneyRound=v=>Math.round((v+Number.EPSILON)*100)/100,todayISO=()=> '"+today+"';"+html.slice(ids,ide)+html.slice(vs,ve)+';return validateBackupData;')();
const base={schemaVersion:1,settings:{currency:'₪',openingBalance:0},transactions:[],debts:[],tasks:[],advances:[]};
const adv=(p={})=>({id:'a1',amount:0.3,repaid:0.3,date:'2026-11-01',...p});
assert.equal(validate({...base,advances:[adv({repayments:[{amount:0.1,date:'2026-11-02'},{amount:0.2,date:'2026-11-03'}]})]},today),true,'0.1+0.2 equals principal');
assert.equal(validate({...base,advances:[adv({repayments:[{amount:0.1,date:'2026-11-02'}]})]},today),true,'repaid above ledger total is accepted for drift recovery');
assert.equal(validate({...base,advances:[adv({repayments:[{amount:0.1,date:'2026-11-02'}]})]},today),true,'missing repayment id and kind are accepted');
for(const amount of [0,-1,NaN,Infinity])assert.equal(validate({...base,advances:[adv({repayments:[{amount,date:'2026-11-02'}]})]},today),false,'invalid repayment amount rejected');
assert.equal(validate({...base,advances:[adv({repayments:[{amount:0.1,date:'2026-02-30'}]})]},today),false,'invalid repayment date rejected');
assert.equal(validate({...base,advances:[adv({repayments:[{amount:0.31,date:'2026-11-02'}]})]},today),false,'repayments exceeding principal rejected');

const ps=html.indexOf('function prunePreimportSnapshots'),is=html.indexOf('function importData',ps),rs=html.indexOf('function resetData',is);
assert(ps>=0&&is>ps&&rs>is,'snapshot and import functions exist');
const snapSource=html.slice(ps,is),importSource=html.slice(is,rs);
function storageWithQuota(failures=0){
 const map=new Map([['ameer-os-v1','CURRENT'],['ameer-os-v1-preimport-1','oldest'],['ameer-os-v1-preimport-2','newer']]);
 return {map,get length(){return map.size},key(i){return [...map.keys()][i]??null},getItem(k){return map.get(k)??null},removeItem(k){map.delete(k)},setItem(k,v){if(failures>0){failures--;throw Error('QuotaExceededError')}map.set(k,String(v))}};
}
function runImport(localToken='',backupToken,failures=0){
 const initial={settings:{pushToken:localToken},transactions:[{id:'old'}],debts:[],tasks:[],advances:[]};
 const backup={...base,settings:{currency:'₪',...(backupToken===undefined?{}:{pushToken:backupToken})},transactions:[{id:'new',type:'income',amount:1,date:today,title:'fixture'}]};
 const storage=storageWithQuota(failures),notices=[];
 const h=new Function('initial','storage','backup','notices',`
  let data=initial,loadError=false;const KEY='ameer-os-v1',localStorage=storage;
  function blank(){return {settings:{pushToken:''},transactions:[],debts:[],tasks:[],advances:[]}}
  function validateBackupData(){return true} function save(){return true}
  function notify(m){notices.push(m)} function confirm(){return true}
  class FileReader{readAsText(){this.result=JSON.stringify(backup);this.onload()}}
  ${snapSource}${importSource}
  return {run(){const target={files:[{}],value:'selected'};importData({target});return target.value},get data(){return data}};
 `)(initial,storage,backup,notices);
 h.run();return {data:h.data,storage,notices,initial};
}
{
 const r=runImport('T');assert.equal(r.data.transactions[0].id,'new');assert.equal(r.data.settings.pushToken,'T');assert.equal(r.storage.getItem('ameer-os-v1'),'CURRENT');
}
assert.equal(runImport('T','FROM-BACKUP').data.settings.pushToken,'T','local token takes precedence over backup token');
assert.equal(runImport('','FROM-BACKUP').data.settings.pushToken,'','backup token is not imported when local token is absent');
{
 const r=runImport('T',undefined,1);assert.equal(r.data.transactions[0].id,'new','retry succeeds after one quota failure');assert.equal(r.storage.getItem('ameer-os-v1'),'CURRENT');assert(!r.storage.map.has('ameer-os-v1-preimport-1'));assert(r.storage.map.has('ameer-os-v1-preimport-2'));assert(r.notices.some(x=>x.includes('تم استرجاع النسخة')));
}
{
 const r=runImport('T',undefined,2);assert.equal(r.data.transactions[0].id,'old','second snapshot failure aborts import');assert.equal(r.storage.getItem('ameer-os-v1'),'CURRENT');assert(r.notices.some(x=>x.includes('لم نغيّر بياناتك')));
}
console.log('Backup validator, import, push token, and quota retry tests passed.');

const qs=html.indexOf('const QA={'),qe=html.indexOf('function recordPayroll',qs);
assert(qs>=0&&qe>qs,'QA registry and renderer exist');
const containers={homeQuickActions:{innerHTML:''},barQuickActions:{innerHTML:''}};
const es=html.indexOf('function esc('),ee=html.indexOf('function dateStr',es);
assert(es>=0&&ee>es,'HTML attribute escaper exists');
const harness=new Function('document',html.slice(es,ee)+html.slice(qs,qe)+';return {renderQuickActions,QA,HOME};')({getElementById:id=>containers[id]||null});
harness.renderQuickActions();
const parser=String.raw`import sys,json
from html.parser import HTMLParser
class P(HTMLParser):
 def __init__(self):
  super().__init__(); self.buttons=[]; self.current=None
 def handle_starttag(self,tag,attrs):
  if tag=="button": self.current={"attrs":dict(attrs),"label":""}
 def handle_data(self,data):
  if self.current is not None: self.current["label"]+=data
 def handle_endtag(self,tag):
  if tag=="button" and self.current is not None:
   self.buttons.append(self.current); self.current=None
items=json.load(sys.stdin); out=[]
for html in items:
 p=P(); p.feed(html); out.append(p.buttons)
print(json.dumps(out,ensure_ascii=False))
`;
const parsed=JSON.parse(execFileSync('python3',['-c',parser],{input:JSON.stringify([containers.homeQuickActions.innerHTML,containers.barQuickActions.innerHTML]),encoding:'utf8'}));
const parse=items=>items.map(b=>{assert.deepEqual(Object.keys(b.attrs).sort(),['class','onclick','type'],'HTML parser sees exactly the intended button attributes');assert.equal(b.attrs.type,'button');assert.match(b.attrs.onclick,/^openForm\(.+\)$/,'onclick survives HTML parsing intact');return {args:b.attrs.onclick.slice(9,-1),label:b.label}});
const home=parse(parsed[0]),bar=parse(parsed[1]);
assert.deepEqual(home.map(x=>x.label),['－ مصروف','＋ دخل','＋ سلفة','＋ دين / دفعة','＋ مهمة','＋ عادة','＋ ادخار']);
assert.deepEqual(bar.map(x=>x.label),['＋ دخل','－ مصروف','＋ سلفة','＋ دين / دفعة','＋ مهمة','＋ ادخار']);
const actions={'－ مصروف':['transaction','expense'],'＋ دخل':['transaction','income'],'＋ سلفة':['advance'],'＋ دين / دفعة':['debt'],'＋ مهمة':['task'],'＋ عادة':['habit'],'＋ ادخار':['saving']};
for(const b of [...home,...bar])assert.deepEqual(JSON.parse('['+b.args+']'),actions[b.label],'rendered onclick arguments match registry action '+b.label);

// Exercise HTML attribute escaping with quotes and markup characters, then execute the parsed handler.
harness.QA.__quoteTest=['Quote test','transaction',`a'b"c&<>`];
harness.HOME.push('__quoteTest');
harness.renderQuickActions();
const quoteParsed=JSON.parse(execFileSync('python3',['-c',parser],{input:JSON.stringify([containers.homeQuickActions.innerHTML]),encoding:'utf8'}))[0];
const quoteButton=quoteParsed[quoteParsed.length-1];
assert.deepEqual(Object.keys(quoteButton.attrs).sort(),['class','onclick','type']);
let invokedArgs=null;
new Function('openForm',quoteButton.attrs.onclick)((...args)=>{invokedArgs=args});
assert.deepEqual(invokedArgs,['transaction',`a'b"c&<>`],'parsed onclick executes with original arguments after HTML entity decoding');
console.log('Quick action renderer tests passed, including hostile-quote parsing and handler execution.');
