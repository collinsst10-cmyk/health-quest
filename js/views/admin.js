import { esc } from '../utils/dom.js';
import { toast } from '../ui/components.js';
import { catalogById, catalogExercise, catalogList } from '../data/catalog.js';
import { PARTS, EQUIPMENT, TYPES, TRACKS, MOVEMENTS, exerciseMovement } from '../data/exerciseDb.js';
import { exerciseArt } from '../ui/exerciseArt.js';
import { admin, configured, initAdmin, adminSignIn, adminSignOut, adminChangePassword, saveCatalogAsAdmin, adminErrText } from '../social/adminAuth.js';
import { promptSheet } from '../ui/sheet.js';
import { icon } from '../ui/components.js';
import { toggleMobilePreview, closeMobilePreview, previewOpen } from '../ui/mobilePreview.js';

const ui = { selected: null, query: '', filter: '', busy: false, error: '' };
const blank = { id: '', ko: '', en: '', part: '가슴', equip: '바벨', type: 'weight', track: 'wr', rest: 120 };
const opts = (list, value) => list.map(([id, label]) => `<option value="${esc(id)}" ${id === value ? 'selected' : ''}>${esc(label)}</option>`).join('');
const field = (name, label, value, attrs = '') => `<label class="field">${label}<input class="input" name="${name}" value="${esc(value ?? '')}" ${attrs}></label>`;
const select = (name, label, list, value) => `<label class="field">${label}<select name="${name}" class="input">${opts(list, value)}</select></label>`;
const area = (name, label, value) => `<label class="field">${label}<textarea class="input" name="${name}" rows="3">${esc(value || '')}</textarea></label>`;
const mediaFields = [['cover', '대표 이미지'], ['start', '시작 자세'], ['end', '종료 자세'], ['motion', '동작 GIF'], ['video', '동작 영상']];

export function render(root) {
  if (admin.status !== 'in') { root.innerHTML = loginScreen(); if (admin.status === 'idle') initAdmin(); return; }
  const ex = catalogById(ui.selected) || blank;
  const list = catalogList().filter(item =>
    `${item.ko} ${item.en} ${item.id}`.toLowerCase().includes(ui.query.toLowerCase()) &&
    (ui.filter !== 'missing' || !item.media?.cover) && (ui.filter !== 'inactive' || item.inactive),
  ).sort((a, b) => a.ko.localeCompare(b.ko, 'ko'));
  root.innerHTML = `<div class="page-head admin-head"><h1>운동 도감 관리</h1><div class="head-actions">
      <button type="button" class="btn ${previewOpen() ? 'primary' : 'ghost'} sm" data-action="admin-mobile-preview" aria-pressed="${previewOpen()}">📱 모바일 미리보기</button>
      <span class="admin-who">${icon('mypage')} ${esc(admin.id)}</span>
      <button type="button" class="btn ghost sm" data-action="admin-password">비밀번호 변경</button>
      <button type="button" class="btn ghost sm" data-action="admin-logout">로그아웃</button>
      <a href="#/home" class="btn ghost sm">GYM MODE</a></div></div>
    <div class="admin-grid">
      <section class="panel admin-list">
        <form data-form="admin-search"><label class="field">종목 검색<input class="input" name="query" type="search" value="${esc(ui.query)}"></label>
          <select name="filter" class="input" aria-label="등록 상태">${opts([['', '전체'], ['missing', '대표 이미지 미등록'], ['inactive', '비활성']], ui.filter)}</select>
          <button class="btn ghost">검색</button></form>
        <button class="btn primary wide" data-action="new">종목 등록</button>
        <ul>${list.map(item => `<li><button data-action="select" data-id="${esc(item.id)}" aria-pressed="${ex.id === item.id}"><b>${esc(item.ko)}</b><small>${esc(item.part)} · ${item.inactive ? '비활성' : item.media?.cover ? '이미지 등록' : '기본 도해'}</small></button></li>`).join('')}</ul>
      </section>
      <section class="panel">
        <h2 class="block-title">${ex.id ? esc(ex.ko) : '새 운동 종목'}</h2>
        <div class="admin-preview">${exerciseArt(ex, true)}</div>
        <form class="admin-form" data-form="exercise">
          ${field('id', '고정 종목 ID', ex.id, `required maxlength="80" pattern="[a-z0-9][a-z0-9\\-]*" ${ex.id ? 'readonly' : ''}`)}
          ${field('ko', '운동명', ex.ko, 'required maxlength="60"')}
          ${field('en', '영문명', ex.en)}
          ${select('part', '부위', PARTS.map(p => [p, p]), ex.part)}
          ${select('equip', '장비', EQUIPMENT.map(p => [p, p]), ex.equip)}
          ${select('type', '유형', Object.entries(TYPES).map(([id, item]) => [id, item.label]), ex.type)}
          ${select('movement', '운동 유형', Object.entries(MOVEMENTS), exerciseMovement(ex))}
          ${select('track', '기록 방식', Object.entries(TRACKS).map(([id, item]) => [id, item.label]), ex.track)}
          ${field('rest', '종목 기본 휴식 (초)', ex.rest, 'type="number" min="0" max="900"')}
          ${field('primary', '주동근 · 쉼표 구분', ex.primary?.join(', '))}
          ${field('secondary', '보조근 · 쉼표 구분', ex.secondary?.join(', '))}
          ${area('steps', '운동 방법 · 한 줄에 한 단계', ex.steps?.join('\n'))}
          ${area('caution', '주의사항', ex.caution)}
          ${mediaFields.map(([key, label]) => field(key, label + ' HTTPS 주소', ex.media?.[key], 'type="url"')).join('')}
          ${field('source', '출처 및 이용권한', ex.source)}
          <label class="admin-check"><input type="checkbox" name="inactive" ${ex.inactive ? 'checked' : ''}> 도감에서 비활성화</label>
          <button class="btn primary" ${ui.busy ? 'disabled' : ''}>저장</button>
        </form>
        <details class="admin-import"><summary>종목 및 시각자료 일괄 등록</summary>
          <form data-form="catalog-import">
            <label class="field">종목 JSON 배열<input class="input" type="file" name="batch" accept=".json,application/json" required></label>
            <button class="btn ghost" ${ui.busy ? 'disabled' : ''}>일괄 등록</button>
          </form>
        </details>
        ${ui.error ? `<p role="alert">${esc(ui.error)}</p>` : ''}
      </section>
    </div>`;
}

