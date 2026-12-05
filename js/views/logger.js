// 세트 기록기 — 진행 중 운동(active)과 지난 기록 편집(draft)이 같은 UI를 쓴다.
// 입력은 즉시 저장되고(화면은 다시 그리지 않음), 구조 변경(세트 추가·완료 등)만 다시 그린다.
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { choose, promptSheet, confirmSheet } from '../ui/sheet.js';
import { openLibrary } from './library.js';
import { getState, sessionActions as A, records, exById, exerciseRest } from '../workout/state.js';
import { lastPerformance, isFilled, e1rm, exerciseSeries, doneSessions } from '../workout/calc.js';
import { exerciseArt } from '../ui/exerciseArt.js';
import { toW, fromW, toD, fromD, unit, distUnit, setText, partTag, SET_KINDS, setBadge, setName, setNo, secText, w } from '../ui/format.js';
import { groupOf, nextInRound, groupLetter } from '../workout/superset.js';
import { warmupPlan } from '../workout/warmup.js';
import { cardioFields, bodyPartOf } from '../data/bodyParts.js';
import { muscleTile } from '../ui/muscleMap.js';
import { lineChart } from '../ui/charts.js';

// 유산소 기록 항목의 단위 (어떤 항목을 보일지는 운동마다 bodyParts.cardioFields가 정한다)
const CARDIO_UNITS = { min: () => '분', km: () => distUnit(), kmh: () => `${distUnit()}/h`, incline: () => '%' };

const FIELDS = {
  wr: () => [['kg', unit()], ['reps', '회']],
  bw: () => [['kg', `+${unit()}`], ['reps', '회']],
  assist: () => [['kg', `보조 ${unit()}`], ['reps', '회']],
  reps: () => [['reps', '회']],
  hold: () => [['sec', '초']],
  stretch: () => [['sec', '초']],
  cardio: we => cardioFields(we?.exId).map(f => [f, CARDIO_UNITS[f]()]),
};

/** 저장값 → 입력칸 표시값 */
function shown(set, f) {
  if (!set) return '';
  switch (f) {
    case 'kg': return set.kg == null ? '' : toW(set.kg);
    case 'reps': return set.reps ?? '';
    case 'sec': return set.sec ?? '';
    case 'min': return set.sec == null ? '' : Math.round((set.sec / 60) * 10) / 10;
    case 'km': return set.km == null ? '' : toD(set.km);
    case 'kmh': return set.kmh == null ? '' : toD(set.kmh);
    case 'incline': return set.incline ?? '';
    default: return '';
  }
}

/** 입력칸 값 → 저장 patch */
function parse(f, raw) {
  const v = raw === '' || raw == null || !Number.isFinite(+raw) ? null : Math.max(0, +raw);
  switch (f) {
    case 'kg': return { kg: v == null ? null : fromW(v) };
    case 'reps': return { reps: v == null ? null : Math.round(v) };
    case 'sec': return { sec: v == null ? null : Math.round(v) };
    case 'min': return { sec: v == null ? null : Math.round(v * 60) };
    case 'km': return { km: v == null ? null : fromD(v) };
    case 'kmh': return { kmh: v == null ? null : Math.round(fromD(v) * 100) / 100 };
    case 'incline': return { incline: v == null ? null : Math.min(40, Math.round(v * 10) / 10) };
    default: return {};
  }
}

const valuesOf = s => (s ? { kg: s.kg, reps: s.reps, sec: s.sec, km: s.km, kmh: s.kmh ?? null, incline: s.incline ?? null } : {});

/** 세트 i의 참고값: 이전 운동의 같은 순번 세트 → 없으면 바로 위 세트 */
function reference(we, i, prev) {
  const p = prev?.sets[i] || null;
  if (p) return { from: 'prev', set: p };
  // 본 세트는 웜업 무게를 따라 하지 않는다
  const warm = we.sets[i]?.kind === 'W';
  for (let k = i - 1; k >= 0; k--) if ((warm || we.sets[k].kind !== 'W') && isFilled(we.sets[k], we.track)) return { from: 'above', set: we.sets[k] };
  return null;
}

function isPR(set, we, best) {
  if (!set.done || set.kind === 'W' || !best) return false;
  if (we.track === 'wr') return e1rm(+set.kg, +set.reps) > (best.e1rm || 0) + 1e-9 && (best.e1rm || 0) > 0;
  if (['bw', 'assist', 'reps'].includes(we.track)) return +set.reps > (best.reps || 0) && best.reps > 0;
  if (we.track === 'hold') return +set.sec > (best.sec || 0) && best.sec > 0;
  if (we.track === 'cardio') return +set.km > (best.km || 0) && best.km > 0;
  return false;
}

function setRow(we, s, i, prev, t, best, label) {
  const fields = FIELDS[we.track](we);
  const ref = reference(we, i, prev);
  const prevSet = prev?.sets[i];
  const pr = t === 'active' && isPR(s, we, best);
  const kind = SET_KINDS[s.kind] || SET_KINDS.N;
  const sub = [s.rpe != null && `RPE ${s.rpe}`, s.rir != null && `RIR ${s.rir}`, s.note && '메모'].filter(Boolean).join(' ');
  return `<div class="srow ${s.done ? 'done' : ''} k-${s.kind}" data-set="${s.id}">
    <button type="button" class="s-kind" data-action="set-menu" aria-label="${i + 1}번째 세트 유형 (${kind.label})">${s.kind === 'D' || s.kind === 'F' ? `${kind.short}${label}` : label}${sub ? `<small>${sub}</small>` : ''}</button>
    <button type="button" class="s-prev" data-action="use-prev" ${prevSet ? '' : 'disabled'} aria-label="이전 기록 불러오기">${prevSet ? esc(setText(prevSet, we.track)) : '—'}</button>
    ${fields.map(([f, u]) => `<div class="set-field"><input id="in-${s.id}-${f}" class="s-in" data-f="${f}" type="number" inputmode="${f === 'reps' || f === 'sec' ? 'numeric' : 'decimal'}" step="any" min="0"
        value="${esc(shown(s, f))}" placeholder="${esc(ref ? shown(ref.set, f) : '')}" aria-label="${i + 1}세트 ${u}"></div>`).join('')}
    <button type="button" class="s-chk" data-action="toggle-done" aria-pressed="${s.done}" aria-label="${i + 1}세트 완료">${pr ? '<b class="pr-badge">PR</b>' : icon('check')}</button>
  </div>`;
}

