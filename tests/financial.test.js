const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const start = html.indexOf('function normalizeDigits(v)');
const end = html.indexOf('function monthItems', start);
assert(start >= 0 && end > start, 'Financial calculation functions must exist');
const coreSource = html.slice(start, end);
const { calculateDashboard, taskScore, debtScore, buildCashflowTimeline, buildDailyPlan, buildDebtSchedule, scheduledDebtDue, buildRecurringEvents, calculateSavingsRecommendation, goalBalance, totalSavedBalance, goalAllocationTotal, unassignedSavings, buildGoalPlan, savingsAvailableForWithdrawal, hasDuplicateRecordIds, calculatePayrollSettlement, applyPayrollDeductions, detectAdvanceDrift, normalizeDigits, toNumber, moneyRound, sum, openDebt, validateBackupData } = new Function(coreSource + '; return { calculateDashboard, taskScore, debtScore, buildCashflowTimeline, buildDailyPlan, buildDebtSchedule, scheduledDebtDue, buildRecurringEvents, calculateSavingsRecommendation, goalBalance, totalSavedBalance, goalAllocationTotal, unassignedSavings, buildGoalPlan, savingsAvailableForWithdrawal, hasDuplicateRecordIds, calculatePayrollSettlement, applyPayrollDeductions, detectAdvanceDrift, normalizeDigits, toNumber, moneyRound, sum, openDebt, validateBackupData };')();

const today = '2026-11-28';
const base = {
  settings: { openingBalance: 1000, payday: '2026-12-10', expectedIncome: 600 },
  transactions: [
    { type: 'income', amount: 200, date: today },
    { type: 'expense', amount: 50, date: today },
    { type: 'income', amount: 999, date: '2026-12-01' },
    { type: 'expense', amount: 400, date: '2026-12-02' }
  ],
  debts: [{ amount: 500, due: '2026-12-05', payments: [] }],
  savings: []
};

let result = calculateDashboard(base, today, '2026-12-10');
assert.equal(result.cash, 1150, 'Opening balance plus received income minus expenses');
assert.equal(result.dailySpend, 50, 'Daily spend total includes only expenses dated today');
assert.equal(result.due, 500, 'Debt due before payday is reserved');
assert.equal(result.available, 650, 'Future-dated transactions do not affect current cash');
assert.equal(result.debt, 500, 'Outstanding debt total is calculated');
assert.equal(result.projectedCash, 2349, 'Projected cash includes expected income and future transactions but not as current cash');
assert.equal(result.projectedAvailable, 1849, 'Projected available cash reserves savings and debt obligations');
assert.equal(result.daysRemaining, 13, 'Payday budget includes today through payday');
assert.equal(result.safeDailySpend, 250/13, 'Safe daily budget excludes future income and reserves debt plus future planned expenses');
assert.equal(result.cash, 1150, 'Expected income never changes current cash');

const afterPayment = structuredClone(base);
afterPayment.debts[0].payments.push({ amount: 100 });
afterPayment.transactions.push({ type: 'expense', amount: 100, date: today });
result = calculateDashboard(afterPayment, today, '2026-12-10');
assert.equal(result.cash, 1050, 'Debt payment reduces cash');
assert.equal(result.due, 400, 'Debt payment reduces reserved obligation');
assert.equal(result.available, 650, 'Paying a reserved debt does not double-count it');
assert.equal(result.debt, 400, 'Remaining debt reflects payment');

const withSavings = structuredClone(afterPayment);
withSavings.savings = [
  { kind: 'add', amount: 100, date: today },
  { kind: 'withdraw', amount: 40, date: today },
  { kind: 'add', amount: 500, date: '2026-12-01' }
];
result = calculateDashboard(withSavings, today, '2026-12-10');
assert.equal(result.savings, 60, 'Savings are deposits minus withdrawals');
assert.equal(result.savingMonth, 60, 'Monthly savings progress is net of withdrawals');
assert.equal(result.available, 590, 'Net savings are reserved from available cash');

