import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  levelInfo, xpForLevel, e1rm, dayEntryXp, findPRs, computeGame, windowMetrics, battlePower, diffGame, powerTier,
} from '../js/game/rules.js';
import { DAILY_XP_CAP } from '../js/game/definitions.js';
import { generateDemoEntries } from '../js/data/demo.js';
import { createLocalStore } from '../js/data/store.js';
import { isValidEntry } from '../js/data/entryTypes.js';
import { addDays, weekStart } from '../js/utils/date.js';

const TODAY = '2026-12-02';
let n = 0;
const w = (date, name, sets, extra = {}) => ({ id: `t${++n}`, type: 'workout', date, time: '18:00', data: { name, sets, ...extra } });
const e = (type, date, data) => ({ id: `t${++n}`, type, date, time: '08:00', data });

test('레벨 곡선: 100, 150, 200 ...', () => {
  assert.equal(xpForLevel(1), 100);
  assert.deepEqual(levelInfo(0), { lv: 1, cur: 0, need: 100 });
  assert.deepEqual(levelInfo(100), { lv: 2, cur: 0, need: 150 });
  assert.deepEqual(levelInfo(260), { lv: 3, cur: 10, need: 200 });
});

test('추정 1RM (Epley, 12회 상한)', () => {
  assert.equal(e1rm(100, 0), 0);
  assert.equal(e1rm(0, 10), 0);
  assert.ok(Math.abs(e1rm(60, 10) - 80) < 1e-9);
  assert.equal(e1rm(50, 20), e1rm(50, 12));
});

test('같은 날 동일한 운동을 반복 입력해도 EXP는 1회만 인정', () => {
  const a = w(TODAY, '스쿼트', [{ kg: 100, reps: 5 }]);
  const b = { ...a, id: 'dup' };
  const { perEntry } = dayEntryXp([a, b]);
  assert.ok(perEntry.get(a.id) > 0);
  assert.equal(perEntry.get('dup'), 0);
});

test('운동은 하루 상위 2회, 물은 8컵까지만 EXP 인정', () => {
  const list = [
    w(TODAY, 'A', [{ kg: 10, reps: 10 }]),
    w(TODAY, 'B', [{ kg: 10, reps: 10 }, { kg: 10, reps: 10 }]),
    w(TODAY, 'C', [{ kg: 10, reps: 10 }, { kg: 10, reps: 10 }, { kg: 10, reps: 10 }]),
    e('water', TODAY, { cups: 6 }),
    e('water', TODAY, { cups: 6 }),
  ];
  const { perEntry } = dayEntryXp(list);
  assert.equal(perEntry.get(list[0].id), 0); // 가장 낮은 운동은 제외
  assert.ok(perEntry.get(list[2].id) > perEntry.get(list[1].id));
  assert.equal(perEntry.get(list[3].id) + perEntry.get(list[4].id), 16);
});

test('하루 EXP는 상한을 넘지 않는다', () => {
  const list = [];
  for (let i = 0; i < 30; i++) list.push(w(TODAY, `X${i}`, Array.from({ length: 20 }, () => ({ kg: 50, reps: 10 })), { minutes: 90, intensity: '힘들게' }));
  list.push(e('sleep', TODAY, { hours: 8 }), e('water', TODAY, { cups: 8 }));
  for (let i = 0; i < 10; i++) list.push(e('meal', TODAY, { meal: '간식', menu: `m${i}` }));
  const g = computeGame(list, TODAY);
  assert.ok(g.todayDay.rawXp > DAILY_XP_CAP);
  assert.equal(g.todayDay.xp - g.todayDay.bonusXp, DAILY_XP_CAP);
  assert.ok(g.todayDay.capped);
});

test('PR: 첫 기록은 PR이 아니고, 이후 추정 1RM 상승 시 PR', () => {
  const prs = findPRs([
    w('2026-11-01', '벤치프레스', [{ kg: 60, reps: 8 }]),
    w('2026-11-03', '벤치프레스', [{ kg: 60, reps: 8 }]),
    w('2026-11-05', '벤치프레스', [{ kg: 62.5, reps: 8 }]),
    w('2026-11-06', '푸시업', [{ kg: 0, reps: 20 }]),
    w('2026-11-08', '푸시업', [{ kg: 0, reps: 25 }]),
  ]);
  assert.equal(prs.length, 2);
  assert.equal(prs[0].name, '벤치프레스');
  assert.equal(prs[1].unit, '회');
});

