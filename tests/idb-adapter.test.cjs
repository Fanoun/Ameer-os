'use strict';
const assert = require('node:assert/strict');
const { indexedDB } = require('fake-indexeddb');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const serviceWorker = fs.readFileSync('sw.js', 'utf8');
assert(html.includes('<script src="storage/idb-adapter.js"></script>'), 'the app loads the IndexedDB adapter before its main inline script');
assert(serviceWorker.includes("'./storage/idb-adapter.js'"), 'the adapter is included in the offline service-worker precache');
const saveStart = html.indexOf('function save(){');
const revisionWrite = html.indexOf('localStorage.setItem(IDB_REVISION_KEY', saveStart);
const stateWrite = html.indexOf('localStorage.setItem(KEY,serialized)', saveStart);
assert(saveStart >= 0 && revisionWrite > saveStart && stateWrite > revisionWrite, 'the revision marker is committed before the legacy snapshot to make interrupted writes recoverable');
assert(html.includes('queueIndexedDBSnapshot(serialized,nextRevision)'), 'successful local saves are mirrored into IndexedDB');
assert(html.includes('initializeIndexedDB()'), 'startup performs versioned migration and recovery before revealing the app');
const source = fs.readFileSync('storage/idb-adapter.js', 'utf8');
const context = { indexedDB, console, Date, Number, JSON, Promise, Error, TypeError, Object, Math };
vm.runInNewContext(source, context);
const adapter = context.AmeerOSIndexedDB;
assert(adapter, 'IndexedDB adapter is exported to the browser global');

