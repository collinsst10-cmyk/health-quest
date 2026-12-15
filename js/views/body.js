// 몸 기록 — 체중·인바디·치수와 진행 사진(정면·측면·후면)을 흰 화면 하나에 모은다.
// 사진은 이 기기(IndexedDB)에만 저장하고 서버·크루·피드로 보내지 않는다. 치수는 기존 신체 기록(body)을 그대로 쓴다.
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { openSheet, closeSheet, confirmSheet, choose } from '../ui/sheet.js';
import { getState, body as B } from '../workout/state.js';
import { todayKey, dateKey, shortDate } from '../utils/date.js';
import { BODY_METRICS, HERO_METRICS, SIZE_METRICS, latest, compareAt, daysSincePhoto, r1 } from '../utils/bodyLog.js';
import { POSES, poseName, listPhotos, getPhoto, savePhoto, updatePhoto, deletePhoto, shrinkImage, fileToImage, exportPhotos, importPhotos } from '../utils/photoStore.js';

const ui = { mode: 'main', pose: 'front', a: null, b: null, cmp: 'side', slide: 50 };
let photos = null;          // null = 아직 불러오지 않음
const urls = new Map();     // 사진 id → 화면용 주소
let rootEl = null;

const metric = k => BODY_METRICS.find(m => m[0] === k);
const signed = v => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(r1(v))}`;
const koDate = k => { const [, m, d] = k.split('-').map(Number); return `${m}월 ${d}일`; };
// 늘면 좋은 항목(근육·가슴·팔)은 파랑, 줄면 좋은 항목(체지방·허리)은 초록으로 내려갈 때, 체중은 색 없이
const tone = (k, d) => (!d || k === 'weight' || k === 'thigh' ? '' : ['muscle', 'chest', 'arm'].includes(k) ? (d > 0 ? 'good' : 'bad') : d < 0 ? 'good' : 'bad');

async function loadPhotos() {
  photos = await listPhotos();
  await Promise.all(photos.filter(p => !urls.has(p.id)).map(async p => {
    try { const blob = await getPhoto(p.id); if (blob) urls.set(p.id, URL.createObjectURL(blob)); } catch { /* 읽지 못한 사진은 빈 칸 */ }
  }));
  refresh();
}
function refresh() {
  if (rootEl?.isConnected && rootEl.querySelector('.bd')) render(rootEl, getState());
}
const img = (p, cls = '') => (urls.get(p.id) ? `<img class="${cls}" src="${urls.get(p.id)}" alt="${esc(`${koDate(p.date)} ${poseName(p.pose)} 사진`)}" loading="lazy">` : '<span class="bd-noimg"></span>');

// ---------- 화면 ----------
function hero(st) {
  return `<div class="bd-hero">${HERO_METRICS.map(k => {
    const [, l, u] = metric(k);
    const x = latest(st.body, k);
    return `<div><small>${l}</small><b>${x ? `${x.value}<i>${u}</i>` : '–'}</b>${x?.diff != null ? `<em class="${tone(k, x.diff)}">${x.diff > 0 ? '▲' : x.diff < 0 ? '▼' : ''} ${Math.abs(x.diff)}</em>` : '<em></em>'}</div>`;
  }).join('')}</div>`;
}

function photoGrid() {
  if (photos == null) return '<div class="bd-grid"><span class="bd-tile load"></span><span class="bd-tile load"></span><span class="bd-tile load"></span></div>';
  const gap = daysSincePhoto(photos, todayKey());
  const list = [...photos].reverse().slice(0, 11);
  return `<div class="bd-grid">
    <button type="button" class="bd-tile add" data-action="bd-shoot">${icon('plus')}<b>사진 찍기</b><small>${gap == null ? '첫 사진을 남겨 보세요' : gap >= 14 ? `${Math.round(gap / 7)}주 만이에요` : gap ? `${gap}일 전에 찍었어요` : '오늘 찍었어요'}</small></button>
    ${list.map(p => `<button type="button" class="bd-tile" data-action="bd-photo" data-id="${p.id}">${img(p)}<span>${shortDate(p.date)} ${poseName(p.pose)}</span></button>`).join('')}
  </div>
  <label class="bd-album">${icon('upload')} 앨범에서 사진 넣기<input type="file" accept="image/*" multiple data-change="bd-album" hidden></label>`;
}

function sizeList(st) {
  const rows = SIZE_METRICS.map(k => {
    const [, l, u] = metric(k);
    const x = latest(st.body, k);
    return `<div class="bd-row"><span>${l}</span><b>${x ? `${x.value}<i>${u}</i>` : '<i>–</i>'}</b><em class="${tone(k, x?.diff)}">${x?.diff != null ? `${x.diff > 0 ? '▲' : x.diff < 0 ? '▼' : ''} ${Math.abs(x.diff)}` : ''}</em></div>`;
  }).join('');
  return `<div class="bd-sizes">${rows}</div>`;
}

function mainView(st) {
  const last = [...st.body].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  return `<div class="wp bd">
    <div class="wp-head bd-head"><h1>몸 <em>기록</em></h1><p>${last ? `최근 측정 ${shortDate(last.date)}` : '체중·인바디·치수와 사진을 남겨 변화를 보세요'}</p>
      <button type="button" class="bd-add" data-action="bd-measure">${icon('plus')} 측정 기록</button></div>
    ${hero(st)}
    <h2 class="bd-sec">진행 사진 ${photos?.length >= 2 ? `<button type="button" data-action="bd-compare">비교하기 ${icon('chevron')}</button>` : ''}</h2>
    ${photoGrid()}
    <h2 class="bd-sec">몸 치수 <button type="button" data-action="bd-measure">${icon('plus')} 기록</button></h2>
    ${sizeList(st)}
    ${st.body.length ? `<h2 class="bd-sec">측정 기록 <a href="#/analytics">그래프 ${icon('chevron')}</a></h2>
    <ul class="bd-log">${[...st.body].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map(b => `<li><b>${shortDate(b.date)}</b><span>${BODY_METRICS.filter(([k]) => b[k]).map(([k, l, u]) => `${l} ${b[k]}${u}`).join(' · ')}</span><button type="button" class="bd-x" data-action="bd-del" data-id="${b.id}" aria-label="${shortDate(b.date)} 측정 기록 삭제">${icon('x')}</button></li>`).join('')}</ul>` : ''}
    <p class="bd-lock">${icon('lock')} 사진은 이 폰에만 저장돼요. 크루·피드에 올라가지 않고, 폰을 바꾸면 백업 파일로 옮겨야 해요.</p>
    <div class="bd-backup"><button type="button" data-action="bd-export" ${photos?.length ? '' : 'disabled'}>${icon('download')} 사진 백업 내보내기</button>
      <label>${icon('upload')} 사진 백업 복구<input type="file" accept="application/json,.json" data-change="bd-import" hidden></label></div>
  </div>`;
}

function compareView(st) {
  const list = (photos || []).filter(p => p.pose === ui.pose);
  const a = list.find(p => p.id === ui.a) || list[0];
  const b = list.find(p => p.id === ui.b) || list.at(-1);
  const opts = sel => list.map(p => `<option value="${p.id}" ${p === sel ? 'selected' : ''}>${koDate(p.date)}</option>`).join('');
  const deltas = a && b ? compareAt(st.body, a.date, b.date) : [];
  const days = a && b ? Math.round((Date.parse(b.date) - Date.parse(a.date)) / 86400000) : 0;
  const label = (p, side) => { const wv = deltasAt(st, p.date); return `<span class="bd-cap ${side}">${shortDate(p.date)}${wv ? ` · ${wv}kg` : ''}</span>`; };
  return `<div class="wp bd cmp">
    <div class="bd-top"><button type="button" class="bd-back" data-action="bd-main">${icon('back')}<span>몸 기록</span></button><b>비교하기</b><span></span></div>
    <div class="bd-chips">${POSES.map(([k, l]) => `<button type="button" class="${ui.pose === k ? 'on' : ''}" data-action="bd-pose" data-v="${k}">${l}</button>`).join('')}
      <button type="button" class="mode" data-action="bd-cmp-mode">${ui.cmp === 'side' ? '밀어 보기' : '나란히 보기'}</button></div>
    ${list.length < 2 ? `<div class="wp-empty">${poseName(ui.pose)} 사진이 2장 이상 있어야 비교할 수 있어요</div>` : `
    ${ui.cmp === 'side'
      ? `<div class="bd-pair"><div>${img(a)}${label(a, 'l')}</div><div>${img(b)}${label(b, 'r')}</div></div>`
      : `<div class="bd-slide" style="--x:${ui.slide}%"><div class="under">${img(b)}</div><div class="over">${img(a)}</div><i class="bar" aria-hidden="true"></i>${label(a, 'l')}${label(b, 'r')}
          <input type="range" min="0" max="100" value="${ui.slide}" data-change="bd-slide" aria-label="두 사진 경계 옮기기"></div>`}
    <div class="bd-dates"><select data-change="bd-a" aria-label="앞 사진">${opts(a)}</select><span>${days > 0 ? `${days >= 14 ? `${Math.round(days / 7)}주` : `${days}일`} 차이` : ''}</span><select data-change="bd-b" aria-label="뒤 사진">${opts(b)}</select></div>
    ${deltas.length ? `<div class="bd-delta">${deltas.slice(0, 8).map(([k, l, u, d]) => `<div><small>${l}</small><b class="${tone(k, d)}">${signed(d)}<i>${u}</i></b></div>`).join('')}</div>` : '<p class="bd-note">두 날짜 무렵에 측정한 체중·치수가 있으면 변화도 함께 보여요.</p>'}
    <button type="button" class="btn primary big bd-save" data-action="bd-save-cmp" data-a="${a.id}" data-b="${b.id}">${icon('download')} 비교 사진 이미지로 저장</button>
    <p class="bd-note">저장한 이미지는 내가 직접 보낼 때만 다른 곳에 나가요.</p>`}
  </div>`;
}
function deltasAt(st, date) {
  const list = [...st.body].filter(b => b.weight > 0 && b.date <= date).sort((a, b) => a.date.localeCompare(b.date));
  return list.at(-1)?.weight || null;
}

export function render(root, st) {
  rootEl = root;
  if (photos == null) void loadPhotos();
  root.innerHTML = ui.mode === 'compare' ? compareView(st) : mainView(st);
}

export function onEnter() { ui.mode = 'main'; if (photos != null) void loadPhotos(); }

export function onAction(action, el) {
  switch (action) {
    case 'bd-measure': openMeasure(); return false;
    case 'bd-del': confirmSheet('측정 기록 삭제', '이 측정 기록을 삭제할까요?', { ok: '삭제', danger: true }).then(ok => { if (ok) B.remove(el.dataset.id); }); return false;
    case 'bd-shoot': openCamera(); return false;
    case 'bd-photo': openPhoto(el.dataset.id); return false;
    case 'bd-compare': {
      // 사진이 가장 많은 자세로 시작
      const count = k => photos.filter(p => p.pose === k).length;
      ui.pose = [...POSES].sort((a, b) => count(b[0]) - count(a[0]))[0][0];
      ui.mode = 'compare'; ui.a = ui.b = null; window.scrollTo(0, 0); return true;
    }
    case 'bd-main': ui.mode = 'main'; return true;
    case 'bd-pose': ui.pose = el.dataset.v; ui.a = ui.b = null; return true;
    case 'bd-cmp-mode': ui.cmp = ui.cmp === 'side' ? 'slide' : 'side'; return true;
    case 'bd-save-cmp': saveCompare(el.dataset.a, el.dataset.b); return false;
    case 'bd-export': exportBackup(); return false;
    default: return false;
  }
}

export function onInput(el) {
  // 밀어 보기: 끄는 동안 다시 그리지 않고 경계만 옮긴다
  if (el.dataset.change === 'bd-slide') { ui.slide = +el.value; el.closest('.bd-slide')?.style.setProperty('--x', `${ui.slide}%`); }
}

export async function onChange(kind, el) {
  if (kind === 'bd-a') { ui.a = el.value; return true; }
  if (kind === 'bd-b') { ui.b = el.value; return true; }
  if (kind === 'bd-slide') return false;
  if (kind === 'bd-album' && el.files?.length) {
    const files = [...el.files]; el.value = '';
    const pose = await choose(`${files.length}장 · 어떤 자세인가요?`, POSES.map(([v, l]) => ({ label: l, value: v })));
    if (!pose) return false;
    let n = 0;
    for (const f of files) {
      try {
        const im = await fileToImage(f);
        const { blob, w, h } = await shrinkImage(im);
        // 앨범 사진은 찍은 날(파일 날짜)로, 미래 날짜면 오늘로
        const d = f.lastModified ? dateKey(new Date(f.lastModified)) : todayKey();
        await savePhoto({ blob, w, h, pose, date: d > todayKey() ? todayKey() : d });
        n++;
      } catch { /* 읽을 수 없는 파일은 건너뜀 */ }
    }
    toast(n ? `사진 ${n}장을 넣었어요` : '사진을 읽을 수 없어요', n ? '' : 'warn');
    await loadPhotos();
    return false;
  }
  if (kind === 'bd-import' && el.files?.[0]) {
    try { const n = await importPhotos(await el.files[0].text()); toast(n ? `사진 ${n}장을 복구했어요` : '새로 넣을 사진이 없어요'); await loadPhotos(); }
    catch { toast('사진 백업 파일이 아니에요', 'warn'); }
    el.value = '';
  }
  return false;
}

// ---------- 측정값 입력 (지난 값에서 −/+ 로 고치고, 고친 칸만 저장) ----------
function openMeasure() {
  const st = getState();
  const last = Object.fromEntries(BODY_METRICS.map(([k]) => [k, latest(st.body, k)?.value ?? null]));
  const draft = {};
  let date = todayKey();
  const val = k => draft[k] ?? last[k];
  openSheet({
    title: '측정 기록',
    render: () => `<div class="bd-form">
      <label class="bd-date">측정한 날<input type="date" class="input sm" value="${date}" max="${todayKey()}" data-k="date"></label>
      <p class="bd-hint">회색 숫자는 지난번 값이에요. 바뀐 항목만 −/+ 로 고치거나 눌러서 입력하세요.</p>
      ${BODY_METRICS.map(([k, l, u, step]) => `<div class="bd-in ${draft[k] != null ? 'set' : ''}">
        <span>${l}<small>${u}${['muscle', 'fatKg', 'fatPct'].includes(k) ? ' · 인바디' : ''}</small></span>
        <button type="button" data-action="m-step" data-k="${k}" data-v="${-step}" aria-label="${l} ${step} 줄이기">−</button>
        <input type="number" inputmode="decimal" step="any" min="0" id="bm-${k}" data-k="${k}" value="${draft[k] ?? ''}" placeholder="${last[k] ?? '–'}" aria-label="${l} ${u}">
        <button type="button" data-action="m-step" data-k="${k}" data-v="${step}" aria-label="${l} ${step} 늘리기">+</button>
      </div>`).join('')}
      <div class="sheet-foot"><button type="button" class="btn primary big" data-action="m-save" ${Object.keys(draft).length ? '' : 'disabled'}>저장${Object.keys(draft).length ? ` (${Object.keys(draft).length}개 항목)` : ''}</button></div>
    </div>`,
    onInput: el => {
      if (el.dataset.k === 'date') { if (el.value) date = el.value; return false; }
      const k = el.dataset.k;
      if (!k) return false;
      if (el.value === '') delete draft[k]; else if (+el.value > 0) draft[k] = +el.value;
      // 저장 버튼 글자만 바꾼다 (입력 중 다시 그리면 키보드가 닫힘)
      const btn = el.closest('.bd-form')?.querySelector('[data-action="m-save"]');
      const n = Object.keys(draft).length;
      if (btn) { btn.disabled = !n; btn.textContent = `저장${n ? ` (${n}개 항목)` : ''}`; }
      el.closest('.bd-in')?.classList.toggle('set', draft[k] != null);
      return false;
    },
    onAction: (a, el) => {
      if (a === 'm-step') {
        const k = el.dataset.k;
        const base = val(k) ?? (k === 'weight' ? 70 : 0);
        draft[k] = Math.max(0, r1(+base + +el.dataset.v));
        if (!draft[k]) delete draft[k];
        return true;
      }
      if (a === 'm-save') {
        const r = B.add({ ...draft, date });
        if (!r) { toast('측정값을 하나 이상 넣어 주세요', 'warn'); return false; }
        toast(`${shortDate(date)} 측정을 저장했어요`);
        return 'close';
      }
      return false;
    },
  });
}

// ---------- 사진 크게 보기 ----------
function openPhoto(id) {
  const p = photos?.find(x => x.id === id);
  if (!p) return;
  openSheet({
    title: `${koDate(p.date)} · ${poseName(p.pose)}`,
    render: () => `<div class="bd-view">${img(p)}</div>
      <div class="sheet-foot"><button type="button" class="btn ghost" data-action="pose">자세 바꾸기</button><button type="button" class="btn danger" data-action="del">${icon('trash')} 삭제</button></div>`,
    onAction: async a => {
      if (a === 'del') {
        closeSheet(true);
        if (!await confirmSheet('사진 삭제', '이 사진을 폰에서 지울까요? 되돌릴 수 없어요.', { ok: '삭제', danger: true })) return false;
        await deletePhoto(id);
        const u = urls.get(id); if (u) URL.revokeObjectURL(u); urls.delete(id);
        toast('사진을 지웠어요');
        await loadPhotos();
        return false;
      }
      if (a === 'pose') {
        const v = await choose('자세', POSES.map(([k, l]) => ({ label: l, value: k, active: p.pose === k })));
        if (v) { await updatePhoto(id, { pose: v }); await loadPhotos(); }
        return false;
      }
      return false;
    },
  });
}

// ---------- 사진 찍기: 앱 안 카메라 + 지난 사진 흐리게 겹쳐 보기 ----------
let cam = null; // { el, stream, facing, pose, timer, ghost, busy }

async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) { pickFromCamera(); return; }
  const el = document.createElement('div');
  el.className = 'bd-cam';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', '진행 사진 찍기');
  document.body.append(el);
  document.body.classList.add('sheet-open');
  cam = { el, stream: null, facing: 'user', pose: 'front', timer: 0, ghost: true, busy: false };
  el.addEventListener('click', camClick);
  drawCam();
  await startStream();
}

function lastOfPose(pose) { return [...(photos || [])].filter(p => p.pose === pose).at(-1) || null; }

function drawCam(count = null) {
  if (!cam) return;
  const g = cam.ghost ? lastOfPose(cam.pose) : null;
  const video = cam.el.querySelector('video');
  cam.el.innerHTML = `<div class="bd-cam-view ${cam.facing === 'user' ? 'mirror' : ''}">
      ${g && urls.get(g.id) ? `<img class="ghost" src="${urls.get(g.id)}" alt="">` : ''}
      ${count != null ? `<b class="count">${count}</b>` : ''}
    </div>
    <div class="bd-cam-top"><button type="button" data-cam="close" aria-label="닫기">${icon('x')}</button>
      <span class="pill">${g ? `지난 사진(${shortDate(g.date)})을 <em>흐리게 겹쳐</em> 보여 줘요` : `${poseName(cam.pose)} 첫 사진이에요. 전신이 나오게 서 주세요`}</span>
      <button type="button" data-cam="timer" aria-label="타이머">${cam.timer ? `${cam.timer}s` : icon('timer')}</button></div>
    <div class="bd-cam-bottom">
      <div class="poses">${POSES.map(([k, l]) => `<button type="button" class="${cam.pose === k ? 'on' : ''}" data-cam="pose" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="row"><button type="button" data-cam="album">앨범에서<br>고르기</button><button type="button" class="shutter" data-cam="shot" aria-label="찍기" ${cam.busy ? 'disabled' : ''}></button><button type="button" data-cam="flip">카메라<br>전환</button></div>
      <button type="button" class="ghost-t" data-cam="ghost">겹쳐 보기 ${cam.ghost ? '켜짐' : '꺼짐'}</button>
    </div>`;
  const view = cam.el.querySelector('.bd-cam-view');
  const v = video || Object.assign(document.createElement('video'), { autoplay: true, muted: true, playsInline: true });
  v.setAttribute('playsinline', '');
  view.prepend(v);
  if (cam.stream && v.srcObject !== cam.stream) v.srcObject = cam.stream;
  if (cam.stream) v.play?.().catch(() => {});
}

async function startStream() {
  if (!cam) return;
  cam.stream?.getTracks().forEach(t => t.stop());
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: cam.facing, width: { ideal: 1440 }, height: { ideal: 1920 } }, audio: false });
    drawCam();
  } catch {
    closeCamera();
    toast('카메라를 열 수 없어 아이폰 카메라로 찍을게요', 'warn');
    pickFromCamera();
  }
}

