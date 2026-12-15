// MY — 간결한 프로필(핵심 수치) + 설정 목록. 경력·선호·목표와 세부 기록 설정은 편집 시트로 분리
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { confirmSheet, promptSheet, openSheet } from '../ui/sheet.js';
import { openPlateSettings } from './logger.js';
import { barOf } from '../workout/plates.js';
import { installEnv, openInstallGuide } from '../ui/install.js';
import { getState, updateProfile, updateSettings, exportAll, exportCsv, importAll, resetAll } from '../workout/state.js';
import { doneSessions, sessionSummary } from '../workout/calc.js';
import { dur } from '../ui/format.js';
import { todayKey, weekStart } from '../utils/date.js';
import { social, linkProvider, providersOf, errText, setCrewPushOff } from '../social/social.js';
import { account, syncNow } from '../sync/sync.js';
import { confirmLogout } from './login.js';
import { APP_VERSION } from '../version.js';
import { hasUnseen } from '../ui/updates.js';
import { loadSong, saveSong, setRange, removeSong, MAX_FILE_MB } from '../workout/restSound.js';
import { ensurePush, pushSupported } from '../workout/restPush.js';

const PROVIDERS = { google: 'Google', kakao: '카카오', email: '이메일' };
function accountRows() {
  if (social.status !== 'in') return social.status === 'off' ? row('계정', '<em class="muted sm">서버 미연결</em>') : row('계정', '<em class="muted sm">오프라인 · 이 기기에 저장 중</em>');
  const u = social.user;
  // 같은 이메일로 구글·카카오를 쓰면 한 계정에 연결되므로 연결된 방법을 모두 보여 준다 (구글 · 이메일)
  const list = providersOf(u);
  // 아직 안 붙인 구글·카카오: 연결하면 어느 쪽으로 로그인해도 같은 계정 (카카오는 이메일이 없어 자동으로 못 합친다)
  const linkable = ['google', 'kakao'].filter(p => !list.includes(p));
  const via = [...list].sort((a, b) => (a === 'email') - (b === 'email')).map(p => PROVIDERS[p] || p).join(' · ');
  const sync = account.state === 'syncing' ? '맞추는 중…'
    : account.state === 'offline' ? `오프라인${account.pending ? ` · 대기 ${account.pending}건` : ''}`
    : account.state === 'error' ? '동기화 오류 · 눌러서 다시 시도'
    : account.pending ? `올릴 변경 ${account.pending}건` : '모든 기록 저장됨';
  return `${row('로그인 계정', `<em>${esc(u.email || social.me?.nickname || '')}</em>`, via ? `${via} 로그인` : '')}
      ${linkable.map(p => `<button type="button" class="set-row link-row" data-action="link-provider" data-v="${p}"><span class="sr-label">${PROVIDERS[p]} 연결<small>연결하면 ${PROVIDERS[p]}로 로그인해도 같은 계정이에요</small></span><span class="sr-ctl">${icon('chevron')}</span></button>`).join('')}
      ${linkRow('기록 동기화', 'sync', sync, account.state === 'error' ? 'refresh' : 'check')}
      ${linkRow('커뮤니티 프로필', 'community', esc(social.me?.nickname || ''))}
      ${linkRow('로그아웃', 'logout', '', 'logout')}`;
}

const CAREERS = ['', '6개월 미만', '6개월~1년', '1~3년', '3년 이상'];
const PREFS = ['웨이트', '맨몸', '유산소', '스트레칭'];
const SCOPES = [['public', '전체 공개'], ['friends', '친구 공개'], ['private', '비공개']];