const withNoPayday = structuredClone(base); withNoPayday.settings.expectedIncome = 700; withNoPayday.settings.payday = '';
result = calculateDashboard(withNoPayday, today, '2026-12-28');
assert.equal(result.expectedIncome, 0, 'Expected income without a payday is not projected');
assert.equal(result.safeDailySpend, 250/31, 'Safe daily budget uses current available funds across the fallback 30-day horizon');

const undated = structuredClone(withSavings);
undated.debts.push({ amount: 75, payments: [] });
result = calculateDashboard(undated, today, '2026-12-10');
assert.equal(result.undated, 1, 'Undated obligations are counted for warning');
assert.equal(result.due, 400, 'Undated obligations are not silently reserved');
assert.equal(result.debt, 475, 'All outstanding debts are included in total debt');

const urgent = { due: '2026-11-27', priority: 'منخفضة', done: false };
const todayHigh = { due: today, priority: 'عالية', done: false };
const todayLow = { due: today, priority: 'منخفضة', done: false };
const soonHigh = { due: '2026-11-30', priority: 'عالية', done: false };
assert.ok(taskScore(urgent, today) < taskScore(todayHigh, today), 'Overdue tasks rank before tasks due today');
assert.ok(taskScore(todayHigh, today) < taskScore(todayLow, today), 'High-priority tasks rank before low-priority tasks at the same deadline');
assert.ok(taskScore(todayLow, today) < taskScore(soonHigh, today), 'Tasks due today rank before tasks due within three days');
assert.ok(taskScore({ priority: 'عالية', done: true }, today) > taskScore(soonHigh, today), 'Completed tasks rank after open tasks');

assert.ok(debtScore({ amount: 100, due: '2026-11-27', priority: 'منخفضة', payments: [] }, today) < debtScore({ amount: 100, due: today, priority: 'عالية', payments: [] }, today), 'Overdue debt ranks before debt due today');
assert.ok(debtScore({ amount: 100, due: today, priority: 'عالية', payments: [] }, today) < debtScore({ amount: 100, due: '2026-12-02', priority: 'عالية', payments: [] }, today), 'Debt due today ranks before upcoming debt');
assert.ok(debtScore({ amount: 100, due: '2026-12-02', priority: 'عالية', payments: [] }, today) < debtScore({ amount: 100, due: '2026-12-02', priority: 'منخفضة', payments: [] }, today), 'High-priority debt ranks first for same due date');
assert.ok(debtScore({ amount: 100, due: today, priority: 'عالية', payments: [{ amount: 100 }] }, today) > debtScore({ amount: 100, due: '2026-12-02', priority: 'منخفضة', payments: [] }, today), 'Paid debts move below open debts');



const timelineData={transactions:[{type:'income',amount:200,date:'2026-12-01',title:'عمل إضافي'},{type:'expense',amount:80,date:'2026-12-02',title:'فاتورة كهرباء'},{type:'expense',amount:25,date:'2026-12-03',title:'قسط مسجل',debtId:'d1'}],debts:[{id:'d1',name:'قسط الجهاز',amount:300,due:'2026-12-03',payments:[{amount:50}]}],settings:{openingBalance:100,payday:'2026-12-05',expectedIncome:500}};
const timeline=buildCashflowTimeline(timelineData,'2026-11-28','2026-12-10');
assert.equal(timeline.length,4,'Timeline groups events by date');
assert.equal(timeline[0].balanceAfter,300,'Registered future income increases projected balance');
assert.equal(timeline[1].balanceAfter,220,'Scheduled expense reduces projected balance');
assert.equal(timeline[2].balanceAfter,-30,'Debt due date subtracts remaining debt, not original principal');
assert.equal(timeline[2].shortfall,30,'Timeline detects a cash shortfall on debt due date');
assert.equal(timeline[3].balanceAfter,470,'Expected salary enters forecast only on payday');
assert.equal(timeline[3].events[0].kind,'راتب متوقع','Expected salary is clearly labeled as unreceived');

