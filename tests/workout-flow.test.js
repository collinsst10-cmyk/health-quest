// 운동 시작 흐름: 부위 선택 → 운동 선택 → 종목 탭(이때 세션 시작) → 세트 기록 → 자동 휴식 → 다음 운동 추가 → 종료
import test from 'node:test';
import assert from 'node:assert/strict';
import { initState, getState, workout, sessionActions as A, updateSettings, restTiming, allExercises } from '../js/workout/state.js';
import { sessionSummary, isFilled } from '../js/workout/calc.js';
import { BODY_PARTS, inBodyPart, equipKind, cardioFields } from '../js/data/bodyParts.js';
import { exerciseImageSrc as exerciseImage } from '../js/ui/exerciseImage.js';
import { pickExercise } from '../js/views/picker.js';
import { ROUTES } from '../js/router.js';

function storage() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
const training = ROUTES.find(r => r.id === 'training').view;
function page(query = '') {
  const root = { innerHTML: '', querySelector: () => null };
  training.render(root, getState(), new URLSearchParams(query));
  return root.innerHTML;
}

test('부위 카드 8종: 모든 부위에 운동이 있고, 유산소 종목은 유산소 카드에만 있다', () => {
  initState(storage());
  assert.deepEqual(BODY_PARTS.map(p => p.en), ['CHEST', 'BACK', 'SHOULDERS', 'LEGS', 'ARMS', 'ABS', 'CARDIO', 'FULL BODY']);
  for (const bp of BODY_PARTS) assert.ok(allExercises().some(ex => inBodyPart(ex, bp)), `${bp.ko}에 운동이 없음`);
  const cardio = BODY_PARTS.find(p => p.id === 'cardio');
  for (const ex of allExercises()) {
    if (ex.type === 'cardio') assert.deepEqual(BODY_PARTS.filter(bp => inBodyPart(ex, bp)), [cardio]);
  }
  assert.equal(equipKind({ equip: '바벨' }), 'free');
  assert.equal(equipKind({ equip: '케이블' }), 'machine');
  assert.equal(equipKind({ equip: '맨몸' }), 'body');
  assert.match(exerciseImage('bench-press'), /assets\/exercises\/chest\/bench-press\/v\d+\/thumbnail\.webp$/);
  assert.equal(exerciseImage('cable-fly'), '', '이미지가 없는 종목은 공통 썸네일');
});

