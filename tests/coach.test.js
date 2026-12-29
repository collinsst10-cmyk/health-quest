import test from 'node:test';
import assert from 'node:assert/strict';
import { coach, prescribe, reviewSession, PAINS, painBlocks } from '../js/analysis/coach.js';
import { QUOTES, PART_QUOTES, DAY_QUOTES, pickQuote } from '../js/data/coachQuotes.js';
import { flatten, exposures } from '../js/analysis/insights.js';
import { setWeights } from '../js/analysis/muscles.js';
import { BUILTIN_EXERCISES } from '../js/data/exerciseDb.js';
import { addDays } from '../js/utils/date.js';

const today = '2026-12-14'; // 월요일
const lookup = id => BUILTIN_EXERCISES.find(e => e.id === id) || null;
const at = (key, h = 19) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, h).getTime(); };
let n = 0;
const set = (kg, reps, extra = {}) => ({ id: `s${++n}`, kind: 'N', kg, reps, done: true, ...extra });
const sets = (count, kg, reps, extra) => Array.from({ length: count }, () => set(kg, reps, extra));
const we = (exId, list, extra = {}) => { const ex = lookup(exId); return { id: `w${++n}`, exId, name: ex.ko, part: ex.part, type: ex.type, track: ex.track, sets: list, ...extra }; };
const sess = (date, exercises, extra = {}) => ({ id: `x${++n}`, date, startedAt: at(date), status: 'done', durationSec: 3600, exercises, ...extra });
const state = (sessions, settings = {}, more = {}) => ({ sessions, settings: { weeklyGoal: 3, ...settings }, profile: {}, body: [], routines: [], restDays: [], ...more });
const run = (st, o = {}) => coach(st, { today, exLookup: lookup, ...o });

/** 종목 하나의 처방 */
function rx(exId, history, o = {}) {
  const ss = history.map((list, i) => sess(addDays(today, -7 * (history.length - i)), [we(exId, list)]));
  const rows = flatten(ss, lookup), x = rows[0].exercises[0];
  return prescribe(x, exposures(rows, exId), { goal: 'muscle', ...o });
}
/** 상체·하체를 번갈아 한 기록: gaps = 오늘부터 며칠 전 */
const upper = d => sess(addDays(today, -d), [we('bench-press', sets(3, 60, 8)), we('lat-pulldown', sets(3, 50, 10))]);
const lower = d => sess(addDays(today, -d), [we('squat', sets(3, 80, 8)), we('leg-extension', sets(3, 40, 12))]);

test('이중 진행: 횟수가 남았으면 1회 더, 모든 세트를 채웠으면 무게를 한 칸 올리고 횟수를 낮춘다', () => {
  const more = rx('bench-press', [[set(60, 8), set(60, 8), set(60, 7)]]);
  assert.deepEqual([more.kind, more.kg, more.reps], ['rep', 60, 8]);
  assert.match(more.why, /7~8회/);
  const up = rx('bench-press', [sets(3, 60, 12)]);
  assert.equal(up.kind, 'up');
  assert.ok(up.kg > 60 && up.kg <= 65, `${up.kg}`);
  assert.ok(up.reps < 12 && up.reps === up.lo);
});

test('피곤한 날·회복 주는 무게를 지키고 세트만 줄인다', () => {
  const hist = [sets(4, 60, 8)];
  const tired = rx('bench-press', hist, { mode: 'tired' });
  assert.deepEqual([tired.kg, tired.reps, tired.sets], [60, 8, 3]);
  const deload = rx('bench-press', hist, { mode: 'deload' });
  assert.deepEqual([deload.kg, deload.sets], [60, 2]);
});

test('오래 쉬고 온 날은 무게와 세트를 낮춘다', () => {
  const back = rx('bench-press', [sets(4, 100, 8)], { mode: 'return' });
  assert.ok(back.kg >= 80 && back.kg <= 90, `${back.kg}`);
  assert.equal(back.sets, 2);
});

