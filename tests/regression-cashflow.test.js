const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');

const start=html.indexOf('function normalizeDigits(v)');
const end=html.indexOf('function buildDailyPlan(d,today,horizon)',start);
assert(start>=0&&end>start,'financial and cashflow helpers exist');
const helpers=html.slice(start,end);
const advanceStart=html.indexOf('function advanceRepaid(');
const advanceEnd=html.indexOf('function validateBackupData(',advanceStart);
assert(advanceStart>=0&&advanceEnd>advanceStart,'payroll and advance helpers exist');
const advanceHelpers=html.slice(advanceStart,advanceEnd);
const api=new Function(helpers+advanceHelpers+';return {calculateDashboard,buildCashflowTimeline,buildRecurringEvents,calculatePayrollSettlement,applyPayrollDeductions,advanceRepaid};')();

const today='2026-11-29',horizon='2026-12-31';
const data={
 settings:{openingBalance:500,payday:'2026-12-20',expectedIncome:300,protectedReserve:50},
 transactions:[
  {id:'i1',type:'income',amount:200,date:'2026-12-03',title:'دخل مستقبلي'},
  {id:'e1',type:'expense',amount:100,date:'2026-12-04',title:'مصروف مستقبلي'}
 ],
 debts:[{id:'d1',name:'قسط',amount:150,due:'2026-12-05',installmentAmount:150,frequency:'monthly',payments:[]}],
 savings:[{id:'s1',kind:'add',amount:25,date:'2026-11-10'}],
 recurrences:[{id:'r1',name:'فاتورة متكررة',amount:25,type:'expense',frequency:'monthly',nextDate:'2026-12-10',active:true}]
};
const timeline=api.buildCashflowTimeline(data,today,horizon);
assert.deepEqual(timeline.map(x=>x.date),['2026-12-03','2026-12-04','2026-12-05','2026-12-10','2026-12-20'],'forecast dates are sorted and limited to the requested horizon');
assert.equal(timeline[0].balanceAfter,700,'future income increases forecast cash');
assert.equal(timeline[1].balanceAfter,600,'future expense reduces forecast cash');
assert.equal(timeline[2].balanceAfter,450,'scheduled debt installment reduces forecast cash once');
assert.equal(timeline[3].balanceAfter,425,'recurring expense is included');
assert.equal(timeline[4].balanceAfter,725,'expected payday income is included');
assert.equal(timeline.reduce((n,x)=>n+x.events.length,0),5,'each known future event appears once');

const projection=api.calculateDashboard(data,today,horizon);
assert.equal(projection.cash,500,'future events do not alter current registered cash');
assert.equal(projection.available,275,'current available balance reserves savings, debt, and protected reserve');
assert.equal(projection.projectedCash,875,'projection includes future transactions, recurring cashflow, and expected income');
assert.equal(projection.projectedAvailable,650,'projected available balance preserves savings, debt, and reserve');
const sameDayPayday={settings:{openingBalance:50,payday:'2026-12-03',expectedIncome:1900,protectedReserve:0},transactions:[],debts:[{id:'same-day',name:'التزام يوم الراتب',amount:100,due:'2026-12-03',payments:[]}],savings:[],recurrences:[]};
const sameDayDashboard=api.calculateDashboard(sameDayPayday,'2026-12-02','2026-12-03');
assert.equal(sameDayDashboard.dueBeforePayday,0,'same-day payday commitments are not reserved against pre-payday cash');
assert.equal(sameDayDashboard.dueOnPayday,100,'same-day payday commitments remain explicitly classified');
assert.equal(sameDayDashboard.due,100,'same-day payday commitments remain included in total obligations');
assert.equal(sameDayDashboard.available,50,'current available cash excludes commitments due on payday');
assert.equal(sameDayDashboard.projectedCash,1950,'expected income is included only in projected cash');
assert.equal(sameDayDashboard.projectedAvailable,1850,'same-day commitments are deducted from projected post-payday availability');
const beforePayday={...sameDayPayday,debts:[{id:'before-payday',name:'قبل الراتب',amount:100,due:'2026-12-02',payments:[]}]};
const beforePaydayDashboard=api.calculateDashboard(beforePayday,'2026-12-02','2026-12-03');
assert.equal(beforePaydayDashboard.dueBeforePayday,100,'commitments due before payday remain reserved from current cash');
assert.equal(beforePaydayDashboard.dueOnPayday,0,'earlier commitments are not classified as payday commitments');
assert.equal(beforePaydayDashboard.available,-50,'pre-payday commitments still reduce current available cash');
assert.equal(beforePaydayDashboard.projectedAvailable,1850,'pre-payday commitment is also reflected in projected balance');

