import { esc, fmt } from '../utils/dom.js';
import { todayKey, nowTime, shortDate } from '../utils/date.js';
import { BODY_PARTS, EXERCISES, partOf } from '../data/exercises.js';
import { ENTRY_TYPES, INTENSITIES } from '../data/entryTypes.js';
import { icon, toast } from '../ui/components.js';
import { actions } from '../state.js';
import { entryList } from './shared.js';

// 화면 로컬 상태 (입력 중인 초안) — 메뉴를 오가도 유지된다
const ui = {
  mode: 'workout',
  part: '가슴',
  name: '',
  sets: [{ kg: '', reps: '' }],
  minutes: '',
  intensity: '보통',
  note: '',
  recType: 'sleep',
};

// ---------- 휴식 타이머 (화면 재렌더와 무관하게 동작) ----------
const timer = { end: 0, total: 0, id: null };
function tick() {
  const el = document.getElementById('rest-display');
  const left = Math.max(0, Math.ceil((timer.end - Date.now()) / 1000));
  if (el) {
    el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    el.closest('.rest-timer')?.classList.toggle('running', left > 0);
    el.closest('.rest-timer')?.style.setProperty('--p', timer.total ? left / timer.total : 0);
  }
  if (left <= 0 && timer.id) {
    clearInterval(timer.id);
    timer.id = null;
    navigator.vibrate?.([200, 100, 200]);
    toast('⏱ 휴식 종료 — 다음 세트!', 'lime');
  }
}
function startTimer(sec) {
  timer.total = sec;
  timer.end = Date.now() + sec * 1000;
  clearInterval(timer.id);
  timer.id = setInterval(tick, 250);
  tick();
}
function stopTimer() {
  clearInterval(timer.id);
  timer.id = null;
  timer.end = 0;
  tick();
}

// ---------- 초안 동기화 ----------
function syncDraft(root) {
  const f = root.querySelector('#workout-form');
  if (!f) return;
  ui.sets = [...f.querySelectorAll('.set-row')].map(r => ({ kg: r.querySelector('[name=kg]').value, reps: r.querySelector('[name=reps]').value }));
  ui.minutes = f.elements.minutes.value;
  ui.note = f.elements.note.value;
  const custom = f.elements.customName.value.trim();
  if (custom) ui.name = custom;
  else if (!EXERCISES[ui.part].includes(ui.name)) ui.name = '';
}

function lastRecord(entries, name) {
  return entries.filter(e => e.type === 'workout' && e.data.name === name && e.data.sets?.length)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
}

function setsSummary(sets) {
  return sets.map(s => (+s.kg > 0 ? `${+s.kg}×${+s.reps}` : `${+s.reps}회`)).join(' · ');
}

// ---------- 렌더 ----------
function workoutForm(state) {
  const list = EXERCISES[ui.part];
  const isCustom = ui.name && !list.includes(ui.name);
  const last = ui.name ? lastRecord(state.entries, ui.name) : null;
  const best = ui.name ? state.game.prs.filter(p => p.name === ui.name).pop() : null;

  return `<form id="workout-form" class="panel form-panel" autocomplete="off">
    <header class="panel-head"><span class="hud-label">STEP 1 · 부위</span></header>
    <div class="chips scroll-x" role="group" aria-label="운동 부위">
      ${BODY_PARTS.map(p => `<button type="button" class="chip ${p === ui.part ? 'active' : ''}" data-action="part" data-v="${p}">${p}</button>`).join('')}
    </div>

    <header class="panel-head"><span class="hud-label">STEP 2 · 종목</span></header>
    <div class="chips wrap" role="group" aria-label="운동 종목">
      ${list.map(n => `<button type="button" class="chip ${n === ui.name ? 'active' : ''}" data-action="exercise" data-v="${esc(n)}">${esc(n)}</button>`).join('')}
    </div>
    <input name="customName" class="input" placeholder="목록에 없으면 직접 입력" value="${isCustom ? esc(ui.name) : ''}" maxlength="40">

    ${last ? `<div class="last-rec">
        <div><span class="hud-label">지난 기록 · ${shortDate(last.date)}</span><div class="last-sets">${esc(setsSummary(last.data.sets))}</div>
        ${best ? `<div class="tile-sub">최근 PR: 추정 1RM ${best.value.toFixed(1)}${best.unit}</div>` : ''}</div>
        <button type="button" class="btn ghost sm" data-action="load-last" data-id="${last.id}">불러오기</button>
      </div>` : ''}

    <header class="panel-head"><span class="hud-label">STEP 3 · 세트</span><span class="muted sm">중량 0 = 맨몸</span></header>
    <div class="sets">
      <div class="set-head"><span>SET</span><span>kg</span><span>회</span><span></span></div>
      ${ui.sets.map((s, i) => `<div class="set-row">
          <span class="set-no">${i + 1}</span>
          <input name="kg" class="input num" type="number" inputmode="decimal" step="0.5" min="0" max="500" value="${esc(s.kg)}" aria-label="${i + 1}세트 중량">
          <input name="reps" class="input num" type="number" inputmode="numeric" min="1" max="100" value="${esc(s.reps)}" aria-label="${i + 1}세트 횟수">
          <button type="button" class="icon-btn" data-action="del-set" data-i="${i}" aria-label="${i + 1}세트 삭제" ${ui.sets.length < 2 ? 'disabled' : ''}>${icon('x')}</button>
        </div>`).join('')}
      <button type="button" class="btn ghost add-set" data-action="add-set">${icon('plus')} 세트 추가 <small>(이전 세트 복사)</small></button>
    </div>

    <div class="grid-2">
      <label class="field">운동 시간(분)<input name="minutes" class="input num" type="number" inputmode="numeric" min="1" max="240" placeholder="자동: 세트×3분" value="${esc(ui.minutes)}"></label>
      <div class="field">강도
        <div class="seg" role="group" aria-label="강도">${INTENSITIES.map(v => `<button type="button" class="${v === ui.intensity ? 'active' : ''}" data-action="intensity" data-v="${v}">${v}</button>`).join('')}</div>
      </div>
    </div>
    <label class="field">메모<input name="note" class="input" maxlength="100" placeholder="자세, 컨디션 등" value="${esc(ui.note)}"></label>
    <details class="when"><summary>날짜·시간 변경 (지난 수련 기록)</summary>
      <div class="grid-2"><input name="date" type="date" class="input" value="${todayKey()}" max="${todayKey()}"><input name="time" type="time" class="input" value="${nowTime()}"></div>
    </details>
    <button type="submit" class="btn primary big">${icon('bolt')} 수련 완료</button>
  </form>`;
}