const sameDayData={transactions:[],debts:[{name:'استحقاق اليوم',amount:100,due:'2026-12-05',payments:[]}],settings:{openingBalance:50,payday:'2026-12-05',expectedIncome:200}};
const sameDayTimeline=buildCashflowTimeline(sameDayData,'2026-11-28','2026-12-10');
assert.equal(sameDayTimeline[0].balanceAfter,150,'Same-day payday income is reflected in closing balance');
assert.equal(sameDayTimeline[0].shortfall,50,'Timeline detects shortfall before same-day expected salary arrives');

const planData={transactions:[],debts:[{id:'late',name:'دين قديم',amount:300,due:'2026-11-20',payments:[]},{id:'soon',name:'فاتورة',amount:100,due:'2026-11-30',payments:[]},{id:'noDate',name:'دين بلا موعد',amount:50,payments:[]}],tasks:[{id:'lateTask',title:'مهمة متأخرة',due:'2026-11-25',done:false},{id:'todayTask',title:'مهمة اليوم',due:'2026-11-28',done:false}],settings:{openingBalance:100,payday:'',expectedIncome:0}};
const dailyPlan=buildDailyPlan(planData,'2026-11-28','2026-12-28');
assert.equal(dailyPlan[0].type,'debt','Daily plan puts overdue debt first');
assert.equal(dailyPlan[1].type,'task','Daily plan places overdue task after overdue debt');
assert.ok(dailyPlan.some(x=>x.type==='debts'),'Daily plan flags debts without due dates');
assert.ok(dailyPlan.some(x=>x.type==='settings'),'Daily plan requests missing payday and expected income');
assert.ok(dailyPlan.length<=6,'Daily plan stays focused on six priorities maximum');


const reserveData={settings:{openingBalance:1000,payday:'2026-12-10',expectedIncome:600,protectedReserve:300},transactions:[{type:'income',amount:200,date:'2026-11-28'},{type:'expense',amount:50,date:'2026-11-28'},{type:'income',amount:999,date:'2026-12-01'},{type:'expense',amount:400,date:'2026-12-02'}],debts:[{amount:500,due:'2026-12-05',payments:[]}],savings:[]};
const reserveResult=calculateDashboard(reserveData,'2026-11-28','2026-12-10');
assert.equal(reserveResult.reserve,300,'Protected reserve is reported separately');
assert.equal(reserveResult.available,350,'Protected reserve is excluded from spendable cash');
assert.equal(reserveResult.projectedAvailable,1549,'Projected available also preserves the protected reserve');
assert.equal(reserveResult.safeDailySpend,0,'Safe daily spend cannot consume the protected reserve');
const reserveZero={...reserveData,settings:{...reserveData.settings,protectedReserve:0}};
assert.equal(calculateDashboard(reserveZero,'2026-11-28','2026-12-10').available,650,'Old data without a reserve remains backward compatible');
console.log('Financial, cashflow, daily-plan, protected-reserve, and installment tests passed (57 assertions).');

const installmentDebt={id:'plan',name:'تقسيط جهاز',amount:1000,due:'2026-11-28',frequency:'monthly',installmentAmount:300,payments:[{amount:300,date:'2026-11-28'},{amount:150,date:'2026-12-01'}]};
const installmentRows=buildDebtSchedule(installmentDebt,'2026-11-28','2027-04-30');
assert.equal(installmentRows.length,4,'Monthly schedule creates installments until principal is covered');
assert.equal(installmentRows[0].remaining,0,'Payments are allocated to the oldest installment first');
assert.equal(installmentRows[1].remaining,150,'Partial overpayment reduces the next installment');
assert.equal(installmentRows[2].date,'2027-01-28','Monthly due dates advance without drifting');
assert.equal(scheduledDebtDue(installmentDebt,'2026-11-28','2026-12-31'),150,'Dashboard obligations include only remaining installments due by horizon');
const legacyDebt={amount:900,due:'2026-12-05',payments:[{amount:200,date:'2026-11-20'}]};
assert.equal(buildDebtSchedule(legacyDebt,'2026-11-28','2026-12-31')[0].remaining,700,'Legacy one-off debts retain their remaining-balance behavior');
const monthEnd=buildDebtSchedule({amount:300,installmentAmount:100,frequency:'monthly',due:'2027-01-31'},'2027-01-01','2027-04-01');
assert.equal(monthEnd[1].date,'2027-02-28','Monthly schedules clamp safely at month end');
assert.equal(monthEnd[2].date,'2027-03-31','Monthly schedules preserve the original month-end anchor');


