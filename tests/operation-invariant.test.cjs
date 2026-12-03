'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM, VirtualConsole } = require('jsdom');

const html = fs.readFileSync('index.html', 'utf8');
const fixture = JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json', 'utf8'));

function extract(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end, a);
  assert(a >= 0 && b > a, 'Unable to extract production source: ' + start);
  return html.slice(a, b);
}

// The fixture is independently authored in tests/fixtures/ui-complete.json.
// The production validator and its production helpers are used unchanged.
const validRecordIds = new Function(extract('function validRecordIds', 'function hasDuplicateRecordIds') + ';return validRecordIds;')();
const hasDuplicateRecordIds = new Function(
  'moneyRound',
  extract('function hasDuplicateRecordIds', 'function advanceRepaid') + ';return hasDuplicateRecordIds;'
)(v => Math.round((Number(v) + Number.EPSILON) * 100) / 100);
const validCategoryBudgets = new Function(
  extract('function validCategoryBudgets', 'function captureRawLoadSnapshot') + ';return validCategoryBudgets;'
)();
const validateBackupData = new Function(
  'validRecordIds', 'hasDuplicateRecordIds', 'validCategoryBudgets', 'moneyRound', 'todayISO',
  extract('function validateBackupData', 'function monthItems') + ';return validateBackupData;'
)(
  validRecordIds,
  hasDuplicateRecordIds,
  validCategoryBudgets,
  v => Math.round((Number(v) + Number.EPSILON) * 100) / 100,
  () => '2026-11-30'
);

function mulberry32(seed) {
  return function random() {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeHarness(seed) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error.stack || error.message));
  const dom = new JSDOM(html, {
    url: 'https://ameer-os.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      window.Math.random = mulberry32(seed);
      window.localStorage.setItem('ameer-os-v1', JSON.stringify(fixture));
      window.confirm = () => true;
      window.prompt = () => '1';
      window.alert = () => {};
      window.scrollTo = () => {};
      window.matchMedia = () => ({
        matches: false,
        addListener() {}, removeListener() {},
        addEventListener() {}, removeEventListener() {}
      });
      window.URL.createObjectURL = () => 'blob:https://ameer-os.test/test';
      window.URL.revokeObjectURL = () => {};
      window.HTMLAnchorElement.prototype.click = function () {};
      window.addEventListener('error', event => {
        errors.push(event.error?.stack || event.message || 'window error');
        event.preventDefault();
      });
    }
  });
  const counts={save:0,load:1}; // load() already ran once during application startup.
  const realSave=dom.window.save,realLoad=dom.window.load;
  dom.window.save=function(...args){counts.save++;return realSave.apply(this,args)};
  dom.window.load=function(...args){counts.load++;return realLoad.apply(this,args)};
  return { window: dom.window, dom, errors, counts };
}

function stateOf(window) {
  const raw = window.localStorage.getItem('ameer-os-v1');
  assert.equal(typeof raw, 'string', 'the application must keep its primary storage record');
  return JSON.parse(raw);
}

function form(window, fields) {
  const node = window.document.createElement('form');
  for (const [name, value] of Object.entries(fields)) {
    const input = window.document.createElement('input');
    input.name = name;
    input.value = String(value);
    node.appendChild(input);
  }
  window.document.body.appendChild(node);
  return node;
}

function submit(window, functionName, fields, ...args) {
  const node = form(window, fields);
  window[functionName]({
    target: node,
    currentTarget: node,
    preventDefault() {}
  }, ...args);
  node.remove();
}

