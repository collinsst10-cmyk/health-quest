// 계정 동기화의 계산 부분 (서버·화면과 무관한 순수 함수) — tests/sync.test.js 가 검사한다.
// 앱 상태의 각 묶음을 "항목 id → 내용" 으로 펼쳐 바뀐 항목만 찾고, 서버에서 받은 항목을 다시 합친다.
//  · list: id 를 가진 객체 배열 (운동 세션, 루틴, 직접 만든 운동, 신체 기록)
//  · set : 문자열 배열 (즐겨찾기 운동 id, 휴식일 날짜) — 값 자체가 id
//  · doc : 객체 하나 (설정, 프로필) — id 는 'main'

export const KINDS = {
  sessions: 'list',
  routines: 'list',
  custom: 'list',
  body: 'list',
  favs: 'set',
  restDays: 'set',
  settings: 'doc',
  profile: 'doc',
};
export const DOC_ID = 'main';

// 기기마다 다르게 두는 설정 (알림 권한은 기기별로 허락받는다)
const DEVICE_SETTINGS = ['notify', 'restSound']; // 내 노래 파일은 기기 안에만 있으므로 소리 선택도 기기별

/** 서버에 올릴 내용 (doc 의 기기 전용 값은 빼고) */
export function itemData(kind, value) {
  if (kind === 'settings') {
    const out = { ...value };
    DEVICE_SETTINGS.forEach(k => delete out[k]);
    return out;
  }
  return value;
}

/** 묶음 값 → Map(id → { ref, json }) */
export function snapshot(kind, value) {
  const out = new Map();
  const type = KINDS[kind];
  if (type === 'doc') {
    if (value) out.set(DOC_ID, { ref: value, json: JSON.stringify(itemData(kind, value)) });
    return out;
  }
  (Array.isArray(value) ? value : []).forEach(x => {
    if (type === 'set') { if (typeof x === 'string' && x) out.set(x, { ref: x, json: '1' }); return; }
    if (x && x.id != null) out.set(String(x.id), { ref: x, json: null });
  });
  return out;
}

const jsonOf = entry => (entry.json ??= JSON.stringify(entry.ref));

/** 두 스냅숏 사이에 새로 생기거나 바뀐 id(up)와 사라진 id(del) */
export function diffSnap(prev, cur) {
  const up = [], del = [];
  cur.forEach((entry, id) => {
    const old = prev.get(id);
    if (!old) { up.push(id); return; }
    if (old.ref === entry.ref) { entry.json = old.json; return; } // 같은 객체면 내용도 같다
    if (jsonOf(old) !== jsonOf(entry)) up.push(id);
  });
  prev.forEach((_, id) => { if (!cur.has(id)) del.push(id); });
  return { up, del };
}

/** 서버에 올릴 행. 지운 항목은 내용 없이 deleted 표시만 */
export function rowFor(kind, id, value) {
  const type = KINDS[kind];
  if (type === 'doc') return value ? { kind, item_id: DOC_ID, data: itemData(kind, value), deleted: false } : { kind, item_id: DOC_ID, data: null, deleted: true };
  if (type === 'set') return (value || []).includes(id) ? { kind, item_id: id, data: true, deleted: false } : { kind, item_id: id, data: null, deleted: true };
  const item = (value || []).find(x => String(x.id) === id);
  return item ? { kind, item_id: id, data: item, deleted: false } : { kind, item_id: id, data: null, deleted: true };
}

const sorters = {
  sessions: (a, b) => (a.startedAt || 0) - (b.startedAt || 0),
  body: (a, b) => String(a.date).localeCompare(String(b.date)),
  restDays: (a, b) => a.localeCompare(b),
};

/**
 * 서버에서 받은 행들을 묶음 값에 합친 새 값. skip(id) 가 true 인 항목은 이 기기에서 아직 올리지 않은 변경이라 그대로 둔다.
 * defaults: doc 의 빈 칸을 채울 기본값. keep: doc 에서 기기 값을 유지할 칸.
 */
export function applyRows(kind, value, rows, { skip = () => false, defaults = {} } = {}) {
  const type = KINDS[kind];
  const mine = rows.filter(r => r.kind === kind && !skip(r.item_id));
  if (!mine.length) return value;
  if (type === 'doc') {
    const last = mine[mine.length - 1];
    if (last.deleted || !last.data || typeof last.data !== 'object') return value;
    const kept = kind === 'settings' ? Object.fromEntries(DEVICE_SETTINGS.filter(k => value && k in value).map(k => [k, value[k]])) : {};
    return { ...defaults, ...last.data, ...kept };
  }
  if (type === 'set') {
    const set = new Set(Array.isArray(value) ? value : []);
    mine.forEach(r => (r.deleted ? set.delete(r.item_id) : set.add(r.item_id)));
    const out = [...set];
    return sorters[kind] ? out.sort(sorters[kind]) : out;
  }
  const map = new Map((Array.isArray(value) ? value : []).map(x => [String(x.id), x]));
  mine.forEach(r => {
    if (r.deleted || !r.data || typeof r.data !== 'object') map.delete(r.item_id);
    else map.set(r.item_id, r.data);
  });
  const out = [...map.values()];
  return sorters[kind] ? out.sort(sorters[kind]) : out;
}

/** 서버 기록을 다 받은 뒤, 이 기기에만 있는 항목(계정으로 옮길 것). doc 은 서버에 없을 때만 올린다. */
export function localOnly(kind, value, serverIds) {
  const ids = [...snapshot(kind, value).keys()];
  return ids.filter(id => !serverIds.has(id));
}
