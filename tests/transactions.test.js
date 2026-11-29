const fs=require('fs'),vm=require('vm'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const a=html.indexOf('function transactionDateRange('),b=html.indexOf('function renderDebts(',a);
assert(a>=0&&b>a,'transaction filtering helpers exist');
const helper=html.slice(a,b);
const context={transactionFilters:{type:'all',period:'all',from:'',to:''},transactionQuery:'',data:{transactions:[]},todayISO:()=> '2026-11-29',validISODate:x=>/^\d{4}-\d{2}-\d{2}$/.test(x),document:{getElementById:id=>id==='transactions'?{innerHTML:''}:null}};
vm.runInNewContext(helper+';this.filterTransactions=filterTransactions;this.transactionDateRange=transactionDateRange;this.setTransactionFilter=setTransactionFilter;this.setTransactionQuery=setTransactionQuery;this.getFilters=()=>transactionFilters;this.getQuery=()=>transactionQuery;',context);
const rows=[
{id:'1',title:'راتب النادي',amount:3000,type:'income',date:'2026-11-01',category:'راتب'},
{id:'2',title:'مشتريات البيت',amount:250,type:'expense',date:'2026-11-10',category:'البيت'},
{id:'3',title:'طعام',amount:80,type:'expense',date:'2026-10-10',category:'طعام'},
{id:'4',title:'مواصلات',amount:50,type:'expense',date:'2026-01-03',category:'مواصلات'}
];
const filter=context.filterTransactions;
assert.strictEqual(filter(rows,{type:'all',period:'all'},'', '2026-11-29').length,4,'all transactions are returned');
assert.strictEqual(filter(rows,{type:'income',period:'all'},'', '2026-11-29').length,1,'income filter works');
assert.strictEqual(filter(rows,{type:'expense',period:'all'},'', '2026-11-29').length,3,'expense filter works');
assert.strictEqual(filter(rows,{type:'all',period:'month'},'', '2026-11-29').length,2,'current month filter works');
assert.strictEqual(filter(rows,{type:'all',period:'lastMonth'},'', '2026-11-29').length,1,'previous month filter works');
assert.strictEqual(filter(rows,{type:'all',period:'year'},'', '2026-11-29').length,4,'year filter works');
assert.strictEqual(filter(rows,{type:'all',period:'all',from:'2026-11-05',to:'2026-11-15'},'', '2026-11-29').length,1,'custom date range works');
assert.strictEqual(filter(rows,{type:'all',period:'all'},'البيت', '2026-11-29')[0].id,'2','search matches category');
assert.strictEqual(filter(rows,{type:'all',period:'all'},'3000', '2026-11-29')[0].id,'1','search matches amount');
assert.strictEqual(filter(rows,{type:'expense',period:'month'},'البيت', '2026-11-29')[0].id,'2','search and filters combine');
context.setTransactionFilter('type','expense');
assert.strictEqual(context.getFilters().type,'expense','valid type filter is saved');
context.setTransactionFilter('type','invalid');
assert.strictEqual(context.getFilters().type,'expense','invalid type filter is ignored');
context.setTransactionFilter('from','bad-date');
assert.strictEqual(context.getFilters().from||'','', 'invalid date filter is ignored');
context.setTransactionQuery('راتب');
assert.strictEqual(context.getQuery(),'راتب','search query is saved');
assert(html.includes("type==='transactionEdit'"),'transaction editor form exists');
assert(html.includes('function updateTransaction('),'transaction update handler exists');
assert(html.includes('t.paymentId||t.advanceId||t.payroll'),'linked financial records are protected');
assert(html.includes('id="transactionSearch"')&&html.includes('id="transactionFrom"'),'filter controls exist');
console.log('Transaction management tests: 17 assertions passed');
