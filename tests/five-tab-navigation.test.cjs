'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync('index.html', 'utf8');
const dom = new JSDOM(html);
const { document } = dom.window;

try {
  const primary = [...document.querySelectorAll('.tabs > [data-view]')];
  assert.deepEqual(primary.map(x => x.dataset.view), ['home', 'money', 'debts', 'tasks', 'settings'],
    'bottom navigation must contain exactly Today, Money, Obligations, Plan, More');
  assert.deepEqual(primary.map(x => x.dataset.testid), ['nav-home', 'nav-money', 'nav-debts', 'nav-tasks', 'nav-settings'],
    'primary navigation test IDs must remain stable');
  const secondary = [...document.querySelectorAll('.subnav [data-view]')];
  assert.deepEqual(secondary.map(x => x.dataset.view), ['cockpit', 'insights', 'projects'],
    'secondary screens must remain reachable from their parent areas');
  for (const view of ['home','money','debts','tasks','settings','cockpit','insights','projects']) {
    assert(document.getElementById(view), 'missing destination view: ' + view);
  }
  assert(html.includes('grid-template-columns:repeat(5,minmax(0,1fr))'),
    'mobile bottom navigation must use five equal columns');
  assert(!html.includes('grid-template-columns:repeat(8,minmax(0,1fr))'),
    'obsolete eight-column navigation grid must be removed');
  console.log(JSON.stringify({status:'PASS', primaryTabs:primary.length, secondaryScreens:secondary.length, destinations:8}, null, 2));
} finally {
  dom.window.close();
}