assert.equal(projection.daysRemaining,33,'forecast horizon day count is inclusive');

const duplicateSalary={settings:{openingBalance:0,payday:'2026-12-20',expectedIncome:300},transactions:[],debts:[],savings:[],recurrences:[{id:'salary',name:'راتب',amount:300,type:'income',frequency:'monthly',nextDate:'2026-12-20',active:true}]};
const salaryEvents=api.buildCashflowTimeline(duplicateSalary,today,horizon).flatMap(x=>x.events).filter(x=>x.date==='2026-12-20'&&x.amount===300);
assert.equal(salaryEvents.length,1,'recurring salary and expected payday salary are not duplicated');

const shortHorizon=api.buildCashflowTimeline(data,today,'2026-12-04');
assert.deepEqual(shortHorizon.map(x=>x.date),['2026-12-03','2026-12-04'],'events after the selected horizon are excluded');

const quickStart=html.indexOf('<nav class="quick-actions"');
const quickEnd=html.indexOf('</nav>',quickStart);
assert(quickStart>=0&&quickEnd>quickStart,'persistent quick actions exist');
const quick=html.slice(quickStart,quickEnd);
assert(quick.includes('id="barQuickActions"'),'bottom quick actions are rendered into their persistent container');
const quickRegistry=html.slice(html.indexOf('const QA={'),html.indexOf('function renderQuickActions'));
for(const label of ['دخل','مصروف','سلفة','دين / دفعة','مهمة','عادة','ادخار'])assert(quickRegistry.includes(label),'quick action registry includes '+label);
assert(!quick.includes('صندوق الوارد'),'inbox launcher is not layered over quick actions');
assert(!/openInbox|ameerInboxFab|inbox-fab/i.test(html),'main page contains no floating inbox launcher');
assert(html.includes('inbox.js?v=2'),'inbox script URL is versioned to bypass stale cached code');
const sw=fs.readFileSync('sw.js','utf8');
assert(sw.includes("const CACHE='ameer-os-cache-'+BUILD"),'service worker cache namespace is tied to the current build SHA');
assert(html.includes('id="forecastPanel"'),'multi-horizon forecast panel exists');
for(const days of [7,30,90]){assert(html.includes('data-action="setForecastDays" data-args="['+days+']"'),'forecast supports '+days+' days through the registered action/argument pair');assert(!html.includes('onclick="setForecastDays('+days+')"'),'forecast button '+days+' no longer uses inline onclick');}
for(const id of ['forecastAvailable','forecastCash','forecastIncome','forecastExpense','forecastRisk','forecastAssumptions'])assert(html.includes('id="'+id+'"'),'forecast output '+id+' exists');
assert(html.includes('function renderCashflowForecast()'),'forecast renderer exists');
assert(html.includes('function render(){renderCashflowForecast();'),'forecast refreshes with the main render cycle');


