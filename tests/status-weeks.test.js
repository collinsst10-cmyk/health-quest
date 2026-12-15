// 나의 현황 꾸준함: 첫 운동 전 주는 평균에서 빠진다 (쓰기 시작한 지 얼마 안 된 사람이 「주 0.3회」로 나오던 문제)
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/views/status.js';
import { consistencyReport } from '../js/analysis/insights.js';

const sess = date => ({ id: date, date, startedAt: Date.parse(date), status: 'done', durationSec: 3600, exercises: [] });
const st = dates => ({ sessions: dates.map(sess), settings: { weeklyGoal: 3, unit: 'kg' }, body: [] });

test('나의 현황: 첫 운동 전 주는 「시작 전」, 평균은 그 뒤 주만', () => {
  const a = analyze(st(['2026-12-08', '2026-12-10', '2026-12-15']), '2026-12-15');
  assert.deepEqual(a.weeks.map(w => w.pre), [true, true, false, false]);
  assert.equal(a.avg, 1); // 12/2–8 주 1회만
  assert.match(a.notes[0].text, /지난주 <b>주 1회<\/b>/);
  assert.match(a.notes[0].text, /최근 7일은 <b>2회<\/b>/);
});

test('나의 현황: 오래 써 온 사람은 쉰 주도 평균에 들어간다', () => {
  const a = analyze(st(['2026-10-01', '2026-12-08', '2026-12-15']), '2026-12-15');
  assert.ok(a.weeks.every(w => !w.pre));
  assert.equal(Math.round(a.avg * 10) / 10, 0.3);
});

test('분석 엔진 꾸준함: 시작 전 주는 평균·달성률에서 뺀다', () => {
  const rows = ['2026-12-03', '2026-12-05', '2026-12-07', '2026-12-10'].map(day => ({ day }));
  const c = consistencyReport(rows, '2026-12-15', 3);
  assert.equal(c.weeks, 2);
  assert.equal(c.metRate, 0.5);
});