function applyOperation(window, operation, index) {
  const data = stateOf(window);
  const today = window.todayISO();
  const suffix = index + '-' + Math.floor(window.Math.random() * 1e9);

  switch (operation) {
    case 'add-transaction':
      submit(window, 'addTransaction', {
        title: 'Invariant expense ' + suffix, amount: '2.25', date: today, category: 'اختبار'
      }, 'expense');
      break;
    case 'edit-transaction': {
      const row = data.transactions.find(t => !t.paymentId && !t.advanceId && !t.payroll && !t.sourceAdvanceId);
      if (row) submit(window, 'updateTransaction', {
        title: 'Edited transaction ' + suffix, amount: '3.50', date: today, category: 'اختبار'
      }, row.id);
      break;
    }
    case 'add-advance':
      submit(window, 'addAdvance', { amount: '25', date: today, note: 'Invariant advance ' + suffix });
      break;
    case 'payroll':
      submit(window, 'recordPayroll', { gross: '30', date: today, note: 'Invariant payroll ' + suffix });
      break;
    case 'add-debt':
      submit(window, 'addDebt', {
        name: 'Invariant debt ' + suffix, amount: '90', due: '',
        frequency: 'once', installmentAmount: '', kind: 'دين', priority: 'متوسطة', note: ''
      });
      break;
    case 'edit-debt': {
      const row = data.debts[0];
      if (row) submit(window, 'updateDebt', {
        name: 'Edited debt ' + suffix, amount: '1000', due: '',
        frequency: 'once', installmentAmount: '', kind: 'دين', priority: 'متوسطة', note: ''
      }, row.id);
      break;
    }
    case 'pay-debt': {
      const row = data.debts.find(d => Number(d.amount) > (d.payments || []).reduce((n, p) => n + Number(p.amount), 0));
      if (row) window.payDebt(row.id);
      break;
    }
    case 'delete-unpaid-debt': {
      const row = data.debts.find(d => !(d.payments || []).length);
      if (row) window.del('debts', row.id);
      break;
    }
    case 'add-habit':
      submit(window, 'addHabit', { name: 'Invariant habit ' + suffix, targetPerWeek: '3' });
      break;
    case 'complete-habit': {
      const row = data.habits.find(h => !h.archived);
      if (row) window.toggleHabitToday(row.id);
      break;
    }
    case 'archive-habit': {
      const row = data.habits[0];
      if (row) window.archiveHabit(row.id);
      break;
    }
    case 'add-task':
      submit(window, 'addTask', {
        title: 'Invariant task ' + suffix, due: today, time: '',
        durationMinutes: '', category: 'اختبار', priority: 'عادية', note: '', recurrence: ''
      });
      break;
    case 'complete-task': {
      const row = data.tasks[0];
      if (row) window.toggleTask(row.id);
      break;
    }
    case 'edit-task': {
      const row = data.tasks[0];
      if (row) submit(window, 'updateTask', {title:'Edited task '+suffix,due:today,time:'',durationMinutes:'',category:'اختبار',priority:'عادية',note:'',recurrence:''}, row.id);
      break;
    }
    case 'delete-task': {
      const row = data.tasks.find(t => !t.seriesId || t.seriesId === t.id);
      if (row) window.del('tasks', row.id);
      break;
    }
    case 'add-saving':
      submit(window, 'addSaving', {
        kind: 'add', amount: '5', date: today, note: 'Invariant saving ' + suffix
      });
      break;
    case 'add-goal':
      submit(window, 'addGoal', {
        name: 'Invariant goal ' + suffix, target: '200', deadline: '',
        category: 'ادخار', priority: 'متوسطة', note: ''
      });
      break;
    case 'edit-goal': {
      const row = data.goals[0];
      if (row) submit(window, 'updateGoal', {
        name: 'Edited goal ' + suffix, target: '1000', deadline: '',
        category: 'ادخار', priority: 'متوسطة'
      }, row.id);
      break;
    }
    case 'delete-empty-goal': {
      const row = data.goals.find(g => window.goalBalance(g) <= 0);
      if (row) window.deleteGoal(row.id);
      break;
    }
    case 'add-recurrence':
      submit(window, 'addRecurrence', {
        name: 'Invariant recurrence ' + suffix, amount: '4',
        type: 'expense', frequency: 'weekly', nextDate: today
      });
      break;
    case 'record-recurrence': {
      const row = data.recurrences.find(r => r.active !== false && r.nextDate <= today);
      if (row) window.recordRecurrence(row.id);
      break;
    }
    case 'delete-recurrence': {
      const row = data.recurrences[0];
      if (row) window.del('recurrences', row.id);
      break;
    }
    case 'delete-unlinked-transaction': {
      const row = data.transactions.find(t => !t.paymentId && !t.advanceId && !t.payroll && !t.sourceAdvanceId);
      if (row) window.del('transactions', row.id);
      break;
    }
    case 'add-project':
      submit(window, 'saveProjectForm', {
        name: 'Invariant project ' + suffix, description: 'Generated by invariant test',
        startDate: today, deadline: '', budget: '10', priority: 'متوسطة', status: 'نشط'
      }, undefined);
      break;
    case 'edit-project': {
      const row = data.projects[0];
      if (row) submit(window, 'saveProjectForm', {name:'Edited project '+suffix,description:'Edited by invariant',startDate:today,deadline:'',budget:'12',priority:'متوسطة',status:'نشط'}, row.id);
      break;
    }
    case 'delete-project': {
      const row = data.projects[0];
      if (row) window.del('projects', row.id);
      break;
    }
    case 'add-project-milestone': {
      const row = data.projects[0];
      if (row) submit(window, 'saveMilestone', {
        title: 'Invariant milestone ' + suffix, due: today
      }, row.id);
      break;
    }
    case 'complete-project-milestone': {
      const project = data.projects.find(p => p.milestones && p.milestones.length);
      if (project) window.toggleMilestone(project.id, project.milestones[0].id);
      break;
    }
    default:
      throw new Error('Unknown generated operation: ' + operation);
  }
}

