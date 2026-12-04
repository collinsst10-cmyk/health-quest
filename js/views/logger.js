// 세트 기록기 — 진행 중 운동(active)과 지난 기록 편집(draft)이 같은 UI를 쓴다.
// 입력은 즉시 저장되고(화면은 다시 그리지 않음), 구조 변경(세트 추가·완료 등)만 다시 그린다.
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { choose, promptSheet, confirmSheet } from '../ui/sheet.js';
import { openLibrary } from './library.js';
import { getState, sessionActions as A, records, exById, exerciseRest } from '../workout/state.js';
import { lastPerformance, isFilled, e1rm } from '../workout/calc.js';
import { exerciseArt } from '../ui/exerciseArt.js';
import { toW, fromW, toD, fromD, unit, distUnit, setText, partTag, SET_KINDS, secText, w } from '../ui/format.js';
import { cardioFields } from '../data/bodyParts.js';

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
  for (let k = i - 1; k >= 0; k--) if (isFilled(we.sets[k], we.track)) return { from: 'above', set: we.sets[k] };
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
    <button type="button" class="s-kind" data-action="set-menu" aria-label="${i + 1}번째 세트 옵션 (${kind.label})">${s.kind === 'N' ? label : kind.short}${sub ? `<small>${sub}</small>` : ''}</button>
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
  let n = 0;
  const done = we.sets.filter(s => s.done).length;
  return `<article class="wex ${done && done === we.sets.length ? 'all-done' : ''}" data-we="${we.id}" data-sort-item>
    <header class="wex-head">
      <button type="button" class="drag-h" data-drag aria-label="순서 변경 (끌어서 이동)">${icon('drag')}</button>
      <button type="button" class="wex-title" data-action="we-info">
        ${exById(we.exId) ? `<span class="logger-art">${exerciseArt(exById(we.exId))}</span>` : ''}
        <b>${esc(we.name)}</b>
        <span>${partTag(we.part)}${prev ? `<small>지난 ${esc(prev.session.date.slice(5).replace('-', '/'))}</small>` : '<small>첫 기록</small>'}</span>
      </button>
      <span class="wex-count">${done}/${we.sets.length}</span>
      <button type="button" class="icon-btn" data-action="we-menu" aria-label="${esc(we.name)} 메뉴">${icon('dots')}</button>
    </header>
    ${we.note ? `<button type="button" class="wex-note" data-action="we-note">${icon('note')} ${esc(we.note)}</button>` : ''}
    <div class="sgrid f${fields.length}">
      <div class="shead"><span>세트</span><span>이전</span>${fields.map(([, u]) => `<span>${esc(u)}</span>`).join('')}<span>${icon('check')}</span></div>
      ${we.sets.map((s, i) => setRow(we, s, i, prev, t, best, s.kind === 'W' ? 'W' : ++n)).join('')}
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
      const f = el.dataset.field;
      const ref = reference(we, we.sets.indexOf(set), lastPerformance(getState().sessions, we.exId, session.id, session.startedAt));
      const start = shown(set, f) || shown(ref?.set, f) || 0;
      const settings = getState().settings;
      const equipment = exById(we.exId)?.equip;
      const step = f === 'kg' ? settings.equipmentSteps?.[equipment] || settings.weightStep : settings.repStep;
      A.updateSet(t, weId, setId, parse(f, Math.round((+start + +el.dataset.sign * step) * 100) / 100), false);
      return true;
    }
    case 'add-set': A.addSet(t, weId); return true;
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
    case 'set-menu': setMenu(t, we, set); return true;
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
  return true;
}

export function loggerSort(t, from, to) { A.moveExercise(t, from, to); }

async function setMenu(t, we, set) {
  const v = await choose('세트 옵션', [
    ...Object.entries(SET_KINDS).map(([k, x]) => ({ label: x.label, value: `kind:${k}`, active: set.kind === k, hint: x.short })),
    { sep: true },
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

async function exerciseMenu(t, we, session) {
  const i = session.exercises.indexOf(we);
  const v = await choose(we.name, [
    { label: we.note ? '메모 수정' : '메모 추가', value: 'note', icon: 'note' },
    { label: '운동 교체', value: 'swap', icon: 'swap' },
    ...(t === 'active' ? [{ label: '휴식 시간', value: 'rest', icon: 'timer', hint: exerciseRest(we) ? secText(exerciseRest(we)) : '끔' }] : []),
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