function exerciseCard(we, idx, session, t) {
  const st = getState();
  const prev = lastPerformance(st.sessions, we.exId, session.id, session.startedAt);
  const best = records().best.get(we.exId);
  const fields = FIELDS[we.track](we);
  const done = we.sets.filter(s => s.done).length;
  return `<article class="wex ${done && done === we.sets.length ? 'all-done' : ''}" data-we="${we.id}" data-sort-item>
    <header class="wex-head">
      <button type="button" class="drag-h" data-drag aria-label="순서 변경 (끌어서 이동)">${icon('drag')}</button>
      <button type="button" class="wex-title" data-action="we-info">
        ${exById(we.exId) ? `<span class="logger-art">${exerciseArt(exById(we.exId))}</span>` : ''}
        <b>${esc(we.name)}</b>
        <span>${groupOf(session, we).length ? `<em class="ss-tag">슈퍼세트 ${groupLetter(session, we)}</em>` : ''}${partTag(we.part)}${prev ? `<small>지난 ${esc(prev.session.date.slice(5).replace('-', '/'))}</small>` : '<small>첫 기록</small>'}</span>
      </button>
      <span class="wex-count">${done}/${we.sets.length}</span>
      <button type="button" class="icon-btn" data-action="we-menu" aria-label="${esc(we.name)} 메뉴">${icon('dots')}</button>
    </header>
    ${we.note ? `<button type="button" class="wex-note" data-action="we-note">${icon('note')} ${esc(we.note)}</button>` : ''}
    <div class="sgrid f${fields.length}">
      <div class="shead"><span>세트</span><span>이전</span>${fields.map(([, u]) => `<span>${esc(u)}</span>`).join('')}<span>${icon('check')}</span></div>
      ${we.sets.map((s, i) => setRow(we, s, i, prev, t, best, s.kind === 'W' ? 'W' : setNo(we.sets, i))).join('')}
    </div>
    <footer class="wex-foot">
      <button type="button" class="btn ghost sm" data-action="add-set">${icon('plus')} 세트 추가</button>
      ${t === 'active' ? `<button type="button" class="rest-chip" data-action="we-rest">${icon('timer')} ${exerciseRest(we) ? secText(exerciseRest(we)) : '휴식 끔'}</button>` : ''}
    </footer>
  </article>`;
}

export function loggerHtml(session, t, group = null) {
  const list = `<div class="wex-list" data-sort="exercises">
      ${session.exercises.map((we, i) => exerciseCard(we, i, session, t)).join('')}
    </div>`;
  return `${group && session.exercises.length ? `<details class="live-sets" ${group.open ? 'open' : ''}><summary><span>전체 세트</span><small>${group.done}/${group.total} 완료</small>${icon('chevron')}</summary>${list}</details>` : list}
    ${session.exercises.length ? '' : '<div class="empty-card">아래 버튼으로 운동을 추가하세요</div>'}
    <button type="button" class="btn ghost big add-ex" data-action="add-ex">${icon('plus')} ${t === 'active' ? '다음 운동 추가' : '운동 추가'}</button>`;
}

/** 클릭 처리. 상태 변경은 저장소 이벤트로 화면이 다시 그려진다. */
export function loggerAction(action, el, t, session) {
  const weEl = el.closest('[data-we]');
  const setEl = el.closest('[data-set]');
  const weId = weEl?.dataset.we;
  const we = session.exercises.find(x => x.id === weId);
  const setId = setEl?.dataset.set;
  const set = we?.sets.find(x => x.id === setId);
  switch (action) {
    case 'add-ex':
      // 진행 중 운동: 부위 선택 → 운동 선택으로 가서 고른 운동을 이 세션에 더한다 (세션·경과 시간 유지)
      if (t === 'active') { location.hash = '#/training?pick=1'; return true; }
      openLibrary({ mode: 'pick', onPick: ids => A.addExercises(t, ids) });
      return true;
    case 'set-step': {
      // −/+ 는 기구별 단위만큼, 빠른 선택(data-by)은 그 크기만큼. 값이 없으면 지난 기록에서 시작한다
      const f = el.dataset.field;
      const ref = reference(we, we.sets.indexOf(set), lastPerformance(getState().sessions, we.exId, session.id, session.startedAt));
      const start = +(shown(set, f) || shown(ref?.set, f) || 0);
      const by = el.dataset.by != null ? +el.dataset.by : +el.dataset.sign * stepOf(f, we);
      // 바벨 첫 무게는 빈 봉(20kg)부터
      const bar = f === 'kg' && !start && by > 0 && exById(we.exId)?.equip === '바벨' && unit() === 'kg';
      A.updateSet(t, weId, setId, parse(f, bar ? 20 : Math.max(0, round2(start + by))), false);
      if (getState().settings.vibrate) navigator.vibrate?.(8);
      return true;
    }
    case 'set-val':
      A.updateSet(t, weId, setId, parse(el.dataset.field, el.dataset.v), false);
      if (getState().settings.vibrate) navigator.vibrate?.(8);
      return true;
    case 'add-set': A.addSet(t, weId); return true;
    case 'add-warmup': addWarmups(t, we, session); return true;
    case 'toggle-done': {
      const i = we.sets.indexOf(set);
      const prev = lastPerformance(getState().sessions, we.exId, session.id, session.startedAt);
      const ref = reference(we, i, prev);
      const r = A.toggleDone(t, weId, setId, valuesOf(ref?.set));
      if (!r?.ok) toast(r?.reason === 'empty' ? '기록할 값을 입력하세요' : '처리할 수 없습니다', 'warn');
      else if (r.done && getState().settings.vibrate) navigator.vibrate?.(25);
      return true;
    }
    case 'use-prev': {
      const prev = lastPerformance(getState().sessions, we.exId, session.id, session.startedAt);
      const p = prev?.sets[we.sets.indexOf(set)];
      if (p) A.updateSet(t, weId, setId, valuesOf(p), false);
      return true;
    }
    case 'set-menu': kindPop(el, we, set); return true;
    case 'set-kind':
      if (el.dataset.v !== set.kind) A.updateSet(t, weId, setId, { kind: el.dataset.v }, false);
      else closeKindPop();
      return true;
    case 'set-more': closeKindPop(); setMenu(t, we, set); return true;
    case 'we-menu': exerciseMenu(t, we, session); return true;
    case 'we-info': openLibrary({ mode: 'browse', detail: we.exId }); return true;
    case 'we-note': editNote(t, we); return true;
    case 'we-rest': restMenu(t, we); return true;
    default: return false;
  }
}

