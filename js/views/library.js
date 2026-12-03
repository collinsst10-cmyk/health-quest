// 운동 종목 라이브러리 — 검색, 부위·기구·유형 필터, 즐겨찾기, 최근 사용, 사용자 지정 운동, 상세 정보.
// mode: browse(둘러보기) | pick(여러 개 선택해 추가) | replace(하나 선택해 교체)
import { esc } from '../utils/dom.js';
import { workout, sessionActions, routines } from '../workout/state.js';
import { muscleArt, musclePicker } from '../ui/muscleMap.js';
import { exerciseArt } from '../ui/exerciseArt.js';
import { choose } from '../ui/sheet.js';
import { exerciseParts, muscleGroups } from '../data/exerciseDb.js';
import { icon, toast } from '../ui/components.js';
import { openSheet, closeSheet } from '../ui/sheet.js';
import { PARTS, EQUIPMENT, TRACKS, TYPES, MOVEMENTS, exerciseMovement, matchExercise } from '../data/exerciseDb.js';
import { getState, allExercises, exById, recentExerciseIds, toggleFavExercise, addCustomExercise, deleteCustomExercise, records } from '../workout/state.js';
import { lastPerformance } from '../workout/calc.js';
import { partTag, setText, w, dist, secText, PART_COLORS } from '../ui/format.js';

const ui = { q: '', parts: [], rear: false, map: false, equip: '', type: '', tab: 'all', picked: [], detail: null, form: null };

function filtered() {
  const st = getState();
  let list = allExercises();
  if (ui.tab === 'fav') list = list.filter(x => st.favs.includes(x.id));
  if (ui.tab === 'recent') { const ids = recentExerciseIds(30); list = ids.map(exById).filter(x => x && !x.inactive); }
  if (ui.tab === 'custom') list = list.filter(x => x.custom);
  return list.filter(x => (!ui.parts.length || exerciseParts(x).some(p => ui.parts.includes(p))) && (!ui.equip || x.equip === ui.equip) && (!ui.type || exerciseMovement(x) === ui.type) && matchExercise(x, ui.q));
}

const glyph = ex => `<span class="ex-glyph" style="--c:${PART_COLORS[ex.part] || '#8A9A95'}">${esc(ex.ko.slice(0, 1))}</span>`;