function recoveryForm() {
  const types = Object.entries(ENTRY_TYPES).filter(([k]) => k !== 'workout');
  const t = ENTRY_TYPES[ui.recType];
  return `<section class="panel form-panel">
    <header class="panel-head"><span class="hud-label">RECOVERY · CONDITION</span><span class="muted sm">휴식·회복도 정식 미션</span></header>
    <div class="chips wrap">${types.map(([k, v]) => `<button type="button" class="chip ${k === ui.recType ? 'active' : ''}" data-action="rec-type" data-v="${k}">${v.icon} ${v.label}</button>`).join('')}</div>
    <div class="quick-row">
      <button type="button" class="btn ghost" data-action="quick-water">💧 물 +1컵</button>
      <button type="button" class="btn ghost" data-action="quick-sleep">😴 7시간 숙면</button>
    </div>
    <form id="rec-form" autocomplete="off">
      <div class="grid-2">
        ${t.fields.map(f => {
          const attrs = `name="${f.k}" ${f.required ? 'required' : ''} ${f.min != null ? `min="${f.min}"` : ''} ${f.type === 'number' ? `step="${f.step || 'any'}" inputmode="decimal"` : ''} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.value != null ? `value="${f.value}"` : ''}`;
          const input = f.type === 'select'
            ? `<select class="input" ${attrs}>${f.options.map(o => `<option>${esc(o)}</option>`).join('')}</select>`
            : `<input class="input" type="${f.type}" ${attrs}>`;
          return `<label class="field ${f.wide ? 'wide' : ''}">${esc(f.label)}${input}</label>`;
        }).join('')}
      </div>
      <button type="submit" class="btn primary">${t.icon} ${t.label} 기록</button>
    </form>
  </section>`;
}