const decisionStart=html.indexOf('function calculateDecisionImpact(');
const decisionEnd=html.indexOf('function decisionOptionFromForm(',decisionStart);
assert(decisionStart>=0&&decisionEnd>decisionStart,'decision impact helper exists');
const decisionApi=new Function('moneyRound',html.slice(decisionStart,decisionEnd)+';return calculateDecisionImpact;')(v=>Math.round((Number(v)+Number.EPSILON)*100)/100);
assert.deepEqual(decisionApi(1000,200,50,100,3),{netChange:350,projectedAvailable:1350},'decision comparison applies three months of income/expense delta and one-time cost');
assert.deepEqual(decisionApi(1000,0,100,0,3),{netChange:-300,projectedAvailable:700},'higher monthly expenses reduce projected availability');
assert.deepEqual(decisionApi(1000,-200,0,0,3),{netChange:-600,projectedAvailable:400},'negative income delta is handled correctly');
assert.deepEqual(decisionApi(1000,100,100,0,3),{netChange:0,projectedAvailable:1000},'equal monthly income and expense deltas cancel out');
assert(html.includes('id="decisionLab"'),'decision lab UI exists');
for(const id of ['decisionTitle','decisionAIncome','decisionAExpense','decisionAOneTime','decisionBIncome','decisionBExpense','decisionBOneTime','decisionComparisonResult','savedDecisionComparisons'])assert(html.includes('id="'+id+'"'),'decision lab field '+id+' exists');
assert(html.includes('function saveDecisionComparison()'),'saved decision comparisons can be persisted');
assert(html.includes('data.settings.decisionCases'),'decision comparisons use local settings storage');
assert(html.includes('renderDecisionLab();'),'saved decision comparisons refresh with cockpit rendering');

const progressStart=html.indexOf('function buildPersonalProgress(');
const progressEnd=html.indexOf('function renderPersonalProgress(',progressStart);
assert(progressStart>=0&&progressEnd>progressStart,'personal progress calculation exists');
const fakeMonths=[
 {key:'2026-06',label:'يونيو',income:0,expense:0,net:0,savingDeposits:0,savingWithdrawals:0,netSavings:0},
 {key:'2026-07',label:'يوليو',income:0,expense:0,net:0,savingDeposits:0,savingWithdrawals:0,netSavings:0},
 {key:'2026-08',label:'أغسطس',income:0,expense:0,net:0,savingDeposits:0,savingWithdrawals:0,netSavings:0},
 {key:'2026-09',label:'سبتمبر',income:1000,expense:800,net:200,savingDeposits:100,savingWithdrawals:0,netSavings:100},
 {key:'2026-10',label:'أكتوبر',income:1500,expense:700,net:800,savingDeposits:200,savingWithdrawals:0,netSavings:200},
 {key:'2026-11',label:'نوفمبر',income:500,expense:900,net:-400,savingDeposits:0,savingWithdrawals:0,netSavings:0}
];
const progressApi=new Function('buildMonthlyFinancialReport','fmt',html.slice(progressStart,progressEnd)+';return buildPersonalProgress;')(()=>({months:fakeMonths}),v=>'₪ '+v);
const progress=progressApi({transactions:[
 {date:'2026-09-02',type:'income',amount:1000},{date:'2026-09-03',type:'expense',amount:800},
 {date:'2026-10-02',type:'income',amount:1500},{date:'2026-10-03',type:'expense',amount:700}
 ],savings:[{date:'2026-09-04',kind:'add',amount:100},{date:'2026-10-04',kind:'add',amount:200}],
 tasks:[{completedAt:'2026-09-05T10:00:00Z'},{completedAt:'2026-10-05T10:00:00Z'},{completedAt:'2026-10-06T10:00:00Z'}],
 habitLogs:[{date:'2026-09-05'},{date:'2026-10-05'},{date:'2026-10-06'}]},'2026-11-29');
