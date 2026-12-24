import test from 'node:test';
import assert from 'node:assert/strict';
import { initState, getState, workout, sessionActions, restLeft, restTiming, updateSettings, allExercises, exById } from '../js/workout/state.js';
import { KEYS } from '../js/workout/store.js';
import { sessionSummary } from '../js/workout/calc.js';
import { catalogExercise, replaceCatalog } from '../js/data/catalog.js';
import { ROUTES } from '../js/router.js';
import { social } from '../js/social/social.js';
import { admin, adminEmail, adminId, ADMIN_DOMAIN } from '../js/social/adminAuth.js';

function storage() {
  const values = new Map();
  return {
    failKey: null,
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      if (this.failKey === key) throw Error('Storage full');
      values.set(key, value);
    },
    removeItem: key => values.delete(key),
  };
}

function page(id) {
  const root = { innerHTML: '', querySelector: () => null };
  ROUTES.find(route => route.id === id).view.render(root, getState());
  return root.innerHTML;
}

test('HOME and TRAIN follow the saved session and timestamp-based rest flow', () => {
  const db = storage();
  initState(db);
  assert.deepEqual(ROUTES.filter(route => route.mobile).map(route => route.tab), ['홈', '운동', '이상용', '현황', '기록', '크루']);
  assert.match(page('home'), /data-action="start-main"[\s\S]*운동 시작/);
  // 홈 첫 쪽: 운동 시작 버튼 하나 + 운동 준비(운동 루틴 · 기록 설정), 이번 주 현황은 둘째 쪽
  const home = page('home');
  assert.doesNotMatch(home, /start-free|pick-routine/);
  assert.match(home, /href="#\/routine"[^>]*>[\s\S]*?운동 루틴[\s\S]*href="#\/mypage\?section=record"[\s\S]*?기록 설정/);
  assert.ok(home.indexOf('최근 7일 운동 현황') > home.indexOf('id="hm-p2"'));
  const mp = ROUTES.find(r => r.id === 'mypage').view;
  mp.onEnter(new URLSearchParams('section=record'));
  assert.match(page('mypage'), /기록 설정[\s\S]*rest-default/);
  mp.onEnter(new URLSearchParams(''));
  assert.ok(workout.start({ exIds: ['bench-press'] }).ok);
  updateSettings({ restDefault: 75, autoRest: false });


  const { id, sets } = getState().active.exercises[0];
  assert.match(page('training'), /data-action="set-step"/);
  sessionActions.updateSet('active', id, sets[0].id, { kg: 60, reps: 8 });
  assert.ok(sessionActions.toggleDone('active', id, sets[0].id).ok);

  // 세트를 끝내면 휴식은 바로 시작되지 않고 '휴식 시작' 버튼이 뜬다
  assert.equal(getState().active.rest, null);
  assert.equal(getState().active.restReady.seconds, 75);
  assert.match(page('training'), /data-action="rest-ready-start"[\s\S]*휴식 시작/);
  assert.doesNotMatch(page('training'), /rest-dock on/);
  workout.startRest();
  assert.equal(getState().active.restReady, null);
  const rest = getState().active.rest;
  assert.equal(rest.endsAt - rest.startedAt, 75000);
  assert.equal(restLeft(getState().active, rest.endsAt - 12000), 12);
  assert.deepEqual(restTiming(getState().active, rest.endsAt + 3000), { left: 0, overtime: 3, ended: true, paused: false });
  assert.match(page('home'), /휴식 중/);
  assert.match(page('training'), /rest-dock on/);

  initState(db);
  assert.equal(getState().settings.restDefault, 75);
  assert.equal(getState().active.rest.endsAt, rest.endsAt);
  assert.equal(getState().active.exercises[0].sets[0].kg, 60);
  workout.adjustRest(30);
  assert.equal(getState().active.rest.endsAt, rest.endsAt + 30000);
  sessionActions.setSessionField('active', { rest: { ...rest, endsAt: Date.now() - 20000, alerted: true } });
  workout.adjustRest(15);
  assert.equal(restLeft(getState().active), 15);
  assert.equal(getState().active.rest.alerted, false);
  workout.skipRest();
  const complete = workout.finish();
  assert.ok(complete.ok);
  assert.equal(sessionSummary(complete.session).sets, 1);
  assert.equal(sessionSummary(complete.session).volume, 480);
  assert.match(page('home'), /오늘 운동 완료/);
  // 나의 현황(한 화면씩 넘기는 5쪽): 이번 주 링·운동 달력·결론·부위 균형
  const status = page('status');
  assert.match(status, /이번 주[\s\S]*운동 달력[\s\S]*한눈에 보는 결론[\s\S]*부위 균형/);
  assert.doesNotMatch(status, /인바디 · 신체 변화|신체 성장 · 레벨/, '5쪽은 운동량·부위 균형까지만 (12-15 사용자 요청)');
  assert.match(page('history'), /벤치|자유 운동/);
  assert.match(page('analytics'), /MUSCLE|근육 지도/);
});