export function render(root, state) {
  const { entries, game } = state;
  const today = entries.filter(e => e.date === game.today).sort((a, b) => (b.time || '').localeCompare(a.time || ''));
  const s = game.todayDay.summary;

  root.innerHTML = `
  <div class="page-head">
    <div><span class="hud-label">TRAINING LOG</span><h1>수련 기록</h1></div>
    <div class="head-stats"><span><b>${s.sets}</b>세트</span><span><b>${s.minutes}</b>분</span><span><b>${fmt(s.volume)}</b>kg</span></div>
  </div>

  <div class="seg big-seg" role="tablist">
    <button type="button" role="tab" aria-selected="${ui.mode === 'workout'}" class="${ui.mode === 'workout' ? 'active' : ''}" data-action="mode" data-v="workout">🏋️ 운동</button>
    <button type="button" role="tab" aria-selected="${ui.mode === 'recovery'}" class="${ui.mode === 'recovery' ? 'active' : ''}" data-action="mode" data-v="recovery">🌙 회복·컨디션</button>
  </div>

  <div class="training-grid">
    <div>${ui.mode === 'workout' ? workoutForm(state) : recoveryForm()}</div>
    <div class="side-col">
      <section class="panel rest-timer ${timer.id ? 'running' : ''}" aria-label="휴식 타이머">
        <header class="panel-head"><span class="hud-label">${icon('timer')} REST TIMER</span></header>
        <div class="rest-display" id="rest-display" aria-live="off">0:00</div>
        <div class="rest-btns">
          ${[60, 90, 120, 180].map(sec => `<button type="button" class="btn ghost sm" data-action="timer" data-v="${sec}">${sec < 120 ? `${sec}초` : `${sec / 60}분`}</button>`).join('')}
          <button type="button" class="btn ghost sm" data-action="timer-stop">정지</button>
        </div>
      </section>

      <section class="panel">
        <header class="panel-head"><span class="hud-label">TODAY · ${today.length}건</span><span class="muted sm">+${game.todayXp.earned} EXP</span></header>
        ${entryList(today, game, { empty: '오늘 기록이 아직 없다. 첫 세트를 기록하자!' })}
      </section>

      <section class="panel soon">
        <header class="panel-head"><span class="hud-label">MY ROUTINE</span><span class="tag">2단계</span></header>
        <div class="tile-sub">자주 하는 종목 묶음을 루틴으로 저장하고 한 번에 불러오는 기능이 추가될 예정이다.</div>
      </section>
    </div>
  </div>`;
  tick();
}

export function onAction(action, el, root, state) {
  switch (action) {
    case 'mode': syncDraft(root); ui.mode = el.dataset.v; break;
    case 'part': syncDraft(root); ui.part = el.dataset.v; if (partOf(ui.name) && !EXERCISES[ui.part].includes(ui.name)) ui.name = ''; break;
    case 'exercise': syncDraft(root); ui.name = el.dataset.v; root.querySelector('[name=customName]').value = ''; break;
    case 'intensity': syncDraft(root); ui.intensity = el.dataset.v; break;
    case 'add-set': {
      syncDraft(root);
      const prev = ui.sets[ui.sets.length - 1] || { kg: '', reps: '' };
      if (ui.sets.length < 30) ui.sets.push({ ...prev });
      break;
    }
    case 'del-set': syncDraft(root); ui.sets.splice(+el.dataset.i, 1); break;
    case 'load-last': {
      syncDraft(root);
      const e = state.entries.find(x => x.id === el.dataset.id);
      if (e) { ui.sets = e.data.sets.map(s => ({ kg: String(s.kg ?? ''), reps: String(s.reps ?? '') })); toast('지난 기록을 불러왔다'); }
      break;
    }
    case 'timer': startTimer(+el.dataset.v); return false;
    case 'timer-stop': stopTimer(); return false;
    case 'rec-type': ui.recType = el.dataset.v; break;
    case 'quick-water': actions.addEntry('water', { cups: 1 }); toast('💧 물 +1컵'); return false;
    case 'quick-sleep': actions.addEntry('sleep', { hours: 7, quality: '좋음' }); toast('😴 수면 7시간 기록'); return false;
    default: return false;
  }
  return true; // 다시 그리기
}

export function onSubmit(form, root) {
  if (form.id === 'workout-form') {
    syncDraft(root);
    const name = ui.name.trim();
    if (!name) { toast('종목을 선택하거나 입력하자', 'warn'); return; }
    const sets = ui.sets.map(s => ({ kg: +s.kg || 0, reps: +s.reps || 0 })).filter(s => s.reps > 0);
    const minutes = +ui.minutes || 0;
    if (!sets.length && !minutes) { toast('세트(횟수) 또는 운동 시간을 입력하자', 'warn'); return; }
    const data = { part: partOf(name) || ui.part, name, sets, intensity: ui.intensity };
    if (minutes) data.minutes = minutes;
    if (ui.note.trim()) data.note = ui.note.trim();
    const date = form.elements.date.value || todayKey();
    const time = form.elements.time.value || nowTime();
    // 초안을 먼저 비운 뒤 저장 → 저장 직후 다시 그려질 때 빈 폼이 보인다
    ui.sets = [{ kg: '', reps: '' }];
    ui.minutes = ''; ui.note = '';
    actions.addEntry('workout', data, date, time);
    toast(`🏋️ ${name} 기록 완료`, 'lime');
    startTimer(90);
    return;
  }
  if (form.id === 'rec-form') {
    const t = ENTRY_TYPES[ui.recType];
    const data = {};
    t.fields.forEach(f => {
      const v = form.elements[f.k].value.trim();
      if (v !== '') data[f.k] = f.type === 'number' ? +v : v;
    });
    actions.addEntry(ui.recType, data);
    toast(`${t.icon} ${t.label} 기록 완료`);
  }
}
