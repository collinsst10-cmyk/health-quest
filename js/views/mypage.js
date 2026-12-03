// MY PAGE — 프로필, 환경 설정, 데이터 관리
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { confirmSheet, promptSheet } from '../ui/sheet.js';
import { updateProfile, updateSettings, exportAll, exportCsv, importAll, resetAll } from '../workout/state.js';
import { doneSessions, sessionSummary } from '../workout/calc.js';
import { dur } from '../ui/format.js';
import { todayKey } from '../utils/date.js';
import { social } from '../social/social.js';

const CAREERS = ['', '6개월 미만', '6개월~1년', '1~3년', '3년 이상'];
const PREFS = ['웨이트', '맨몸', '유산소', '스트레칭'];
const SCOPES = [['public', '전체 공개'], ['friends', '친구 공개'], ['private', '비공개']];

const seg = (key, value, options) => `<div class="seg sm-seg">${options.map(([v, l]) => `<button type="button" class="${String(value) === String(v) ? 'active' : ''}" data-action="set" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
const toggle = (key, on, label) => `<label class="switch-line"><span>${label}</span><input type="checkbox" class="switch" data-change="toggle" data-k="${key}" ${on ? 'checked' : ''}></label>`;

export function render(root, st) {
  const { profile: p, settings: s } = st;
  const done = doneSessions(st.sessions);
  const totalSec = done.reduce((n, x) => n + sessionSummary(x).durationSec, 0);
  root.innerHTML = `
  <div class="page-head"><h1>마이페이지</h1></div>
  <div class="mypage">
    <section class="panel profile">
      <div class="pf-row">
        <label class="pf-avatar" aria-label="프로필 이미지 변경">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : `<span>${esc((p.nickname || '나').slice(0, 1))}</span>`}
          <input type="file" accept="image/*" data-change="photo" hidden><i>${icon('edit')}</i></label>
        <div class="pf-main">
          <button type="button" class="pf-name" data-action="nickname">${esc(p.nickname)} ${icon('edit')}</button>
          <div class="muted sm">${p.createdAt ? `${esc(p.createdAt)}부터 기록` : ''}</div>
          <div class="pf-stats"><span><b>${done.length}</b>회 운동</span><span><b>${dur(totalSec)}</b></span></div>
        </div>
      </div>
      <div class="field">운동 경력<select class="input" data-change="profile" data-k="career">${CAREERS.map(c => `<option value="${c}" ${p.career === c ? 'selected' : ''}>${c || '선택 안 함'}</option>`).join('')}</select></div>
      <div class="field">선호 운동<div class="chips wrap">${PREFS.map(x => `<button type="button" class="chip sm ${p.prefer?.includes(x) ? 'active' : ''}" data-action="prefer" data-v="${x}">${x}</button>`).join('')}</div></div>
      <label class="field">개인 운동 목표<input class="input" data-change="profile" data-k="goal" maxlength="60" placeholder="예: 벤치프레스 100kg" value="${esc(p.goal || '')}"></label>
    </section>

    <section class="panel settings">
      <h2 class="block-title">${icon('settings')} 운동 설정</h2>
      <div class="set-line"><span>주간 운동 목표</span>
        <div class="stepper"><button type="button" class="icon-btn" data-action="goal" data-v="-1" aria-label="줄이기">${icon('minus')}</button><b>${s.weeklyGoal}<small>일</small></b><button type="button" class="icon-btn" data-action="goal" data-v="1" aria-label="늘리기">${icon('plus')}</button></div></div>
      <div class="set-line"><span>기본 휴식 시간</span><select class="input sm" data-change="setting" data-k="restDefault">${[30, 45, 60, 75, 90, 120, 150, 180, 240].map(v => `<option value="${v}" ${s.restDefault === v ? 'selected' : ''}>${v >= 60 ? `${Math.floor(v / 60)}분${v % 60 ? ` ${v % 60}초` : ''}` : `${v}초`}</option>`).join('')}</select></div>
      <div class="set-line"><span>중량 단위</span>${seg('unit', s.unit, [['kg', 'kg'], ['lb', 'lb']])}</div>
      <div class="set-line"><span>거리 단위</span>${seg('distUnit', s.distUnit, [['km', 'km'], ['mi', 'mi']])}</div>
      <div class="set-line"><label for="weight-step">중량 증감 단위</label><input id="weight-step" class="input step-input" type="number" min="0.1" max="50" step="0.1" data-change="step" data-k="weightStep" value="${s.weightStep}"></div>
      <div class="set-line"><label for="rep-step">반복 증감 단위</label><input id="rep-step" class="input step-input" type="number" min="1" max="20" step="1" data-change="step" data-k="repStep" value="${s.repStep}"></div>
      ${navigator.wakeLock ? toggle('wakeLock', s.wakeLock, '운동 중 화면 켜두기') : ''}
      ${toggle('autoRest', s.autoRest, '세트 완료 시 휴식 타이머 자동 시작')}

      <h2 class="block-title">${icon('timer')} 알림</h2>
      ${navigator.vibrate ? toggle('vibrate', s.vibrate, '진동') : ''}
      ${toggle('sound', s.sound, '휴식 종료 소리')}
      ${window.Notification ? toggle('notify', s.notify, '브라우저 알림 · 기기 잠금 중 제한') : ''}

      <h2 class="block-title">${icon('lock')} 개인정보 공개 범위</h2>
      <div class="set-line"><span>운동 기록</span><select class="input sm" data-change="setting" data-k="shareWorkouts">${SCOPES.map(([v, l]) => `<option value="${v}" ${s.shareWorkouts === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="set-line"><span>신체 정보</span><select class="input sm" data-change="setting" data-k="shareBody">${SCOPES.map(([v, l]) => `<option value="${v}" ${s.shareBody === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <p class="muted sm">${social.status === 'in' ? '운동 기록 공개 범위는 피드에 올릴 때의 기본값이며, 친구가 내 운동한 날짜를 볼 수 있는지도 정합니다(비공개면 친구도 볼 수 없음. 단, 함께 참여한 공동 목표 안에서는 날짜가 집계됩니다). 신체 정보는 서버로 전송하지 않으므로 이 기기 밖에서는 보이지 않습니다.' : '운동 기록은 이 기기에 저장됩니다. 커뮤니티에 로그인해 직접 공유한 요약과 운동한 날짜만 서버에 올라가며, 신체 정보는 전송하지 않습니다.'}</p>
      <div class="set-line"><span>커뮤니티 계정</span>${social.status === 'in' ? `<a href="#/community" class="link">${esc(social.me?.nickname || '로그인됨')} ${icon('chevron')}</a>` : social.status === 'off' ? '<span class="muted sm">서버 미연결</span>' : `<a href="#/community" class="link">로그인 ${icon('chevron')}</a>`}</div>

      <h2 class="block-title">테마</h2>
      <div class="set-line"><span>화면 모드</span>${seg('theme', s.theme, [['light', '라이트'], ['dark', '다크'], ['system', '시스템']])}</div>
    </section>

    <section class="panel data">
      <h2 class="block-title">데이터 관리</h2>
      <div class="btn-grid">
        <button type="button" class="btn ghost" data-action="csv">${icon('download')} CSV 내보내기</button>
        <button type="button" class="btn ghost" data-action="backup">${icon('download')} 전체 백업 (JSON)</button>
        <label class="btn ghost file">${icon('upload')} 백업 복구<input type="file" accept="application/json,.json" data-change="restore" hidden></label>
      </div>
      ${st.meta.migratedSessions ? `<p class="muted sm">이전 버전 운동 기록 ${st.meta.migratedSessions}일치를 새 운동일지로 옮겼습니다. 원본과 이전 게임 데이터는 보존되어 있습니다.</p>` : ''}
      <button type="button" class="btn danger wide" data-action="reset">${icon('trash')} 운동 데이터 전체 삭제</button>
    </section>
  </div>`;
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
    case 'goal': updateSettings({ weeklyGoal: Math.min(7, Math.max(1, s.weeklyGoal + +el.dataset.v)) }); return false;
    case 'set': updateSettings({ [el.dataset.k]: el.dataset.v }); return false;
    case 'csv': download(`yongwon-gym-${todayKey()}.csv`, exportCsv(), 'text/csv'); return false;
    case 'backup': download(`yongwon-gym-backup-${todayKey()}.json`, exportAll(), 'application/json'); return false;
    case 'reset':
      confirmSheet('운동 데이터 전체 삭제', '운동 기록, 루틴, 신체 기록, 설정이 모두 삭제됩니다. 되돌릴 수 없으니 먼저 백업하세요.', { ok: '전체 삭제', danger: true }).then(ok => {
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
    } else if (k === 'notify' && el.checked && !window.Notification) {
      toast('이 브라우저는 알림을 지원하지 않습니다', 'warn'); el.checked = false; return false;
    }
    updateSettings({ [k]: el.checked });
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