function closeCamera() {
  if (!cam) return;
  cam.stream?.getTracks().forEach(t => t.stop());
  cam.el.remove();
  cam = null;
  if (!document.getElementById('sheet')?.classList.contains('open')) document.body.classList.remove('sheet-open');
}

async function camClick(e) {
  const b = e.target.closest('[data-cam]');
  if (!b || !cam) return;
  const k = b.dataset.cam;
  if (k === 'close') closeCamera();
  else if (k === 'pose') { cam.pose = b.dataset.v; drawCam(); }
  else if (k === 'ghost') { cam.ghost = !cam.ghost; drawCam(); }
  else if (k === 'timer') { cam.timer = cam.timer === 0 ? 5 : cam.timer === 5 ? 10 : 0; drawCam(); }
  else if (k === 'flip') { cam.facing = cam.facing === 'user' ? 'environment' : 'user'; await startStream(); }
  else if (k === 'album') { const pose = cam.pose; closeCamera(); pickFromCamera(pose, false); }
  else if (k === 'shot' && !cam.busy) {
    cam.busy = true;
    for (let s = cam.timer; s > 0 && cam; s--) { drawCam(s); await new Promise(r => setTimeout(r, 1000)); }
    if (!cam) return;
    const v = cam.el.querySelector('video');
    if (!v?.videoWidth) { cam.busy = false; drawCam(); toast('카메라가 아직 준비되지 않았어요', 'warn'); return; }
    try {
      const { blob, w, h } = await shrinkImage(v, { mirror: cam.facing === 'user' });
      await savePhoto({ blob, w, h, pose: cam.pose, date: todayKey() });
      toast(`${poseName(cam.pose)} 사진을 저장했어요`);
      cam.busy = false;
      await loadPhotos();
      // 다음 자세로 넘겨 이어서 찍기 쉽게
      const i = POSES.findIndex(p => p[0] === cam?.pose);
      if (cam) { cam.pose = POSES[(i + 1) % POSES.length][0]; drawCam(); }
    } catch { if (cam) { cam.busy = false; drawCam(); } toast('사진을 저장하지 못했어요', 'warn'); }
  }
}