/** 입력 처리 (다시 그리지 않음) */
export function loggerInput(el, t) {
  const f = el.dataset.f;
  const weId = el.closest('[data-we]')?.dataset.we;
  const setId = el.closest('[data-set]')?.dataset.set;
  if (!f || !weId || !setId) return false;
  A.updateSet(t, weId, setId, parse(f, el.value), true);
  // 아래 입력 패드에서 고치면 위 세트 표의 숫자도 바로 따라 바뀐다 (다시 그리지 않음)
  const cellEl = el.closest('.wl')?.querySelector(`.wl-set[data-set="${setId}"] [data-show="${f}"]`);
  if (cellEl) { cellEl.textContent = el.value || cellEl.dataset.ref || '–'; cellEl.classList.toggle('ghost', !el.value); }
  el.classList.remove('ref');
  return true;
}

export function loggerSort(t, from, to) { A.moveExercise(t, from, to); }

// ---------- 세트 유형 고르기: 세트 번호를 누르면 그 줄 바로 아래에 일반·웜업·드랍·실패 칸이 펼쳐진다 ----------
const PICK_KINDS = ['N', 'W', 'D', 'F'];
let popOff = null;
function closeKindPop() {
  document.querySelectorAll('.kind-pop').forEach(x => x.remove());
  document.querySelectorAll('[data-kind-open]').forEach(x => { x.removeAttribute('data-kind-open'); x.setAttribute('aria-expanded', 'false'); });
  popOff?.(); popOff = null;
}
function kindPop(btn, we, set) {
  const row = btn.closest('[data-set]');
  const wasOpen = btn.hasAttribute('data-kind-open');
  closeKindPop();
  if (!row || wasOpen) return;
  const i = we.sets.indexOf(set);
  // 「일반」으로 바꾸면 붙을 번호
  const num = we.sets.slice(0, i).filter(x => x.kind !== 'W' && x.kind !== 'D').length + 1;
  const pop = document.createElement('div');
  pop.className = 'kind-pop';
  pop.dataset.set = set.id;
  pop.setAttribute('role', 'group');
  pop.setAttribute('aria-label', '세트 유형');
  pop.innerHTML = `<div class="kp-opts">${PICK_KINDS.map(k => `<button type="button" class="kp k-${k} ${set.kind === k || (k === 'N' && SET_KINDS[set.kind]?.old) ? 'on' : ''}" data-action="set-kind" data-v="${k}" aria-pressed="${set.kind === k}">
      <b>${k === 'N' ? num : k}</b><span>${SET_KINDS[k].name}</span></button>`).join('')}</div>
    <button type="button" class="kp-more" data-action="set-more"><span>RPE · 메모 · 휴식 · 복제 · 삭제</span><b>더보기 ${icon('chevron')}</b></button>`;
  row.after(pop);
  btn.setAttribute('data-kind-open', '');
  btn.setAttribute('aria-expanded', 'true');
  pop.querySelector('.kp.on')?.focus({ preventScroll: true });
  // 아래 고정 입력 패드에 가리지 않게 화면 가운데로
  pop.scrollIntoView({ block: 'center', behavior: 'smooth' });
  // 다른 곳을 누르면 닫는다
  const off = e => { if (!pop.contains(e.target) && e.target.closest('[data-kind-open]') !== btn) closeKindPop(); };
  setTimeout(() => document.addEventListener('pointerdown', off, true));
  popOff = () => document.removeEventListener('pointerdown', off, true);
}

