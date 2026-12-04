import { esc } from '../utils/dom.js';
import { toast } from '../ui/components.js';
import { catalogById, catalogExercise, catalogList } from '../data/catalog.js';
import { PARTS, EQUIPMENT, TYPES, TRACKS, MOVEMENTS, exerciseMovement } from '../data/exerciseDb.js';
import { exerciseArt } from '../ui/exerciseArt.js';
import { renderImageLibrary, onImageAction, imageState } from './adminImages.js';
import { admin, configured, initAdmin, adminSignIn, adminSignOut, adminChangePassword, saveCatalogAsAdmin, adminErrText, adminGoogle, listAdminEmails, addAdminEmail, removeAdminEmail } from '../social/adminAuth.js';
import { promptSheet } from '../ui/sheet.js';
import { icon } from '../ui/components.js';
import { toggleMobilePreview, closeMobilePreview, previewOpen } from '../ui/mobilePreview.js';

const ui = { tab: 'catalog', selected: null, query: '', filter: '', busy: false, error: '', emails: null, emailError: '', root: null };
const blank = { id: '', ko: '', en: '', part: '가슴', equip: '바벨', type: 'weight', track: 'wr', rest: 120 };
const opts = (list, value) => list.map(([id, label]) => `<option value="${esc(id)}" ${id === value ? 'selected' : ''}>${esc(label)}</option>`).join('');
const field = (name, label, value, attrs = '') => `<label class="field">${label}<input class="input" name="${name}" value="${esc(value ?? '')}" ${attrs}></label>`;
const select = (name, label, list, value) => `<label class="field">${label}<select name="${name}" class="input">${opts(list, value)}</select></label>`;
const area = (name, label, value) => `<label class="field">${label}<textarea class="input" name="${name}" rows="3">${esc(value || '')}</textarea></label>`;
const mediaFields = [['cover', '대표 이미지'], ['start', '시작 자세'], ['end', '종료 자세'], ['motion', '동작 GIF'], ['video', '동작 영상']];

export function render(root) {
  ui.root = root;
  if (admin.status !== 'in') { ui.emails = null; root.innerHTML = loginScreen(); if (admin.status === 'idle') initAdmin(); return; }
  if (ui.emails === null && !ui.loadingEmails) { ui.loadingEmails = true; loadEmails(); }
  const ex = catalogById(ui.selected) || blank;
  const list = catalogList().filter(item =>
    `${item.ko} ${item.en} ${item.id}`.toLowerCase().includes(ui.query.toLowerCase()) &&
    (ui.filter !== 'missing' || (!item.media?.cover && !imageState(item.id).served)) && (ui.filter !== 'inactive' || item.inactive),
  ).sort((a, b) => a.ko.localeCompare(b.ko, 'ko'));
  root.innerHTML = `<div class="page-head admin-head"><h1>운동 도감 관리</h1><div class="head-actions">
      <button type="button" class="btn ${previewOpen() ? 'primary' : 'ghost'} sm" data-action="admin-mobile-preview" aria-pressed="${previewOpen()}">📱 모바일 미리보기</button>
      <span class="admin-who">${icon('mypage')} ${esc(admin.id)}</span>
      ${admin.provider === 'email' ? '<button type="button" class="btn ghost sm" data-action="admin-password">비밀번호 변경</button>' : ''}
      <button type="button" class="btn ghost sm" data-action="admin-logout">로그아웃</button>
      <a href="#/home" class="btn ghost sm">GYM MODE</a></div></div>
    <div class="admin-tabs" role="tablist">${[['catalog', '종목 편집'], ['images', '이미지 라이브러리']].map(([id, label]) =>
      `<button type="button" role="tab" class="btn sm ${ui.tab === id ? 'primary' : 'ghost'}" aria-selected="${ui.tab === id}" data-action="admin-tab" data-v="${id}">${label}</button>`).join('')}</div>
    ${ui.tab === 'images' ? renderImageLibrary(catalogList()) : `<div class="admin-grid">
      <section class="panel admin-list">
        <form data-form="admin-search"><label class="field">종목 검색<input class="input" name="query" type="search" value="${esc(ui.query)}"></label>
          <select name="filter" class="input" aria-label="등록 상태">${opts([['', '전체'], ['missing', '대표 이미지 미등록'], ['inactive', '비활성']], ui.filter)}</select>
          <button class="btn ghost">검색</button></form>
        <button class="btn primary wide" data-action="new">종목 등록</button>
        <ul class="admin-ex-list">${list.map(item => `<li><button data-action="select" data-id="${esc(item.id)}" aria-pressed="${ex.id === item.id}"><b>${esc(item.ko)}</b><small>${esc(item.part)} · ${item.inactive ? '비활성' : item.media?.cover || imageState(item.id).served ? '이미지 등록' : '기본 도해'}</small></button></li>`).join('')}</ul>
        ${accountsPanel()}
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
    </div>`}`;
}

