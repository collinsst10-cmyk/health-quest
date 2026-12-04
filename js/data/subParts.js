// 부위 안의 세부 부위 — 운동 목록 맨 위 칩(전체 · 전면 · 측면 · 후면 …).
// 운동마다 따로 적어 두지 않고 주동근(primary) 이름으로 판단한다. 직접 추가한 운동도 주동근만 적으면 자동으로 들어간다.
// img: 그 부위만 빨갛게 칠한 전용 그림(assets/workout/sub/*.webp) — 있으면 crop 대신 씀
// crop: 해부도(assets/game/anatomy-front|back.webp)에서 칩 아이콘으로 확대해 보여 줄 위치(%)
const prim = ex => (ex.primary || []).join(' ');
const has = re => ex => re.test(prim(ex));

export const SUB_PARTS = {
  chest: [
    { id: 'upper', ko: '상부', img: 'chest-upper', test: has(/상부/), crop: { side: 'front', x: 44.5, y: 19.5 } },
    { id: 'mid', ko: '중부', img: 'chest-mid', test: ex => /대흉근/.test(prim(ex)) && !/상부|하부/.test(prim(ex)), crop: { side: 'front', x: 44.7, y: 22.4 } },
    { id: 'lower', ko: '하부', img: 'chest-lower', test: has(/대흉근 하부/), crop: { side: 'front', x: 44.7, y: 25.5 } },
  ],
  back: [
    { id: 'lats', ko: '광배', test: has(/광배/), crop: { side: 'back', x: 47.4, y: 32.5 } },
    { id: 'mid', ko: '승모·능형', test: has(/승모|능형/), crop: { side: 'back', x: 46, y: 17 } },
    { id: 'lower', ko: '기립근', test: has(/기립/), crop: { side: 'back', x: 43, y: 40.2 } },
  ],
  shoulders: [
    { id: 'front', ko: '전면', img: 'shoulder-front', test: has(/전면/), crop: { side: 'front', x: 65.6, y: 17.9 } },
    { id: 'side', ko: '측면', img: 'shoulder-side', test: has(/측면/), crop: { side: 'front', x: 69, y: 21.7 } },
    { id: 'rear', ko: '후면', img: 'shoulder-rear', test: has(/후면/), crop: { side: 'back', x: 57.8, y: 20.6 } },
  ],
  legs: [
    { id: 'quads', ko: '대퇴사두', test: has(/대퇴사두/), crop: { side: 'front', x: 40.1, y: 59.5 } },
    { id: 'hams', ko: '햄스트링', test: has(/햄스트링/), crop: { side: 'back', x: 52, y: 63.3 } },
    { id: 'glutes', ko: '둔근', test: has(/둔근/), crop: { side: 'back', x: 49.2, y: 51.2 } },
    { id: 'calves', ko: '종아리·기타', test: has(/종아리|비복|가자미|내전|장요/), crop: { side: 'back', x: 53.5, y: 80.5 } },
  ],
  arms: [
    { id: 'biceps', ko: '이두', test: ex => ex.part === '이두', crop: { side: 'front', x: 33.1, y: 29.4 } },
    { id: 'triceps', ko: '삼두', test: ex => ex.part === '삼두', crop: { side: 'back', x: 60, y: 28.8 } },
    { id: 'forearm', ko: '전완', test: ex => ex.part === '전완', crop: { side: 'front', x: 27.6, y: 40 } },
  ],
  abs: [
    { id: 'upper', ko: '복직근', test: ex => /복직근|복횡근/.test(prim(ex)) && !/하부/.test(prim(ex)), crop: { side: 'front', x: 52.8, y: 34 } },
    { id: 'lower', ko: '하복부', test: has(/하부/), crop: { side: 'front', x: 52.8, y: 40.5 } },
    { id: 'obliques', ko: '옆구리', test: has(/복사/), crop: { side: 'front', x: 60, y: 37.5 } },
  ],
};

export const subPartsOf = bpId => SUB_PARTS[bpId] || [];
export const subPartById = (bpId, id) => subPartsOf(bpId).find(s => s.id === id) || null;
