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
    window.confirm = () => false; // destructive confirmations are safely cancelled in this fixture
    window.FileReader = class FileReaderStub {
      readAsText(file) {
        this.result = typeof file?.__text === 'string' ? file.__text : '{}';
        if (typeof this.onload === 'function') this.onload();
      }
    };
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

// These 12 controls are programmatic navigation handlers, not missing inline handlers.
// Click each one independently and verify that it activates the intended view.
const navigationButtons = [...window.document.querySelectorAll('button.tab')];
assert.equal(navigationButtons.length, 12, 'all 12 programmatic navigation buttons must be present');
for (const button of navigationButtons) {
  button.click();
  const activeViews = [...window.document.querySelectorAll('.view.active')];
  assert.equal(activeViews.length, 1, 'exactly one view must be active after tab click: ' + button.textContent.trim());
  assert.equal(activeViews[0].id, button.dataset.view,
    'navigation button must activate its declared view: ' + button.textContent.trim());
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
  assert.deepEqual(runtimeErrors, [], 'clicking every rendered baseline button must not throw');
  console.log('jsdom complete-fixture button baseline passed: ' + clickedCount + '/' + buttons.length +
    ' buttons clicked; ' + navigationButtons.length + ' programmatic navigation buttons verified; ' +
    inlineButtons.length + ' inline handlers compiled. Disabled controls: ' +
    skippedDisabled.map(button => button.textContent.trim()).join(' | '));
  window.close();
})().catch(error => {
  window.close();
  console.error(error);
  process.exitCode = 1;
});
