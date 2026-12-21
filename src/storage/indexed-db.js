import { normalizeCharacterRecord } from "../core/character-photos.js";

/**
 * IndexedDB for TikTok Affiliate Studio projects & characters.
 * Works in service worker and side panel (same extension origin).
 */

const DB_NAME = "tt-affiliate-studio";
const DB_VERSION = 1;

/** @type {Promise<IDBDatabase> | null} */
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error("idb_open_failed"));
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { dbPromise = null; };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("projects")) {
        const store = db.createObjectStore("projects", { keyPath: "productId" });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
        store.createIndex("status", "status", { unique: false });
      }
      if (!db.objectStoreNames.contains("characters")) {
        db.createObjectStore("characters", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "key" });
      }
    };
  });
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("idb_tx_failed"));
    tx.onabort = () => reject(tx.error || new Error("idb_tx_aborted"));
  });
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("idb_req_failed"));
  });
}

export async function getProject(productId) {
  const db = await openDb();
  return reqToPromise(db.transaction("projects", "readonly").objectStore("projects").get(String(productId)));
}

export async function putProject(project) {
  const db = await openDb();
  const row = {
    ...project,
    productId: String(project.productId),
    updatedAt: new Date().toISOString(),
  };
  const tx = db.transaction("projects", "readwrite");
  tx.objectStore("projects").put(row);
  await txDone(tx);
  return row;
}

export async function listProjectIds() {
  const db = await openDb();
  return reqToPromise(db.transaction("projects", "readonly").objectStore("projects").getAllKeys());
}

export async function listProjects() {
  const db = await openDb();
  const rows = await reqToPromise(
    db.transaction("projects", "readonly").objectStore("projects").getAll()
  );
  return (rows || []).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
}

export async function deleteProject(productId) {
  const db = await openDb();
  const tx = db.transaction("projects", "readwrite");
  tx.objectStore("projects").delete(String(productId));
  await txDone(tx);
}

export async function getCharacter(id) {
  const db = await openDb();
  return reqToPromise(db.transaction("characters", "readonly").objectStore("characters").get(String(id)));
}

export async function putCharacter(character) {
  const db = await openDb();
  const row = {
    ...normalizeCharacterRecord(character),
    id: String(character.id || crypto.randomUUID()),
    updatedAt: new Date().toISOString(),
  };

  const tx = db.transaction("characters", "readwrite");
  const store = tx.objectStore("characters");
  if (row.isDefault) {
    const request = store.getAll();
    request.onsuccess = () => {
      for (const c of request.result) {
        if (c.id !== row.id && c.isDefault) store.put({ ...c, isDefault: false });
      }
      store.put(row);
    };
  } else {
    store.put(row);
  }
  await txDone(tx);
  return row;
}

export async function listCharacters() {
  const db = await openDb();
  return reqToPromise(db.transaction("characters", "readonly").objectStore("characters").getAll()) || [];
}

export async function deleteCharacter(id) {
  const db = await openDb();
  const tx = db.transaction("characters", "readwrite");
  tx.objectStore("characters").delete(String(id));
  await txDone(tx);
}

export async function getDefaultCharacter() {
  const all = await listCharacters();
  return all.find((c) => c.isDefault) || all[0] || null;
}
