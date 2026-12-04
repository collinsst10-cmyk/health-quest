// ROUTINE — 루틴 생성·수정·삭제·복제, 요일 배정, 즐겨찾기, 공유 코드
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { choose, confirmSheet, promptSheet } from '../ui/sheet.js';
import { openLibrary } from './library.js';
import { routineCard } from './training.js';
import { getState, routines as R, workout, exById, ROUTINE_COLORS } from '../workout/state.js';
import { estimateMinutes, doneSessions } from '../workout/calc.js';
import { sessionRow } from './shared.js';
import { partTag, secText, toW, fromW, unit, distUnit } from '../ui/format.js';
import { shareText } from '../ui/share.js';
import { DOW } from '../utils/date.js';

const ui = { edit: null, isNew: false };
const WEEK = [1, 2, 3, 4, 5, 6, 0];

const TEMPLATES = [
  ['PUSH', '#329F87', ['bench-press', 'overhead-press', 'incline-db-press', 'lateral-raise', 'triceps-pushdown']],
  ['PULL', '#5B9BD5', ['deadlift', 'pull-up', 'barbell-row', 'seated-row', 'face-pull', 'barbell-curl']],
  ['LEGS', '#E7AE91', ['squat', 'romanian-deadlift', 'leg-press', 'leg-curl', 'calf-raise', 'hanging-leg-raise']],
  ['UPPER', '#9C89D9', ['bench-press', 'barbell-row', 'db-shoulder-press', 'lat-pulldown', 'db-curl', 'triceps-pushdown']],
  ['LOWER', '#E3A12F', ['squat', 'romanian-deadlift', 'bulgarian-split-squat', 'leg-extension', 'leg-curl', 'calf-raise']],
  ['FULL BODY', '#D9707A', ['squat', 'bench-press', 'barbell-row', 'overhead-press', 'plank']],
];

