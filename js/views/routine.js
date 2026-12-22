// ROUTINE — 루틴 생성·수정·삭제·복제, 요일 배정, 즐겨찾기, 공유 코드
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { choose, confirmSheet, promptSheet } from '../ui/sheet.js';
import { openLibrary } from './library.js';
import { getState, routines as R, workout, exById, ROUTINE_COLORS } from '../workout/state.js';
import { estimateMinutes, doneSessions } from '../workout/calc.js';
import { partTag, secText, toW, fromW, unit, withUnit, exUnit, distUnit } from '../ui/format.js';
import { shareText } from '../ui/share.js';
import { DOW, shortDate, parseKey } from '../utils/date.js';

const ui = { edit: null, isNew: false, nameErr: false };
const WEEK = [1, 2, 3, 4, 5, 6, 0];

const TEMPLATES = [
  ['PUSH', '#329F87', ['bench-press', 'overhead-press', 'incline-db-press', 'lateral-raise', 'triceps-pushdown']],
  ['PULL', '#5B9BD5', ['deadlift', 'pull-up', 'barbell-row', 'seated-row', 'face-pull', 'barbell-curl']],
  ['LEGS', '#E7AE91', ['squat', 'romanian-deadlift', 'leg-press', 'leg-curl', 'calf-raise', 'hanging-leg-raise']],
  ['UPPER', '#9C89D9', ['bench-press', 'barbell-row', 'db-shoulder-press', 'lat-pulldown', 'db-curl', 'triceps-pushdown']],
  ['LOWER', '#E3A12F', ['squat', 'romanian-deadlift', 'bulgarian-split-squat', 'leg-extension', 'leg-curl', 'calf-raise']],
  ['FULL BODY', '#D9707A', ['squat', 'bench-press', 'barbell-row', 'overhead-press', 'plank']],
];

const minutesOf = (r, st) => estimateMinutes(r.items, st.settings.restDefault);
const daysText = r => (r.days?.length ? WEEK.filter(d => r.days.includes(d)).map(d => DOW[d]).join('·') : '요일 없음');

/** 내 루틴 카드: 색 띠 · 이름 · 요일 · 종목/예상 시간 · 시작 버튼 */
function myCard(r, st) {
  const parts = [...new Set(r.items.map(it => exById(it.exId)?.part).filter(Boolean))].slice(0, 4);
  const today = r.days?.includes(new Date().getDay());
  return `<li class="rt-card ${today ? 'today' : ''}" style="--rc:${esc(r.color)}">
    <button type="button" class="rt-main" data-action="edit" data-id="${r.id}" aria-label="${esc(r.name)} 편집">
      <span class="rt-name">${r.fav ? `${icon('star', 'rt-fav')}` : ''}<b>${esc(r.name)}</b>${today ? '<i class="rt-today">오늘</i>' : ''}</span>
      <small>${esc(daysText(r))} · ${r.items.length}종목 · 약 ${minutesOf(r, st)}분</small>
      ${parts.length ? `<span class="rt-parts">${parts.map(p => `<em>${esc(p)}</em>`).join('')}</span>` : ''}
    </button>
    <button type="button" class="rt-more" data-action="menu" data-id="${r.id}" aria-label="${esc(r.name)} 메뉴">${icon('dots')}</button>
    <button type="button" class="rt-go" data-action="start-routine" data-id="${r.id}" aria-label="${esc(r.name)} 운동 시작">${icon('play')}</button>
  </li>`;
}

/** 요일별 계획: 오늘부터가 아니라 월~일 한 줄 (루틴이 배정된 날만 빨강) */
function weekStrip(st) {
  const now = new Date().getDay();
  return `<div class="rt-week" role="list" aria-label="요일별 루틴">${WEEK.map(d => {
    const list = st.routines.filter(r => r.days?.includes(d));
    return `<div role="listitem" class="${list.length ? 'on' : ''} ${now === d ? 'now' : ''}"><span>${DOW[d]}</span><b>${list.length ? esc(list.map(r => r.name).join(', ')) : '휴식'}</b></div>`;
  }).join('')}</div>`;
}

/** 루틴이 있으면 「시작」이 먼저 보이게, 새로 만들기는 목록 아래 작은 버튼으로 */
const newBtn = (small = false) => `<button type="button" class="rt-new ${small ? 'sm' : ''}" data-action="new">${icon('plus')}<span><b>새 루틴 만들기</b>${small ? '' : '<small>이름을 정하고 운동을 담아요</small>'}</span></button>`;