const recurringData={settings:{openingBalance:1000,payday:'2026-12-10',expectedIncome:0,protectedReserve:0},transactions:[],debts:[],savings:[],recurrences:[
{id:'rent',name:'إيجار',amount:300,type:'expense',frequency:'monthly',nextDate:'2026-12-01',active:true},
{id:'salary',name:'راتب',amount:500,type:'income',frequency:'monthly',nextDate:'2026-12-05',active:true},
{id:'weekly',name:'مواصلات',amount:40,type:'expense',frequency:'weekly',nextDate:'2026-11-29',active:true}
]};
const recurringEvents=buildRecurringEvents(recurringData,'2026-11-28','2026-12-10');
assert.equal(recurringEvents.length,4,'Recurring schedules generate each occurrence inside forecast horizon');
assert.equal(recurringEvents.filter(x=>x.amount<0).reduce((v,x)=>v-x.amount,0),380,'Recurring expenses are summed in forecast');
assert.equal(recurringEvents.filter(x=>x.amount>0).reduce((v,x)=>v+x.amount,0),500,'Recurring income is forecast but not current cash');
const recurringTimeline=buildCashflowTimeline(recurringData,'2026-11-28','2026-12-10');
assert.ok(recurringTimeline.some(x=>x.date==='2026-12-01'&&x.events.some(e=>e.kind==='مصروف متكرر متوقع')),'Recurring expenses appear in cashflow timeline');
const recurringDash=calculateDashboard(recurringData,'2026-11-28','2026-12-10');
assert.equal(recurringDash.cash,1000,'Recurring income never changes current cash');
assert.equal(recurringDash.futureIncome,500,'Recurring income is included in forecast totals');
assert.equal(recurringDash.futureExpense,380,'Recurring expenses are included in forecast totals');
assert.equal(recurringDash.safeDailySpend,620/13,'Recurring expenses reduce safe daily spend');

const savingsAdvisorData={settings:{openingBalance:1000,payday:'2026-12-10',expectedIncome:0,protectedReserve:100},transactions:[
{type:'income',amount:300,date:'2026-11-01'},
{type:'expense',amount:100,date:'2026-11-10'}
],debts:[{amount:50,due:'2026-12-05',payments:[]}],savings:[],recurrences:[]};
const advice=calculateSavingsRecommendation(savingsAdvisorData,'2026-11-28','2026-12-10');
assert.equal(advice.monthIncome,300,'Savings advisor uses received income in the current month');
assert.equal(advice.monthExpense,100,'Savings advisor uses actual spending in the current month');
assert.equal(advice.surplus,150,'Savings advisor deducts upcoming debt installments from the surplus');
assert.ok(advice.amount>0&&advice.amount<=advice.surplus*.30,'Savings recommendation stays within the dynamic surplus rate');
const heavyDebt=structuredClone(savingsAdvisorData);heavyDebt.debts[0].amount=250;
const debtAdvice=calculateSavingsRecommendation(heavyDebt,'2026-11-28','2026-12-10');
assert.ok(debtAdvice.amount<advice.amount,'Higher debt obligations reduce the recommended saving amount');
const noIncome=structuredClone(savingsAdvisorData);noIncome.transactions=noIncome.transactions.filter(x=>x.type==='expense');
assert.equal(calculateSavingsRecommendation(noIncome,'2026-11-28','2026-12-10').amount,0,'No received income means no automatic saving recommendation');
const deficit=structuredClone(savingsAdvisorData);deficit.transactions.push({type:'expense',amount:250,date:'2026-11-20'});
assert.equal(calculateSavingsRecommendation(deficit,'2026-11-28','2026-12-10').amount,0,'A negative surplus never generates a saving recommendation');
console.log('Dynamic savings advisor tests passed (8 assertions).');