async function setMenu(t, we, set) {
  const v = await choose(`${setName(set.kind, setNo(we.sets, we.sets.indexOf(set)))} 옵션`, [
    { label: '운동 강도 RPE', value: 'rpe', hint: set.rpe != null ? String(set.rpe) : '선택' },
    { label: '남은 반복 RIR', value: 'rir', hint: set.rir != null ? String(set.rir) : '선택' },
    { label: '세트 메모', value: 'note', icon: 'note', hint: set.note ? '수정' : '선택' },
    { sep: true },
    ...(t === 'active' ? [{ label: '이 세트 후 휴식', value: 'rest', hint: set.rest == null ? '종목 기본값' : secText(set.rest) }] : []),
    { label: '세트 복제', value: 'dup', icon: 'copy' },
    { label: '세트 삭제', value: 'del', icon: 'trash', danger: true },
  ]);
  if (!v) return;
  if (v.startsWith('kind:')) A.updateSet(t, we.id, set.id, { kind: v.slice(5) }, false);
  else if (v === 'rest') {
    const seconds = await choose('이 세트 후 휴식', [
      { label: '종목 기본값', value: 'default' },
      ...[0, 45, 60, 90, 120, 180].map(x => ({ label: x ? secText(x) : '휴식 끄기', value: String(x) })),
    ]);
    if (seconds != null) A.updateSet(t, we.id, set.id, { rest: seconds === 'default' ? null : +seconds }, false);
  }
  else if (v === 'dup') A.duplicateSet(t, we.id, set.id);
  else if (v === 'del') {
    // 완료한 세트는 실수로 지우지 않도록 한 번 더 묻는다
    if (!set.done || await confirmSheet('세트 삭제', `완료한 세트(${setText(set, we.track)})를 기록에서 삭제합니다.`, { ok: '삭제', danger: true })) A.deleteSet(t, we.id, set.id);
  }
  else if (v === 'note') {
    const memo = await promptSheet('세트 메모', { value: set.note || '', placeholder: '그립, 자세, 컨디션 등', multiline: true, maxlength: 200 });
    if (memo != null) A.updateSet(t, we.id, set.id, { note: memo.trim().slice(0, 200) || null }, false);
  }
  else if (v === 'rpe') {
    const r = await choose('RPE (1~10, 높을수록 힘듦)', [...[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map(x => ({ label: `RPE ${x}`, value: String(x), active: set.rpe === x })), { label: '지우기', value: 'clear' }]);
    if (r) A.updateSet(t, we.id, set.id, { rpe: r === 'clear' ? null : +r }, false);
  } else if (v === 'rir') {
    const r = await choose('RIR (더 할 수 있었던 횟수)', [...[0, 1, 2, 3, 4, 5].map(x => ({ label: x === 5 ? '5회 이상' : `${x}회`, value: String(x), active: set.rir === x })), { label: '지우기', value: 'clear' }]);
    if (r) A.updateSet(t, we.id, set.id, { rir: r === 'clear' ? null : +r }, false);
  }
}

// ---------- 웜업 세트 자동 추가 ----------
/** 무게 운동이고, 아직 본 세트를 하나도 안 했을 때만 */
const canWarmup = we => we.track === 'wr' && !we.sets.some(x => x.done && x.kind !== 'W');

async function addWarmups(t, we, session) {
  if (!canWarmup(we)) { toast('본 세트를 시작하기 전에만 넣을 수 있어요'); return; }
  // 기준 무게: 첫 본 세트에 넣은 무게 → 지난 운동의 같은 세트 → 직접 입력
  const i = we.sets.findIndex(x => x.kind !== 'W');
  const first = we.sets[i];
  const prev = lastPerformance(getState().sessions, we.exId, session.id, session.startedAt);
  let target = first?.kg > 0 ? toW(first.kg) : (() => { const r = i >= 0 ? reference(we, i, prev) : null; return r?.set?.kg > 0 ? toW(r.set.kg) : null; })();
  if (!target) {
    const v = await promptSheet(`오늘 본 세트 무게 (${unit()})`, { value: '', placeholder: '예: 60', ok: '웜업 넣기', maxlength: 6 });
    if (v == null) return;
    target = +String(v).replace(',', '.');
    if (!(target > 0)) { toast('무게를 숫자로 넣어 주세요', 'warn'); return; }
  }
  const barbell = exById(we.exId)?.equip === '바벨';
  const plan = warmupPlan(target, { step: stepOf('kg', we), bar: barbell ? (unit() === 'kg' ? 20 : 45) : 0 });
  if (!plan.length) { toast(`${target}${unit()}는 가벼워서 웜업 없이 바로 해도 돼요`); return; }
  const r = A.addWarmups(t, we.id, plan.map(x => ({ kg: fromW(x.kg), reps: x.reps })), fromW(target));
  if (r?.ok) toast(`웜업 ${r.n}세트를 넣었어요 · ${plan.map(x => `${x.kg}×${x.reps}`).join(', ')} (본 세트 ${target}${unit()})`);
}

async function exerciseMenu(t, we, session) {
  const i = session.exercises.indexOf(we);
  const v = await choose(we.name, [
    { label: we.note ? '메모 수정' : '메모 추가', value: 'note', icon: 'note' },
    { label: '운동 교체', value: 'swap', icon: 'swap' },
    ...(t === 'active' ? [{ label: '휴식 시간', value: 'rest', icon: 'timer', hint: exerciseRest(we) ? secText(exerciseRest(we)) : '끔' }] : []),
    ...(canWarmup(we) ? [{ label: '웜업 세트 자동 추가', value: 'warmup', icon: 'plus', hint: '40·60·80%' }] : []),
    ...(session.exercises.length > 1 ? [{ label: groupOf(session, we).length ? '슈퍼세트에 운동 더하기' : '슈퍼세트로 묶기', value: 'ss', icon: 'swap', hint: '쉬지 않고 번갈아' }] : []),
    ...(groupOf(session, we).length ? [{ label: '슈퍼세트에서 빼기', value: 'ss-off' }] : []),
    ...(i > 0 ? [{ label: '위로 이동', value: 'up' }] : []),
    ...(i < session.exercises.length - 1 ? [{ label: '아래로 이동', value: 'down' }] : []),
    { sep: true },
    { label: '운동 삭제', value: 'del', icon: 'trash', danger: true },
  ]);
  if (v === 'note') editNote(t, we);
  else if (v === 'swap') {
    if (t === 'active' && we.sets.every(set => set.done)) { toast('남은 세트가 없습니다. 새 운동을 추가하세요'); return; }
    openLibrary({ mode: 'replace', onPick: ([id]) => A.replaceExercise(t, we.id, id) });
  }
  else if (v === 'rest') restMenu(t, we);
  else if (v === 'warmup') addWarmups(t, we, session);
  else if (v === 'ss') {
    const others = session.exercises.filter(x => x !== we && !(we.ss && x.ss === we.ss));
    if (!others.length) { toast('묶을 다른 운동이 없습니다'); return; }
    const id = await choose('같이 번갈아 할 운동', others.map(x => ({ label: x.name, value: x.id, hint: groupOf(session, x).length ? `슈퍼세트 ${groupLetter(session, x)}` : x.part })));
    if (id) { A.linkSuperset(t, we.id, id); toast('슈퍼세트로 묶었어요 · 한 세트씩 번갈아 하고, 한 바퀴 돌면 쉬어요'); }
  }
  else if (v === 'ss-off') A.unlinkSuperset(t, we.id);
  else if (v === 'up') A.moveExercise(t, i, i - 1);
  else if (v === 'down') A.moveExercise(t, i, i + 1);
  else if (v === 'del') {
    const doneN = we.sets.filter(s => s.done).length;
    if (!doneN || await confirmSheet('운동 삭제', `「${we.name}」의 완료한 ${doneN}세트도 함께 삭제됩니다.`, { ok: '삭제', danger: true })) A.removeExercise(t, we.id);
  }
}

async function editNote(t, we) {
  const v = await promptSheet(`${we.name} 메모`, { value: we.note, placeholder: '자세, 그립, 기구 세팅 등', multiline: true });
  if (v != null) A.setExerciseField(t, we.id, { note: v.trim().slice(0, 200) }, false);
}

async function restMenu(t, we) {
  const v = await choose(`${we.name} 휴식 시간`, [{ label: 'MY 기본값', value: 'default', active: we.rest == null }, ...[0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300].map(s => ({ label: s ? secText(s) : '자동 휴식 끄기', value: String(s), active: we.rest === s }))]);
  if (v != null) A.setExerciseField(t, we.id, { rest: v === 'default' ? null : +v }, false);
}

// ---------- 현재 세트 포커스 (한 손 조작용 큰 숫자 카드) ----------
/** 포커스할 운동: 지정한 운동, 없으면 첫 미완료 세트가 있는 운동 */
export function focusIndex(session, focusId) {
  const i = session.exercises.findIndex(we => we.id === focusId);
  if (i >= 0) return i;
  return Math.max(0, session.exercises.findIndex(we => we.sets.some(s => !s.done)));
}

function bestText(we, best) {
  if (!best) return '';
  if (we.track === 'wr' && best.kg) return w(best.kg);
  if (best.reps) return `${best.reps}회`;
  if (best.km) return `${best.km}km`;
  if (best.sec) return secText(best.sec);
  return '';
}

export function focusHtml(session, focusId) {
  const list = session.exercises;
  if (!list.length) return '';
  const idx = focusIndex(session, focusId);
  const we = list[idx];
  const si = we.sets.findIndex(s => !s.done);
  const set = we.sets[si];
  const st = getState();
  const prev = lastPerformance(st.sessions, we.exId, session.id, session.startedAt);
  const best = bestText(we, records().best.get(we.exId));
  const ex = exById(we.exId);
  const fields = FIELDS[we.track](we);
  const ref = set ? reference(we, si, prev) : null;
  const work = we.sets.filter(s => s.kind !== 'W').length;
  const setNo = set && (set.kind === 'W' ? 'W' : we.sets.slice(0, si + 1).filter(s => s.kind !== 'W').length);
  const prevSet = set && prev?.sets[si];
  const nav = (to, label, glyph) => `<button type="button" class="focus-step" data-action="focus-go" data-v="${to}" ${to < 0 || to >= list.length ? 'disabled' : ''} aria-label="${label}">${glyph}</button>`;
  return `<section class="focus" data-we="${we.id}" ${set ? `data-set="${set.id}"` : ''} aria-label="현재 세트">
    <div class="focus-nav">
      ${nav(idx - 1, '이전 운동', '‹')}
      <button type="button" class="focus-title" data-action="we-info"><small>${idx + 1} / ${list.length} · ${esc(we.part)}</small><b>${esc(we.name)}</b></button>
      ${nav(idx + 1, '다음 운동', '›')}
    </div>
    <div class="focus-body">
      ${ex ? `<span class="focus-art">${exerciseArt(ex)}</span>` : ''}
      <div class="focus-setno ${setNo === 'W' ? 'is-warmup' : set ? '' : 'all'}">${set ? `<b>${setNo === 'W' ? '웜업' : setNo}</b>${setNo === 'W' ? '' : `<i>/ ${work}세트</i>`}` : `${icon('check')}<b>${we.sets.length}</b><i>세트 완료</i>`}</div>
      <dl class="focus-ref">
        <div><dt>이전</dt><dd>${prevSet ? esc(setText(prevSet, we.track)) : '—'}</dd></div>
        <div><dt>최고</dt><dd>${best ? esc(best) : '—'}</dd></div>
      </dl>
    </div>
    ${set ? `<div class="focus-vals f${fields.length}">${fields.map(([f, u]) => {
      const steps = f === 'kg' || f === 'reps';
      return `<div class="fv">
        <label for="fv-${set.id}-${f}">${({ kg: `무게 · ${u}`, reps: '횟수 · 회', sec: '시간 · 초', min: '시간 · 분', km: `거리 · ${u}`, kmh: `속도 · ${u}`, incline: '경사 · %' })[f]}</label>
        <div class="fv-row">
          ${steps ? `<button type="button" class="fv-btn" data-action="set-step" data-field="${f}" data-sign="-1" aria-label="${esc(u)} 줄이기">−</button>` : ''}
          <input id="fv-${set.id}-${f}" class="s-in fv-in" data-f="${f}" type="number" inputmode="${f === 'reps' || f === 'sec' ? 'numeric' : 'decimal'}" step="any" min="0"
            value="${esc(shown(set, f))}" placeholder="${esc(ref ? shown(ref.set, f) : '0')}">
          ${steps ? `<button type="button" class="fv-btn" data-action="set-step" data-field="${f}" data-sign="1" aria-label="${esc(u)} 늘리기">+</button>` : ''}
        </div>
      </div>`;
    }).join('')}</div>
    <button type="button" class="btn primary big focus-done" data-action="toggle-done">${icon('check')} ${setNo === 'W' ? '웜업' : `${setNo}세트`} 완료</button>`
    : `<div class="focus-allset">
        <button type="button" class="btn ghost" data-action="add-set">${icon('plus')} 세트 추가</button>
        <a href="#/training?pick=1" class="btn ghost">${icon('plus')} 다음 운동 추가</a>

        ${list.some((x, i) => i !== idx && x.sets.some(s => !s.done)) ? `<button type="button" class="btn primary" data-action="focus-go" data-v="${list.findIndex((x, i) => i !== idx && x.sets.some(s => !s.done))}">다음 운동 ${icon('chevron')}</button>` : `<button type="button" class="btn primary" data-action="finish">운동 완료</button>`}
      </div>`}
  </section>`;
}

// ---------- 운동 기록 화면 (한 운동씩: 기록 / 정보 / 기록 추이) ----------
const FIELD_LABEL = { kg: '무게', reps: '횟수', sec: '시간', min: '시간', km: '거리', kmh: '속도', incline: '경사' };

/** 지난 운동에서 이 종목의 대표 세트 (근력은 가장 무거운 세트) */
function topSet(sets, track) {
  if (!sets?.length) return null;
  return track === 'wr' ? [...sets].sort((a, b) => (+b.kg || 0) - (+a.kg || 0) || (+b.reps || 0) - (+a.reps || 0))[0] : sets[sets.length - 1];
}

/** 입력칸 하나를 누르거나 −/+ 할 때 한 번에 바뀌는 크기 */
function stepOf(f, we) {
  const st = getState().settings;
  if (f === 'kg') return st.equipmentSteps?.[exById(we.exId)?.equip] || st.weightStep || 2.5;
  return { reps: st.repStep || 1, sec: 5, min: 1, km: 0.1, kmh: 0.5, incline: 0.5 }[f] || 1;
}
const round2 = v => Math.round(v * 100) / 100;

/** 세트 표의 값 하나 (값이 없으면 지난 기록을 흐리게 보인다) */
function cell(s, f, u, ref) {
  const v = shown(s, f);
  const r = ref ? shown(ref.set, f) : '';
  return `<span class="wl-v"><b class="${v === '' ? 'ghost' : ''}" data-show="${f}" data-ref="${esc(r)}">${esc(v === '' ? (r === '' ? '–' : r) : v)}</b><i>${esc(u)}</i></span>`;
}

/** 빠른 선택: 무게는 더하기·빼기, 횟수·시간은 자주 쓰는 값 */
function chipsOf(f, we, value) {
  const step = stepOf(f, we);
  if (f === 'kg') {
    const big = Math.max(5, step * 2);
    return [-big, big, big * 2].map(d => `<button type="button" data-action="set-step" data-field="kg" data-by="${d}">${d > 0 ? '+' : '−'}${Math.abs(d)}</button>`).join('');
  }
  const list = { reps: [5, 8, 10, 12, 15], sec: [20, 30, 45, 60], min: [10, 20, 30, 45] }[f];
  return list ? list.map(v => `<button type="button" class="${+value === v ? 'on' : ''}" data-action="set-val" data-field="${f}" data-v="${v}" aria-pressed="${+value === v}">${v}</button>`).join('') : '';
}

/**
 * 입력 패드 — 아래 고정 영역에서 지금 세트(또는 표에서 고른 세트)의 값을 키보드 없이 고친다.
 * 값이 비어 있으면 지난 기록(이전 운동의 같은 세트 → 바로 위 세트)을 그대로 보이고, 완료하면 그 값으로 저장된다.
 */
function padHtml(session, we, set, cur) {
  const st = getState();
  const prev = lastPerformance(st.sessions, we.exId, session.id, session.startedAt);
  const i = we.sets.indexOf(set);
  const ref = reference(we, i, prev);
  const fields = FIELDS[we.track](we);
  const label = setName(set.kind, setNo(we.sets, i));
  const fromRef = fields.some(([f]) => shown(set, f) === '' && ref && shown(ref.set, f) !== '');
  const hint = set !== cur ? '<em class="edit">완료한 세트 수정 중</em>'
    : fromRef ? `<em>${ref.from === 'prev' ? '지난 운동' : '앞 세트'}와 같게 채움</em>` : '';
  return `<div class="wl-pad f${fields.length}" data-we="${we.id}" data-set="${set.id}">
    <div class="wl-pad-h"><b>${label}</b>${hint}${set !== cur ? `<button type="button" class="wl-pad-x" data-action="wl-sel" data-set="${cur ? cur.id : ''}">확인</button>` : ''}</div>
    <div class="wl-pad-fs">${fields.map(([f, u]) => {
      const own = shown(set, f);
      const value = own !== '' ? own : ref ? shown(ref.set, f) : '';
      const chips = chipsOf(f, we, value);
      return `<div class="wl-pf">
        <div class="wl-pf-row">
          <button type="button" class="wl-pm" data-action="set-step" data-field="${f}" data-sign="-1" aria-label="${FIELD_LABEL[f]} ${stepOf(f, we)} 줄이기">−</button>
          <label class="wl-pv"><small>${FIELD_LABEL[f]} · ${esc(u)}</small><span><input class="s-in wl-pin ${own === '' ? 'ref' : ''}" data-f="${f}" type="number" inputmode="${f === 'reps' || f === 'sec' ? 'numeric' : 'decimal'}"
            enterkeyhint="done" step="any" min="0" value="${esc(value)}" placeholder="0" aria-label="${label} ${FIELD_LABEL[f]} ${esc(u)}"></span></label>
          <button type="button" class="wl-pm" data-action="set-step" data-field="${f}" data-sign="1" aria-label="${FIELD_LABEL[f]} ${stepOf(f, we)} 늘리기">+</button>
        </div>
        ${chips && fields.length <= 2 ? `<div class="wl-chips" role="group" aria-label="${FIELD_LABEL[f]} 빠른 선택">${chips}</div>` : ''}
      </div>`;
    }).join('')}</div>
  </div>`;
}

function logTab(session, we, ex, cur, sel) {
  const st = getState();
  const prev = lastPerformance(st.sessions, we.exId, session.id, session.startedAt);
  const best = records().best.get(we.exId);
  const fields = FIELDS[we.track](we);
  const last = topSet(prev?.sets, we.track);
  const done = we.sets.filter(s => s.done).length;
  const rows = we.sets.map((s, i) => {
    const no = setNo(we.sets, i);
    const label = setName(s.kind, no);
    const pr = isPR(s, we, best);
    const ref = s.done ? null : reference(we, i, prev);
    return `<div class="wl-set ${s.done ? 'done' : ''} ${s === cur ? 'cur' : ''}${s === sel && s !== cur ? ' sel' : ''}" data-set="${s.id}">
      <button type="button" class="wl-no" data-action="set-menu" aria-expanded="false" aria-label="${label} · 세트 유형 바꾸기"><span class="kb k-${s.kind}">${setBadge(s.kind, no)}</span></button>
      <button type="button" class="wl-vals f${fields.length}" data-action="wl-sel" aria-label="${label} 값 고치기">${fields.map(([f, u], k) => `${k && fields.length === 2 ? '<span class="wl-x" aria-hidden="true">×</span>' : ''}${cell(s, f, u, ref)}`).join('')}</button>
      <button type="button" class="wl-chk" data-action="toggle-done" aria-pressed="${s.done}" aria-label="${label} 완료">${pr ? '<b>PR</b>' : icon('check')}</button>
    </div>`;
  }).join('');
  // 운동 그림이 없는 종목은 근육 그림이 겹치지 않게 근육 그림 하나만 보인다
  const art = ex ? exerciseArt(ex) : '';
  const photo = art && !art.includes('muscle-picture') ? art : '';
  return `
    <div class="wl-visual ${photo ? '' : 'solo'}">
      ${photo ? `<span class="wl-art">${photo}</span>` : ''}
      <span class="wl-muscle" role="img" aria-label="${esc(we.part)} 근육">${muscleTile(we.part)}</span>
    </div>
    <div class="wl-sethead">
      <h2>세트 기록 <small>${done}/${we.sets.length}세트</small></h2>
      <span>${last ? `지난 기록 <b>${esc(setText(last, we.track))}</b>` : '첫 기록이에요'}</span>
    </div>
    <div class="wl-sets" data-we="${we.id}">
      ${rows}
      <div class="wl-add-row">
        <button type="button" class="wl-add" data-action="add-set">${icon('plus')} 세트 추가</button>
        ${canWarmup(we) ? `<button type="button" class="wl-add wl-warm" data-action="add-warmup">${icon('plus')} 웜업 자동 추가</button>` : ''}
      </div>
    </div>
    ${we.note ? `<button type="button" class="wl-note" data-we="${we.id}" data-action="we-note">${icon('note')} ${esc(we.note)}</button>` : ''}`;
}

function infoTab(we, ex) {
  if (!ex) return '<div class="wp-empty">이 운동의 정보가 없습니다</div>';
  const best = records().best.get(ex.id);
  const bestRows = best ? [
    best.e1rm && ['추정 1RM', w(best.e1rm)], best.kg && ['최고 중량', w(best.kg)], best.reps && ['최대 반복', `${best.reps}회`],
    best.sec && ['최장 시간', secText(best.sec)], best.km && ['최장 거리', `${best.km}km`],
  ].filter(Boolean) : [];
  return `<div class="wl-info">
    ${exerciseArt(ex, true)}
    <dl class="wl-kv"><div><dt>부위</dt><dd>${esc(ex.part)}</dd></div><div><dt>기구</dt><dd>${esc(ex.equip)}</dd></div><div><dt>휴식</dt><dd>${exerciseRest(we) ? secText(exerciseRest(we)) : '끔'}</dd></div></dl>
    ${ex.primary.length || ex.secondary.length ? `<div class="wl-tags">${ex.primary.map(m => `<span class="main">${esc(m)}</span>`).join('')}${ex.secondary.map(m => `<span>${esc(m)}</span>`).join('')}</div>` : ''}
    ${ex.steps.length ? `<h3>운동 방법</h3><ol class="wl-steps">${ex.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${ex.caution ? `<h3>주의사항</h3><p>${esc(ex.caution)}</p>` : ''}
    ${bestRows.length ? `<h3>내 최고 기록</h3><dl class="wl-kv">${bestRows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
  </div>`;
}

function trendTab(session, we) {
  const st = getState();
  const series = exerciseSeries(st.sessions, we.exId);
  const key = we.track === 'wr' ? 'e1rm' : we.track === 'cardio' ? 'km' : ['hold', 'stretch'].includes(we.track) ? 'sec' : 'reps';
  const fmt = { e1rm: v => w(v), km: v => `${Math.round(v * 10) / 10}km`, sec: v => secText(Math.round(v)), reps: v => `${Math.round(v)}회` }[key];
  const points = series.filter(x => x[key] > 0).map(x => ({ x: x.date, y: x[key] }));
  const past = doneSessions(st.sessions).filter(x => x.id !== session.id)
    .map(x => ({ s: x, sets: x.exercises.filter(e => e.exId === we.exId).flatMap(e => e.sets.filter(y => y.done && y.kind !== 'W')) }))
    .filter(x => x.sets.length).slice(-6).reverse();
  return `<div class="wl-trend">
    <h3>${{ e1rm: '추정 1RM', km: '거리', sec: '최장 시간', reps: '최대 반복' }[key]} 변화</h3>
    ${lineChart(points, { fmt })}
    <h3>지난 기록</h3>
    ${past.length ? `<ul class="wl-past">${past.map(({ s, sets }) => `<li><span>${esc(s.date.slice(5).replace('-', '/'))}</span><b>${esc(setText(topSet(sets, we.track), we.track))}</b><small>${sets.length}세트</small></li>`).join('')}</ul>`
      : '<div class="wp-empty">이 운동의 지난 기록이 없습니다</div>'}
  </div>`;
}

/** 운동 전체 시간 줄: 경과 시간 · 일시정지/다시 시작 · 운동 종료·저장 */
function sessionBar(clockText, paused) {
  return `<div class="wl-bar" role="group" aria-label="운동 전체">
    <span class="wl-clock"><i class="wl-dot" aria-hidden="true"></i><span data-clock="elapsed">${clockText}</span><small>${paused ? '일시정지 중' : '운동 시간'}</small></span>
    <button type="button" class="wl-pause" data-action="wl-pause" aria-pressed="${paused}">${icon(paused ? 'play' : 'pause')}<span>${paused ? '다시 시작' : '일시정지'}</span></button>
    <button type="button" class="wl-end" data-action="finish">${icon('check')}<span>종료·저장</span></button>
  </div>`;
}

/**
 * 진행 중 운동의 기록 화면. 머리줄·운동 바꾸기·탭·아래 고정 버튼까지 그린다.
 * @param {{tab: 'log'|'info'|'trend', clockText: string, paused: boolean, backHref: string}} o
 */
export function exercisePage(session, focusId, { tab = 'log', clockText = '', paused = false, sel = null } = {}) {
  const list = session.exercises;
  if (!list.length) {
    return `<header class="wl-top ${paused ? 'paused' : ''}"><a href="#/training?pick=1" class="wl-back" aria-label="운동 고르기">${icon('back')}<span>운동 고르기</span></a>
      <div class="wl-title"><b>${esc(session.name)}</b></div>
      <button type="button" class="wl-ic" data-action="wl-menu" aria-label="운동 메뉴">${icon('dots')}</button>
      ${sessionBar(clockText, paused)}</header>
      <div class="wp-empty">아직 고른 운동이 없습니다</div>
      <div class="wl-foot"><div class="wl-btns"><a href="#/training?pick=1" class="btn primary big wl-go">${icon('plus')} 운동 고르기</a></div></div>`;
  }
  const idx = focusIndex(session, focusId);
  const we = list[idx];
  const ex = exById(we.exId);
  const cur = we.sets.find(s => !s.done) || null;
  // 표에서 고른 세트(완료한 세트 고치기) → 없으면 지금 세트를 아래 입력 패드로 고친다
  const padSet = we.sets.find(s => s.id === sel) || cur;
  const bp = bodyPartOf(ex || we);
  const back = bp ? `#/training?part=${bp.id}` : '#/training?pick=1';
  const nextIdx = list.findIndex((x, i) => i !== idx && x.sets.some(s => !s.done));
  const lastOfAll = cur && nextIdx < 0 && we.sets.filter(s => !s.done).length === 1;
  const group = groupOf(session, we);
  const chain = cur && group.length ? nextInRound(session, we) : null; // 이 세트를 마치면 쉬지 않고 넘어갈 운동
  const rest = cur && !chain ? (cur.rest ?? exerciseRest(we)) : 0;
  const ssBar = group.length ? `<div class="ss-bar" data-we="${we.id}"><b>슈퍼세트 ${groupLetter(session, we)}</b><span>${group.map(x => `<i class="${x === we ? 'on' : ''}">${esc(x.name)}</i>`).join('<span aria-hidden="true">→</span>')}</span><small>${chain ? '이 세트 끝나면 바로 다음 운동' : '이 세트 끝나면 휴식'}</small></div>` : '';
  const tabs = [['log', '기록'], ['info', '정보'], ['trend', '기록 추이']];
  return `
    <header class="wl-top ${paused ? 'paused' : ''}">
      <a href="${back}" class="wl-back" aria-label="${esc(bp?.ko || '')} 운동 목록으로 (운동은 계속 이어져요)">${icon('back')}<span>${esc(bp?.ko || '운동')} 목록</span></a>
      <div class="wl-title"><b>${esc(we.name)}</b>${list.length > 1 ? `<small>${idx + 1}/${list.length} 종목</small>` : ''}</div>
      <button type="button" class="wl-ic" data-action="wl-menu" aria-label="운동 메뉴">${icon('dots')}</button>
      ${sessionBar(clockText, paused)}
    </header>
    ${list.length > 1 ? `<nav class="wl-exs" aria-label="오늘 운동">${list.map((x, i) => {
      const d = x.sets.filter(s => s.done).length;
      const L = groupLetter(session, x);
      return `<button type="button" class="${i === idx ? 'on' : ''} ${d && d === x.sets.length ? 'ok' : ''} ${L ? 'ss' : ''}" data-action="focus-go" data-v="${i}" aria-current="${i === idx}">${L ? `<em aria-label="슈퍼세트 ${L}">${L}</em>` : ''}${esc(x.name)}<small>${d}/${x.sets.length}</small></button>`;
    }).join('')}</nav>` : ''}
    <div class="wl-tabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}" data-action="wl-tab" data-v="${k}">${l}</button>`).join('')}</div>
    ${ssBar}
    <div class="wl-body">${tab === 'info' ? infoTab(we, ex) : tab === 'trend' ? trendTab(session, we) : logTab(session, we, ex, cur, padSet)}</div>
    <div class="wl-foot ${tab === 'log' && padSet ? 'has-pad' : ''}">
      ${tab === 'log' && padSet ? padHtml(session, we, padSet, cur) : ''}
      <div class="wl-btns" data-we="${we.id}" ${cur ? `data-set="${cur.id}"` : ''}>
      ${cur ? `<button type="button" class="btn primary big wl-go" data-action="wl-done">${chain ? `세트 완료 · ${esc(chain.name)} ${icon('chevron')}` : `${icon(rest > 0 && !lastOfAll ? 'timer' : 'check')} ${lastOfAll ? '마지막 세트 완료' : rest > 0 ? '세트 완료하고 휴식하기' : '세트 완료'}`}</button>`
        : `<a href="${back}" class="btn ghost big wl-more">${icon('plus')} 운동 추가</a>
          ${nextIdx >= 0 ? `<button type="button" class="btn primary big wl-go" data-action="focus-go" data-v="${nextIdx}">다음 운동 ${icon('chevron')}</button>`
            : `<button type="button" class="btn primary big wl-go" data-action="finish">${icon('check')} 운동 완료</button>`}`}
      </div>
    </div>`;
}
