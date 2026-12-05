(function (root) {
  "use strict";

  const DEFAULT_DB_NAME = "ameer-os-local";
  const DEFAULT_STORE = "snapshots";
  const DEFAULT_DB_VERSION = 1;

  function openDatabase(options = {}) {
    const indexedDBImpl = Object.prototype.hasOwnProperty.call(options, 'indexedDB') ? options.indexedDB : root.indexedDB;
    if (!indexedDBImpl) return Promise.reject(new Error("IndexedDB is unavailable"));
    const name = options.dbName || DEFAULT_DB_NAME;
    const version = options.dbVersion || DEFAULT_DB_VERSION;
    return new Promise((resolve, reject) => {
      let request;
      try {
        request = indexedDBImpl.open(name, version);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DEFAULT_STORE)) {
          db.createObjectStore(DEFAULT_STORE, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
      request.onblocked = () => reject(new Error("IndexedDB upgrade is blocked by another open tab"));
    });
  }

  function readRecord(db, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DEFAULT_STORE, "readonly");
      const request = tx.objectStore(DEFAULT_STORE).get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("IndexedDB read failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB read transaction aborted"));
    });
  }

  function deleteRecord(db, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DEFAULT_STORE, "readwrite");
      tx.objectStore(DEFAULT_STORE).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error("IndexedDB delete failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB delete transaction aborted"));
    });
  }

  function writeIfNewer(db, record) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DEFAULT_STORE, "readwrite");
      const store = tx.objectStore(DEFAULT_STORE);
      const request = store.get(record.key);
      request.onsuccess = () => {
        const current = request.result;
        const currentRevision = Number(current && current.revision);
        if (!current || !Number.isSafeInteger(currentRevision) || currentRevision < Number(record.revision)) {
          store.put(record);
        } else if (currentRevision === Number(record.revision) && current.raw !== record.raw) {
          tx.abort();
        }
      };
      request.onerror = () => {
        try { tx.abort(); } catch (_) {}
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error("IndexedDB write failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB write rejected by revision guard"));
    });
  }

  function parseValid(raw, validate) {
    if (typeof raw !== "string") return null;
    try {
      const value = JSON.parse(raw);
      return typeof validate !== "function" || validate(value) ? value : null;
    } catch (_) {
      return null;
    }
  }

  function safeGet(storage, key) {
    try { return storage ? storage.getItem(key) : null; } catch (_) { return null; }
  }

  function safeSet(storage, key, value) {
    try {
      if (!storage) return false;
      storage.setItem(key, value);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function migrate(options = {}) {
    const key = options.key || "ameer-os-v1";
    const revisionKey = options.revisionKey || key + "-revision-v1";
    const storage = options.localStorage || root.localStorage;
    const validate = options.validate;
    let db;
    try {
      db = await openDatabase(options);
      const record = await readRecord(db, key);
      const localRaw = safeGet(storage, key);
      const localRevision = Math.max(0, Number(safeGet(storage, revisionKey)) || 0);
      const localValue = parseValid(localRaw, validate);
      const recordValid = record && typeof record.raw === "string" &&
        Number.isSafeInteger(Number(record.revision)) && Number(record.revision) >= 1 &&
        parseValid(record.raw, validate) !== null;
      if (record && !recordValid) await deleteRecord(db, key);

      if (recordValid && (!localValue || (localRevision > 0 && Number(record.revision) > localRevision))) {
        safeSet(storage, key, record.raw);
        safeSet(storage, revisionKey, String(Number(record.revision)));
        return { source: localValue ? "indexeddb-newer" : "indexeddb-recovery", raw: record.raw, revision: Number(record.revision), db };
      }

      if (localValue) {
        if (recordValid && record.raw === localRaw && Number(record.revision) >= localRevision) {
          safeSet(storage, revisionKey, String(Number(record.revision)));
          return { source: "synchronized", raw: localRaw, revision: Number(record.revision), db };
        }
        const revision = Math.max(localRevision, recordValid ? Number(record.revision) : 0) + 1;
        await writeIfNewer(db, { key, raw: localRaw, revision, updatedAt: Date.now() });
        safeSet(storage, revisionKey, String(revision));
        return { source: recordValid ? "localstorage-newer" : "legacy-migration", raw: localRaw, revision, db };
      }

      return { source: "empty", raw: null, revision: Math.max(localRevision, recordValid ? Number(record.revision) : 0), db };
    } catch (error) {
      if (db) {
        try { db.close(); } catch (_) {}
      }
      return { source: "unavailable", raw: null, revision: 0, error };
    }
  }

  async function save(options = {}) {
    const key = options.key || "ameer-os-v1";
    const raw = options.raw;
    const revision = Number(options.revision);
    if (typeof raw !== "string" || !Number.isSafeInteger(revision) || revision < 1) {
      throw new TypeError("A serialized snapshot and positive integer revision are required");
    }
    const db = options.db || await openDatabase(options);
    try {
      await writeIfNewer(db, { key, raw, revision, updatedAt: Number(options.updatedAt) || Date.now() });
      return true;
    } finally {
      if (!options.db) db.close();
    }
  }

  async function read(options = {}) {
    const db = options.db || await openDatabase(options);
    try {
      return await readRecord(db, options.key || "ameer-os-v1");
    } finally {
      if (!options.db) db.close();
    }
  }

  root.AmeerOSIndexedDB = Object.freeze({ openDatabase, migrate, save, read });
})(typeof globalThis !== "undefined" ? globalThis : this);