const seg = (key, value, options) => `<div class="seg sm-seg">${options.map(([v, l]) => `<button type="button" class="${String(value) === String(v) ? 'active' : ''}" data-action="set" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
// 휴식 종료 알림 설명: 잠금 화면에서도 오는지 알려 준다
function notifyHint() {
  if (!pushSupported()) return installEnv().ios && !installEnv().standalone ? '잠금 화면에서도 받으려면 홈 화면에 추가한 앱으로 열어 주세요' : '화면이 꺼져 있으면 늦거나 오지 않을 수 있음';
  if (social.status !== 'in') return '로그인하면 화면이 꺼져 있어도 와요';
  return '화면이 꺼져 있어도 휴식이 끝나면 알림';
}
// 크루 알림(콕 찌르기·박수) 설명: 크루가 보낸 알림이 잠금 화면에 오려면 무엇이 필요한지
function crewPushHint() {
  if (!pushSupported()) return installEnv().ios && !installEnv().standalone ? '홈 화면에 추가한 앱에서 켜야 받을 수 있어요' : '이 브라우저에서는 받을 수 없어요';
  return '크루가 보낸 💪 콕 찌르기·👏 박수를 잠금 화면에';
}
const toggle = (key, on, label, sub = '') => `<label class="set-row switch-row"><span class="sr-label">${label}${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" class="switch" data-change="toggle" data-k="${key}" ${on ? 'checked' : ''}></label>`;

// 설정 목록 한 줄: 왼쪽 이름, 오른쪽 값·조작
const row = (label, control, sub = '') => `<div class="set-row"><span class="sr-label">${label}${sub ? `<small>${sub}</small>` : ''}</span><span class="sr-ctl">${control}</span></div>`;
const linkRow = (label, action, value = '', ico = 'chevron', extra = '') => `<button type="button" class="set-row link-row ${extra}" data-action="${action}"><span class="sr-label">${label}</span><span class="sr-ctl">${value ? `<em>${value}</em>` : ''}${icon(ico)}</span></button>`;
const restText = v => (v >= 60 ? `${Math.floor(v / 60)}분${v % 60 ? ` ${v % 60}초` : ''}` : `${v}초`);

/** 운동 기록에 쓰는 설정(주간 목표·단위·세부 설정·휴식 타이머). 마이페이지와 홈 「기록 설정」 화면이 함께 쓴다 */
function recordSettings(s) {
  return `
    <h2 class="set-title">운동</h2>
    <div class="set-list">
      ${row('주간 운동 목표', `<span class="stepper"><button type="button" class="icon-btn" data-action="goal" data-v="-1" aria-label="줄이기">${icon('minus')}</button><b>${s.weeklyGoal}<small>일</small></b><button type="button" class="icon-btn" data-action="goal" data-v="1" aria-label="늘리기">${icon('plus')}</button></span>`)}
      ${row('중량 단위', seg('unit', s.unit, [['kg', 'kg'], ['lb', 'lb']]))}
      ${linkRow('기록 세부 설정', 'more-settings', `${s.weightStep}${s.unit} · ${s.repStep}회 · ${s.distUnit}`)}
      ${linkRow('원판 · 봉 설정', 'plate-settings', `빈 봉 ${barOf(s, s.unit)}${s.unit}${(s.plateOff?.[s.unit] || []).length ? ` · 없는 원판 ${s.plateOff[s.unit].join('·')}` : ''}`)}
      ${linkRow('몸 기록 · 진행 사진', 'body', '체중 · 치수 · 사진')}
    </div>

    <h2 class="set-title" id="rest-settings">휴식 타이머</h2>
    <div class="set-list">
      ${row('<label for="rest-default">기본 휴식 시간</label>', `<select id="rest-default" class="input sm" data-change="setting" data-k="restDefault">${[...new Set([15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300, s.restDefault])].sort((a, b) => a - b).map(v => `<option value="${v}" ${s.restDefault === v ? 'selected' : ''}>${restText(v)}</option>`).join('')}</select>`, '개별 휴식 시간이 있는 종목·세트는 해당 시간 적용')}
      ${toggle('autoRest', s.autoRest !== false, '세트 완료 시 휴식 자동 시작', '끄면 세트 완료 후 휴식 시작 버튼을 눌러 시작')}
      ${toggle('restAutoNext', s.restAutoNext !== false, '휴식 끝나면 자동으로 다음 세트', '휴식이 끝나면 바로 기록 화면으로. 끄면 「다음 세트 시작」을 누를 때까지 초과 시간을 셉니다 (휴식 화면에서도 바꿀 수 있음)')}
      ${toggle('sound', s.sound, '휴식 종료 소리')}
      ${s.sound && (globalThis.AudioContext || globalThis.webkitAudioContext) ? `
        ${row('알림음', seg('restSound', ['song', 'signal'].includes(s.restSound) ? s.restSound : 'chime', [['chime', '벨소리'], ['signal', '신호등'], ['song', '내 노래']]))}
        ${s.restSound === 'song' ? `<div class="song-box" data-song-box>${songBox()}</div>` : s.restSound === 'signal' ? row('신호등 소리', '<button type="button" class="btn ghost sm" data-rest-preview="signal">미리 듣기</button>', '삐리리리 · 삐리리') : row('벨소리', '<button type="button" class="btn ghost sm" data-rest-preview>미리 듣기</button>')}` : ''}
    </div>`;
}