function listView(st) {
  const sorted = [...st.routines].sort((a, b) => (b.fav - a.fav) || a.name.localeCompare(b.name));
  const recent = doneSessions(st.sessions).slice(-3).reverse();
  return `<div class="wp rt" data-top-title="루틴">
  <header class="wp-head"><h1>내 <em>루틴</em></h1>
    <button type="button" class="wp-tool" data-action="import">${icon('download')} 코드로 가져오기</button></header>

  ${sorted.length ? '' : newBtn()}
  ${sorted.length ? `${weekStrip(st)}<ul class="rt-list">${sorted.map(r => myCard(r, st)).join('')}</ul>${newBtn(true)}`
    : '<div class="wp-empty">아직 만든 루틴이 없어요. 새로 만들거나 아래 추천 루틴에서 시작해 보세요.</div>'}

  <section class="rt-sec">
    <h2>추천 루틴 <small>눌러서 이름만 정하면 내 루틴이 돼요</small></h2>
    <div class="rt-tpls">${TEMPLATES.map(([n, c, ids], i) => `<button type="button" class="rt-tpl" data-action="template" data-i="${i}" style="--rc:${c}"><b>${n}</b><small>${[...new Set(ids.map(id => exById(id)?.part))].join('·')}</small><span>${ids.length}종목</span></button>`).join('')}</div>
  </section>

  ${st.active ? '' : `<section class="rt-sec">
    <h2>루틴 없이 시작</h2>
    <div class="rt-quick">
      <button type="button" data-action="start-free">${icon('play')}<b>빈 운동</b></button>
      <button type="button" data-action="start-pick">${icon('plus')}<b>종목 골라서</b></button>
      <button type="button" data-action="library">${icon('search')}<b>운동 도감</b></button>
    </div>
    ${recent.length ? `<ul class="rt-recent">${recent.map(s => `<li><span><b>${esc(s.name || '운동')}</b><small>${esc(shortDate(s.date))} (${DOW[parseKey(s.date).getDay()]})</small></span><button type="button" data-action="repeat" data-id="${esc(s.id)}">${icon('refresh')} 다시 하기</button></li>`).join('')}</ul>` : ''}
  </section>`}
  </div>`;
}

