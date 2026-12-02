// 시연용 기록 생성기 — 모든 항목에 demo: true 가 붙어 있어 MY PAGE에서 한 번에 지울 수 있다.
// 실제 사용자 기록과 같은 스키마를 사용하므로 게임 엔진은 구분 없이 계산한다.

import { addDays } from '../utils/date.js';

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 분할 루틴: [부위, [종목, 시작 중량, 기본 반복수]...]
const SPLIT = [
  ['가슴', [['벤치프레스', 55, 8], ['인클라인 덤벨프레스', 18, 10], ['딥스', 0, 10]]],
  ['등', [['데드리프트', 90, 6], ['랫풀다운', 45, 10], ['바벨로우', 45, 8]]],
  ['하체', [['스쿼트', 70, 8], ['레그프레스', 120, 12], ['루마니안 데드리프트', 60, 10]]],
  ['어깨', [['오버헤드프레스', 35, 8], ['사이드 레터럴 레이즈', 7, 15], ['페이스풀', 20, 15]]],
];
const PATTERN = [1, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0];
const DEMO_DAYS = 60;

const pad = n => String(n).padStart(2, '0');

export function generateDemoEntries(today) {
  const r = rng(20261202);
  const out = [];
  let split = 0, n = 0;
  const id = () => `demo-${++n}`;

  for (let i = DEMO_DAYS; i >= 1; i--) {
    const date = addDays(today, -i);
    const week = Math.floor((DEMO_DAYS - i) / 7);

    if (PATTERN[i % PATTERN.length]) {
      const [part, lifts] = SPLIT[split++ % SPLIT.length];
      lifts.forEach(([name, base, reps], k) => {
        const kg = base > 0 ? Math.round((base + week * (base >= 50 ? 2.5 : 1)) * 2) / 2 : 0;
        const setCount = 3 + (r() < 0.6 ? 1 : 0);
        const sets = Array.from({ length: setCount }, (_, s) => ({
          kg,
          reps: Math.max(4, reps + (base === 0 ? week : 0) - s - (r() < 0.3 ? 1 : 0)),
        }));
        out.push({
          id: id(), demo: true, type: 'workout', date, time: `${pad(18 + Math.floor(k / 2))}:${pad(10 + k * 15)}`,
          data: { part, name, sets, minutes: 15 + Math.round(r() * 10), intensity: r() < 0.3 ? '힘들게' : '보통' },
        });
      });
    }
    if (r() < 0.85) {
      out.push({ id: id(), demo: true, type: 'sleep', date, time: '07:00', data: { hours: Math.round((6 + r() * 2.5) * 2) / 2, quality: r() < 0.7 ? '좋음' : '보통' } });
    }
    if (r() < 0.6) {
      out.push({ id: id(), demo: true, type: 'water', date, time: '15:00', data: { cups: 4 + Math.floor(r() * 6) } });
    }
    if (i % 7 === 0) {
      out.push({ id: id(), demo: true, type: 'weight', date, time: '07:30', data: { kg: Math.round((74.5 - week * 0.3) * 10) / 10 } });
    }
  }
  return out;
}