test('storage failure keeps the active session available and allows an idempotent retry', () => {
  const db = storage();
  initState(db);
  workout.start({ exIds: ['squat'] });
  const { id, sets } = getState().active.exercises[0];
  sessionActions.updateSet('active', id, sets[0].id, { kg: 70, reps: 5 });
  db.failKey = KEYS.active;
  assert.equal(sessionActions.toggleDone('active', id, sets[0].id).ok, false);
  assert.equal(getState().active.exercises[0].sets[0].done, false);
  assert.equal(getState().active.rest, null);

  db.failKey = null;
  assert.ok(sessionActions.toggleDone('active', id, sets[0].id).ok);
  db.failKey = KEYS.sessions;
  assert.equal(workout.finish().reason, 'storage');
  assert.equal(getState().active.exercises[0].sets[0].done, true);
  assert.equal(getState().sessions.length, 0);

  db.failKey = null;
  initState(db);
  assert.ok(workout.finish().ok);
  assert.equal(getState().sessions.length, 1);
  assert.equal(getState().active, null);
});

test('replacement leaves completed sets assigned to the original exercise', () => {
  initState(storage());
  workout.start({ exIds: ['bench-press'] });
  const { id, sets } = getState().active.exercises[0];
  assert.ok(sessionActions.toggleDone('active', id, sets[0].id, { kg: 60, reps: 8 }).ok);
  sessionActions.replaceExercise('active', id, 'db-bench-press');
  const [original, replacement] = getState().active.exercises;
  assert.equal(original.exId, 'bench-press');
  assert.deepEqual(original.sets.map(set => set.kg), [60]);
  assert.equal(replacement.exId, 'db-bench-press');
  assert.equal(replacement.sets.length, 2);
  assert.ok(replacement.sets.every(set => !set.done));
});

test('catalog overrides share stable IDs and admin form uses a server-derived permission', () => {
  initState(storage());
  const original = exById('bench-press');
  assert.throws(() => catalogExercise(original.id, { ...original, media: { cover: 'http://example.com/a' } }), /HTTPS/);
  assert.throws(() => catalogExercise(original.id, { ...original, media: { cover: 'https://example.com/a' } }), /이용권한/);
  replaceCatalog([{ id: original.id, data: { ...original, inactive: true } }], false);
  try {
    assert.ok(!allExercises().some(ex => ex.id === original.id));
    assert.equal(exById(original.id).ko, original.ko);
    admin.status = 'out';
    social.admin = true; // 회원 계정의 권한으로는 관리자 화면이 열리지 않는다 (관리자 전용 로그인 필요)
    assert.doesNotMatch(page('admin'), /admin-form/);
    assert.match(page('admin'), /data-form="admin-login"/);
    admin.status = 'in';
    assert.match(page('admin'), /admin-form/);
  } finally {
    social.admin = false;
    admin.status = 'out';
    replaceCatalog([], false);
  }
});