function itemRow(it, i) { return withUnit(exUnit(it.exId), () => itemRow0(it, i)); }
function itemRow0(it, i) {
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
  const sets = r.items.reduce((n, it) => n + (+it.sets || 0), 0);
  return `<div class="wp rt rt-edit" data-top-title="${ui.isNew ? '새 루틴' : '루틴 편집'}">
  <div class="rt-edit-top"><button type="button" class="wp-tool" data-action="cancel">${icon('back')} 루틴</button>
    ${ui.isNew ? '' : `<button type="button" class="wp-tool rt-del" data-action="delete">${icon('trash')} 삭제</button>`}</div>

  <section class="rt-box rt-name-box" style="--rc:${esc(r.color)}">
    <label for="r-name">루틴 이름 <em>필수</em></label>
    <input id="r-name" class="rt-name-in ${ui.nameErr ? 'err' : ''}" maxlength="30" placeholder="예: 가슴·삼두 A" value="${esc(r.name)}" data-rk="name" autocomplete="off" enterkeyhint="done">
    ${ui.nameErr ? '<p class="rt-err" role="alert">루틴 이름을 입력해 주세요</p>' : ''}
    <div class="rt-swatches" role="group" aria-label="대표 색상">${ROUTINE_COLORS.map(c => `<button type="button" class="${r.color === c ? 'on' : ''}" style="--c:${c}" data-action="color" data-v="${c}" aria-label="색상 ${c}" aria-pressed="${r.color === c}"></button>`).join('')}</div>
  </section>

  <section class="rt-box">
    <h2>운동하는 요일 <small>고르면 그날 홈·운동 화면에 먼저 보여요</small></h2>
    <div class="rt-days">${WEEK.map(d => `<button type="button" class="${r.days.includes(d) ? 'on' : ''}" data-action="day" data-v="${d}" aria-pressed="${r.days.includes(d)}">${DOW[d]}</button>`).join('')}</div>
    <label class="rt-fav-line"><input type="checkbox" data-rk="fav" ${r.fav ? 'checked' : ''}> 즐겨찾기 (목록 맨 위에)</label>
  </section>

  <section class="rt-box">
    <h2>운동 종목 <small>${r.items.length}종목 · ${sets}세트 · 약 ${estimateMinutes(r.items, st.settings.restDefault)}분</small></h2>
    ${r.items.length ? `<ol class="ri-list" data-sort="items">${r.items.map(itemRow).join('')}</ol>` : '<div class="wp-empty">아래 버튼으로 운동을 담아 주세요</div>'}
    <button type="button" class="rt-add" data-action="add-items">${icon('plus')} 운동 추가</button>
  </section>

  <button type="button" class="rt-save" data-action="save">${icon('check')} ${ui.isNew ? '루틴 만들기' : '저장'}</button>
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
export const startRoutine = id => begin({ routineId: id });

/** 새 루틴은 이름부터 정한다(사용자 요청: 이름 설정 꼭 넣기). 비우면 다시 묻는다. 취소하면 null */
async function askName(value) {
  for (;;) {
    const v = await promptSheet('새 루틴 이름', { value, placeholder: '예: 가슴·삼두 A, 월요일 하체', ok: '다음', maxlength: 30 });
    if (v == null) return null;
    if (v.trim()) return v.trim();
    toast('루틴 이름을 입력해 주세요', 'warn');
  }
}
function open(t, root) {
  ui.edit = t; ui.isNew = true; ui.nameErr = false;
  window.scrollTo(0, 0);
  render(root, getState());
}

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
    case 'new': askName('').then(name => { if (name) { const t = R.blank(); t.name = name; open(t, root); } }); return false;
    case 'edit': ui.edit = structuredClone(st.routines.find(x => x.id === el.dataset.id)); ui.isNew = false; ui.nameErr = false; window.scrollTo(0, 0); return true;
    case 'menu': menu(el.dataset.id, st, root); return false;
    case 'start-routine': startRoutine(el.dataset.id); return false;
    case 'start-free': begin({}); return false;
    case 'start-pick': openLibrary({ mode: 'pick', title: '시작할 운동 선택', onPick: ids => begin({ exIds: ids }) }); return false;
    case 'repeat': begin({ fromSessionId: el.dataset.id }); return false;
    case 'library': openLibrary({ mode: 'browse' }); return false;
    case 'template': {
      const [n, c, ids] = TEMPLATES[+el.dataset.i];
      askName(n).then(name => {
        if (!name) return;
        const t = R.blank();
        t.name = name; t.color = c;
        t.items = ids.filter(exById).map(id => R.item(id));
        open(t, root);
      });
      return false;
    }
    case 'import':
      promptSheet('루틴 코드 가져오기', { placeholder: 'ZTR1.로 시작하는 코드 또는 공유받은 메시지 전체', multiline: true, ok: '가져오기', maxlength: 20000 }).then(v => {
        if (v == null) return;
        const got = R.fromCode(v);
        toast(got ? `「${got.name}」 루틴을 가져왔습니다` : '올바른 루틴 코드가 아닙니다', got ? '' : 'warn');
      });
      return false;
    // ---- 편집 ----
    case 'cancel': ui.edit = null; ui.nameErr = false; history.replaceState(null, '', '#/routine'); return true;
    case 'color': r.color = el.dataset.v; return true;
    case 'day': { const d = +el.dataset.v; r.days = r.days.includes(d) ? r.days.filter(x => x !== d) : [...r.days, d]; return true; }
    case 'add-items':
      openLibrary({ mode: 'pick', onPick: ids => { ids.forEach(id => r.items.push(R.item(id))); render(root, getState()); } });
      return false;
    case 'item-del': r.items.splice(+el.closest('[data-i]').dataset.i, 1); return true;
    case 'save': {
      if (!r.name.trim()) { ui.nameErr = true; render(root, getState()); const n = root.querySelector('#r-name'); n?.scrollIntoView({ block: 'center' }); n?.focus(); return false; }
      if (!r.items.length) { toast('운동을 1개 이상 추가하세요', 'warn'); return false; }
      r.name = r.name.trim(); R.save(r); ui.edit = null; ui.nameErr = false; history.replaceState(null, '', '#/routine'); toast('루틴을 저장했습니다');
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
  if (el.dataset.rk === 'name') { r.name = el.value; if (ui.nameErr && el.value.trim()) { ui.nameErr = false; el.classList.remove('err'); el.parentElement.querySelector('.rt-err')?.remove(); } }
  if (el.dataset.rk === 'fav') r.fav = el.checked;
  const k = el.dataset.k;
  if (k) {
    const it = r.items[+el.closest('[data-i]').dataset.i];
    const v = el.value === '' ? null : Math.max(0, +el.value);
    if (k === 'kg') it.kg = v == null ? null : withUnit(exUnit(it.exId), () => fromW(v));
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
