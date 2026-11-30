'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM, VirtualConsole } = require('jsdom');

const html = fs.readFileSync('index.html', 'utf8');
const valid = {
  schemaVersion: 1,
  settings: { currency: '₪', openingBalance: 0 },
  transactions: [],
  debts: [],
  tasks: []
};

const errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', error => errors.push(error.stack || error.message));
const badId = {
  ...valid,
  transactions: [{ id: 'bad&id', type: 'expense', title: 'bad', amount: 1, date: '2026-11-30' }]
};
const badRaw = JSON.stringify(badId);
const dom = new JSDOM(html, {
  url: 'https://ameer-os.test/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  virtualConsole,
  beforeParse(window) {
    window.localStorage.setItem('ameer-os-v1', badRaw);
    window.confirm = () => true;
    window.prompt = () => null;
    window.alert = () => {};
    window.scrollTo = () => {};
    window.matchMedia = () => ({
      matches: false, addListener() {}, removeListener() {},
      addEventListener() {}, removeEventListener() {}
    });
    window.URL.createObjectURL = () => 'blob:https://ameer-os.test/raw';
    window.URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function () {};
  }
});
const { window } = dom;

const invalidIdDiagnostic = window.describeLoadError(badRaw);
assert.equal(invalidIdDiagnostic.path, 'transactions[0].id',
  'invalid record ID diagnostic identifies the exact record path');
assert.equal(invalidIdDiagnostic.reason, 'المعرّف أو المرجع يحتوي محارف غير مسموحة.',
  'invalid record ID diagnostic provides a stable reason');

const invalidRef = {
  ...valid,
  transactions: [{
    id: 'tx-1', type: 'expense', title: 'test', amount: 1, date: '2026-11-30',
    sourceAdvanceId: 'bad&id'
  }]
};
assert.equal(
  window.describeLoadError(JSON.stringify(invalidRef)).path,
  'transactions[0].sourceAdvanceId',
  'invalid optional foreign-key syntax identifies its exact transaction field'
);
assert.equal(
  window.describeLoadError(JSON.stringify({
    ...valid,
    transactions: [{ id: 'tx-orphan', type: 'expense', title: 'orphan', amount: 1, date: '2026-11-30', sourceAdvanceId: 'missing-advance' }]
  })).path,
  'transactions[0].sourceAdvanceId',
  'orphan advance references identify the exact transaction field'
);
assert.equal(
  window.describeLoadError(JSON.stringify({
    ...valid,
    habits: [{ id: 'habit-existing', name: 'Walk', targetPerWeek: 3, createdAt: '2026-11-01' }],
    habitLogs: [{ id: 'log-orphan', habitId: 'missing-habit', date: '2026-11-30', done: true }]
  })).path,
  'habitLogs[0].habitId',
  'orphan habit references identify the exact daily log field'
);

const duplicateNested = {
  ...valid,
  debts: [{
    id: 'debt-1', name: 'Debt', amount: 10, due: '',
    payments: [{ id: 'same-id', amount: 1, date: '2026-11-30' }]
  }],
  goals: [{
    id: 'goal-1', name: 'Goal', target: 10, deadline: '',
    priority: 'متوسطة', moves: [{ id: 'same-id', kind: 'allocate', amount: 1, date: '2026-11-30' }]
  }]
};
assert.equal(
  window.describeLoadError(JSON.stringify(duplicateNested)).path,
  'goals[0].moves[0].id',
  'duplicate nested record ID identifies the later conflicting record'
);

assert.equal(
  window.describeLoadError('{broken json').path,
  'JSON',
  'malformed raw storage is identified as a JSON parsing failure'
);

const invalidCollection = { ...valid, habits: {} };
assert.equal(
  window.describeLoadError(JSON.stringify(invalidCollection)).path,
  'habits',
  'non-array record collection is identified'
);

const invalidBudget = { ...valid, categoryBudgets: { '': 10 } };
assert.equal(
  window.describeLoadError(JSON.stringify(invalidBudget)).path,
  'categoryBudgets.',
  'invalid category budget identifies the category field'
);

const alert = window.document.getElementById('alerts');
assert(alert.textContent.includes('transactions[0].id'),
  'the protected-mode alert displays the offending record path');
const exportButton = [...alert.querySelectorAll('button')].find(button =>
  button.textContent.includes('تصدير البيانات الخام'));
assert(exportButton, 'the protected-mode alert exposes a raw .txt export action');
assert.equal(window.localStorage.getItem('ameer-os-v1'), badRaw,
  'diagnostic rendering never overwrites the original raw storage string');
assert.deepEqual(errors, [], 'diagnostic rendering has no runtime errors');

console.log('Load diagnostics passed: exact invalid paths, nested duplicate IDs, malformed JSON, collection shape, category budgets, and protected-mode raw export.');
window.close();