test('부위·운동 선택 중에는 세션을 만들지 않고, 첫 종목을 고를 때 시작한다', () => {
  initState(storage());
  const parts = page();
  assert.match(parts, /오늘 어떤 부위를/);
  assert.equal((parts.match(/class="wp-card"/g) || []).length, 8);
  assert.match(parts, /href="#\/routine"[^>]*>[\s\S]*루틴·최근/, '루틴·최근 운동은 버튼 하나로 옮겼다');
  assert.doesNotMatch(parts, /최근 운동 불러오기|빈 운동 시작|즐겨찾기<\/h2>/, '부위 선택 화면에는 다른 기능을 섞지 않는다');
  const chest = page('part=chest');
  assert.match(chest, /벤치프레스/);
  assert.match(chest, /기록 없음/, '신규 사용자는 마지막 기록 대신 기록 없음');
  assert.match(chest, /프리웨이트/);
  assert.equal(getState().active, null, '고르기만 해서는 세션이 없다');

  const weId = pickExercise('bench-press');
  const s = getState().active;
  assert.ok(s && weId);
  assert.equal(s.exercises[0].exId, 'bench-press');
  assert.equal(s.name, '가슴 운동');
  const startedAt = s.startedAt;

  // 다음 운동 추가: 같은 세션·같은 시작 시각, 중복 세션 없음
  assert.match(page('pick=1'), /진행 중 · 1종목/);
  const second = pickExercise('lat-pulldown');
  assert.equal(getState().active.id, s.id);
  assert.equal(getState().active.startedAt, startedAt);
  assert.equal(getState().active.exercises.length, 2);
  assert.equal(getState().active.name, '가슴·등 운동');
  assert.notEqual(second, weId);
  // 남은 세트가 있는 같은 종목은 다시 넣지 않는다
  assert.equal(pickExercise('bench-press'), weId);
  assert.equal(getState().active.exercises.length, 2);
  assert.match(page(), /class="wp wl/, '진행 중에는 운동 탭이 기록 화면');
  workout.discard();
});

test('세트 완료 시 기본 휴식이 바로 시작되고, 초과해도 멈추지 않는다', () => {
  initState(storage());
  updateSettings({ restDefault: 60, autoRest: true });
  pickExercise('squat');
  const we = getState().active.exercises[0];
  // 지난 기록이 없으면 값 없이 완료할 수 없다 (자동 완료 없음)
  assert.equal(A.toggleDone('active', we.id, we.sets[0].id).ok, false);
  A.updateSet('active', we.id, we.sets[0].id, { kg: 100, reps: 5 });
  assert.equal(we.sets[1].done, false);
  assert.ok(A.toggleDone('active', we.id, we.sets[0].id).ok);
  const rest = getState().active.rest;
  assert.ok(rest, '자동 휴식 시작');
  assert.equal(rest.endsAt - rest.startedAt, 60000);
  assert.deepEqual(restTiming(getState().active, rest.endsAt + 5000), { left: 0, overtime: 5, ended: true, paused: false });
  assert.match(page(), /data-v="-30"[\s\S]*data-v="30"[\s\S]*다음 세트 시작/);
  workout.adjustRest(30);
  assert.equal(getState().active.rest.total, 90);
  // 완료 취소하면 그 세트의 휴식도 멈춘다
  A.toggleDone('active', we.id, we.sets[0].id);
  assert.equal(getState().active.rest, null);
  assert.equal(getState().active.exercises[0].sets[0].done, false);
  workout.discard();
});

test('유산소는 시간·거리·속도·경사로 기록하고 볼륨에 넣지 않는다', () => {
  initState(storage());
  assert.deepEqual(cardioFields('treadmill'), ['min', 'km', 'kmh', 'incline']);
  assert.deepEqual(cardioFields('outdoor-run'), ['min', 'km']);
  pickExercise('treadmill');
  const we = getState().active.exercises[0];
  assert.equal(we.track, 'cardio');
  assert.match(page(), /1세트 속도 km\/h[\s\S]*1세트 경사 %/);
  A.updateSet('active', we.id, we.sets[0].id, { sec: 1200, kmh: 8.5, incline: 2 });
  assert.ok(isFilled(getState().active.exercises[0].sets[0], 'cardio'), '거리 없이 시간만 재도 기록된다');
  assert.ok(A.toggleDone('active', we.id, we.sets[0].id).ok);
  pickExercise('bench-press');
  const bench = getState().active.exercises[1];
  A.updateSet('active', bench.id, bench.sets[0].id, { kg: 60, reps: 10 });
  A.toggleDone('active', bench.id, bench.sets[0].id);
  const r = workout.finish();
  assert.ok(r.ok);
  const sm = sessionSummary(r.session);
  assert.equal(sm.volume, 600, '볼륨은 근력 세트만');
  assert.equal(sm.cardioSec, 1200);
  assert.equal(r.session.exercises[0].sets[0].kmh, 8.5);
  assert.equal(r.session.exercises[0].sets[0].km, null, '재지 않은 거리는 비워 둔다');
  assert.equal(getState().sessions.at(-1).status, 'done');
  assert.match(page(), /운동 완료![\s\S]*운동 시간[\s\S]*총 볼륨[\s\S]*600<i>kg[\s\S]*총 세트[\s\S]*2<i>세트/);
  assert.match(page(), /오늘의 운동 메모[\s\S]*자세히 보기[\s\S]*data-action="close-result">확인/);

});

test('운동 고르기: 전체 목록과 추천(S·A·B·C급) 중에 고르고, 추천에는 등급별 이유와 근거가 있다', async () => {
  const { TIERS } = await import('../js/data/exerciseTiers.js');
  initState(storage());
  // 등급을 매긴 종목은 모두 앱에 있는 운동이고, 스트레칭이 아니다
  for (const [id, [tier, why]] of Object.entries(TIERS)) {
    const ex = allExercises().find(x => x.id === id);
    assert.ok(ex, `${id} 없음`);
    assert.notEqual(ex.type, 'stretch');
    assert.ok('SABC'.includes(tier) && why.length > 4);
  }
  // 스트레칭이 아닌 기본 운동은 모두 등급이 있다
  for (const ex of allExercises().filter(x => !x.custom && x.type !== 'stretch')) assert.ok(TIERS[ex.id], `${ex.ko} 등급 없음`);
  const list = page('part=chest');
  assert.match(list, /data-action="wp-view" data-v="all"[\s\S]*data-v="rec"/);
  assert.doesNotMatch(list, /class="wp-tier/, '등급은 추천 목록에서만 보인다');
  training.onAction('wp-view', { dataset: { v: 'rec' } }, null, getState());
  const rec = page('part=chest');
  assert.match(rec, /S급[\s\S]*체스트 프레스 머신[\s\S]*A급[\s\S]*C급[\s\S]*푸시업/);
  assert.match(rec, /추천 근거[\s\S]*barbend\.com/);
  assert.doesNotMatch(rec, /가슴 스트레칭/, '스트레칭은 추천에 넣지 않는다');
  training.onAction('wp-view', { dataset: { v: 'all' } }, null, getState());
});

test('운동일지: 맨 위 달력 → 고른 날의 기록 → 전체 일지, 선택 삭제와 전체 삭제', async () => {
  initState(storage());
  updateSettings({ autoRest: false });
  const save = () => {
    workout.start({ exIds: ['bench-press'] });
    const we = getState().active.exercises[0];
    A.toggleDone('active', we.id, we.sets[0].id, { kg: 60, reps: 8 });
    return workout.finish().session.id;
  };
  const ids = [save(), save(), save()];
  const { sessions: Sx } = await import('../js/workout/state.js');
  const history = ROUTES.find(r => r.id === 'history').view;
  const html = () => { const root = { innerHTML: '', querySelector: () => null }; history.render(root, getState()); return root.innerHTML; };
  assert.match(html(), /class="h-left"[\s\S]*class="cal month"[\s\S]*class="h-right"[\s\S]*day-panel[\s\S]*class="h-full" id="h-journal"/, '달력 → 날짜 카드 → 전체 일지 순서');
  // 2026-12-15 사용자 요청으로 휴대폰은 한 화면씩 넘기는 2쪽: 1쪽 맨 위에 달력(+고른 날), 2쪽 전체 일지
  assert.match(html(), /class="h-page h-page-1">\s*<section class="h-left"[\s\S]*class="h-page h-page-2">\s*<section class="h-full"/, '1쪽 맨 위 달력, 2쪽 전체 일지');
  assert.match(html(), /class="h-filters"[\s\S]*모든 종목[\s\S]*모든 부위[\s\S]*모든 루틴/, '필터 세 칸 한 줄');
  assert.match(html(), /운동한 날/);
  const el = (dataset = {}) => ({ dataset });
  history.onAction('pick-start', el(), null, getState());
  assert.match(html(), /data-action="pick-toggle"/);
  history.onAction('pick-toggle', el({ id: ids[0] }), null, getState());
  history.onAction('pick-toggle', el({ id: ids[1] }), null, getState());
  assert.match(html(), /2건 삭제/);
  assert.match(html(), /저장된 기록 전체 삭제 \(3건\)/);
  Sx.removeMany([ids[0], ids[1]]);
  assert.deepEqual(getState().sessions.map(s => s.id), [ids[2]]);
  history.onAction('pick-end', el(), null, getState());
  Sx.removeAll();
  assert.equal(getState().sessions.length, 0);
});

test('운동 완료 화면: 평소(최근 같은 부위 평균)와 견준 차이, 성취, Tip', () => {
  initState(storage());
  updateSettings({ autoRest: false });
  const save = kg => {
    workout.start({ exIds: ['bench-press'] });
    const we = getState().active.exercises[0];
    A.toggleDone('active', we.id, we.sets[0].id, { kg, reps: 10 });
    return workout.finish();
  };
  save(50);
  assert.match(page(), /총 볼륨<\/small><b>500<i>kg<\/i><\/b>/, '지난 기록이 없으면 퍼센트가 없다');
  save(50);
  save(50);
  assert.match(page(), /총 볼륨[\s\S]*<em class=""[^>]*>0%/);
  save(60);
  assert.match(page(), /총 볼륨[\s\S]*<em class="up"[^>]*>\+20%/);
  assert.match(page(), /상용이의 TIP[\s\S]*다음 목표[\s\S]*쉬는 부위[\s\S]*가슴[\s\S]*까지/, '끝나면 다음 목표와 쉬는 날을 알려 준다');
  save(40);
  assert.match(page(), /총 볼륨[\s\S]*<em class="down"[^>]*>−[\s\S]*aria-label="칭찬"[\s\S]*<b>[^<]+<\/b>/, '기록이 내려간 날에도 성취를 하나 보여 준다');
});