test('정체된 종목은 무게를 낮춰 횟수를 채운다', () => {
  const r = rx('bench-press', Array.from({ length: 5 }, () => sets(3, 80, 8)), { trend: { status: 'plateau' } });
  assert.equal(r.kind, 'reset');
  assert.ok(r.kg < 80 && r.reps > 8, `${r.kg}x${r.reps}`);
});

test('기록이 없으면 무게 없이 온몸 운동으로 시작한다', () => {
  const c = run(state([]));
  assert.equal(c.verdict.kind, 'first');
  assert.ok(c.plan.items.length >= 3 && c.plan.items.length <= 5);
  assert.ok(c.plan.items.every(it => it.kind === 'new' && it.kg == null));
  assert.equal(new Set(c.plan.items.map(it => it.exId)).size, c.plan.items.length);
});

test('어제 한 부위는 쉬게 하고 회복된 부위를 고른다', () => {
  const c = run(state([lower(8), upper(7), lower(5), upper(4), lower(3), upper(1)].reverse().sort((a, b) => a.startedAt - b.startedAt)));
  assert.equal(c.verdict.kind, 'train');
  const main = c.plan.items.flatMap(it => it.main || []);
  assert.ok(main.includes('quads'), main.join());
  assert.ok(!main.includes('chest') && !main.includes('back'), main.join());
});

test('오늘 이미 했으면 다음 운동을 준비한다', () => {
  const c = run(state([lower(3), upper(0)]));
  assert.equal(c.verdict.kind, 'done');
  assert.equal(c.plan.day, addDays(today, 1));
});

test('4일 연속 했거나 정해 둔 휴식일이면 쉬라고 한다', () => {
  assert.equal(run(state([upper(4), lower(3), upper(2), lower(1)])).verdict.kind, 'rest');
  assert.equal(run(state([upper(3)], {}, { restDays: [today] })).verdict.kind, 'rest');
});

test('3주 넘게 쉬었으면 복귀 안내', () => {
  const c = run(state([upper(40), lower(38), upper(33), lower(30)]));
  assert.equal(c.verdict.kind, 'return');
  assert.ok(c.plan.items.every(it => it.kind !== 'up'));
});

test('아픈 곳에 부담되는 종목은 어느 경우에도 넣지 않는다', () => {
  for (const pain of Object.keys(PAINS)) {
    for (const ss of [[], [lower(5), upper(4)], [upper(5), lower(4)]]) {
      const c = run(state(ss, { coach: { pain: [pain] } }));
      c.plan.items.forEach(it => assert.ok(!painBlocks(it.exId, setWeights(lookup(it.exId)), [pain]), `${pain}: ${it.name}`));
    }
  }
  const c = run(state([upper(4)], { coach: { pain: ['knee'] } }, { routines: [{ id: 'r', name: '하체', days: [1], items: [{ exId: 'squat', sets: 3 }, { exId: 'leg-curl', sets: 3 }] }] }));
  assert.ok(c.plan.skipped.length && c.plan.items.every(it => it.exId !== 'squat'));
});

test('오늘 요일의 루틴이 있으면 그 종목으로 짜고 무게는 지난 기록에 맞춘다', () => {
  const routines = [{ id: 'r', name: '월요일 가슴', days: [1], items: [{ exId: 'bench-press', sets: 3, reps: 10, kg: 40 }] }];
  const c = run(state([upper(4)], {}, { routines }));
  assert.ok(c.plan.fromRoutine);
  assert.deepEqual(c.plan.items.map(it => it.exId), ['bench-press']);
  assert.equal(c.plan.items[0].kg, 60);
});

test('30분만: 시간이 30분을 넘지 않는다', () => {
  assert.ok(run(state([]), { mode: 'short' }).plan.minutes <= 30);
  assert.ok(run(state([lower(5), upper(4)]), { mode: 'short' }).plan.minutes <= 30);
});

