// 저장소 어댑터 — 현재는 브라우저 localStorage.
// 추후 서버/회원 DB로 옮길 때 같은 메서드를 가진 어댑터(예: createApiStore)로 교체하면 된다.
// 기존 Health Quest 기록 키(hq.entries.v1)를 그대로 사용해 이전 기록을 보존한다.

const KEYS = {
  entries: 'hq.entries.v1',
  profile: 'zt.profile.v1',
  meta: 'zt.meta.v1',
};

const DEFAULT_PROFILE = { nickname: '수련자', titleId: null, createdAt: null };

function read(storage, key, fallback) {
  try {
    const v = JSON.parse(storage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export function createLocalStore(storage = globalThis.localStorage) {
  return {
    loadEntries: () => {
      const list = read(storage, KEYS.entries, []);
      return Array.isArray(list) ? list : [];
    },
    saveEntries: list => storage.setItem(KEYS.entries, JSON.stringify(list)),
    loadProfile: () => ({ ...DEFAULT_PROFILE, ...read(storage, KEYS.profile, {}) }),
    saveProfile: p => storage.setItem(KEYS.profile, JSON.stringify(p)),
    loadMeta: () => read(storage, KEYS.meta, {}),
    saveMeta: m => storage.setItem(KEYS.meta, JSON.stringify(m)),
  };
}
