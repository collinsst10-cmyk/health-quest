// 운동 기록 이중 보관 — localStorage에 저장할 때마다 IndexedDB에도 사본을 남긴다.
// 브라우저가 localStorage만 비웠을 때(저장 공간 정리 등) 다음 실행에서 사본으로 자동 복구한다.
// 서버를 쓰지 않으므로 네트워크가 끊겨도 기록·저장·복구가 모두 그대로 동작한다.
const DB = 'yongwon-gym';
const STORE = 'kv';
let dbp = null;
const pending = new Map();
let timer = null;
let ready = false; // 시작 시 복구 확인이 끝나기 전에는 사본을 덮어쓰지 않는다

function open() {
  if (!globalThis.indexedDB) return Promise.resolve(null);
  dbp ||= new Promise(resolve => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}

async function flush() {
  timer = null;
  if (!ready) return;
  const db = await open();
  if (!db || !pending.size) return;
  const batch = [...pending]; pending.clear();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const st = tx.objectStore(STORE);
    batch.forEach(([k, v]) => (v == null ? st.delete(k) : st.put(v, k)));
    // 로그아웃 직후 새로고침할 때 지우기가 끝난 뒤 넘어가도록 완료를 기다릴 수 있게 한다
    await new Promise(resolve => { tx.oncomplete = tx.onerror = tx.onabort = resolve; });
  } catch { /* 사본 저장 실패는 원본 저장에 영향 없음 */ }
}

/** 저장 직후 호출: 값(문자열) 또는 null(삭제). 짧게 모아서 한 번에 기록 */
export function mirror(key, raw) {
  if (!globalThis.indexedDB) return;
  pending.set(key, raw);
  if (!timer) timer = setTimeout(flush, 300);
}

/** 복구 확인을 마친 뒤 사본 기록 시작 */
export function startMirror() { ready = true; if (pending.size) { clearTimeout(timer); flush(); } }

/** 화면을 떠날 때 남은 사본을 바로 기록 */
export function flushNow() { if (timer) { clearTimeout(timer); return flush(); } return Promise.resolve(); }

/** 모든 키의 현재 값을 사본으로 맞춤 (처음 한 번) */
export function mirrorAll(storage, keys) {
  keys.forEach(k => mirror(k, storage.getItem(k)));
}

/**
 * localStorage에 운동 기록이 하나도 없는데 사본이 있으면 되살린다.
 * @returns {Promise<boolean>} 복구했으면 true
 */
export async function restoreIfWiped(storage, keys, mainKeys) {
  const db = await open();
  if (!db) return false;
  if (mainKeys.some(k => storage.getItem(k) != null)) return false;
  const values = await new Promise(resolve => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const st = tx.objectStore(STORE);
      const out = {};
      keys.forEach(k => { const r = st.get(k); r.onsuccess = () => { if (r.result != null) out[k] = r.result; }; });
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => resolve({});
    } catch { resolve({}); }
  });
  if (!mainKeys.some(k => values[k] != null)) return false;
  Object.entries(values).forEach(([k, v]) => { try { storage.setItem(k, v); } catch { /* 공간 부족 */ } });
  return true;
}

/** 브라우저가 저장 공간을 임의로 정리하지 않도록 요청 (지원 브라우저만, 실패해도 무시) */
export async function requestPersist() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* 미지원 */ }
}