test('4주 계획은 네 주, 종합 평가는 여섯 칸이고 묻고 답하기에 빈 답이 없다', () => {
  const ss = [];
  for (let d = 56; d > 1; d -= 3) ss.push(d % 2 ? upper(d) : lower(d));
  const c = run(state(ss));
  assert.equal(c.roadmap.length, 4);
  assert.equal(c.grades.length, 6);
  assert.ok(c.targets.length > 0);
  const text = JSON.stringify([c.verdict, c.grades, c.targets, c.qa, c.plan.items.map(i => i.why)]).replace(/:null/g, '');
  assert.equal(text.match(/.{0,60}(undefined|NaN|null|Infinity).{0,20}/)?.[0], undefined);
  assert.ok(c.qa.length >= 5);
});

test('운동 뒤 한마디: 지난번보다 늘었는지 줄었는지', () => {
  const before = upper(4);
  const now = sess(today, [we('bench-press', sets(3, 60, 9), { coach: { kg: 60, reps: 9, sets: 3 } })]);
  const r = reviewSession(state([before, now]), now, { exLookup: lookup });
  assert.equal(r.ups.length, 1);
  assert.match(r.lines[0], /지난번보다 늘었습니다/);
  assert.doesNotMatch(r.lines.join(), /목표/, '회원이 모르는 목표를 말하지 않는다');
  assert.ok(r.quote.length === 2 && r.quote.every(t => /[.]$/.test(t)), '잘한 날은 엄한 그림을 쓰지 않는다');
  const low = sess(today, [we('bench-press', sets(3, 45, 8))]);
  const bad = reviewSession(state([before, low]), low, { exLookup: lookup }).quote;
  assert.ok(QUOTES.down.some(q => q[0] === bad[0]), '기록이 내려가면 강하게 말한다');
  assert.equal(bad[2], 'stern', '이때는 엄한 그림');
  const eased = sess(today, [we('bench-press', sets(3, 45, 8), { coach: { kg: 45, reps: 8, sets: 3 } })]);
  assert.ok(QUOTES.plan.some(q => q[0] === reviewSession(state([before, eased]), eased, { exLookup: lookup }).quote[0]), '정해 준 무게를 채운 날은 혼내지 않는다');
  const all = [QUOTES, PART_QUOTES, DAY_QUOTES].flatMap(q => Object.values(q).flat());
  all.forEach(([a, b]) => { assert.ok(a.length <= 14 && b.length <= 14, `${a} ${b}`); assert.doesNotMatch(a + b, /되찾|목표/); });
  assert.ok(all.length >= 110 && new Set(all.map(String)).size === all.length, '겹치는 말이 없다');
  assert.equal(new Set(Array.from({ length: 24 }, (_, n) => pickQuote('down', n)[0])).size, 24, '한 바퀴 도는 동안 같은 말을 하지 않는다');
  const first = reviewSession(state([now]), now, { exLookup: lookup });
  assert.equal(first.ups.length, 0);
});

test('종목별 되짚기: 최고 기록·처음·횟수가 뚝 떨어진 세트를 가려낸다', () => {
  const a = sess(addDays(today, -14), [we('bench-press', sets(3, 60, 8))]), b = sess(addDays(today, -7), [we('bench-press', sets(3, 60, 8))]);
  const now = sess(today, [we('bench-press', [set(65, 10), set(65, 8), set(65, 6)]), we('squat', sets(3, 80, 5))]);
  const [bench, squat] = reviewSession(state([a, b, now]), now, { exLookup: lookup }).items;
  assert.equal(bench.level, 'pr');
  assert.match(bench.tip, /10회 → 6회/);
  assert.deepEqual([squat.level, squat.before], ['first', '']);
  // 예전 운동을 보면 그 뒤 기록과는 견주지 않는다
  assert.equal(reviewSession(state([a, b, now]), a, { exLookup: lookup }).items[0].level, 'first');
});

test('개선 지도: 고칠 점은 최대 2개, 2주 전과 견줘 나아진 것을 따로 보여 준다', () => {
  const ss = [];
  for (let d = 27; d >= 1; d -= 2) ss.push(sess(addDays(today, -d), [we('bench-press', sets(d > 14 ? 2 : 4, 60, 8)), we('lat-pulldown', sets(4, 50, 10))]));
  const c = run(state(ss));
  assert.equal(c.fixes.length, 2);
  assert.ok(c.fixes.some(f => /대퇴사두|햄스트링/.test(f.title)), c.fixes.map(f => f.title).join());
  c.fixes.forEach(f => { assert.ok(f.how && f.why && f.target > 0); assert.ok(f.pct >= 0 && f.pct <= 100); });
  const chest = c.wins.find(w => w.id === 'vol-chest');
  assert.ok(chest && chest.now > chest.before);
  assert.deepEqual(Object.keys(c.nextOf).sort(), ['bench-press', 'lat-pulldown']);
});

