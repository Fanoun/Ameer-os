const fs=require('fs');
const vm=require('vm');
const assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const start=html.indexOf('function calendarISO(');
const end=html.indexOf('function debtScore(',start);
assert(start>=0&&end>start,'Calendar helper block exists');
const source=html.slice(start,end);
const context={
 Date,
 Number,
 Array,
 buildDebtSchedule:(debt)=>debt.schedule||[],
 buildRecurringEvents:(data,from,to)=>data.recurringEvents||[]
};
vm.runInNewContext(source+';this.calendarISO=calendarISO;this.calendarMonthStart=calendarMonthStart;this.calendarShiftMonth=calendarShiftMonth;this.calendarGridDates=calendarGridDates;this.calendarEventsForDate=calendarEventsForDate;',context);
assert.strictEqual(context.calendarMonthStart('2026-11-29'),'2026-11-01','Month view anchors to first day');
assert.strictEqual(context.calendarMonthStart('bad'),'','Invalid month date is rejected');
assert.strictEqual(context.calendarShiftMonth('2026-12-01',1),'2027-01-01','Month navigation crosses year');
assert.strictEqual(context.calendarShiftMonth('2024-03-01',-1),'2024-02-01','Month navigation handles leap year');
assert.strictEqual(context.calendarShiftMonth('bad',1),'','Invalid month navigation is rejected');
const grid=context.calendarGridDates('2026-11-01');
assert.strictEqual(grid.length,42,'Calendar always renders six stable week rows');
assert.strictEqual(new Date(grid[0]+'T00:00:00Z').getUTCDay(),1,'Calendar weeks begin Monday');
assert.ok(grid.includes('2026-11-01')&&grid.includes('2026-11-30'),'Grid contains all days in displayed month');
assert.strictEqual(context.calendarGridDates('bad').length,0,'Invalid month does not produce dates');
const sample={
 tasks:[{id:'t1',title:'موعد طبي',due:'2026-11-29',time:'10:00',done:false}],
 transactions:[{type:'income',title:'دخل',amount:100,date:'2026-11-29'},{type:'expense',title:'مشتريات',amount:20,date:'2026-11-29'}],
 debts:[{id:'d1',name:'قسط',kind:'قسط',frequency:'monthly',schedule:[{date:'2026-11-29',remaining:50}]}],
 recurringEvents:[{date:'2026-11-29',kind:'مصروف متكرر متوقع',source:'فاتورة',amount:-30}],
 settings:{payday:'2026-11-29',expectedIncome:100}
};
const events=context.calendarEventsForDate(sample,'2026-11-29');
assert.strictEqual(events.length,5,'Calendar combines tasks, debts, transactions, and recurring events without duplicating matching payday income');
assert.strictEqual(events[0].type,'debt','Debt deadlines sort before tasks and money');
assert.ok(events.some(x=>x.type==='task'&&x.ref==='t1'),'Task date appears in calendar');
assert.ok(events.some(x=>x.title==='مشتريات'&&x.amount===-20),'Expenses are represented with negative amounts');
assert.ok(events.some(x=>x.title==='فاتورة'&&x.amount===-30),'Recurring event appears on its exact date');
assert.strictEqual(context.calendarEventsForDate(sample,'invalid').length,0,'Invalid selected date returns no events');
console.log('Unified calendar tests passed (16 assertions).');