const goalData={savings:[{kind:'add',amount:500,date:'2026-11-01'},{kind:'withdraw',amount:50,date:'2026-11-02'}],goals:[
{id:'emergency',name:'طوارئ',target:1000,deadline:'2027-05-28',priority:'عالية',moves:[{kind:'allocate',amount:200}]},
{id:'pc',name:'كمبيوتر',target:2000,deadline:'2027-11-28',priority:'متوسطة',moves:[{kind:'allocate',amount:100}]}
]};
assert.equal(totalSavedBalance(goalData),450,'Goal balances are backed by real saved balance');
assert.equal(goalAllocationTotal(goalData),300,'Allocated goal funds are totaled once');
assert.equal(unassignedSavings(goalData),150,'Unassigned savings excludes goal allocations');
assert.equal(goalBalance(goalData.goals[0]),200,'Goal progress reflects allocations');
assert.ok(buildGoalPlan(goalData,'2026-11-28').goals[0].id==='emergency','Higher priority goals rank first');
assert.ok(buildGoalPlan(goalData,'2026-11-28').totalMonthly>0,'Deadline generates required monthly contribution');
const overspendGoal={...goalData,savings:[{kind:'add',amount:100,date:'2026-11-01'}]};
assert.equal(unassignedSavings(overspendGoal),0,'Unassigned savings never becomes negative when allocations exceed saved funds');
console.log('Goal funds tests passed (7 assertions).');

const withdrawalData={savings:[{id:'s1',kind:'add',amount:500,date:'2026-11-01'},{id:'s2',kind:'add',amount:300,date:'2026-12-01'}],goals:[{id:'g1',moves:[{id:'m1',kind:'allocate',amount:350,date:'2026-11-10'}]}]};
assert.equal(savingsAvailableForWithdrawal(withdrawalData,'2026-11-28'),150,'Withdrawals cannot consume savings already allocated to goals');
assert.equal(savingsAvailableForWithdrawal(withdrawalData,'2026-12-02'),450,'Future deposits are counted only from their effective date');
assert.equal(savingsAvailableForWithdrawal({...withdrawalData,goals:[{id:'g1',moves:[{id:'m1',kind:'allocate',amount:350,date:'2026-11-10'},{id:'m2',kind:'release',amount:100,date:'2026-11-20'}]}]},'2026-11-28'),250,'Released goal funds return to unassigned savings');
assert.equal(hasDuplicateRecordIds({transactions:[{id:'same'}],debts:[{id:'same'}]}),true,'Backup validator detects duplicate IDs across record collections');
assert.equal(hasDuplicateRecordIds({goals:[{id:'goal',moves:[{id:'child'}]}],debts:[{id:'debt',payments:[{id:'child'}]}]}),true,'Backup validator detects duplicate nested IDs');
assert.equal(hasDuplicateRecordIds({transactions:[{id:'a'}],debts:[{id:'b',payments:[{id:'c'}]}],goals:[{id:'d',moves:[{id:'e'}]}]}),false,'Unique record and nested IDs pass validation');
const salaryOverlap={settings:{openingBalance:100,payday:'2026-12-05',expectedIncome:500},transactions:[],debts:[],savings:[],recurrences:[{id:'salary',name:'راتب',amount:500,type:'income',frequency:'monthly',nextDate:'2026-12-05',active:true}]};
const salaryOverlapDash=calculateDashboard(salaryOverlap,'2026-11-28','2026-12-05');
assert.equal(salaryOverlapDash.expectedIncome,0,'Expected payday income is suppressed when the same amount is already forecast by a recurrence');
assert.equal(salaryOverlapDash.futureIncome,500,'Exact salary overlap is counted once in projected income');
const salaryTimeline=buildCashflowTimeline(salaryOverlap,'2026-11-28','2026-12-05');
assert.equal(salaryTimeline[0].events.filter(x=>x.amount===500).length,1,'Cashflow timeline shows an exactly duplicated salary only once');
console.log('Financial safety batch 1 tests passed (10 additional assertions).');