const OPERATIONS = [
  'add-transaction', 'edit-transaction', 'delete-unlinked-transaction',
  'add-advance', 'payroll', 'add-debt', 'edit-debt', 'pay-debt', 'delete-unpaid-debt',
  'add-habit', 'complete-habit', 'archive-habit',
  'add-task', 'complete-task', 'edit-task', 'delete-task',
  'add-saving', 'add-goal', 'edit-goal', 'delete-empty-goal',
  'add-recurrence', 'record-recurrence', 'delete-recurrence',
  'add-project', 'edit-project', 'delete-project', 'add-project-milestone', 'complete-project-milestone'
];

const operationCoverage = Object.create(null);
const executionTotals={sequences:0,operations:0,saveCalls:0,loadCalls:0,bootstrapLoads:0};
const operationMeta = {
 'add-transaction':['add','transactions'],'edit-transaction':['edit','transactions'],'delete-unlinked-transaction':['delete','transactions'],
 'add-advance':['add','advances'],'payroll':['payroll','advances + transactions'],
 'add-debt':['add','debts'],'edit-debt':['edit','debts'],'pay-debt':['payment','debts'],'delete-unpaid-debt':['delete','debts'],
 'add-habit':['add','habits'],'complete-habit':['complete','habits'],'archive-habit':['edit','habits'],
 'add-task':['add','tasks'],'edit-task':['edit','tasks'],'complete-task':['complete','tasks'],'delete-task':['delete','tasks'],
 'add-saving':['add','savings'],'add-goal':['add','goals'],'edit-goal':['edit','goals'],'delete-empty-goal':['delete','goals'],
 'add-recurrence':['add','recurrences'],'record-recurrence':['payment','recurrences'],'delete-recurrence':['delete','recurrences'],
 'add-project':['add','projects'],'edit-project':['edit','projects'],'delete-project':['delete','projects'],'add-project-milestone':['add','projectMilestones'],'complete-project-milestone':['complete','projectMilestones']
};
function runSequence(seed, sequence, collectCoverage = false) {
  const harness = makeHarness(seed);
  const { window, dom, errors, counts } = harness;
  let failure = null;
  try {
    for (let i = 0; i < sequence.length; i++) {
      const operation = sequence[i];
      const before = collectCoverage ? JSON.stringify(stateOf(window)) : null;
      const saveBefore=counts.save,loadBefore=counts.load;
      applyOperation(window, operation, i);
      assert.equal(window.save(), true, 'real application save() must succeed after seed ' + seed + ' step ' + i);
      window.eval('data=load()');
      const operationSaveCalls=counts.save-saveBefore,operationLoadCalls=counts.load-loadBefore;
      assert(operationSaveCalls>=1,'real save() was not observed for seed '+seed+' step '+i);
      assert(operationLoadCalls>=1,'real load() was not observed for seed '+seed+' step '+i);
      const state = stateOf(window);
      if (collectCoverage) {
        const entry = operationCoverage[operation] || (operationCoverage[operation] = {attempted:0,effective:0});
        entry.attempted++;
        if (before !== JSON.stringify(state)) entry.effective++;
        entry.saveCalls=(entry.saveCalls||0)+operationSaveCalls;
        entry.loadCalls=(entry.loadCalls||0)+operationLoadCalls;
      }
      const today = window.todayISO();
      if (!validateBackupData(state, today)) {
        failure = {
          step: i,
          operation,
          reason: 'production validateBackupData rejected state persisted by the application',
          state
        };
        break;
      }
      if (errors.length) {
        failure = { step: i, operation, reason: 'runtime error during real operation', errors: [...errors] };
        break;
      }
      if (collectCoverage && heapTraceEvery > 0 && (i + 1) % heapTraceEvery === 0) {
        if (typeof global.gc === 'function') global.gc();
        console.error('HEAP_SAMPLE ' + JSON.stringify({seed:'0x'+seed.toString(16),step:i+1,heapUsed:process.memoryUsage().heapUsed}));
      }
    }
  } catch (error) {
    failure = { reason: 'operation threw', error: error.stack || String(error) };
  } finally {
    if(collectCoverage){executionTotals.sequences++;executionTotals.operations+=sequence.length;executionTotals.saveCalls+=counts.save;executionTotals.loadCalls+=counts.load;executionTotals.bootstrapLoads++;}
    window.close();
    dom.window.close();
  }
  return failure;
}