function accountsPanel() {
  const rows = ui.emails;
  return `<div class="admin-accounts">
    <h2 class="block-title">접속 허용 계정</h2>
    <p class="muted sm">여기 등록된 구글 계정(이메일)만 관리자모드에 들어올 수 있습니다.</p>
    ${rows === null ? '<p class="muted sm">불러오는 중…</p>' : `<ul>${rows.map(r => `<li><span>${esc(r.email)}</span>${r.email === admin.email
      ? '<small>나</small>' : `<button type="button" class="btn ghost sm" data-action="admin-email-del" data-v="${esc(r.email)}">삭제</button>`}</li>`).join('') || '<li class="muted sm">등록된 계정이 없습니다</li>'}</ul>`}
    <form data-form="admin-email-add" class="admin-email-add">
      <input class="input" name="email" type="email" placeholder="추가할 구글 이메일" required autocomplete="off" aria-label="추가할 구글 이메일">
      <button class="btn ghost">추가</button>
    </form>
    ${ui.emailError ? `<p role="alert" class="admin-login-err">${esc(ui.emailError)}</p>` : ''}
  </div>`;
}

function loadEmails() {
  listAdminEmails().then(rows => { ui.emails = rows; }).catch(e => { ui.emails = []; ui.emailError = adminErrText(e); })
    .finally(() => { ui.loadingEmails = false; if (globalThis.location?.hash.startsWith('#/admin') && ui.root) render(ui.root); });
}

function loginScreen() {
  const wait = admin.status === 'loading' || admin.status === 'idle';
  return `<section class="admin-login" aria-labelledby="admin-login-title">
    <div class="admin-login-brand"><span class="brand-mark" aria-hidden="true"></span><b>YONGWON <span>GYM</span></b><em>ADMIN</em></div>
    <h1 id="admin-login-title">관리자 접속</h1>
    ${!configured ? '<p class="admin-login-msg">서버가 연결되지 않아 관리자모드를 사용할 수 없습니다.</p>'
      : wait ? '<p class="admin-login-msg">접속 정보를 확인하고 있습니다…</p>'
      : `<button type="button" class="btn big admin-google" data-action="admin-google" ${admin.busy ? 'disabled' : ''}>
          <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>
          Google 계정으로 로그인</button>
        ${admin.error ? `<p class="admin-login-err" role="alert">${esc(admin.error)}</p>` : ''}
        <p class="admin-login-msg sm">등록된 계정만 접속할 수 있습니다.</p>
        <details class="admin-id-login"><summary>아이디로 로그인</summary>
      <form data-form="admin-login" class="admin-login-form" autocomplete="on">
        <label class="field">아이디<input class="input" name="id" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="80"></label>
        <label class="field">비밀번호<input class="input" name="password" type="password" autocomplete="current-password" required maxlength="72"></label>
        <button class="btn primary big" ${admin.busy ? 'disabled' : ''}>${admin.busy ? '확인 중…' : '관리자 로그인'}</button>
      </form></details>`}
    <a href="#/home" class="admin-login-back">← GYM MODE로 돌아가기</a>
  </section>`;
}

export function onAction(action, el) {
  if (action === 'admin-logout') { closeMobilePreview(); adminSignOut(); return false; }
  if (action === 'admin-mobile-preview') { toggleMobilePreview(); return true; }
  if (action === 'admin-google') {
    admin.busy = true; admin.error = '';
    adminGoogle().catch(e => { admin.busy = false; admin.error = adminErrText(e); if (ui.root) render(ui.root); });
    return true;
  }
  if (action === 'admin-email-del') {
    const email = el.dataset.v;
    removeAdminEmail(email).then(() => { ui.emails = ui.emails.filter(r => r.email !== email); toast(`${email} 접속을 막았습니다`); })
      .catch(e => { ui.emailError = adminErrText(e); }).finally(() => ui.root && render(ui.root));
    return false;
  }
  if (action === 'admin-password') {
    promptSheet('새 관리자 비밀번호 (8자 이상)', { type: 'password', maxlength: 72 }).then(async v => {
      if (v == null) return;
      try { await adminChangePassword(v); toast('관리자 비밀번호를 바꿨습니다'); } catch (e) { toast(adminErrText(e), 'warn'); }
    });
    return false;
  }
  if (admin.status !== 'in' || ui.busy) return false;
  if (action === 'admin-tab') { ui.tab = el.dataset.v; return true; }
  if (action.startsWith('img-')) return onImageAction(action, el, catalogList());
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
  if (form.dataset.form === 'admin-email-add') {
    const email = new FormData(form).get('email');
    ui.emailError = '';
    addAdminEmail(email).then(() => { toast('접속 허용 계정을 추가했습니다'); ui.emails = null; })
      .catch(e => { ui.emailError = adminErrText(e); }).finally(() => ui.root && render(ui.root));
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