assert.equal(toNumber('١٢٣٫٤٥'),123.45,'Arabic-Indic digits and decimal separator parse');
assert.equal(toNumber('۱۲۳٫۴۵'),123.45,'Persian digits and decimal separator parse');
assert.equal(toNumber('١٬٢٣٤'),1234,'Arabic thousands separator is ignored');
assert.equal(moneyRound(0.1+0.2),0.3,'Money calculations round to cents');
assert.equal(sum([{amount:0.1},{amount:0.2}]),0.3,'Aggregate sums avoid binary floating point residue');
assert.equal(openDebt({amount:100.1,payments:[{amount:0.1},{amount:0.2}]}),99.8,'Debt remaining rounds to cents');
console.log('Financial safety batch 2 tests passed (6 additional assertions).');

const payrollPlan=calculatePayrollSettlement(500,[{id:'a1',amount:200,repaid:0,date:'2026-11-01'},{id:'a2',amount:150,repaid:0,date:'2026-11-20'}],'2026-11-15');
assert.equal(payrollPlan.deduction,200,'Payroll deducts only advances received before payday');
assert.equal(payrollPlan.net,300,'Net salary equals gross less eligible advances');
assert.equal(payrollPlan.deductions.length,1,'Future advances are not repaid by an earlier salary');
const partialPayroll=calculatePayrollSettlement(100,[{id:'a1',amount:250,repaid:0,date:'2026-11-01'}],'2026-11-15');
assert.equal(partialPayroll.deduction,100,'A smaller salary partially repays the advance');
assert.equal(partialPayroll.net,0,'No cash salary is recorded when the entire gross is deducted');
assert.equal(partialPayroll.deductions[0].amount,100,'Partial repayment amount is capped at gross salary');
const multiPayroll=calculatePayrollSettlement(300,[{id:'a1',amount:100,repaid:0,date:'2026-11-01'},{id:'a2',amount:250,repaid:50,date:'2026-11-02'}],'2026-11-15');
assert.equal(multiPayroll.deduction,300,'Multiple outstanding advances are deducted up to gross salary');
assert.equal(multiPayroll.deductions[1].amount,200,'Remaining salary deduction applies to the next advance');
console.log('Payroll advance settlement tests passed (8 assertions).');

const futurePayroll=calculatePayrollSettlement(300,[{id:'a1',amount:200,repaid:0,date:'2026-11-01',repayments:[{id:'r1',amount:200,date:'2026-12-01'}]}],'2026-11-15');
assert.equal(futurePayroll.deduction,200,'A repayment dated after payday does not reduce the earlier payroll calculation');
const onPaydayPayroll=calculatePayrollSettlement(300,[{id:'a1',amount:200,repaid:200,date:'2026-11-01',repayments:[{id:'r1',amount:200,date:'2026-12-01'}]}],'2026-12-01');
assert.equal(onPaydayPayroll.deduction,0,'A repayment already dated on payday prevents a duplicate deduction');
console.log('Future-dated payroll tests passed (2 assertions).');