test('existing light-theme users move to the dark gym design once', () => {
  const db = storage();
  db.setItem(KEYS.settings, JSON.stringify({ theme: 'light' }));
  initState(db);
  assert.equal(getState().settings.theme, 'dark');
  db.setItem(KEYS.settings, JSON.stringify({ ...getState().settings, theme: 'light' }));
  initState(db);
  assert.equal(getState().settings.theme, 'light', 'a later choice of light is kept');
});

test('TRAIN 기록 화면: 세트 표와 「세트 완료하고 휴식하기」 한 버튼, 기록/정보/기록 추이 탭', () => {
  const db = storage();
  initState(db);
  updateSettings({ autoRest: false }); // 표의 체크 표시는 '휴식 시작' 버튼을 띄운다 (자동 휴식은 workout-flow.test.js)

  assert.equal(workout.start({ exIds: ['bench-press'] }).ok, true);
  let html = page('training');
  assert.match(html, /class="wp wl/);
  assert.match(html, /role="tablist"[\s\S]*기록[\s\S]*정보[\s\S]*기록 추이/);
  assert.match(html, /세트 기록 <small>0\/\d세트<\/small>/);
  assert.match(html, /class="wl-pad f2"[\s\S]*data-action="set-step"[\s\S]*data-action="set-val"/, '아래 입력 패드: −/+ 와 빠른 선택');
  assert.match(html, /class="wl-set  cur"[^>]*>[\s\S]*1세트/, '첫 세트가 지금 세트');
  assert.match(html, /data-action="wl-done"[^>]*>[\s\S]*세트 완료하고 휴식하기/);
  assert.match(html, /data-action="set-step"/);
  const we = getState().active.exercises[0];
  sessionActions.updateSet('active', we.id, we.sets[0].id, { kg: 60, reps: 8 });
  assert.equal(sessionActions.toggleDone('active', we.id, we.sets[0].id).ok, true);
  html = page('training');
  assert.match(html, /class="wl-set done /);
  assert.match(html, /class="wl-set  cur"[^>]*>[\s\S]*2세트/);
  assert.match(html, /data-action="rest-ready-start"/, 'table tick offers a rest start button');
  workout.startRest();
  html = page('training');
  assert.match(html, /<dialog class="rest-dock on full/, 'rest opens as a full-screen dialog');
  assert.match(html, /휴식 중[\s\S]*1세트 완료[\s\S]*설정 \d+:\d\d/);
  assert.match(html, /data-v="-30"[\s\S]*data-v="-10"[\s\S]*data-v="10"[\s\S]*data-v="30"/, '−30·−10·+10·+30초');
  assert.match(html, /class="rest-fill /, '원은 SVG 호로 부드럽게 줄어든다');
  workout.setRest(45);
  assert.equal(getState().active.rest.total, 45, '설정 시간 목록에서 고른 시간으로 다시 맞춘다');
  assert.equal(getState().active.rest.setId, we.sets[0].id, '어느 세트의 휴식인지는 그대로');
  assert.doesNotMatch(html, /rest-ready-start/);
  assert.ok(getState().active.exercises[0].sets[0].done && getState().active.exercises[0].sets[0].kg === 60, 'completed set keeps its own values');
  sessionActions.updateSet('active', we.id, we.sets[1].id, { kg: 60, reps: 8 });
  sessionActions.toggleDone('active', we.id, we.sets[1].id);
  assert.ok(getState().active.restReady);
  sessionActions.toggleDone('active', we.id, we.sets[1].id);
  assert.equal(getState().active.restReady, null, 'undoing the set removes the rest offer');
  workout.discard();
});

test('admin sign-in IDs map to a reserved non-deliverable domain, emails pass through', () => {
  assert.equal(adminEmail(' Boss '), `boss@${ADMIN_DOMAIN}`);
  assert.equal(adminEmail('me@example.com'), 'me@example.com');
  assert.equal(adminEmail(''), '');
  assert.equal(adminId(`boss@${ADMIN_DOMAIN}`), 'boss');
  assert.ok(ADMIN_DOMAIN.endsWith('.invalid'));
});
