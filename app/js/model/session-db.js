// Saved sessions in IndexedDB: a session record plus its data in chunks.
import { DB_NAME } from '../config.js';

export class SessionDb {
  constructor() { this.db = null; }

  open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true });
        const ch = db.createObjectStore('chunks', { keyPath: ['sid', 'no'] });
        ch.createIndex('bySid', 'sid');
      };
      req.onsuccess = () => { this.db = req.result; resolve(this); };
      req.onerror = () => reject(req.error);
    });
  }

  _tx(stores, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(stores, mode);
      const out = fn(tx);
      tx.oncomplete = () => resolve(out && out.result !== undefined ? out.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  addSession(meta) {
    return this._tx(['sessions'], 'readwrite', tx => tx.objectStore('sessions').add(meta));
  }
  putSession(meta) {
    return this._tx(['sessions'], 'readwrite', tx => tx.objectStore('sessions').put(meta));
  }
  putChunk(chunk) {
    return this._tx(['chunks'], 'readwrite', tx => tx.objectStore('chunks').put(chunk));
  }
  deleteSession(id) {
    return this._tx(['sessions', 'chunks'], 'readwrite', tx => {
      tx.objectStore('sessions').delete(id);
      const idx = tx.objectStore('chunks').index('bySid');
      const req = idx.openCursor(IDBKeyRange.only(id));
      req.onsuccess = () => { const c = req.result; if (c) { c.delete(); c.continue(); } };
    });
  }
  listSessions() {
    return new Promise((resolve, reject) => {
      const req = this.db.transaction(['sessions'], 'readonly').objectStore('sessions').getAll();
      req.onsuccess = () => resolve(req.result.sort((a, b) => b.id - a.id));
      req.onerror = () => reject(req.error);
    });
  }
  chunksOf(sid) {
    return new Promise((resolve, reject) => {
      const idx = this.db.transaction(['chunks'], 'readonly').objectStore('chunks').index('bySid');
      const req = idx.getAll(IDBKeyRange.only(sid));
      req.onsuccess = () => resolve(req.result.sort((a, b) => a.no - b.no));
      req.onerror = () => reject(req.error);
    });
  }
  async storageEstimate() {
    if (!navigator.storage?.estimate) return null;
    try { return await navigator.storage.estimate(); } catch (e) { return null; }
  }
}