function shrink(seed, sequence) {
  let current = sequence.slice();
  let chunk = Math.max(1, Math.floor(current.length / 2));
  while (chunk >= 1) {
    let reduced = false;
    for (let start = 0; start < current.length; start += chunk) {
      const candidate = current.slice(0, start).concat(current.slice(start + chunk));
      if (candidate.length && runSequence(seed, candidate)) {
        current = candidate;
        reduced = true;
        break;
      }
    }
    if (!reduced) chunk = Math.floor(chunk / 2);
  }
  return current;
}

const fixedSeeds = [0xA11CE, 0xBADC0DE, 0xC0FFEE, 0x51A7E, 0x20261130, 0x83, 0x82, 0x77];
const stressCount = Math.max(0, Number(process.env.INVARIANT_SEED_COUNT || 0));
const explicitSeed = process.env.INVARIANT_SEED;
const seedStartRaw = process.env.INVARIANT_SEED_START;
const seedEndRaw = process.env.INVARIANT_SEED_END;
if ((seedStartRaw === undefined) !== (seedEndRaw === undefined)) {
  throw new Error('INVARIANT_SEED_START and INVARIANT_SEED_END must be supplied together');
}
if (explicitSeed !== undefined && seedStartRaw !== undefined) {
  throw new Error('INVARIANT_SEED cannot be combined with a seed range');
}
let seedStart = null;
let seedEnd = null;
let seeds;
if (explicitSeed !== undefined) {
  seeds = [Number(explicitSeed) >>> 0];
} else if (seedStartRaw !== undefined) {
  seedStart = Number(seedStartRaw);
  seedEnd = Number(seedEndRaw);
  if (!Number.isSafeInteger(seedStart) || !Number.isSafeInteger(seedEnd) || seedStart < 1 || seedEnd < seedStart || seedEnd > stressCount) {
    throw new Error('Invalid invariant seed range');
  }
  seeds = Array.from({length: seedEnd - seedStart + 1}, (_, offset) => {
    const originalIndex = seedStart + offset;
    return (Math.imul(originalIndex, 0x9E3779B1) ^ 0xA11CE) >>> 0;
  });
} else {
  seeds = stressCount
    ? Array.from({length: stressCount}, (_, i) => (Math.imul(i + 1, 0x9E3779B1) ^ 0xA11CE) >>> 0)
    : fixedSeeds;
}
const operationsPerSeed = Math.max(1, Number(process.env.INVARIANT_OPERATIONS_PER_SEED || 80));
const heapTraceEvery = Math.max(0, Number(process.env.INVARIANT_HEAP_TRACE_EVERY || 0));
for (let seedIndex = 0; seedIndex < seeds.length; seedIndex++) {
  const seed = seeds[seedIndex];
  const random = mulberry32(seed);
  const sequence = Array.from({ length: operationsPerSeed }, () => OPERATIONS[Math.floor(random() * OPERATIONS.length)]);
  const failure = runSequence(seed, sequence, true);
  if ((seedIndex + 1) % 10 === 0) {
    if (typeof global.gc === 'function') global.gc();
    console.error('HEAP_SAMPLE ' + JSON.stringify({ completedSeeds: seedIndex + 1, heapUsed: process.memoryUsage().heapUsed }));
  }
  if (failure) {
    const minimized = shrink(seed, sequence);
    const finalFailure = runSequence(seed, minimized);
    const failureFixture = {seed: '0x' + seed.toString(16), originalSequence: sequence, minimizedSequence: minimized, failure: finalFailure || failure};
    fs.writeFileSync('tests/fixtures/failing-seed-' + seed.toString(16) + '.json', JSON.stringify(failureFixture, null, 2));
    console.error(JSON.stringify({
      seed: '0x' + seed.toString(16),
      originalLength: sequence.length,
      minimizedLength: minimized.length,
      minimizedSequence: minimized,
      failure: finalFailure || failure
    }, null, 2));
    process.exitCode = 1;
    break;
  }
}
if (!process.exitCode) {
  const coverage = Object.entries(operationCoverage).map(([operation,counts]) => ({operation,kind:operationMeta[operation]?.[0]||'unknown',recordType:operationMeta[operation]?.[1]||'unknown',...counts}));
  console.log(JSON.stringify({status:'PASS',seeds:seeds.length,seedStart,seedEnd,operationsPerSeed,saveLoad:'instrumented real application calls',saveCalls:executionTotals.saveCalls,loadCalls:executionTotals.loadCalls,bootstrapLoads:executionTotals.bootstrapLoads,operationCount:executionTotals.operations,productionValidator:'checked after every operation',operationCoverage:coverage},null,2));
}
