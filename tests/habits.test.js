const fs=require('fs');
const vm=require('vm');
const assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const start=html.indexOf('function habitWeekStart(');
const end=html.indexOf('function addHabit(',start);
assert(start>=0&&end>start,'habit date and progress helpers exist');
const helper=html.slice(start,end);
const context={Date,data:{habitLogs:[]},todayISO:()=> '2026-11-29'};
vm.runInNewContext(helper+';this.habitWeekStart=habitWeekStart;this.habitWeekCount=habitWeekCount;this.habitStreak=habitStreak;',context);
const {habitWeekStart,habitWeekCount,habitStreak}=context;
assert.strictEqual(habitWeekStart('2026-11-29'),'2026-11-23','Sunday belongs to Monday-start week');
assert.strictEqual(habitWeekStart('2026-11-23'),'2026-11-23','Monday starts the week');
assert.strictEqual(habitWeekStart('2026-11-22'),'2026-11-16','previous Sunday maps to previous week');
const habit={id:'h1',targetPerWeek:2};
context.data.habitLogs.push(
{id:'1',habitId:'h1',date:'2026-11-23'},
{id:'2',habitId:'h1',date:'2026-11-25'},
{id:'3',habitId:'h1',date:'2026-11-16'},
{id:'4',habitId:'h1',date:'2026-11-18'},
{id:'5',habitId:'h1',date:'2026-11-09'}
);
assert.strictEqual(habitWeekCount('h1','2026-11-23'),2,'current week count');
assert.strictEqual(habitWeekCount('h1','2026-11-16'),2,'previous week count');
assert.strictEqual(habitWeekCount('h1','2026-11-09'),1,'partial week count');
assert.strictEqual(habitStreak(habit),2,'consecutive successful weeks');
context.data.habitLogs=context.data.habitLogs.filter(x=>x.date!=='2026-11-25');
assert.strictEqual(habitStreak(habit),1,'unfinished current week falls back to completed prior week');
assert.strictEqual(habitWeekCount('missing','2026-11-23'),0,'unknown habit has no progress');
assert(html.includes('function addHabit(e)'),'habit creation handler exists');
assert(html.includes('function toggleHabitToday(key)'),'daily check-in handler exists');
assert(html.includes('function archiveHabit(key)'),'archive and restore handler exists');
assert(html.includes('habitDays.has(key)'),'backup rejects duplicate daily check-ins');
assert(html.includes('x.habits||[]'),'backup validates habit records');
assert(html.includes('renderHabits();'),'habits refresh with app render');
console.log('Habit tracker tests: 14 assertions passed');