assert.equal(progress.previous.key,'2026-09','progress compares previous completed month');
assert.equal(progress.latest.key,'2026-10','progress excludes incomplete current month');
assert.equal(progress.metrics.find(x=>x.label==='الصافي المالي').direction,'تحسن','financial net improvement is identified');
assert.equal(progress.metrics.find(x=>x.label==='المصروفات').direction,'تحسن','lower expenses are identified as improvement');
assert.equal(progress.metrics.find(x=>x.label==='المهام المنجزة').newValue,2,'task completion count is based on completedAt month');
assert.equal(progress.metrics.find(x=>x.label==='إنجازات العادات').newValue,2,'habit completion count is based on logged dates');
const noData=progressApi({transactions:[],savings:[],tasks:[],habitLogs:[]},'2026-11-29');
assert(noData.metrics.every(x=>x.direction==='غير كافٍ'),'missing records are not misclassified as failure or progress');
assert(html.includes('id="personalProgress"'),'personal progress UI exists');
assert(html.includes('renderPersonalProgress();'),'progress is refreshed with cockpit');
const gpStart=html.indexOf('function buildGoalProjectProgress(');
const gpEnd=html.indexOf('function renderGoalProjectProgress(',gpStart);
assert(gpStart>=0&&gpEnd>gpStart,'goal/project progress helper exists');
const gpApi=new Function('toNumber','goalBalance',html.slice(gpStart,gpEnd)+';return buildGoalProjectProgress;')((v)=>Number(v)||0,g=>g.balance||0);
const gp=gpApi({goals:[{id:'g1',name:'Emergency fund',target:1000,balance:400},{id:'g2',name:'Car',target:500,balance:500}],projects:[{id:'p1',name:'House',status:'نشط',milestones:[{done:true},{done:false,due:'2026-11-01'}]},{id:'p2',name:'Study',status:'نشط',milestones:[]},{id:'p3',name:'Closed',status:'مكتمل',milestones:[{done:true}]}]},'2026-11-29');
assert.equal(gp.goalCount,2,'only active goals are included');
assert.equal(gp.goals[0].pct,40,'goal progress is based on allocated balance');
assert.equal(gp.completedGoals,1,'completed financial goals are counted');
assert.equal(gp.projectCount,2,'only active projects are included');
assert.equal(gp.projects[0].pct,50,'project progress is based on completed milestones');
assert.equal(gp.projects[0].overdue,1,'overdue unfinished milestones are identified');
assert.equal(gp.projects[1].total,0,'projects without milestones are not assigned false progress');
assert.equal(gp.totalMilestones,2,'closed projects are excluded from active milestone totals');
assert(html.includes('id="goalProjectProgress"'),'goal/project progress panel exists');
assert(html.includes('renderGoalProjectProgress();'),'goal/project panel refreshes with cockpit');
const weeklyStart=html.indexOf('function renderWeeklyReview(){');
const weeklyEnd=html.indexOf('function renderTodayTasks(){',weeklyStart);
assert(weeklyStart>=0&&weeklyEnd>weeklyStart,'weekly strategic review exists');
const weeklySource=html.slice(weeklyStart,weeklyEnd);
for(const token of ['الدخل المسجل','المصروف المسجل','الصافي المسجل','أهم 3 أولويات للأسبوع القادم','dailyCheckins','lateMilestones','completedAt'])assert(weeklySource.includes(token),'weekly review includes '+token);
assert(weeklySource.includes('localDateAfterDays(-7)'),'weekly review uses a seven-day window');
assert(weeklySource.includes('لا يعني غياب التسجيل أنك لم تعمل'),'missing check-ins are not treated as failure');
assert(html.includes("commitments:[]"),'new installations initialize the commitment store');
assert(html.includes("raw.commitments||[]"),'older backups load with an empty commitment store');
assert(html.includes("id=\"commitmentsPanel\""),'commitment tracker is visible in the tasks view');
assert(html.includes("renderCommitments();"),'commitments refresh on every render');
for(const token of ['function renderCommitments()','function saveCommitment(e,key)','function resolveCommitment(key,status)','promise','decision','followup','lateCommitments','التزام تجاوز موعد متابعته'])assert(html.includes(token),'commitment tracker includes '+token);
assert(html.includes("c.status!=='done'&&c.status!=='cancelled'"),'completed and cancelled commitments leave the open list');
assert(html.includes("['done','cancelled','open']"),'commitments can be completed, cancelled, and reopened');
console.log('Regression, cashflow forecast, decision lab, personal progress, goal/project progress, weekly review, and commitment tracker tests passed (77 assertions).');