function loginScreen() {
  const wait = admin.status === 'loading' || admin.status === 'idle';
  return `<section class="admin-login" aria-labelledby="admin-login-title">
    <div class="admin-login-brand"><span class="brand-mark" aria-hidden="true"></span><b>YONGWON <span>GYM</span></b><em>ADMIN</em></div>
    <h1 id="admin-login-title">관리자 접속</h1>
    ${!configured ? '<p class="admin-login-msg">서버가 연결되지 않아 관리자모드를 사용할 수 없습니다.</p>'
      : wait ? '<p class="admin-login-msg">접속 정보를 확인하고 있습니다…</p>'
      : `<form data-form="admin-login" class="admin-login-form" autocomplete="on">
        <label class="field">아이디<input class="input" name="id" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="80"></label>
        <label class="field">비밀번호<input class="input" name="password" type="password" autocomplete="current-password" required maxlength="72"></label>
        ${admin.error ? `<p class="admin-login-err" role="alert">${esc(admin.error)}</p>` : ''}
        <button class="btn primary big" ${admin.busy ? 'disabled' : ''}>${admin.busy ? '확인 중…' : '관리자 로그인'}</button>
      </form>`}
    <a href="#/home" class="admin-login-back">← GYM MODE로 돌아가기</a>
  </section>`;
}

export function onAction(action, el) {
  if (action === 'admin-logout') { closeMobilePreview(); adminSignOut(); return false; }
  if (action === 'admin-mobile-preview') { toggleMobilePreview(); return true; }
  if (action === 'admin-password') {
    promptSheet('새 관리자 비밀번호 (8자 이상)', { type: 'password', maxlength: 72 }).then(async v => {
      if (v == null) return;
      try { await adminChangePassword(v); toast('관리자 비밀번호를 바꿨습니다'); } catch (e) { toast(adminErrText(e), 'warn'); }
    });
    return false;
  }
  if (admin.status !== 'in' || ui.busy) return false;
  if (action === 'select') ui.selected = el.dataset.id;
  else if (action === 'new') ui.selected = null;
  else return false;
  ui.error = '';
  return true;
}

export function onSubmit(form, root) {
  if (form.dataset.form === 'admin-login') {
    if (admin.busy) return false;
    const data = new FormData(form);
    admin.busy = true; admin.error = '';
    render(root);
    adminSignIn(data.get('id'), data.get('password'))
      .catch(e => { admin.error = adminErrText(e); })
      .finally(() => { admin.busy = false; if (location.hash.startsWith('#/admin')) render(root); });
    return false;
  }
  if (admin.status !== 'in' || ui.busy) return false;
  const data = new FormData(form);
  if (form.dataset.form === 'admin-search') { ui.query = data.get('query').trim(); ui.filter = data.get('filter'); return true; }
  ui.busy = true;
  ui.error = '';
  form.querySelector('button[type="submit"],button:last-child').disabled = true;
  (async () => {
    try {
      let rows;
      if (form.dataset.form === 'catalog-import') {
        const items = JSON.parse(await data.get('batch').text());
        if (!Array.isArray(items) || !items.length || items.length > 100) throw Error('종목 JSON 배열을 1~100개로 준비하세요');
        if (new Set(items.map(item => item.id)).size !== items.length) throw Error('종목 ID가 중복되었습니다');
        rows = items.map(item => ({ id: item.id, data: catalogExercise(item.id, { ...catalogById(item.id), ...item }) }));
      } else {
        const fields = Object.fromEntries(data);
        const { id } = fields;
        if (!ui.selected && catalogById(id)) throw Error('이미 사용하는 종목 ID입니다. 목록에서 해당 종목을 선택하세요');
        const media = Object.fromEntries(mediaFields.map(([key]) => [key, fields[key]?.trim()]));
        rows = [{ id, data: catalogExercise(id, {
          ...fields, media, inactive: data.has('inactive'), primary: fields.primary.split(','),
          secondary: fields.secondary.split(','), steps: fields.steps.split('\n'),
        }) }];
      }
      await saveCatalogAsAdmin(rows);
      ui.selected = rows[0].id;
      toast(`${rows.length}개 종목을 저장했습니다`);
    } catch (error) { ui.error = error.message || '저장에 실패했습니다'; }
    finally { ui.busy = false; if (location.hash === '#/admin') render(root); }
  })();
  return false;
}