test('비정상 세트 값은 계산에서 제외', () => {
  const g = computeGame([w(TODAY, '데드리프트', [{ kg: 9999, reps: 5 }, { kg: -10, reps: 5 }, { kg: 100, reps: 0 }])], TODAY);
  assert.equal(g.todayDay.summary.sets, 0);
  assert.equal(g.metrics.strength, 0);
});

test('미래 날짜 기록은 무시', () => {
  const g = computeGame([w(addDays(TODAY, 3), '스쿼트', [{ kg: 100, reps: 5 }])], TODAY);
  assert.equal(g.totalXp, 0);
});

test('빈 기록에서도 상태가 계산된다', () => {
  const g = computeGame([], TODAY);
  assert.equal(g.level.lv, 1);
  assert.equal(g.bp.total, 1200);
  assert.equal(g.streak, 0);
  assert.equal(g.dragonBalls.filter(b => b.date).length, 0);
  assert.equal(g.tier.name, '일반인');
});

test('성장률: 이전 28일보다 강해지면 전투력 성장 항목이 오른다', () => {
  const list = [
    w(addDays(TODAY, -40), '스쿼트', [{ kg: 80, reps: 5 }]),
    w(addDays(TODAY, -5), '스쿼트', [{ kg: 88, reps: 5 }]),
  ];
  const m = windowMetrics(list, TODAY);
  assert.ok(Math.abs(m.growth - 0.1) < 1e-9);
  assert.equal(battlePower(m, 1).parts.growth, 400);
});

test('연속 기록: 오늘 기록이 없어도 어제까지의 연속은 유지', () => {
  const list = [1, 2, 3].map(i => e('sleep', addDays(TODAY, -i), { hours: 8 }));
  assert.equal(computeGame(list, TODAY).streak, 3);
  assert.equal(computeGame(list, addDays(TODAY, 1)).streak, 0);
});

test('휴식일 회복 미션과 주간 「계획된 휴식」 달성', () => {
  const ws = weekStart(TODAY);
  const g = computeGame([e('sleep', ws, { hours: 8 })], TODAY);
  assert.ok(g.quests.weekly.find(q => q.id === 'w-rest').done);
});

test('레벨업 / 퀘스트 완료 이벤트 diff', () => {
  const before = computeGame([], TODAY);
  const after = computeGame([w(TODAY, '스쿼트', Array.from({ length: 10 }, () => ({ kg: 60, reps: 10 })), { minutes: 60 }), e('sleep', TODAY, { hours: 8 })], TODAY);
  const ev = diffGame(before, after);
  assert.equal(ev.levelUp.to, 2);
  assert.ok(ev.quests.some(q => q.id === 'd-train'));
  assert.ok(ev.achievements.some(a => a.id === 'first'));
  assert.ok(ev.dragonBalls.some(b => b.star === 1));
});

test('전투력 등급 진행률', () => {
  assert.equal(powerTier(0).name, '일반인');
  assert.equal(powerTier(3500).progress, 0.5);
  assert.equal(powerTier(999999).next, null);
});

test('시연 데이터: 결정적 생성 + 의미 있는 게임 상태', () => {
  const a = generateDemoEntries(TODAY), b = generateDemoEntries(TODAY);
  assert.deepEqual(a, b);
  assert.ok(a.every(x => x.demo && isValidEntry(x)));
  assert.ok(a.every(x => x.date < TODAY));
  const g = computeGame(a, TODAY);
  assert.ok(g.level.lv >= 10);
  assert.ok(g.bp.total > 5000);
  const db = g.dragonBalls.filter(x => x.date).length;
  assert.ok(db >= 3 && db < 7, `dragon balls ${db}`);
});

test('저장소 어댑터: 기존 hq.entries.v1 키 호환 + 손상 데이터 복구', () => {
  const mem = new Map();
  const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  mem.set('hq.entries.v1', JSON.stringify([e('meal', TODAY, { meal: '점심', menu: '샐러드' })]));
  const store = createLocalStore(storage);
  assert.equal(store.loadEntries().length, 1);
  mem.set('hq.entries.v1', '{broken');
  assert.deepEqual(store.loadEntries(), []);
  assert.equal(store.loadProfile().nickname, '수련자');
});
