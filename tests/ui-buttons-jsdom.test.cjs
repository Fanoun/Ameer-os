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
    const NativeDate=window.Date;
    window.Date=class extends NativeDate{
      constructor(...args){super(...(args.length?args:['2026-11-30T12:00:00.000Z']))}
      static now(){return NativeDate.parse('2026-11-30T12:00:00.000Z')}
    };
    window.localStorage.setItem('ameer-os-v1', JSON.stringify(fixture));
    window.confirm = () => true; // this jsdom storage is disposable test data
    window.FileReader = class FileReaderStub {
      readAsText(file) {
        this.result = typeof file?.__text === 'string' ? file.__text : '{}';
        if (typeof this.onload === 'function') this.onload();
      }
    };
    window.alert = () => {};
    window.prompt = () => '1';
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

// Eight bottom tabs navigate directly. Four financial agenda controls now use
// openTransactionRecord(id) and are covered with exact-record effect assertions
// in navigation-actions.test.cjs.
const navigationButtons = buttons.filter(button => button.classList.contains('tab'));
assert.equal(navigationButtons.length, 8, 'all eight bottom navigation tabs must be present');
for (const button of navigationButtons) {
  const source = button.getAttribute('onclick') || '';
  const expectedView = button.dataset.view || source.match(/navigate\(['"]([^'"]+)['"]\)/)?.[1];
  assert(expectedView, 'navigation action must declare its target view: ' + button.outerHTML.slice(0, 180));
  button.click();
  const activeViews = [...window.document.querySelectorAll('.view.active')];
  assert.equal(activeViews.length, 1, 'exactly one view must be active after navigation: ' + button.textContent.trim());
  assert.equal(activeViews[0].id, expectedView,
    'navigation action must activate its declared view: ' + button.textContent.trim());
}

(async () => {
  const skippedDisabled = buttons.filter(button => button.disabled);
  let clickedCount = 0;
  for (const button of buttons) {
    if (button.disabled) continue;
    try {
      button.click();
      clickedCount++;
    } catch (error) {
      runtimeErrors.push(error.stack || String(error));
    }
  }
  await new Promise(resolve => window.setTimeout(resolve, 0));
  assert.equal(clickedCount + skippedDisabled.length, buttons.length,
    'every rendered button must be clicked or explicitly reported as disabled');
  // Exercise the real FileReader import callback with a deterministic test-only file.
  const importInput = window.document.getElementById('importFile');
  Object.defineProperty(importInput, 'files', {
    configurable: true,
    value: [{ __text: JSON.stringify(fixture) }]
  });
  importInput.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(JSON.parse(window.localStorage.getItem('ameer-os-v1')).transactions.length,
    fixture.transactions.length, 'FileReader stub must import the independent fixture successfully');
  assert.deepEqual(runtimeErrors, [], 'clicking every rendered baseline button must not throw');
  console.log('jsdom complete-fixture button baseline passed: ' + clickedCount + '/' + buttons.length +
    ' buttons clicked; ' + navigationButtons.length + ' navigation actions verified; ' +
    inlineButtons.length + ' inline handlers compiled; confirm/FileReader/download stubs exercised. Disabled controls: ' +
    skippedDisabled.map(button => button.textContent.trim()).join(' | '));
  window.close();
})().catch(error => {
  window.close();
  console.error(error);
  process.exitCode = 1;
});
