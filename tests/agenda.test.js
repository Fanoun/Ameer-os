const fs=require('fs');
const vm=require('vm');
const assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const start=html.indexOf('function taskMinutes(');
const end=html.indexOf('function renderReminders(',start);
assert(start>=0&&end>start,'daily agenda helpers exist');
const source=html.slice(start,end);
const context={
 Date,Number,Array,
 data:{tasks:[]},
 localDateAfterDays:days=>({0:'2026-11-29',1:'2026-11-30',7:'2026-12-06'}[days]),
 logActivity:()=>{},
 save:()=>true,
 notify:()=>{},
 dateStr:d=>d,
 taskScore:(t)=>t.due<'2026-11-29'?0:1,
 todayISO:()=> '2026-11-29',
 document:{getElementById:()=>null}
};
vm.runInNewContext(source+';this.taskMinutes=taskMinutes;this.taskClock=taskClock;this.taskAgendaForDate=taskAgendaForDate;this.taskTimeConflicts=taskTimeConflicts;this.rescheduleTask=rescheduleTask;',context);
const {taskMinutes,taskClock,taskAgendaForDate,taskTimeConflicts}=context;
assert.strictEqual(taskMinutes({durationMinutes:30}),30,'valid task duration is read');
assert.strictEqual(taskMinutes({durationMinutes:4}),0,'duration below five minutes is ignored');
assert.strictEqual(taskMinutes({durationMinutes:481}),0,'duration above eight hours is ignored');
assert.strictEqual(taskMinutes({durationMinutes:15.5}),0,'fractional duration is rejected');
assert.strictEqual(taskClock({time:'09:30'}),570,'task time converts to minutes');
assert.strictEqual(taskClock({time:'25:00'}),null,'invalid task time is ignored');
const tasks=[
{id:'late',title:'بدون وقت',due:'2026-11-29',priority:'عالية'},
{id:'b',title:'الموعد الثاني',due:'2026-11-29',time:'10:15',durationMinutes:30,priority:'عادية'},
{id:'a',title:'الموعد الأول',due:'2026-11-29',time:'09:00',durationMinutes:90,priority:'منخفضة'},
{id:'done',title:'منجزة',due:'2026-11-29',time:'09:30',durationMinutes:30,done:true}
];
const agenda=taskAgendaForDate(tasks,'2026-11-29');
assert.deepStrictEqual(agenda.map(x=>x.id),['a','b','late'],'agenda sorts by time and leaves unscheduled tasks after timed tasks');
assert.strictEqual(taskAgendaForDate(tasks,'2026-11-30').length,0,'agenda only returns selected date');
const overlaps=taskTimeConflicts(agenda);
assert.strictEqual(overlaps.length,1,'overlapping timed tasks are detected');
assert.strictEqual(overlaps[0].first.id,'a');
assert.strictEqual(overlaps[0].second.id,'b');
assert.strictEqual(taskTimeConflicts([{time:'09:00',durationMinutes:0},{time:'09:00',durationMinutes:30}]).length,0,'unknown duration does not create false overlap warnings');
context.data.tasks=[{id:'t1',title:'مهمة متأخرة',due:'2026-11-20',done:false}];
context.rescheduleTask('t1',1);
assert.strictEqual(context.data.tasks[0].due,'2026-11-30','quick reschedule moves a task to selected relative day');
assert.strictEqual(context.data.tasks[0].title,'مهمة متأخرة','reschedule preserves task details');
context.data.tasks.push({id:'t2',title:'مهمة منجزة',done:true});
context.rescheduleTask('t2',7);
assert.strictEqual(context.data.tasks[1].due,undefined,'completed tasks cannot be rescheduled');
assert(html.includes('name="durationMinutes"'),'task form exposes optional estimated duration');
assert(html.includes('durationMinutes:t.durationMinutes||undefined'),'recurring task carries forward estimated duration');
assert(html.includes('t.durationMinutes!==undefined&&(!Number.isInteger(Number(t.durationMinutes))'),'backup rejects malformed durations');
assert(html.includes('renderDayAgenda();'),'daily agenda refreshes with app render');
console.log('Daily agenda tests: 20 assertions passed');
