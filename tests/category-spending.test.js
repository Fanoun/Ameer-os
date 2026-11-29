const fs=require('fs'),vm=require('vm'),assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const a=html.indexOf('function buildCategorySpendingSummary('),b=html.indexOf('function renderCategoryAnalysis(',a);
assert(a>=0&&b>a,'category spending summary helper exists');
const helper=html.slice(a,b);
const context={validISODate:v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v),validPositiveAmount:v=>v!==null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>0,moneyRound:v=>Math.round((Number(v)+Number.EPSILON)*100)/100};
vm.runInNewContext(helper+';this.buildCategorySpendingSummary=buildCategorySpendingSummary;',context);
const rows=[
{type:'expense',date:'2026-11-01',category:'طعام',amount:50},
{type:'expense',date:'2026-11-20',category:'طعام',amount:25},
{type:'expense',date:'2026-11-12',category:'مواصلات',amount:30},
{type:'expense',date:'2026-10-01',category:'طعام',amount:40},
{type:'expense',date:'2026-10-29',category:'طعام',amount:10},
{type:'expense',date:'2026-10-30',category:'طعام',amount:99},
{type:'income',date:'2026-11-03',category:'راتب',amount:3000},
{type:'expense',date:'2026-11-15',category:'',amount:5},
{type:'expense',date:'2026-11-16',category:'باطل',amount:-2}
];
const report=context.buildCategorySpendingSummary(rows,'2026-11-29');
assert.strictEqual(report.totalCurrent,110,'current month expenses are summed');
assert.strictEqual(report.totalPrevious,50,'previous month comparison uses same elapsed day');
assert.strictEqual(report.rows.find(x=>x.category==='طعام').current,75,'current category subtotal is correct');
assert.strictEqual(report.rows.find(x=>x.category==='طعام').previous,50,'previous category subtotal is correct');
assert.strictEqual(report.rows.find(x=>x.category==='مواصلات').previous,0,'new category gets zero previous subtotal');
assert.strictEqual(report.rows.find(x=>x.category==='غير مصنف').current,5,'empty category receives fallback label');
assert.strictEqual(report.rows.some(x=>x.category==='راتب'),false,'income is excluded');
assert.strictEqual(report.rows.some(x=>x.category==='باطل'),false,'invalid amounts are excluded');
const leap=context.buildCategorySpendingSummary([{type:'expense',date:'2024-02-29',category:'طعام',amount:10},{type:'expense',date:'2024-01-29',category:'طعام',amount:7},{type:'expense',date:'2024-01-30',category:'طعام',amount:90}],'2024-02-29');
assert.strictEqual(leap.totalPrevious,7,'leap day comparison clamps to previous month end');
assert.strictEqual(leap.previousEnd,'2024-01-29','previous comparison end date is clamped correctly');
assert(html.includes('id="categorySpending"'),'category analysis panel exists');
assert(html.includes('renderCategoryAnalysis();renderReminders();'),'category insights refresh with app rendering');
console.log('Category spending insight tests: 11 assertions passed');
