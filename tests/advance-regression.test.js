const assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const start=html.indexOf('function normalizeDigits(v)'),end=html.indexOf('function monthItems',start);
assert(start>=0&&end>start,'financial helpers exist in index.html');
const {applyPayrollDeductions,detectAdvanceDrift}=new Function(html.slice(start,end)+';return {applyPayrollDeductions,detectAdvanceDrift};')();
{
 const advances=[{id:'legacy',amount:1000,repaid:400,date:'2026-01-01'}];let n=0;
 applyPayrollDeductions(advances,[{advanceId:'legacy',amount:100}],'2026-02-01',()=> 'id-'+(++n));
 applyPayrollDeductions(advances,[{advanceId:'legacy',amount:100}],'2026-03-01',()=> 'id-'+(++n));
 assert.equal(advances[0].repaid,600);
 assert.equal(advances[0].repayments.length,3);
 assert.equal(advances[0].repayments.filter(x=>x.kind==='legacy').length,1);
 assert.equal(advances[0].repayments.reduce((s,x)=>s+x.amount,0),600);
 assert.deepEqual(advances[0].repayments.slice(1).map(x=>x.date),['2026-02-01','2026-03-01']);
}
{
 const advances=[{id:'drift',amount:1000,repaid:700,date:'2026-01-01',repayments:[{id:'p1',amount:300,date:'2026-02-01',kind:'payroll'}]},{id:'legacy-only',amount:500,repaid:200,date:'2026-01-01'}];
 const before=JSON.stringify(advances),drift=detectAdvanceDrift(advances);
 assert.equal(drift.find(x=>x.id==='drift').gap,400);
 assert.equal(JSON.stringify(advances),before,'drift detection is read-only');
}
console.log('Advance regression tests passed.');