/** 앱 안 카메라를 못 쓸 때: 아이폰 카메라(또는 앨범)로 */
async function pickFromCamera(pose = null, capture = true) {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
  if (capture) input.setAttribute('capture', 'user');
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    if (!f) return;
    const p = pose || await choose('어떤 자세인가요?', POSES.map(([v, l]) => ({ label: l, value: v })));
    if (!p) return;
    try {
      const { blob, w, h } = await shrinkImage(await fileToImage(f));
      await savePhoto({ blob, w, h, pose: p, date: todayKey() });
      toast(`${poseName(p)} 사진을 저장했어요`);
      await loadPhotos();
    } catch { toast('사진을 읽을 수 없어요', 'warn'); }
  });
  input.click();
}

// ---------- 비교 이미지 저장 / 백업 ----------
async function saveCompare(aId, bId) {
  const st = getState();
  const [a, b] = [aId, bId].map(id => photos.find(p => p.id === id));
  if (!a || !b) return;
  try {
    const ims = await Promise.all([a, b].map(p => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = urls.get(p.id); })));
    const H = 1200, W = Math.round(H * 0.75);
    const c = document.createElement('canvas');
    c.width = W * 2 + 12; c.height = H + 150;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    ims.forEach((im, i) => {
      const k = Math.max(W / im.width, H / im.height);
      const sw = W / k, sh = H / k;
      g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, i * (W + 12), 0, W, H);
    });
    g.fillStyle = '#17191d'; g.font = '800 44px sans-serif'; g.textBaseline = 'middle';
    [a, b].forEach((p, i) => { const wv = deltasAt(st, p.date); g.fillText(`${koDate(p.date)}${wv ? ` · ${wv}kg` : ''}`, i * (W + 12) + 24, H + 52); });
    const d = compareAt(st.body, a.date, b.date).slice(0, 4).map(([, l, u, v]) => `${l} ${signed(v)}${u}`).join('   ');
    g.fillStyle = '#e51e2a'; g.font = '800 34px sans-serif'; g.fillText(d || 'YONGWON GYM', 24, H + 112);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    const file = new File([blob], `yongwon-body-${a.date}-${b.date}.jpg`, { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return; }
    download(file);
  } catch { toast('이미지를 만들지 못했어요', 'warn'); }
}

function download(file) {
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function exportBackup() {
  try {
    toast('백업 파일을 만드는 중…');
    const text = await exportPhotos();
    download(new File([text], `yongwon-gym-photos-${todayKey()}.json`, { type: 'application/json' }));
  } catch { toast('백업 파일을 만들지 못했어요', 'warn'); }
}
