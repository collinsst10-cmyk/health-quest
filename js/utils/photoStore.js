// 진행 사진 저장소 — 사진은 이 기기 안(IndexedDB)에만 둔다. 서버·크루·피드로 보내지 않는다.
// 목록(meta)과 사진 파일(blob)을 따로 저장해 목록을 볼 때 큰 파일을 한꺼번에 읽지 않는다.
// 불러올 때 window를 건드리지 않는다 (indexedDB는 함수 안에서만 쓴다).
const DB = 'yongwon-gym-photos';
let dbp = null;

function open() {
  if (!globalThis.indexedDB) return Promise.resolve(null);
  dbp ||= new Promise(resolve => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('meta', { keyPath: 'id' });
        req.result.createObjectStore('blob');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}

async function tx(stores, mode, fn) {
  const db = await open();
  if (!db) throw Error('no-db');
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const out = fn(...stores.map(s => t.objectStore(s)));
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = t.onabort = () => reject(t.error);
  });
}

export const POSES = [['front', '정면'], ['side', '측면'], ['back', '후면']];
export const poseName = p => (POSES.find(x => x[0] === p) || POSES[0])[1];

/** 사진 목록 (오래된 것부터) — { id, date, pose, at, w, h } */
export async function listPhotos() {
  try {
    const all = await tx(['meta'], 'readonly', m => m.getAll());
    return (all || []).sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
  } catch { return []; }
}

export async function getPhoto(id) {
  return tx(['blob'], 'readonly', b => b.get(id));
}

export async function savePhoto({ blob, date, pose = 'front', w = 0, h = 0 }) {
  const meta = { id: `ph-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, date, pose, at: Date.now(), w, h };
  await tx(['meta', 'blob'], 'readwrite', (m, b) => { m.put(meta); b.put(blob, meta.id); });
  return meta;
}

export async function updatePhoto(id, patch) {
  const list = await listPhotos();
  const cur = list.find(x => x.id === id);
  if (!cur) return null;
  const next = { ...cur, ...patch, id };
  await tx(['meta'], 'readwrite', m => m.put(next));
  return next;
}

export async function deletePhoto(id) {
  await tx(['meta', 'blob'], 'readwrite', (m, b) => { m.delete(id); b.delete(id); });
}

/** 사진을 긴 변 maxSide로 줄여 JPEG로 (저장 공간 절약). mirror: 셀카처럼 좌우 반전 */
export async function shrinkImage(source, { maxSide = 1080, quality = 0.82, mirror = false } = {}) {
  const sw = source.videoWidth || source.naturalWidth || source.width;
  const sh = source.videoHeight || source.naturalHeight || source.height;
  const k = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.round(sw * k), h = Math.round(sh * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (mirror) { g.translate(w, 0); g.scale(-1, 1); }
  g.drawImage(source, 0, 0, w, h);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality));
  return { blob, w, h };
}

/** 파일(앨범 사진) → 이미지 요소 */
export function fileToImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { resolve(img); setTimeout(() => URL.revokeObjectURL(url), 1000); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(Error('bad-image')); };
    img.src = url;
  });
}

const toDataUrl = blob => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });

/** 사진 백업 파일 (JSON, 사진은 data URL) */
export async function exportPhotos() {
  const list = await listPhotos();
  const items = [];
  for (const m of list) {
    const blob = await getPhoto(m.id);
    if (blob) items.push({ ...m, data: await toDataUrl(blob) });
  }
  return JSON.stringify({ app: 'yongwon-gym-photos', version: 1, exportedAt: new Date().toISOString(), photos: items });
}

/** 백업 파일 복구 — 이미 있는 사진(같은 id)은 건너뛴다. 넣은 장수를 돌려준다 */
export async function importPhotos(text) {
  const json = JSON.parse(text);
  if (json?.app !== 'yongwon-gym-photos' || !Array.isArray(json.photos)) throw Error('bad-file');
  const have = new Set((await listPhotos()).map(x => x.id));
  let n = 0;
  for (const p of json.photos) {
    if (!p?.id || have.has(p.id) || !/^data:image\//.test(p.data || '')) continue;
    const blob = await (await fetch(p.data)).blob();
    const meta = { id: p.id, date: String(p.date || '').slice(0, 10), pose: p.pose || 'front', at: +p.at || Date.now(), w: +p.w || 0, h: +p.h || 0 };
    await tx(['meta', 'blob'], 'readwrite', (m, b) => { m.put(meta); b.put(blob, meta.id); });
    n++;
  }
  return n;
}