// ---------- 휴식 알림음: 내 노래 ----------
let song;          // undefined = 아직 안 불러옴, null = 없음
let songBusy = '';  // 처리 중 안내 문구
const mmss = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
function songBox() {
  if (song === undefined) {
    loadSong().then(r => { song = r; refreshSongBox(); });
    return '<p class="song-note">불러오는 중…</p>';
  }
  const pick = label => `<label class="btn ${song ? 'ghost' : 'primary'} sm song-pick">${label}<input type="file" accept="audio/*,.mp3,.m4a,.aac,.wav" data-change="song-file" hidden></label>`;
  if (songBusy) return `<p class="song-note">${esc(songBusy)}</p>`;
  if (!song) {
    return `${row('노래 넣기', pick('파일 고르기'), '휴대폰에 저장된 mp3·m4a 파일 · 이 기기 안에만 저장돼요')}
      <p class="song-note">노래를 넣기 전에는 벨소리가 울려요. 음악 앱(멜론·애플뮤직 등)의 곡은 고를 수 없어요.</p>`;
  }
  const starts = [];
  for (let t = 0; t < Math.max(1, song.duration - 3); t += 5) starts.push(t);
  if (!starts.includes(Math.floor(song.start / 5) * 5)) starts.push(Math.floor(song.start / 5) * 5);
  return `${row(`<span class="song-name">♪ ${esc(song.name)}</span>`, `${pick('바꾸기')}<button type="button" class="btn ghost sm" data-action="song-remove">지우기</button>`, `전체 ${mmss(song.duration)}`)}
    ${row('<label for="song-start">시작 위치</label>', `<select id="song-start" class="input sm" data-change="song-range" data-k="start">${starts.sort((a, b) => a - b).map(t => `<option value="${t}" ${Math.floor(song.start / 5) * 5 === t ? 'selected' : ''}>${mmss(t)}</option>`).join('')}</select>`, '노래의 이 부분부터 울려요')}
    ${row('<label for="song-len">울리는 길이</label>', `<select id="song-len" class="input sm" data-change="song-range" data-k="len">${[5, 10, 15, 20].map(n => `<option value="${n}" ${song.len === n ? 'selected' : ''}>${n}초</option>`).join('')}</select>`, '「다음 세트 시작」을 누르면 바로 멈춰요')}
    ${row('들어 보기', '<button type="button" class="btn ghost sm" data-rest-preview="song">미리 듣기 / 멈춤</button>')}`;
}
function refreshSongBox() {
  const box = document.querySelector('[data-song-box]');
  if (box) box.innerHTML = songBox();
}

let section = '';
export function onEnter(params) { section = params.get('section') || ''; }

function renderRecord(root, s) {
  root.innerHTML = `<div class="mypage my-compact my-record wp my" data-top-title="기록 설정">
    <div class="page-head"><h1>기록 설정</h1></div>
    <p class="my-foot">운동을 기록할 때 쓰는 기본값이에요. 바꾸면 바로 저장됩니다.</p>
    ${recordSettings(s)}
    <a href="#/mypage" class="set-row link-row"><span class="sr-label">다른 설정 보기 (화면·계정·데이터)</span><span class="sr-ctl">${icon('chevron')}</span></a>
  </div>`;
}