function listView(mode) {
  const st = getState();
  const list = filtered();
  const sel = id => ui.picked.includes(id);
  return `
    <div class="lib-search">
      <label class="search-box">${icon('search')}<input id="lib-q" type="search" placeholder="운동명 검색 (한글·영문)" value="${esc(ui.q)}" autocomplete="off"></label>
      <div class="seg sm-seg">${[['all', '전체'], ['fav', '즐겨찾기'], ['recent', '최근'], ['custom', '내 운동']].map(([k, l]) => `<button type="button" class="${ui.tab === k ? 'active' : ''}" data-action="tab" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="filter-row">
        <button type="button" class="btn ghost" data-action="target-map" aria-expanded="${ui.map}">부위 ${ui.parts.length ? `· ${ui.parts.join(', ')}` : '선택'}</button>
        ${ui.parts.length ? '<button type="button" class="btn ghost" data-action="clear-parts">초기화</button>' : ''}
      </div>
      ${ui.map ? musclePicker({ rear: ui.rear, parts: ui.parts, cardMode: true }) : ''}
      <div class="filter-row">
        <select class="input sm" data-f="equip" aria-label="기구"><option value="">모든 기구</option>${EQUIPMENT.map(e => `<option ${ui.equip === e ? 'selected' : ''}>${e}</option>`).join('')}</select>
        <select class="input sm" data-f="type" aria-label="유형"><option value="">모든 유형</option>${Object.entries(MOVEMENTS).map(([k, label]) => `<option value="${k}" ${ui.type === k ? 'selected' : ''}>${label}</option>`).join('')}</select>
        <button type="button" class="btn ghost sm" data-action="new-custom">${icon('plus')} 직접 추가</button>
      </div>
    </div>
    <ul class="lib-list ${mode === 'browse' ? 'visual-library' : ''}">
      ${list.length ? list.map(ex => `<li class="lib-item ${sel(ex.id) ? 'picked' : ''}">
        <button type="button" class="lib-main" data-action="${mode === 'browse' ? 'detail' : 'pick'}" data-id="${ex.id}">
          ${mode === 'browse' ? exerciseArt(ex) : glyph(ex)}
          <span class="lib-name"><b>${esc(ex.ko)}</b><small>${esc(ex.en || TYPES[ex.type].label)}</small></span>
          <span class="lib-meta">${partTag(ex.part)}<small>${esc(ex.equip)}</small></span>
          ${mode !== 'browse' ? `<span class="pick-mark">${sel(ex.id) ? `<b>${ui.picked.indexOf(ex.id) + 1}</b>` : icon('plus')}</span>` : ''}
        </button>
        ${mode === 'browse' ? `<button type="button" class="icon-btn sm library-add" data-action="train-ex" data-id="${esc(ex.id)}" aria-label="${esc(ex.ko)} 운동 추가">${icon('plus')}</button>` : ''}
        ${mode !== 'browse' ? `<button type="button" class="icon-btn sm" data-action="detail" data-id="${ex.id}" aria-label="${esc(ex.ko)} 정보">${icon('note')}</button>` : ''}
        <button type="button" class="icon-btn sm fav ${st.favs.includes(ex.id) ? 'on' : ''}" data-action="fav" data-id="${ex.id}" aria-label="즐겨찾기" aria-pressed="${st.favs.includes(ex.id)}">${icon('star')}</button>
      </li>`).join('') : `<li class="empty">${ui.tab === 'fav' ? '즐겨찾기한 운동이 없습니다' : ui.tab === 'recent' ? '최근 기록한 운동이 없습니다' : '검색 결과가 없습니다'}</li>`}
    </ul>
    ${mode === 'pick' ? `<div class="sheet-foot"><button type="button" class="btn primary big" data-action="confirm" ${ui.picked.length ? '' : 'disabled'}>${ui.picked.length ? `${ui.picked.length}개 운동 추가` : '운동을 선택하세요'}</button></div>` : ''}`;
}

function detailView(mode) {
  const ex = exById(ui.detail);
  if (!ex) { ui.detail = null; return listView(mode); }
  const st = getState();
  const primary = muscleGroups(ex.primary);
  const secondary = muscleGroups(ex.secondary);
  const levels = { selected: primary.length ? primary : [ex.part], secondary };
  const best = records().best.get(ex.id);
  const last = lastPerformance(st.sessions, ex.id);
  const bestRows = best ? [
    best.e1rm && ['추정 1RM', w(best.e1rm)], best.kg && ['최고 중량', w(best.kg)], best.reps && ['최대 반복', `${best.reps}회`],
    best.sec && ['최장 시간', secText(best.sec)], best.km && ['최장 거리', dist(best.km)],
  ].filter(Boolean) : [];
  return `
    <button type="button" class="link back-link" data-action="back">${icon('back')} 목록</button>
    <div class="ex-detail">
      <div class="ex-hero">${glyph(ex)}<div><h3>${esc(ex.ko)}</h3><div class="muted sm">${esc(ex.en)}</div></div>
        <button type="button" class="icon-btn fav ${st.favs.includes(ex.id) ? 'on' : ''}" data-action="fav" data-id="${ex.id}" aria-label="즐겨찾기">${icon('star')}</button></div>
      ${exerciseArt(ex, true)}
      ${ex.media?.video ? `<video controls preload="none" playsinline src="${esc(ex.media.video)}"></video>` : ''}
      <div class="kv-grid">
        <div><small>유형</small><b>${MOVEMENTS[exerciseMovement(ex)]}</b></div>
        <div><small>부위</small><b>${esc(ex.part)}</b></div>
        <div><small>기구</small><b>${esc(ex.equip)}</b></div>
      </div>
      <div class="guide-muscles" role="img" aria-label="주동근과 보조근">
        ${muscleArt(levels)}${muscleArt({ ...levels, rear: true })}
      </div>
      ${ex.primary.length ? `<div class="muscles"><span class="hud-label">주동근</span><div>${ex.primary.map(m => `<span class="mtag main">${esc(m)}</span>`).join('')}</div></div>` : ''}
      ${ex.secondary.length ? `<div class="muscles"><span class="hud-label">보조근</span><div>${ex.secondary.map(m => `<span class="mtag">${esc(m)}</span>`).join('')}</div></div>` : ''}
      ${ex.steps.length ? `<div class="steps"><span class="hud-label">운동 방법</span><ol>${ex.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>` : ''}
      ${ex.caution ? `<div class="steps"><span class="hud-label">주의사항</span><p>${esc(ex.caution)}</p></div>` : ''}
      <div class="steps"><span class="hud-label">내 기록</span>
        ${bestRows.length ? `<div class="kv-grid">${bestRows.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>` : '<div class="empty">아직 완료한 기록이 없습니다</div>'}
        ${last ? `<div class="muted sm">최근 ${esc(last.session.date)} · ${last.sets.map(s => setText(s, ex.track)).join(', ')}</div>` : ''}
      </div>
      ${ex.custom ? `<button type="button" class="btn ghost sm danger-text" data-action="del-custom" data-id="${ex.id}">${icon('trash')} 사용자 운동 삭제</button>` : ''}
    </div>
    ${mode === 'browse' && !ex.inactive ? `<div class="sheet-foot detail-actions"><button type="button" class="btn ghost" data-action="routine-ex" data-id="${esc(ex.id)}">루틴에 추가</button><button type="button" class="btn primary" data-action="train-ex" data-id="${esc(ex.id)}">${st.active ? '진행 중 운동에 추가' : '바로 운동하기'}</button></div>` : ''}
    ${mode !== 'browse' ? `<div class="sheet-foot"><button type="button" class="btn primary big" data-action="pick" data-id="${ex.id}">${mode === 'replace' ? '이 운동으로 교체' : ui.picked.includes(ex.id) ? '선택 해제' : '선택'}</button></div>` : ''}`;
}

function customForm() {
  const f = ui.form;
  return `<button type="button" class="link back-link" data-action="back">${icon('back')} 목록</button>
    <form class="custom-form">
      <label class="field">운동명<input id="cf-ko" class="input" maxlength="40" required value="${esc(f.ko)}" placeholder="예: 랜드마인 프레스" autofocus></label>
      <label class="field">영문명 (선택)<input id="cf-en" class="input" maxlength="60" value="${esc(f.en)}"></label>
      <div class="field">유형<div class="chips wrap">${Object.entries(TYPES).map(([k, t]) => `<button type="button" class="chip sm ${f.type === k ? 'active' : ''}" data-action="cf-type" data-v="${k}">${t.label}</button>`).join('')}</div></div>
      <div class="field">기록 방식<div class="chips wrap">${Object.entries(TRACKS).map(([key, track]) => `<button type="button" class="chip sm ${f.track === key ? 'active' : ''}" data-action="cf-track" data-v="${key}">${track.label}</button>`).join('')}</div></div>
      <div class="field">부위<div class="chips wrap">${PARTS.map(p => `<button type="button" class="chip sm ${f.part === p ? 'active' : ''}" data-action="cf-part" data-v="${p}">${p}</button>`).join('')}</div></div>
      <div class="field">기구<div class="chips wrap">${EQUIPMENT.map(p => `<button type="button" class="chip sm ${f.equip === p ? 'active' : ''}" data-action="cf-equip" data-v="${p}">${p}</button>`).join('')}</div></div>
      <div class="sheet-foot"><button class="btn primary big">운동 추가</button></div>
    </form>`;
}

/**
 * @param {{mode?: 'browse'|'pick'|'replace', title?: string, onPick?: (ids: string[]) => void}} opts
 */
export function openLibrary({ mode = 'browse', title, onPick, parts = [], detail = null } = {}) {
  Object.assign(ui, { q: '', tab: 'all', equip: '', type: '', picked: [], detail, form: null, parts: [...parts], rear: false, map: false });
  openSheet({
    title: title || (mode === 'browse' ? '운동 라이브러리' : mode === 'replace' ? '운동 교체' : '운동 추가'),
    wide: true,
    render: () => (ui.form ? customForm() : ui.detail ? detailView(mode) : listView(mode)),
    onInput: (el, root, isChange) => {
      if (el.id === 'lib-q') { ui.q = el.value; return true; }
      if (el.dataset.f === 'equip' || el.dataset.f === 'type') { ui[el.dataset.f] = el.value; return true; }
      if (el.id === 'cf-ko') ui.form.ko = el.value;
      if (el.id === 'cf-en') ui.form.en = el.value;
      void isChange; void root;
      return false;
    },
    onAction: (a, el) => {
      const id = el.dataset?.id;
      switch (a) {
        case 'tab': ui.tab = el.dataset.v; return true;
        case 'target-map': ui.map = !ui.map; return true;
        case 'clear-parts': ui.parts = []; return true;
        case 'muscle-side': ui.rear = el.dataset.v === 'rear'; return true;
        case 'muscle-part': {
          const part = el.dataset.v;
          ui.parts = ui.parts.includes(part) ? ui.parts.filter(p => p !== part) : [...ui.parts, part];
          return true;
        }
        case 'train-ex':
          if (getState().active) sessionActions.addExercises('active', [id]);
          else if (!workout.start({ exIds: [id] }).ok) return false;
          location.hash = '#/training';
          return 'close';
        case 'routine-ex': {
          const options = getState().routines.map(r => ({ label: r.name, value: r.id }));
          closeSheet();
          choose('추가할 루틴', [...options, { label: '새 루틴', value: 'new' }]).then(value => {
            if (!value) return;
            const routine = value === 'new' ? routines.blank() : getState().routines.find(r => r.id === value);
            if (!routine) return;
            const saved = routines.save({ ...routine, items: [...routine.items, routines.item(id)] });
            location.hash = value === 'new' ? `#/routine?edit=${encodeURIComponent(saved.id)}` : '#/routine';
            toast('루틴에 추가했습니다');
          });
          return false;
        }
        case 'detail': ui.detail = id; return true;
        case 'back': ui.detail = null; ui.form = null; return true;
        case 'fav': toggleFavExercise(id); return true;
        case 'pick':
          if (mode === 'replace') { onPick?.([id]); return 'close'; }
          ui.picked = ui.picked.includes(id) ? ui.picked.filter(x => x !== id) : [...ui.picked, id];
          if (ui.detail) ui.detail = null;
          return true;
        case 'confirm':
          if (!ui.picked.length) return false;
          onPick?.(ui.picked);
          return 'close';
        case 'new-custom': ui.form = { ko: ui.q, en: '', type: 'weight', part: ui.parts[0] || '가슴', equip: '기타', track: 'wr' }; return true;
        case 'cf-type': ui.form.type = el.dataset.v; ui.form.track = TYPES[el.dataset.v].track; return true;
        case 'cf-track': ui.form.track = el.dataset.v; return true;
        case 'cf-part': ui.form.part = el.dataset.v; return true;
        case 'cf-equip': ui.form.equip = el.dataset.v; return true;
        case 'submit': {
          if (!ui.form) return false;
          if (!ui.form.ko.trim()) { toast('운동명을 입력하세요', 'warn'); return false; }
          const ex = addCustomExercise({ ...ui.form, ko: ui.form.ko.trim(), en: ui.form.en.trim() });
          ui.form = null; ui.tab = 'all'; ui.q = '';
          toast(`「${ex.ko}」 추가됨`);
          if (mode === 'replace') { onPick?.([ex.id]); return 'close'; }
          if (mode === 'pick') ui.picked = [...ui.picked, ex.id];
          else ui.detail = ex.id;
          return true;
        }
        case 'del-custom':
          deleteCustomExercise(id);
          ui.detail = null;
          toast('사용자 운동을 삭제했습니다 (지난 기록은 유지)');
          return true;
        default: return false;
      }
    },
  });
}

export { closeSheet };