test('쉬다 온 사람에게는 고칠 점을 들이밀지 않고, 기록이 적으면 비워 둔다', () => {
  assert.deepEqual(run(state([upper(40), lower(38), upper(33), lower(30)])).fixes, []);
  assert.deepEqual(run(state([upper(3)])).fixes, []);
});

test('TIP: 피드백 하나와 다음 목표, 급한 것부터 고른다', async () => {
  const { feedback } = await import('../js/analysis/coach.js');
  const { FEEDBACK, LACK, PART } = await import('../js/data/coachTips.js');
  const item = (exId, level, extra = {}) => ({ exId, name: exId, level, track: 'wr', compound: true, sets: 3, before: '60kg×8', now: '62kg×8', ...extra });
  const c = { state: { run: 1, deload: false }, nextOf: { a: { kg: 62, reps: 9, sets: 3, kind: 'rep', track: 'wr' } }, fixes: [{ id: 'vol-back', m: '등', more: 3, own: '바벨 로우' }] };
  const all = { ...FEEDBACK, vol: [...FEEDBACK.vol, ...LACK.back], part: Object.values(PART).flat() };
  const kind = (items, over = {}, { downs = [], n = 1, when = {} } = {}) => {
    const { v, sub } = feedback({ items, downs, when }, { ...c, ...over }, { n })[0];
    assert.ok(!/[{}]|undefined/.test(v + sub), v + sub);
    return Object.keys(all).find(k => all[k].some(([t]) => new RegExp(`^${t.replace(/\{\w+\}/g, '.+')}$`).test(v))) || 'form';
  };
  const drop = item('a', 'up', { drop: { from: 10, to: 6, rest: '2~3분' } }), none = { fixes: [] };
  assert.equal(kind([drop], { state: { run: 5, deload: true } }), 'deload');
  assert.equal(kind([drop], { state: { run: 5 } }), 'run');
  assert.equal(kind([drop], {}, { when: { gap: 20 } }), 'comeback');
  assert.equal(kind(['a', 'b', 'd'].map(x => item(x, 'down'))), 'slump');
  assert.equal(kind([drop], { fixes: [{ id: 'lift-a', exId: 'a' }] }), 'stuck');
  assert.equal(kind([drop]), 'drop');
  assert.equal(kind([item('a', 'up', { spare: 5 })]), 'spare');
  assert.equal(kind([item('a', 'down')]), 'down');
  assert.equal(kind([item('a', 'first')]), 'first');
  assert.equal(kind([item('a', 'down')], {}, { downs: [{ exId: 'a', ordered: true }] }), 'vol', '계획대로 내린 것은 짚지 않는다');
  // 급한 것이 없으면 자세 · 오늘 보인 것 · 모자란 것 · 회복을 번갈아
  assert.deepEqual([0, 1, 2].map(n => kind([item('스쿼트', 'pr')], {}, { n })), ['form', 'pr', 'vol']);
  assert.equal(kind([item('스쿼트', 'pr')], {}, { n: 3 }), 'good');
  const spots = [[[item('a', 'up', { jump: true })], 'jump'], [[item('a', 'up', { grind: true })], 'grind'], [[item('a', 'up', { heavy: 2 })], 'heavy'], [[item('a', 'up', { light: 25 })], 'light'],
    [[item('b', 'done', { compound: false }), item('d', 'done', { compound: false }), item('a', 'done')], 'order'], [[item('a', 'same')], 'same'], [[item('a', 'up'), item('b', 'up')], 'up'],
    [['a', 'b', 'd'].map(x => item(x, 'done', { sets: 1 })), 'few'], [[item('a', 'done', { sets: 26 })], 'many']];
  spots.forEach(([items, want]) => assert.equal(kind(items, none), want));
  [[{ min: 100 }, 'long'], [{ min: 18 }, 'short'], [{ end: 23 }, 'late'], [{ start: 6, end: 7 }, 'early']].forEach(([when, want]) => assert.equal(kind([item('a', 'done')], none, { when }), want));
  assert.equal(kind([item('a', 'done', { part: '가슴' })], none, { n: 6 }), 'part');
  assert.deepEqual(feedback({ items: [item('a', 'pr')], downs: [] }, c).map(x => x.k), ['피드백', '다음 목표']);
  assert.equal(feedback(null, null).length, 1);
});

