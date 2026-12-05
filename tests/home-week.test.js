import test from 'node:test';
import assert from 'node:assert/strict';
import { recentWeek, sessionDay } from '../js/workout/calc.js';
import { addDays, dateKey } from '../js/utils/date.js';

const today = '2026-12-05';
const at = (key, h = 10) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, h).getTime(); };
const session = (id, date, extra = {}) => ({
  id, date, startedAt: at(date), status: 'done', durationSec: 1800,
  exercises: [{ exId: 'bench-press', part: '가슴', track: 'wr', type: 'strength', sets: [{ id: 's1', kg: 60, reps: 10, done: true }] }],
  ...extra,
});

test('최근 7일 현황: 오늘과 지난 6일의 완료 기록만 세고, 볼륨·시간·부위를 합친다', () => {
  const sessions = [
    session('a', today),
    session('b', addDays(today, -6)),
    session('old', addDays(today, -7)),
    session('live', today, { status: 'active' }),
  ];
  const { week, days } = recentWeek(sessions, today, 3);
  assert.equal(week.sessions, 2);
  assert.equal(week.volume, 1200);
  assert.equal(week.totalSec, 3600);
  assert.equal(week.partSets['가슴'], 2);
  assert.deepEqual(days.map(d => d.key), Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)));
  assert.equal(days[6].count, 1);
  assert.equal(days[6].volume, 600);
  assert.equal(days[0].count, 1);
});

test('날짜 모양이 어긋난 기록도 시작 시각의 날짜로 센다', () => {
  const odd = session('iso', today, { date: `${today}T01:23:45.000Z` });
  const none = session('none', today, { date: '' });
  assert.equal(sessionDay(odd), dateKey(new Date(odd.startedAt)));
  assert.equal(sessionDay(none), today);
  assert.equal(sessionDay({ date: '2026-12-5' }), '2026-12-05');
  assert.equal(recentWeek([odd, none], today).week.sessions, 2);
});