/** 부위 선택 말고 다른 방법으로 시작: 빈 운동·종목 골라서·최근 운동 다시 하기·운동 도감 (운동 탭 첫 화면에서 옮겨 왔다) */
function startOptions(st) {
  const recent = doneSessions(st.sessions).slice(-5).reverse();
  return `
  <section class="panel quick-start">
    <button type="button" class="qs-btn primary" data-action="start-free">${icon('play')}<span><b>빈 운동 시작</b><small>하면서 종목 추가</small></span></button>
    <button type="button" class="qs-btn" data-action="start-pick">${icon('plus')}<span><b>종목 골라서 시작</b><small>여러 종목 한 번에</small></span></button>
  </section>
  <section class="block">
    <h2 class="block-title">최근 운동 다시 하기 <button type="button" class="btn ghost sm" data-action="library">${icon('search')} 운동 도감</button></h2>
    ${recent.length ? `<div class="list-card">${recent.map(s => `<div class="repeat-row">${sessionRow(s, { href: `#/history?id=${encodeURIComponent(s.id)}` })}<button type="button" class="btn ghost sm" data-action="repeat" data-id="${esc(s.id)}">다시 하기</button></div>`).join('')}</div>`
      : '<div class="empty-card">완료한 운동이 아직 없습니다</div>'}
  </section>`;
}

function listView(st) {
  const sorted = [...st.routines].sort((a, b) => (b.fav - a.fav) || a.name.localeCompare(b.name));
  return `
  <div class="page-head"><h1>루틴·최근 운동</h1>
    <div class="head-actions">
      <button type="button" class="btn ghost sm" data-action="import">${icon('download')} 코드로 가져오기</button>
      <button type="button" class="btn primary sm" data-action="new">${icon('plus')} 새 루틴</button>
    </div>
  </div>
  ${st.active ? '' : startOptions(st)}

  <section class="panel week-plan">
    <h2 class="block-title">요일별 계획</h2>
    <div class="wp-grid">${WEEK.map(d => {
      const list = st.routines.filter(r => r.days?.includes(d));
      return `<div class="wp-day ${new Date().getDay() === d ? 'today' : ''}"><span>${DOW[d]}</span>${list.length ? list.map(r => `<b style="--rc:${r.color}">${esc(r.name)}</b>`).join('') : '<small>휴식</small>'}</div>`;
    }).join('')}</div>
  </section>

  ${sorted.length ? `<div class="rgrid">${sorted.map(r => `<div class="rwrap">${routineCard(r)}<button type="button" class="icon-btn rmenu" data-action="menu" data-id="${r.id}" aria-label="${esc(r.name)} 메뉴">${icon('dots')}</button><button type="button" class="rc-click" data-action="edit" data-id="${r.id}" aria-label="${esc(r.name)} 편집"></button></div>`).join('')}</div>`
    : '<div class="empty-card">저장된 루틴이 없습니다. 새로 만들거나 아래 기본 루틴에서 골라 시작하세요.</div>'}

  <section class="block">
    <h2 class="block-title">기본 루틴 <span class="muted sm">선택해서 내 루틴에 추가</span></h2>
    <div class="tpl-grid">${TEMPLATES.map(([n, c, ids], i) => `<button type="button" class="tpl" data-action="template" data-i="${i}" style="--rc:${c}"><b>${n}</b><small>${[...new Set(ids.map(id => exById(id)?.part))].join(' · ')}</small><span>${ids.length}종목</span></button>`).join('')}</div>
  </section>`;
}

function itemRow(it, i) {
  const ex = exById(it.exId);
  if (!ex) return '';
  const tr = ex.track;
  const repsLabel = tr === 'hold' || tr === 'stretch' ? '초' : tr === 'cardio' ? '분' : '회';
  const kgOk = ['wr', 'bw', 'assist'].includes(tr);
  return `<li class="ri" data-sort-item data-i="${i}">
    <button type="button" class="drag-h" data-drag aria-label="순서 변경">${icon('drag')}</button>
    <div class="ri-main">
      <div class="ri-title"><b>${esc(ex.ko)}</b>${partTag(ex.part)}</div>
      <div class="ri-fields">
        <label><small>세트</small><input id="ri-${it.id}-sets" class="input num" type="number" inputmode="numeric" min="1" max="20" data-k="sets" value="${esc(it.sets ?? '')}"></label>
        ${kgOk ? `<label><small>${tr === 'bw' ? '+' : tr === 'assist' ? '보조 ' : ''}${unit()}</small><input id="ri-${it.id}-kg" class="input num" type="number" inputmode="decimal" step="any" min="0" data-k="kg" value="${esc(it.kg == null ? '' : toW(it.kg))}" placeholder="—"></label>` : ''}
        <label><small>${repsLabel}</small><input id="ri-${it.id}-reps" class="input num" type="number" inputmode="numeric" min="0" data-k="reps" value="${esc(it.reps ?? '')}" placeholder="—"></label>
        ${tr === 'cardio' ? `<label class="muted sm">${distUnit()}은 운동 중 입력</label>` : ''}
        <label><small>휴식</small><select class="input" data-k="rest"><option value="" ${it.rest == null ? 'selected' : ''}>기본값</option>${[0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300].map(s => `<option value="${s}" ${it.rest === s ? 'selected' : ''}>${s ? secText(s) : '없음'}</option>`).join('')}</select></label>
      </div>
    </div>
    <button type="button" class="icon-btn" data-action="item-del" aria-label="${esc(ex.ko)} 삭제">${icon('x')}</button>
  </li>`;
}

function editView(st) {
  const r = ui.edit;
  return `
  <div class="page-head"><button type="button" class="link back-link" data-action="cancel">${icon('back')} 루틴</button>
    <div class="head-actions">${ui.isNew ? '' : `<button type="button" class="btn ghost sm danger-text" data-action="delete">${icon('trash')} 삭제</button>`}<button type="button" class="btn primary sm" data-action="save">저장</button></div>
  </div>
  <div class="routine-edit">
    <section class="panel">
      <label class="field">루틴 이름<input id="r-name" class="input big-in" maxlength="30" placeholder="예: PUSH A" value="${esc(r.name)}" data-rk="name"></label>
      <div class="field">대표 색상<div class="swatches">${ROUTINE_COLORS.map(c => `<button type="button" class="sw ${r.color === c ? 'on' : ''}" style="--c:${c}" data-action="color" data-v="${c}" aria-label="색상 ${c}"></button>`).join('')}</div></div>
      <div class="field">요일 배정<div class="day-toggle">${WEEK.map(d => `<button type="button" class="${r.days.includes(d) ? 'on' : ''}" data-action="day" data-v="${d}" aria-pressed="${r.days.includes(d)}">${DOW[d]}</button>`).join('')}</div></div>
      <label class="check-line"><input type="checkbox" data-rk="fav" ${r.fav ? 'checked' : ''}> 즐겨찾기</label>
      <div class="rc-nums"><span><b>${r.items.length}</b>종목</span><span><b>${r.items.reduce((n, it) => n + (+it.sets || 0), 0)}</b>세트</span><span>예상 <b>${estimateMinutes(r.items, st.settings.restDefault)}</b>분</span></div>
    </section>
    <section class="panel">
      <h2 class="block-title">운동 종목</h2>
      ${r.items.length ? `<ol class="ri-list" data-sort="items">${r.items.map(itemRow).join('')}</ol>` : '<div class="empty">운동을 추가하세요</div>'}
      <button type="button" class="btn ghost big" data-action="add-items">${icon('plus')} 운동 추가</button>
    </section>
  </div>`;
}

export function render(root, st) {
  root.innerHTML = ui.edit ? editView(st) : listView(st);
}

export function onEnter(params, st) {
  const id = params.get('edit');
  if (id) { const r = st.routines.find(x => x.id === id); if (r) { ui.edit = structuredClone(r); ui.isNew = false; } }
}

function begin(opts) {
  const r = workout.start(opts);
  if (r.ok) location.hash = '#/training';
  else toast(r.reason === 'active' ? '진행 중인 운동이 있습니다' : '운동을 시작할 수 없습니다', 'warn');
}
const startRoutine = id => begin({ routineId: id });

async function menu(id, st, root) {
  const r = st.routines.find(x => x.id === id);
  const v = await choose(r.name, [
    { label: '운동 시작', value: 'start', icon: 'play' },
    { label: '편집', value: 'edit', icon: 'edit' },
    { label: r.fav ? '즐겨찾기 해제' : '즐겨찾기', value: 'fav', icon: 'star' },
    { label: '복제', value: 'dup', icon: 'copy' },
    { label: '공유 코드 복사', value: 'share', icon: 'share' },
    { sep: true },
    { label: '삭제', value: 'del', icon: 'trash', danger: true },
  ]);
  if (v === 'start') startRoutine(id);
  else if (v === 'edit') { ui.edit = structuredClone(r); ui.isNew = false; render(root, getState()); }
  else if (v === 'fav') R.toggleFav(id);
  else if (v === 'dup') { const c = R.duplicate(id); toast(`「${c.name}」 생성`); }
  else if (v === 'share') shareText(`용원헬스 루틴 「${r.name}」\n앱의 루틴 > 코드로 가져오기에 붙여 넣으세요.\n${R.toCode(id)}`, r.name);
  else if (v === 'del' && await confirmSheet('루틴 삭제', `「${r.name}」을 삭제할까요? 지난 운동 기록은 유지됩니다.`, { ok: '삭제', danger: true })) R.remove(id);
}

export function onAction(action, el, root, st) {
  const r = ui.edit;
  switch (action) {
    case 'new': ui.edit = R.blank(); ui.isNew = true; return true;
    case 'edit': ui.edit = structuredClone(st.routines.find(x => x.id === el.dataset.id)); ui.isNew = false; window.scrollTo(0, 0); return true;
    case 'menu': menu(el.dataset.id, st, root); return false;
    case 'start-routine': startRoutine(el.dataset.id); return false;
    case 'start-free': begin({}); return false;
    case 'start-pick': openLibrary({ mode: 'pick', title: '시작할 운동 선택', onPick: ids => begin({ exIds: ids }) }); return false;
    case 'repeat': begin({ fromSessionId: el.dataset.id }); return false;
    case 'library': openLibrary({ mode: 'browse' }); return false;
    case 'template': {
      const [n, c, ids] = TEMPLATES[+el.dataset.i];
      const t = R.blank();
      t.name = n; t.color = c;
      t.items = ids.filter(exById).map(id => R.item(id));
      ui.edit = t; ui.isNew = true;
      window.scrollTo(0, 0);
      return true;
    }
    case 'import':
      promptSheet('루틴 코드 가져오기', { placeholder: 'ZTR1.로 시작하는 코드 또는 공유받은 메시지 전체', multiline: true, ok: '가져오기', maxlength: 20000 }).then(v => {
        if (v == null) return;
        const got = R.fromCode(v);
        toast(got ? `「${got.name}」 루틴을 가져왔습니다` : '올바른 루틴 코드가 아닙니다', got ? '' : 'warn');
      });
      return false;
    // ---- 편집 ----
    case 'cancel': ui.edit = null; history.replaceState(null, '', '#/routine'); return true;
    case 'color': r.color = el.dataset.v; return true;
    case 'day': { const d = +el.dataset.v; r.days = r.days.includes(d) ? r.days.filter(x => x !== d) : [...r.days, d]; return true; }
    case 'add-items':
      openLibrary({ mode: 'pick', onPick: ids => { ids.forEach(id => r.items.push(R.item(id))); render(root, getState()); } });
      return false;
    case 'item-del': r.items.splice(+el.closest('[data-i]').dataset.i, 1); return true;
    case 'save': {
      if (!r.name.trim()) { toast('루틴 이름을 입력하세요', 'warn'); root.querySelector('#r-name')?.focus(); return false; }
      if (!r.items.length) { toast('운동을 1개 이상 추가하세요', 'warn'); return false; }
      R.save(r); ui.edit = null; history.replaceState(null, '', '#/routine'); toast('루틴을 저장했습니다');
      return true;
    }
    case 'delete':
      confirmSheet('루틴 삭제', `「${r.name}」을 삭제할까요? 지난 운동 기록은 유지됩니다.`, { ok: '삭제', danger: true }).then(ok => {
        if (ok) { R.remove(r.id); ui.edit = null; render(root, getState()); }
      });
      return false;
    default: return false;
  }
}

export function onInput(el) {
  const r = ui.edit;
  if (!r) return;
  if (el.dataset.rk === 'name') r.name = el.value;
  if (el.dataset.rk === 'fav') r.fav = el.checked;
  const k = el.dataset.k;
  if (k) {
    const it = r.items[+el.closest('[data-i]').dataset.i];
    const v = el.value === '' ? null : Math.max(0, +el.value);
    if (k === 'kg') it.kg = v == null ? null : fromW(v);
    else if (k === 'sets') it.sets = v == null ? null : Math.min(20, Math.round(v));
    else it[k] = v;
  }
}

export function onSort(name, from, to) {
  if (name !== 'items' || !ui.edit) return;
  const [x] = ui.edit.items.splice(from, 1);
  ui.edit.items.splice(to, 0, x);
  return true;
}