test('TIP 데이터: 넉넉하고, 짧고, 겹치지 않고, 모든 종목에 자세 팁이 있다', async () => {
  const { FEEDBACK, LACK, PART, FORM, GOAL, formTip } = await import('../js/data/coachTips.js');
  const { catalogList } = await import('../js/data/catalog.js');
  const lists = [...Object.values(FEEDBACK), ...Object.values(LACK), ...Object.values(PART), ...FORM.map(f => f[1])];
  const goals = Object.values(GOAL).flat();
  assert.ok(lists.flat().length + goals.length >= 650);
  lists.forEach(list => {
    assert.ok(list.length >= 4);
    assert.equal(new Set(list.map(x => x[0])).size, list.length, list[0][0]);
    list.forEach(([v, sub]) => assert.ok(v.length <= 15 && sub.length <= 24, `${v} / ${sub}`)); // 카드 한 줄에 들어오는 길이
  });
  goals.forEach(t => assert.ok(t.length <= 20, t));
  Object.values(GOAL).forEach(list => assert.ok(list.filter(t => t.length <= 13).length >= 2, list[0])); // 이름이 긴 종목 옆에 쓸 짧은 말
  assert.ok(!/고칠|되찾|undefined/.test(JSON.stringify([lists, goals])));
  assert.deepEqual(catalogList().filter(e => !formTip(e.ko, 0)).map(e => e.ko), []);
  const same = (a, b) => formTip(a, 0)[0] === formTip(b, 0)[0];
  [['케이블 리어 델트 플라이', '케이블 플라이'], ['일립티컬', '바벨 컬'], ['숄더 프레스 머신', '체스트 프레스 머신'], ['원암 푸시다운', '원암 덤벨 로우'], ['케이블 풀오버', '펙덱 플라이'], ['레그프레스 카프 레이즈', '레그프레스'], ['데드 행', '리스트 컬']]
    .forEach(([a, b]) => assert.ok(!same(a, b), `${a}에 ${b} 팁을 주지 않는다`));
  // 움직임이 다른 종목은 한 묶음에 넣지 않는다 (2026-12-29 자료 대조)
  [['힙 어덕션', '힙 어브덕션'], ['스텝밀', '실내 사이클'], ['스미스 스쿼트', '핵 스쿼트'], ['고블릿 스쿼트', '프론트 스쿼트'], ['시시 스쿼트', '스쿼트'], ['케이블 킥백', '힙 쓰러스트'], ['딥스 머신', '벤치 딥스'], ['프론트 레이즈', '사이드 레터럴 레이즈'], ['스텝업', '런지'], ['팔로프 프레스', '크런치'], ['배틀 로프', '줄넘기'], ['러닝머신', '등산'], ['오버헤드 트라이셉스 익스텐션', '로프 푸시다운'], ['덤벨 킥백', '로프 푸시다운']]
    .forEach(([a, b]) => assert.notEqual(FORM.findIndex(([re]) => re.test(a)), FORM.findIndex(([re]) => re.test(b)), `${a}와 ${b}는 자세가 다르다`));
  // 연구가 받쳐 주지 않는 말은 쓰지 않는다: 천천히 할수록 큰다 · 뻐근해야 잘한 것 · 작은 근육은 횟수
  assert.ok(!/천천히[^"]{0,12}(야|면)[^"]{0,8}커요|뻐근한 건 잘했|횟수를 좋아|어깨가 말려요"/.test(JSON.stringify(lists)));
});
