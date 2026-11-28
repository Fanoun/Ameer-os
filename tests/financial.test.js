const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const start = html.indexOf('function sum(a)');
const end = html.indexOf('function monthItems', start);
assert(start >= 0 && end > start, 'Financial calculation functions must exist');
const coreSource = html.slice(start, end);
const { calculateDashboard } = new Function(coreSource + '; return { calculateDashboard };')();

const today = '2026-11-28';
const base = {
  settings: { openingBalance: 1000 },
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

const undated = structuredClone(withSavings);
undated.debts.push({ amount: 75, payments: [] });
result = calculateDashboard(undated, today, '2026-12-10');
assert.equal(result.undated, 1, 'Undated obligations are counted for warning');
assert.equal(result.due, 400, 'Undated obligations are not silently reserved');
assert.equal(result.debt, 475, 'All outstanding debts are included in total debt');

console.log('Financial calculation tests passed (15 assertions).');
