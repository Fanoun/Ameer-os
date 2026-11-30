'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM, VirtualConsole } = require('jsdom');

const html = fs.readFileSync('index.html', 'utf8');
const fixture = JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json', 'utf8'));
const runtimeErrors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', error => runtimeErrors.push(error.message));

const dom = new JSDOM(html, {
  url: 'https://ameer-os.test/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  virtualConsole,
  beforeParse(window) {
    window.localStorage.setItem('ameer-os-v1', JSON.stringify(fixture));
    window.confirm = () => false;
    window.alert = () => {};
    window.prompt = () => null;
    window.scrollTo = () => {};
    window.matchMedia = () => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {}
    });
    window.URL.createObjectURL = () => 'blob:https://ameer-os.test/test';
    window.URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function () {}; // downloads are browser UI, not DOM behavior under test
    window.document.addEventListener('submit', event => event.preventDefault(), true);
    window.addEventListener('error', event => {
      runtimeErrors.push(event.error?.stack || event.message || 'window error');
      event.preventDefault();
    });
  }
});

const { window } = dom;
const buttons = [...window.document.querySelectorAll('button')];
assert(buttons.length >= 30, 'the complete fixture should render primary and record-level buttons');
const inlineButtons = buttons.filter(button => button.hasAttribute('onclick'));
assert(inlineButtons.length >= 10, 'the baseline must include real inline-handler buttons');
for (const button of inlineButtons) {
  assert.equal(typeof button.onclick, 'function',
    'jsdom must compile the existing inline handler: ' + button.outerHTML.slice(0, 180));
}

(async () => {
  for (const button of buttons) {
    if (button.disabled) continue;
    try {
      button.click();
    } catch (error) {
      runtimeErrors.push(error.stack || String(error));
    }
  }
  await new Promise(resolve => window.setTimeout(resolve, 0));
  assert.deepEqual(runtimeErrors, [], 'clicking every rendered baseline button must not throw');
  console.log('jsdom complete-fixture button baseline passed: ' + buttons.length +
    ' rendered buttons; ' + inlineButtons.length + ' inline handlers executed across populated record types.');
  window.close();
})().catch(error => {
  window.close();
  console.error(error);
  process.exitCode = 1;
});
