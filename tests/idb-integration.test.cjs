'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { IDBFactory } = require('fake-indexeddb');
const { JSDOM } = require('jsdom');

const htmlSource = fs.readFileSync('index.html', 'utf8');
const adapterSource = fs.readFileSync('storage/idb-adapter.js', 'utf8');
const fixture = JSON.parse(fs.readFileSync('tests/fixtures/ui-complete.json', 'utf8'));
const fixtureRaw = JSON.stringify(fixture);
const html = htmlSource.replace('<script src="storage/idb-adapter.js"></script>', '<script>' + adapterSource + '</script>');
assert.notEqual(html, htmlSource, 'the integration test injects the actual IndexedDB adapter before app startup');

async function waitForStartup(dom) {
  for (let i = 0; i < 300; i++) {
    if (!dom.window.document.documentElement.classList.contains('storage-hydrating')) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('app startup did not finish IndexedDB hydration');
}

function makeApp(factory, legacyRaw, legacyRevision) {
  return new JSDOM(html, {
    url: 'https://ameer-os.test/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      window.indexedDB = factory;
      window.confirm = () => true;
      window.prompt = () => '1';
      window.alert = () => {};
      window.scrollTo = () => {};
      window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      window.URL.createObjectURL = () => 'blob:https://ameer-os.test/test';
      window.URL.revokeObjectURL = () => {};
      window.HTMLAnchorElement.prototype.click = function () {};
      if (legacyRaw !== null) window.localStorage.setItem('ameer-os-v1', legacyRaw);
      if (legacyRevision !== null) window.localStorage.setItem('ameer-os-v1-revision-v1', String(legacyRevision));
    }
  });
}

(async () => {
  const legacyFactory = new IDBFactory();
  const legacyApp = makeApp(legacyFactory, fixtureRaw, null);
  await waitForStartup(legacyApp);
  const migrated = await legacyApp.window.AmeerOSIndexedDB.read();
  assert.equal(migrated.raw, fixtureRaw, 'first startup migrates the legacy localStorage snapshot to IndexedDB');
  assert.equal(migrated.revision, 1, 'first migration establishes a revision');
  assert.equal(legacyApp.window.localStorage.getItem('ameer-os-v1-revision-v1'), '1');
  assert.equal(legacyApp.window.save(), true, 'the existing synchronous save contract remains available');
  for (let i = 0; i < 100; i++) {
    const current = await legacyApp.window.AmeerOSIndexedDB.read();
    if (current && current.revision === 2) break;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal((await legacyApp.window.AmeerOSIndexedDB.read()).revision, 2, 'successful app saves are mirrored to IndexedDB');
  legacyApp.window.dispatchEvent(new legacyApp.window.Event('pagehide'));
  legacyApp.window.close();

  const recoveryFactory = new IDBFactory();
  const seedAdapterContext = { indexedDB: recoveryFactory, Date, Number, JSON, Promise, Error, TypeError, Object, Math };
  const vm = require('node:vm');
  vm.runInNewContext(adapterSource, seedAdapterContext);
  await seedAdapterContext.AmeerOSIndexedDB.save({ key: 'ameer-os-v1', raw: fixtureRaw, revision: 5 });
  const recoveredApp = makeApp(recoveryFactory, null, null);
  await waitForStartup(recoveredApp);
  assert.equal(recoveredApp.window.localStorage.getItem('ameer-os-v1'), fixtureRaw, 'app restores a missing localStorage snapshot from IndexedDB');
  assert.equal(recoveredApp.window.localStorage.getItem('ameer-os-v1-revision-v1'), '5');
  assert.equal(recoveredApp.window.eval('data.transactions.length'), fixture.transactions.length, 'recovered data is hydrated before the app is revealed');
  recoveredApp.window.dispatchEvent(new recoveredApp.window.Event('pagehide'));
  recoveredApp.window.close();

  const corruptFactory = new IDBFactory();
  const corruptSeedContext = { indexedDB: corruptFactory, Date, Number, JSON, Promise, Error, TypeError, Object, Math };
  vm.runInNewContext(adapterSource, corruptSeedContext);
  await corruptSeedContext.AmeerOSIndexedDB.save({ key: 'ameer-os-v1', raw: fixtureRaw, revision: 7 });
  const corruptApp = makeApp(corruptFactory, '{invalid-json', 2);
  await waitForStartup(corruptApp);
  assert.equal(corruptApp.window.localStorage.getItem('ameer-os-v1'), fixtureRaw, 'app repairs corrupt localStorage from the valid IndexedDB snapshot');
  assert.equal(corruptApp.window.eval('loadError'), false, 'successful recovery clears the load-error guard');
  corruptApp.window.dispatchEvent(new corruptApp.window.Event('pagehide'));
  corruptApp.window.close();

  console.log('IndexedDB app integration passed: legacy migration, mirrored writes, missing-state recovery, and corrupt-state recovery.');
})().catch(error => { console.error(error); process.exitCode = 1; });
