const fs=require('fs'),vm=require('vm'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8');

const helperStart=html.indexOf('function savingProgressLabel(');
const helperEnd=html.indexOf('function closeModal()',helperStart);
assert(helperStart>=0&&helperEnd>helperStart,'saving and modal helpers exist');
const helperContext={toNumber:Number,fmt:n=>'₪ '+Number(n).toFixed(2),document:{querySelector:()=>null}};
vm.runInNewContext(html.slice(helperStart,helperEnd)+';this.savingProgressLabel=savingProgressLabel;this.scrollModalToFirstField=scrollModalToFirstField;',helperContext);
assert.strictEqual(helperContext.savingProgressLabel(0,0),'لم يُحدد هدف ادخار','zero saved and zero target never render as 0/0');
assert.strictEqual(helperContext.savingProgressLabel(25,0),'لم يُحدد هدف ادخار','missing target is explicit');
assert.strictEqual(helperContext.savingProgressLabel(25,100),'₪ 25.00 / ₪ 100.00','positive target shows progress');

let scrolled=null;
helperContext.document.querySelector=()=>({scrollIntoView:options=>{scrolled=options}});
helperContext.scrollModalToFirstField();
assert.deepStrictEqual(JSON.parse(JSON.stringify(scrolled)),{block:'nearest',behavior:'smooth'},'opening a modal scrolls its first field into view');

const alertStart=html.indexOf('function renderAlerts(');
const alertEnd=html.indexOf('function transactionDateRange(',alertStart);
assert(alertStart>=0&&alertEnd>alertStart,'renderAlerts exists');
const host={innerHTML:''};
const alertContext={
  data:{debts:[],tasks:[],categoryBudgets:{'ميزانية صفرية':0},settings:{dailyLimit:0}},
  loadError:false,todayISO:()=> '2026-11-30',openDebt:()=>0,
  monthItems:()=>[],moneyRound:n=>Math.round(n*100)/100,toNumber:Number,
  fmt:n=>'₪ '+Number(n).toFixed(2),esc:String,
  document:{getElementById:id=>id==='alerts'?host:null}
};
vm.runInNewContext(html.slice(alertStart,alertEnd)+';this.renderAlerts=renderAlerts;',alertContext);
alertContext.renderAlerts(0,0,0);
assert.strictEqual(host.innerHTML,'','zero budget and zero spend do not produce NaN, Infinity, or a false alert');
alertContext.data.categoryBudgets={'ميزانية فعلية':100};
alertContext.monthItems=()=>[{type:'expense',category:'ميزانية فعلية',amount:100}];
alertContext.renderAlerts(0,0,0);
assert(host.innerHTML.includes('تجاوز ميزانية'),'positive limit still triggers a real over-budget alert');
console.log('Zero-state and modal-scroll tests: 7 assertions passed');