const validBackup={schemaVersion:1,settings:{currency:'₪',openingBalance:0},transactions:[],debts:[],tasks:[],savings:[],recurrences:[],goals:[],advances:[],activityLog:[],reminders:[]};
assert.equal(validateBackupData(validBackup,'2026-11-29'),true,'A complete empty backup is accepted');
assert.equal(validateBackupData({...validBackup,schemaVersion:2},'2026-11-29'),false,'Unknown backup schema versions are rejected');
assert.equal(validateBackupData({...validBackup,transactions:[{id:'x',type:'expense',amount:-1,date:'2026-11-29',title:'bad'}]},'2026-11-29'),false,'Negative transaction amounts are rejected');
assert.equal(validateBackupData({...validBackup,transactions:[{id:'x',type:'income',amount:10,date:'2026-02-30',title:'bad'}]},'2026-11-29'),false,'Impossible transaction dates are rejected');
assert.equal(validateBackupData({...validBackup,debts:[{id:'d',name:'دين',amount:100,due:'2026-11-30',installmentAmount:150,frequency:'monthly',payments:[]}]},'2026-11-29'),false,'Installments larger than principal are rejected');
assert.equal(validateBackupData({...validBackup,debts:[{id:'d',name:'دين',amount:100,due:'2026-11-30',payments:[{amount:101,date:'2026-11-30'}]}]},'2026-11-29'),false,'Debt payments exceeding principal are rejected');
assert.equal(validateBackupData({...validBackup,advances:[{id:'a',amount:100,repaid:101,date:'2026-11-01'}]},'2026-11-29'),false,'Advance repayments exceeding advance amount are rejected');
assert.equal(validateBackupData({...validBackup,settings:{currency:'₪',protectedReserve:-1}},'2026-11-29'),false,'Negative protected reserves are rejected');
assert.equal(validateBackupData({...validBackup,settings:{currency:'₪',expectedIncome:200,payday:'2026-11-20'}},'2026-11-29'),false,'Past payday for expected income is rejected');
assert.equal(validateBackupData({...validBackup,transactions:[{id:'same',type:'income',amount:10,date:'2026-11-29',title:'one'}],debts:[{id:'same',name:'two',amount:10,payments:[]}]},'2026-11-29'),false,'Duplicate IDs across backup collections are rejected');
assert.equal(validateBackupData({...validBackup,reminders:{}},'2026-11-29'),false,'Malformed reminder collection is rejected');
console.log('Backup validation tests passed (11 assertions).');


const pruneStart = html.indexOf('function prunePreimportSnapshots');
const pruneEnd = html.indexOf('function importData', pruneStart);
assert(pruneStart >= 0 && pruneEnd > pruneStart, 'Snapshot pruning helper must exist');
const prunePreimportSnapshots = new Function("const KEY='ameer-os-v1';" + html.slice(pruneStart, pruneEnd) + '; return prunePreimportSnapshots;')();

// Payroll persistence must migrate legacy repayments before adding the new payroll part.
{
 const advances=[{id:'a1',amount:1000,repaid:400,date:'2026-01-01'}];let seq=0;
 applyPayrollDeductions(advances,[{advanceId:'a1',amount:300}],'2026-02-01',()=> 'generated-'+(++seq));
 assert.equal(advances[0].repaid,700);
 assert.equal(advances[0].repayments.reduce((n,p)=>n+p.amount,0),700);
 assert.equal(advances[0].repayments[0].amount,400);
 assert.equal(advances[0].repayments[0].kind,'legacy');
 assert.equal(advances[0].repayments[1].amount,300);
}
{
 const advances=[{id:'a2',amount:1000,repaid:700,date:'2026-01-01',repayments:[{id:'p1',amount:300,date:'2026-02-01',kind:'payroll'}]}];
 assert.equal(detectAdvanceDrift(advances)[0].gap,400);
 assert.equal(advances[0].repayments.length,1,'drift detection is read-only');
 assert.equal(detectAdvanceDrift([{id:'ok',amount:1000,repaid:300,repayments:[{id:'p',amount:300,date:today}]}]).length,0);
}
{
 const map=new Map([['ameer-os-v1','protected'],['other-key','untouched'],['ameer-os-v1-preimport-1','old'],['ameer-os-v1-preimport-2','middle'],['ameer-os-v1-preimport-3','new']]);
 const storage={get length(){return map.size},key(i){return [...map.keys()][i]??null},removeItem(k){map.delete(k)}};
 prunePreimportSnapshots(storage,2);
 assert.equal(map.get('ameer-os-v1'),'protected');assert.equal(map.get('other-key'),'untouched');
 assert.equal(map.has('ameer-os-v1-preimport-1'),false);assert.equal(map.has('ameer-os-v1-preimport-2'),true);assert.equal(map.has('ameer-os-v1-preimport-3'),true);
}