export function render(root, st) {
  if (section === 'record') return renderRecord(root, st.settings);
  const { profile: p, settings: s } = st;
  const done = doneSessions(st.sessions);
  const totalSec = done.reduce((n, x) => n + sessionSummary(x).durationSec, 0);
  const sets = done.reduce((n, x) => n + sessionSummary(x).sets, 0);
  const env = installEnv();
  // 이번 주(월~일) 운동한 날 수 — 주간 목표 대비
  const today = todayKey();
  const weekDays = new Set(done.filter(x => x.date >= weekStart(today) && x.date <= today).map(x => x.date)).size;
  const goal = Math.max(1, s.weeklyGoal || 1);
  const pct = Math.min(100, Math.round(weekDays / goal * 100));
  const mins = Math.round(totalSec / 60);
  const timeBig = mins < 60 ? `${mins}<i>분</i>` : `${Math.floor(mins / 60)}<i>시간</i>${mins % 60 ? ` ${mins % 60}<i>분</i>` : ''}`;
  root.innerHTML = `
  <div class="mypage my-compact wp my">
    <section class="my-hero">
      <div class="my-profile">
        <label class="pf-avatar sm" aria-label="프로필 이미지 변경">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : `<span>${esc((p.nickname || '나').slice(0, 1))}</span>`}
          <input type="file" accept="image/*" data-change="photo" hidden></label>
        <div class="my-id">
          <span class="my-tag">MY PAGE</span>
          <button type="button" class="pf-name" data-action="nickname">${esc(p.nickname)} ${icon('edit')}</button>
          <small>${p.createdAt ? `${esc(p.createdAt)}부터 기록` : '오늘부터 기록'}${p.career ? ` · 경력 ${esc(p.career)}` : ''}</small>
        </div>
        <button type="button" class="btn ghost sm my-edit" data-action="edit-profile">편집</button>
      </div>
      <div class="my-week${weekDays >= goal ? ' is-done' : ''}">
        <div class="mw-top"><span>이번 주 목표</span><b>${weekDays}<i>/${goal}일</i></b></div>
        <div class="mw-bar"><span style="width:${pct}%"></span></div>
      </div>
    </section>
    <div class="my-stats">
      <div><b>${done.length}<i>회</i></b><small>운동 횟수</small></div>
      <div><b>${timeBig}</b><small>총 운동 시간</small></div>
      <div><b>${sets}<i>세트</i></b><small>완료 세트</small></div>
    </div>
    ${done.length ? '' : '<p class="my-hint">운동을 마치고 「운동 완료」를 누르면 여기에 쌓여요</p>'}
    ${p.goal ? `<p class="my-goal">${icon('trophy')} ${esc(p.goal)}</p>` : ''}

${recordSettings(s)}
    <h2 class="set-title">화면 및 알림</h2>
    <div class="set-list">
      ${navigator.wakeLock ? toggle('wakeLock', s.wakeLock, '운동 중 화면 켜두기') : row('운동 중 화면 켜두기', '<em class="muted sm">이 브라우저 미지원</em>')}
      ${navigator.vibrate ? toggle('vibrate', s.vibrate, '진동 피드백', '세트 완료·휴식 종료') : ''}
      ${window.Notification ? toggle('notify', s.notify, '휴식 종료 알림', notifyHint()) : ''}
      ${window.Notification && social.status === 'in' ? toggle('crewPush', s.crewPush !== false && Notification.permission === 'granted', '크루 알림 받기', crewPushHint()) : ''}
      ${row('화면 모드', seg('theme', s.theme, [['dark', '다크'], ['light', '라이트'], ['system', '시스템']]))}
    </div>

    <h2 class="set-title">앱</h2>
    <div class="set-list">
      ${linkRow('업데이트 소식', 'updates', hasUnseen() ? '<b class="upd-new">NEW</b>' : `v${APP_VERSION}`)}
      ${linkRow(env.standalone ? '앱으로 실행 중' : '앱으로 설치하기', 'install', env.standalone ? '설치됨' : '홈 화면에 추가', env.standalone ? 'check' : 'chevron')}
    </div>

    <h2 class="set-title">계정 · 개인정보</h2>
    <div class="set-list">
      ${accountRows()}
      ${row('<label for="share-w">운동 기록 공개</label>', `<select id="share-w" class="input sm" data-change="setting" data-k="shareWorkouts">${SCOPES.map(([v, l]) => `<option value="${v}" ${s.shareWorkouts === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
      ${row('<label for="share-b">신체 정보 공개</label>', `<select id="share-b" class="input sm" data-change="setting" data-k="shareBody">${SCOPES.map(([v, l]) => `<option value="${v}" ${s.shareBody === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`, '서버로 전송하지 않음')}
    </div>

    <h2 class="set-title">데이터</h2>
    <div class="set-list">
      ${linkRow('전체 백업 (JSON)', 'backup', '', 'download')}
      ${linkRow('CSV 내보내기', 'csv', '', 'download')}
      <label class="set-row link-row file"><span class="sr-label">백업 복구</span><span class="sr-ctl">${icon('upload')}</span><input type="file" accept="application/json,.json" data-change="restore" hidden></label>
      ${linkRow('운동 데이터 전체 삭제', 'reset', '', 'trash', 'danger-row')}
    </div>
    <p class="my-foot">${social.status === 'in' ? '운동 기록은 이 기기에 먼저 저장되고 내 계정에 자동으로 보관됩니다.' : '운동 기록은 이 기기에 저장됩니다.'}${st.meta.migratedSessions ? ` 이전 버전 기록 ${st.meta.migratedSessions}일치를 옮겼습니다.` : ''}</p>
    <p class="my-version"><a href="#/updates">용원헬스 v${APP_VERSION} · 업데이트 소식</a></p>
  </div>`;
}

/** 프로필 편집: 경력·선호 운동·목표 */
function openProfileEdit() {
  openSheet({
    title: '프로필 편집',
    render: () => {
      const p = getState().profile;
      return `<div class="field">운동 경력<div class="chips wrap">${CAREERS.filter(Boolean).map(c => `<button type="button" class="chip sm ${p.career === c ? 'active' : ''}" data-action="career" data-v="${c}">${c}</button>`).join('')}</div></div>
        <div class="field">선호 운동<div class="chips wrap">${PREFS.map(x => `<button type="button" class="chip sm ${p.prefer?.includes(x) ? 'active' : ''}" data-action="prefer" data-v="${x}">${x}</button>`).join('')}</div></div>
        <label class="field">개인 운동 목표<input id="pf-goal" class="input" maxlength="60" placeholder="예: 벤치프레스 100kg" value="${esc(p.goal || '')}"></label>
        <div class="sheet-foot"><button type="button" class="btn primary big" data-action="done">완료</button></div>`;
    },
    onInput: el => { if (el.id === 'pf-goal') updateProfile({ goal: el.value.trim() }); return false; },
    onAction: (a, el) => {
      const p = getState().profile;
      if (a === 'career') { updateProfile({ career: p.career === el.dataset.v ? '' : el.dataset.v }); return true; }
      if (a === 'prefer') { const cur = p.prefer || []; const v = el.dataset.v; updateProfile({ prefer: cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v] }); return true; }
      if (a === 'done') return 'close';
      return false;
    },
  });
}

/** 기록 세부 설정: 증감 단위·거리 단위 */
function openMoreSettings() {
  openSheet({
    title: '기록 세부 설정',
    render: () => {
      const s = getState().settings;
      const chips = (k, list, unit) => `<div class="chips wrap">${list.map(v => `<button type="button" class="chip sm ${s[k] === v ? 'active' : ''}" data-action="pick-step" data-k="${k}" data-v="${v}">${v}${unit}</button>`).join('')}</div>`;
      return `<div class="field">중량 증감 단위${chips('weightStep', [0.5, 1, 1.25, 2.5, 5], s.unit)}</div>
        <div class="field">반복 증감 단위${chips('repStep', [1, 2, 5], '회')}</div>
        <div class="field">거리 단위<div class="chips wrap">${[['km', 'km'], ['mi', 'mi']].map(([v, l]) => `<button type="button" class="chip sm ${s.distUnit === v ? 'active' : ''}" data-action="pick-dist" data-v="${v}">${l}</button>`).join('')}</div></div>`;
    },
    onAction: (a, el) => {
      if (a === 'pick-step') { updateSettings({ [el.dataset.k]: Number(el.dataset.v) }); return true; }
      if (a === 'pick-dist') { updateSettings({ distUnit: el.dataset.v }); return true; }
      return false;
    },
  });
}

function download(name, text, type) {
  const blob = new Blob([type === 'text/csv' ? `﻿${text}` : text], { type: `${type};charset=utf-8` });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** 프로필 사진을 160px로 줄여 저장 (저장 공간 절약) */
function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 160, c = document.createElement('canvas');
      c.width = c.height = size;
      const k = Math.max(size / img.width, size / img.height);
      const wd = img.width * k, ht = img.height * k;
      c.getContext('2d').drawImage(img, (size - wd) / 2, (size - ht) / 2, wd, ht);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export function onAction(action, el, root, st) {
  const { profile: p, settings: s } = st;
  switch (action) {
    case 'nickname':
      promptSheet('닉네임', { value: p.nickname, maxlength: 12 }).then(v => { if (v?.trim()) updateProfile({ nickname: v.trim() }); });
      return false;
    case 'prefer': {
      const v = el.dataset.v;
      const cur = p.prefer || [];
      updateProfile({ prefer: cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v] });
      return false;
    }
    case 'edit-profile': openProfileEdit(); return false;
    case 'more-settings': openMoreSettings(); return false;
    case 'plate-settings': openPlateSettings(); return false;
    case 'body': location.hash = '#/body'; return false;
    case 'updates': location.hash = '#/updates'; return false;
    case 'install': openInstallGuide(); return false;
    case 'community': location.hash = '#/community'; return false;
    case 'sync': syncNow().then(() => toast(account.state === 'ok' ? '기록을 계정과 맞췄습니다' : '지금은 동기화할 수 없습니다. 연결을 확인하세요', account.state === 'ok' ? '' : 'warn')); return false;
    case 'link-provider': {
      const name = PROVIDERS[el.dataset.v];
      confirmSheet(`${name} 연결`, `${name} 로그인 화면으로 이동합니다. 지금 계정과 연결하면 다음부터 ${name}로 로그인해도 같은 기록이 보여요.`, { ok: '연결하기' })
        .then(ok => ok && linkProvider(el.dataset.v)).catch(e => toast(errText(e), 'warn'));
      return false;
    }
    case 'logout': confirmLogout().catch(() => toast('로그아웃하지 못했습니다', 'warn')); return false;
    case 'goal': updateSettings({ weeklyGoal: Math.min(7, Math.max(1, s.weeklyGoal + +el.dataset.v)) }); return false;
    case 'song-remove':
      confirmSheet('노래 지우기', '넣어 둔 노래를 이 기기에서 지우고 벨소리로 돌아갈까요?', { ok: '지우기', danger: true }).then(async ok => {
        if (!ok) return;
        await removeSong(); song = null; updateSettings({ restSound: 'chime' }); toast('노래를 지웠어요');
      });
      return false;
    case 'set': updateSettings({ [el.dataset.k]: el.dataset.v }); return false;
    case 'csv': download(`yongwon-gym-${todayKey()}.csv`, exportCsv(), 'text/csv'); return false;
    case 'backup': download(`yongwon-gym-backup-${todayKey()}.json`, exportAll(), 'application/json'); return false;
    case 'reset':
      confirmSheet('운동 데이터 전체 삭제', `운동 기록, 루틴, 신체 기록, 설정이 모두 삭제됩니다.${social.status === 'in' ? ' 내 계정과 다른 기기에서도 함께 지워집니다.' : ''} 되돌릴 수 없으니 먼저 백업하세요.`, { ok: '전체 삭제', danger: true }).then(ok => {
        if (ok) { resetAll(); toast('운동 데이터를 삭제했습니다'); }
      });
      return false;
    default: return false;
  }
}

export async function onChange(kind, el) {
  const k = el.dataset.k;
  if (kind === 'profile') updateProfile({ [k]: el.value.trim() });
  if (kind === 'step' && el.value && el.checkValidity()) updateSettings({ [k]: Number(el.value) });
  if (kind === 'setting') updateSettings({ [k]: /^\d+$/.test(el.value) ? +el.value : el.value });
  if (kind === 'toggle') {
    if (k === 'notify' && el.checked && window.Notification) {
      const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
      if (perm !== 'granted') { toast('브라우저에서 알림 권한이 허용되지 않았습니다', 'warn'); el.checked = false; return false; }
      // 화면이 꺼져도 오도록 이 기기를 서버 알림에 등록 (로그인한 경우)
      ensurePush({ force: true }).then(ep => { if (ep) toast('화면이 꺼져 있어도 휴식 끝 알림이 와요'); }).catch(() => toast('잠금 화면 알림 등록에 실패했어요. 잠시 뒤 다시 켜 주세요', 'warn'));
    } else if (k === 'notify' && el.checked && !window.Notification) {
      toast('이 브라우저는 알림을 지원하지 않습니다', 'warn'); el.checked = false; return false;
    }
    if (k === 'crewPush') {
      // 켜기: 알림 권한 → 이 기기 서버 등록 → 서버에 「받기」 표시. 끄기: 서버에 「받지 않기」 표시 (기기 등록은 휴식 알림이 함께 쓰므로 그대로)
      if (el.checked) {
        const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
        if (perm !== 'granted') { toast('브라우저에서 알림 권한이 허용되지 않았습니다', 'warn'); el.checked = false; return false; }
        try {
          if (!(await ensurePush({ force: true }))) throw Error('push');
          await setCrewPushOff(false);
          toast('이제 크루가 보낸 콕 찌르기·박수가 잠금 화면에 와요');
        } catch { toast('크루 알림 등록에 실패했어요. 홈 화면 앱에서 다시 켜 주세요', 'warn'); el.checked = false; return false; }
      } else {
        try { await setCrewPushOff(true); toast('크루 알림을 받지 않아요'); } catch (e) { toast(errText(e), 'warn'); el.checked = true; return false; }
      }
    }
    updateSettings({ [k]: el.checked });
  }
  if (kind === 'song-file' && el.files[0]) {
    const file = el.files[0]; el.value = '';
    if (file.size > MAX_FILE_MB * 1024 * 1024) { toast(`${MAX_FILE_MB}MB 이하 파일만 넣을 수 있어요`, 'warn'); return false; }
    songBusy = '노래를 준비하는 중… (몇 초 걸려요)'; refreshSongBox();
    try { song = await saveSong(file, { len: song?.len || 10 }); toast('노래를 넣었어요. 시작 위치를 골라 보세요'); }
    catch { toast('이 파일은 재생할 수 없어요. mp3·m4a 파일로 해 주세요', 'warn'); }
    songBusy = ''; refreshSongBox();
  }
  if (kind === 'song-range' && song) {
    const v = +el.value;
    songBusy = '구간을 자르는 중…'; refreshSongBox();
    try { song = await setRange(k === 'start' ? v : song.start, k === 'len' ? v : song.len); }
    catch { toast('구간을 바꾸지 못했어요', 'warn'); }
    songBusy = ''; refreshSongBox();
  }
  if (kind === 'photo' && el.files[0]) {
    try { updateProfile({ photo: await shrink(el.files[0]) }); } catch { toast('이미지를 읽을 수 없습니다', 'warn'); }
  }
  if (kind === 'restore' && el.files[0]) {
    try {
      const n = importAll(await el.files[0].text());
      toast(`복구 완료 · 새 운동 기록 ${n}건`);
    } catch {
      toast('올바른 용원헬스 백업 파일이 아닙니다', 'warn');
    }
    el.value = '';
  }
  return false;
}