const undatedDebt={settings:{openingBalance:250,payday:'',expectedIncome:0,protectedReserve:25},transactions:[],debts:[{id:'open-no-date',name:'دين مفتوح بلا موعد',amount:600,payments:[{id:'paid-1',amount:100,date:'2026-11-01'}]}],savings:[],recurrences:[]};
const undatedDashboard=api.calculateDashboard(undatedDebt,today,horizon);
const undatedTimeline=api.buildCashflowTimeline(undatedDebt,today,horizon);
assert.equal(undatedDashboard.debt,500,'undated open debt remains visible in total outstanding debt');
assert.equal(undatedDashboard.undated,1,'undated open debt is counted separately for review');
assert.equal(undatedDashboard.due,0,'undated open debt is not treated as due today or inside the forecast horizon');
assert.equal(undatedDashboard.dueBeforePayday,0,'undated open debt does not reserve current cash');
assert.equal(undatedDashboard.available,225,'only protected reserve reduces available cash when the debt has no due date');
assert.equal(undatedDashboard.projectedAvailable,225,'undated open debt does not silently reduce projected available cash');
assert.equal(undatedTimeline.length,0,'undated open debt does not create a fabricated cashflow event');


const advance={id:'work-advance',amount:500,repaid:0,date:'2026-11-01',repayments:[]};
const payroll=api.calculatePayrollSettlement(1000,[advance],'2026-11-29');
assert.equal(payroll.deduction,500,'payroll deducts the outstanding advance from gross pay exactly once');
assert.equal(payroll.net,500,'only net salary is added as new cash income');
api.applyPayrollDeductions([advance],payroll.deductions,'2026-11-29',()=> 'payroll-repayment');
assert.equal(api.advanceRepaid(advance,'2026-11-29'),500,'payroll repayment is recorded in the advance ledger');
assert.equal(advance.repaid,500,'legacy repayment total stays synchronized with the repayment ledger');
const payrollCashflow={
 settings:{openingBalance:0,payday:'',expectedIncome:0,protectedReserve:0},
 transactions:[
  {id:'advance-receipt',type:'income',amount:500,date:'2026-11-01',title:'سلفة عمل',advanceId:'work-advance'},
  {id:'advance-spend',type:'expense',amount:200,date:'2026-11-10',title:'مصروف من السلفة',sourceAdvanceId:'work-advance'},
  {id:'net-payroll',type:'income',amount:payroll.net,date:'2026-11-29',title:'راتب صافي',payroll:{gross:1000,deduction:500,net:500}}
 ],
 debts:[],savings:[],recurrences:[]
};
const payrollDashboard=api.calculateDashboard(payrollCashflow,'2026-11-29','2026-12-31');
assert.equal(payrollDashboard.cash,800,'cash balance includes the advance once, actual advance spending, and net salary only');
assert.equal(payrollDashboard.income,1000,'recorded income equals advance receipt plus net salary, not gross salary plus advance');
assert.equal(payrollDashboard.expense,200,'cash spent from the advance remains an actual expense');
assert.equal(advance.amount-api.advanceRepaid(advance,'2026-11-29'),0,'fully settled advance no longer remains due from salary');

const partialAdvance={id:'partial-advance',amount:700,repaid:100,date:'2026-11-01',repayments:[{id:'old-repayment',amount:100,date:'2026-11-15',kind:'payroll'}]};
const partialPayroll=api.calculatePayrollSettlement(250,[partialAdvance],'2026-11-29');
assert.equal(partialPayroll.deduction,250,'payroll deduction is capped at the gross salary');
assert.equal(partialPayroll.net,0,'no negative net salary is recorded');
api.applyPayrollDeductions([partialAdvance],partialPayroll.deductions,'2026-11-29',()=> 'partial-repayment');
assert.equal(api.advanceRepaid(partialAdvance,'2026-11-29'),350,'partial payroll settlement preserves prior repayments and adds only the capped deduction');
assert.equal(partialAdvance.amount-api.advanceRepaid(partialAdvance,'2026-11-29'),350,'unsettled advance balance remains accurate after a partial salary settlement');
console.log('Payroll/advance cashflow invariants passed: gross-to-net settlement, no double-counting, and partial repayment.');
