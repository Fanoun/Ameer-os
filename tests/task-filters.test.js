const fs=require('fs');
const vm=require('vm');
const assert=require('assert');
const html=fs.readFileSync('index.html','utf8');
const start=html.indexOf('function filterTasks(');
const end=html.indexOf('function habitWeekStart(',start);
assert(start>=0&&end>start,'task filtering helpers exist');
const source=html.slice(start,end);
const elements={tasksList:{innerHTML:''},taskFilterSummary:{textContent:''},taskFilter:{value:'open'},taskSearch:{value:''}};\nconst context={taskFilter:'open',taskQuery:'',data:{tasks:[]},todayISO:()=> '2026-11-29',taskSort:(a,b)=>String(a.title).localeCompare(String(b.title)),esc:x=>String(x),dateStr:x=>x,document:{getElementById:id=>elements[id]||null}};
vm.runInNewContext(source+';this.filterTasks=filterTasks;this.taskStatusCounts=taskStatusCounts;this.setTaskFilter=setTaskFilter;this.setTaskQuery=setTaskQuery;this.getTaskFilter=()=>taskFilter;this.getTaskQuery=()=>taskQuery;',context);
const tasks=[
{id:'1',title:'طبيب',note:'موعد متابعة',category:'صحة',due:'2026-11-29',done:false},
{id:'2',title:'فاتورة',note:'كهرباء البيت',category:'مال',due:'2026-11-28',done:false},
{id:'3',title:'تسوق',note:'مشتريات',category:'عائلة',due:'2026-12-02',done:false},
{id:'4',title:'مكالمة',note:'',category:'عمل',due:'',done:false},
{id:'5',title:'مهمة قديمة',note:'',category:'عام',due:'2026-11-20',done:true}
];
const f=context.filterTasks;
assert.strictEqual(f(tasks,'all','', '2026-11-29').length,5,'all filter returns every task');
assert.strictEqual(f(tasks,'open','', '2026-11-29').length,4,'open excludes completed');
assert.strictEqual(f(tasks,'done','', '2026-11-29')[0].id,'5','done shows completed tasks');
assert.strictEqual(f(tasks,'overdue','', '2026-11-29')[0].id,'2','overdue excludes completed and future tasks');
assert.strictEqual(f(tasks,'today','', '2026-11-29')[0].id,'1','today matches exact due date');
assert.strictEqual(f(tasks,'upcoming','', '2026-11-29')[0].id,'3','upcoming returns future dated tasks');
assert.strictEqual(f(tasks,'unscheduled','', '2026-11-29')[0].id,'4','unscheduled returns tasks without dates');
assert.strictEqual(f(tasks,'all','طبيب','2026-11-29').length,1,'search matches task title');
assert.strictEqual(f(tasks,'all','كهرباء','2026-11-29')[0].id,'2','search matches notes');
assert.strictEqual(f(tasks,'all','صحة','2026-11-29')[0].id,'1','search matches category');
assert.strictEqual(f(tasks,'open','صحة','2026-11-29')[0].id,'1','search combines with status filter');
assert.strictEqual(context.taskStatusCounts(tasks,'2026-11-29').overdue,1,'status counters calculate overdue count');
assert.strictEqual(context.taskStatusCounts(tasks,'2026-11-29').open,4,'status counters calculate open count');
context.setTaskFilter('overdue');
assert.strictEqual(context.getTaskFilter(),'overdue','filter selection updates view state');
context.setTaskFilter('invalid');
assert.strictEqual(context.taskFilter,'overdue','unknown filter values are ignored');
context.setTaskQuery('مكالمة');
assert.strictEqual(context.getTaskQuery(),'مكالمة','search query is stored');
assert(html.includes('id="taskSearch"')&&html.includes('id="taskFilter"'),'search and filter controls are present');
console.log('Task search and filters tests: 17 assertions passed');