class MemoryStorage {
  constructor(entries = {}) { this.map = new Map(Object.entries(entries)); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
}
const valid = value => !!value && Array.isArray(value.transactions) && Array.isArray(value.debts);
const stateA = JSON.stringify({ transactions: [], debts: [], marker: 'legacy-A' });
const stateB = JSON.stringify({ transactions: [{ id: 't1' }], debts: [], marker: 'newer-B' });
let dbCounter = 0;
const opts = storage => ({ indexedDB, dbName: 'ameer-idb-test-' + (++dbCounter), localStorage: storage, validate: valid });

(async () => {
  const legacyStorage = new MemoryStorage({ 'ameer-os-v1': stateA });
  const legacy = await adapter.migrate(opts(legacyStorage));
  assert.equal(legacy.source, 'legacy-migration', 'legacy localStorage data is migrated on first open');
  assert.equal(legacy.revision, 1);
  assert.equal((await adapter.read({ indexedDB, dbName: 'ameer-idb-test-1' })).raw, stateA);

  const dbName = 'ameer-idb-ordering';
  await adapter.save({ indexedDB, dbName, raw: stateB, revision: 8 });
  await adapter.save({ indexedDB, dbName, raw: stateA, revision: 7 });
  const ordered = await adapter.read({ indexedDB, dbName });
  assert.equal(ordered.raw, stateB, 'an older queued write cannot overwrite a newer revision');
  assert.equal(ordered.revision, 8);

  const recoveryStorage = new MemoryStorage();
  const recovered = await adapter.migrate({ ...opts(recoveryStorage), dbName });
  assert.equal(recovered.source, 'indexeddb-recovery', 'IndexedDB restores state when the localStorage copy is missing');
  assert.equal(recoveryStorage.getItem('ameer-os-v1'), stateB);
  assert.equal(recoveryStorage.getItem('ameer-os-v1-revision-v1'), '8');

  const corruptStorage = new MemoryStorage({ 'ameer-os-v1': '{broken json', 'ameer-os-v1-revision-v1': '2' });
  const corruptRecovered = await adapter.migrate({ ...opts(corruptStorage), dbName });
  assert.equal(corruptRecovered.source, 'indexeddb-recovery', 'valid IndexedDB data repairs a corrupt legacy copy');
  assert.equal(corruptStorage.getItem('ameer-os-v1'), stateB);

  const divergentDbName = 'ameer-idb-divergent';
  await adapter.save({ indexedDB, dbName: divergentDbName, raw: stateB, revision: 8 });
  const olderLegacyRevision = new MemoryStorage({ 'ameer-os-v1': stateA, 'ameer-os-v1-revision-v1': '1' });
  const legacyWinsDivergentRecord = await adapter.migrate({ ...opts(olderLegacyRevision), dbName: divergentDbName });
  assert.equal(legacyWinsDivergentRecord.source, 'localstorage-newer', 'valid localStorage remains authoritative when its snapshot differs from IndexedDB');
  assert.equal((await adapter.read({ indexedDB, dbName: divergentDbName })).raw, stateA, 'a divergent valid local snapshot is not overwritten by a higher IndexedDB revision');

  const unknownRevisionDbName = 'ameer-idb-unknown-revision';
  await adapter.save({ indexedDB, dbName: unknownRevisionDbName, raw: stateB, revision: 8 });
  const legacyWithoutRevision = new MemoryStorage({ 'ameer-os-v1': stateA });
  const legacyWinsUnknownRevision = await adapter.migrate({ ...opts(legacyWithoutRevision), dbName: unknownRevisionDbName });
  assert.equal(legacyWinsUnknownRevision.source, 'localstorage-newer', 'valid legacy data wins when its revision metadata is absent');
  assert.equal((await adapter.read({ indexedDB, dbName: unknownRevisionDbName })).raw, stateA, 'unknown legacy revision is not overwritten by a possibly stale IndexedDB copy');

  const newerDbName = 'ameer-idb-newer-local';
  await adapter.save({ indexedDB, dbName: newerDbName, raw: stateB, revision: 8 });
  const newerLocalStorage = new MemoryStorage({ 'ameer-os-v1': stateA, 'ameer-os-v1-revision-v1': '12' });
  const newerLocal = await adapter.migrate({ ...opts(newerLocalStorage), dbName: newerDbName });
  assert.equal(newerLocal.source, 'localstorage-newer', 'a higher local revision wins over an older IndexedDB snapshot');
  assert.equal((await adapter.read({ indexedDB, dbName: newerDbName })).raw, stateA);
  assert.equal((await adapter.read({ indexedDB, dbName: newerDbName })).revision, 13);

  const invalidDbName = 'ameer-idb-invalid-record';
  await adapter.save({ indexedDB, dbName: invalidDbName, raw: '{corrupt', revision: 999 });
  const repairStorage = new MemoryStorage({ 'ameer-os-v1': stateA });
  const repairedInvalidRecord = await adapter.migrate({ ...opts(repairStorage), dbName: invalidDbName });
  assert.equal(repairedInvalidRecord.source, 'legacy-migration', 'a valid legacy snapshot replaces a corrupt high-revision IndexedDB record');
  assert.equal((await adapter.read({ indexedDB, dbName: invalidDbName })).raw, stateA);

  const emptyCorruptDbName = 'ameer-idb-empty-corrupt-record';
  await adapter.save({ indexedDB, dbName: emptyCorruptDbName, raw: '{broken', revision: 999 });
  const emptyAfterCorruption = await adapter.migrate({ ...opts(new MemoryStorage()), dbName: emptyCorruptDbName });
  assert.equal(emptyAfterCorruption.source, 'empty', 'an invalid IndexedDB record is removed even when no localStorage copy exists');
  await adapter.save({ indexedDB, dbName: emptyCorruptDbName, raw: stateA, revision: 1 });
  assert.equal((await adapter.read({ indexedDB, dbName: emptyCorruptDbName })).raw, stateA, 'a clean first save can replace a previously corrupt IndexedDB record');

  const invalidStorage = new MemoryStorage({ 'ameer-os-v1': '{invalid', 'ameer-os-v1-revision-v1': '3' });
  const invalid = await adapter.migrate({ ...opts(invalidStorage), dbName: 'ameer-idb-empty' });
  assert.equal(invalid.source, 'empty', 'invalid copies are never promoted into persistent storage');

  const unavailable = await adapter.migrate({ indexedDB: null, localStorage: legacyStorage, validate: valid });
  assert.equal(unavailable.source, 'unavailable', 'unsupported IndexedDB degrades safely to the legacy store');

  console.log('IndexedDB adapter tests passed: migration, ordered writes, recovery, corruption repair, revision arbitration, invalid-state rejection, and fallback.');
})().catch(error => { console.error(error); process.exitCode = 1; });
