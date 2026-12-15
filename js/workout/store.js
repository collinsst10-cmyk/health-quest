// 운동 기록 저장소 — 현재는 브라우저 localStorage.
// 서버/회원 DB로 옮길 때 같은 메서드를 가진 어댑터로 교체하면 화면 코드는 그대로 동작한다.
// 기존 게임 기록(hq.entries.v1)과 프로필(zt.profile.v1)은 건드리지 않고 보존한다.

export const KEYS = {
  sessions: 'zt.sessions.v1',
  routines: 'zt.routines.v1',
  custom: 'zt.exercises.custom.v1',
  favs: 'zt.exercises.favs.v1',
  settings: 'zt.settings.v1',
  body: 'zt.body.v1',
  active: 'zt.active.v1',
  draft: 'zt.draft.v1',
  restDays: 'zt.restdays.v1',
  profile: 'zt.profile.v1',
  meta: 'zt.meta.v1',
  legacy: 'hq.entries.v1',
};

export const DEFAULT_SETTINGS = {
  weeklyGoal: 3,
  restDefault: 90,
  unit: 'kg',
  distUnit: 'km',
  autoRest: true,
  restAutoNext: true, // 휴식이 끝나면 버튼 없이 자동으로 다음 세트(기록 화면)로
  vibrate: true,
  sound: true,
  restSound: 'chime', // 휴식 끝 소리: chime(벨소리) | signal(신호등 「삐리리리」) | song(내 노래, 기기 안에 저장)
  notify: false,
  shareWorkouts: 'friends',
  shareBody: 'private',
  theme: 'dark',
  wakeLock: true, // 운동 중에만 화면 켜두기 (지원 브라우저)
  weightStep: 2.5,
  repStep: 1,
  plateLine: true, // 바벨 운동 무게 칸 아래 「한쪽에 …」 원판 줄
  // plateBar: { kg: 20 } 빈 봉 무게, plateOff: { kg: [15] } 헬스장에 없는 원판 — 없으면 기본값
};

export const DEFAULT_PROFILE = { nickname: '나', photo: '', career: '', prefer: [], goal: '', createdAt: null };

function read(storage, key, fallback) {
  try {
    const v = JSON.parse(storage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

/** onWrite(key, 문자열|null): 저장 성공 직후 호출 — IndexedDB 사본(backup.js)에 쓰인다 */
export function createWorkoutStore(storage = globalThis.localStorage, onError = () => {}, onWrite = () => {}) {
  const write = (key, value) => {
    try {
      if (value == null) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(value));
      try { onWrite(key, value == null ? null : storage.getItem(key)); } catch { /* 사본은 선택 사항 */ }
      return true;
    } catch (err) {
      onError(err);
      return false;
    }
  };
  const list = key => { const v = read(storage, key, []); return Array.isArray(v) ? v : []; };
  return {
    load() {
      return {
        sessions: list(KEYS.sessions),
        routines: list(KEYS.routines),
        custom: list(KEYS.custom),
        favs: list(KEYS.favs),
        body: list(KEYS.body),
        restDays: list(KEYS.restDays),
        settings: { ...DEFAULT_SETTINGS, ...read(storage, KEYS.settings, {}) },
        profile: { ...DEFAULT_PROFILE, ...read(storage, KEYS.profile, {}) },
        active: read(storage, KEYS.active, null),
        draft: read(storage, KEYS.draft, null),
        meta: read(storage, KEYS.meta, {}),
      };
    },
    loadLegacy: () => list(KEYS.legacy),
    save: (name, value) => write(KEYS[name], value),
    keyOf: name => KEYS[name],
  };
}
