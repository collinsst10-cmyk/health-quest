// 콕 찌르기: 크루 멤버에게 「운동하러 가자!」 잠금 화면 알림을 보낸다 (서버: supabase/poke.sql → Edge Function rest-push)
// 멤버 화면의 「💪 콕」 버튼 → 시트에서 한마디를 고르거나 직접 써서 보낸다.
// 받는 사람은 로그인 + 알림 허용(홈 화면 앱)일 때만 받는다. 못 받는 사람이면 시트에서 미리 알려 준다.
import { esc } from '../utils/dom.js';
import { toast } from '../ui/components.js';
import { openSheet, renderSheet, closeSheet } from '../ui/sheet.js';
import * as S from '../social/social.js';
import { ensurePush, pushSupported, withTimeout } from '../workout/restPush.js';
import { updateSettings } from '../workout/state.js';
import { installEnv } from '../ui/install.js';

export const POKE_MAX = 40;
export const POKE_PRESETS = ['운동하러 가자!', '오늘 같이 운동해요 🔥', '쉬는 날 아니지? 👀', '오늘 하체 어때? 🦵'];

/** 서버 답의 reason → 사람이 읽는 말 (null = 보낼 수 있음) */
export function pokeReason(reason, name = '이 멤버') {
  switch (reason) {
    case null: case undefined: case '': return null;
    case 'off': return `${name}님은 크루 알림 받기를 꺼 두었어요`;
    case 'no_device': return `${name}님은 아직 알림을 켜지 않아 못 받아요. 홈 화면 앱의 크루 → 멤버에서 「크루 알림 받기」를 켜 달라고 해 주세요`;
    case 'limit': return `오늘은 ${name}님에게 3번 다 보냈어요. 내일 다시 찔러 주세요`;
    case 'daily': return '오늘 보낼 수 있는 크루 알림(30번)을 다 썼어요';
    case 'wait': return '방금 보냈어요. 1분 뒤에 다시 보낼 수 있어요';
    case 'self': return '나에게는 보낼 수 없어요';
    default: return '지금은 보낼 수 없어요';
  }
}

/** 보낼 한마디 정리: 공백 하나로, 40자까지, 비면 기본 문구 */
export function pokeText(v) {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  return [...(t || POKE_PRESETS[0])].slice(0, POKE_MAX).join('');
}

export const pokeButton = (p, small = false) => `<button type="button" class="pk-btn${small ? ' sm' : ''}" data-action="poke" data-id="${esc(p.id)}" aria-label="${esc(p.nickname)}님 콕 찌르기"><span aria-hidden="true">💪</span>콕</button>`;

/** 멤버(profile)에게 콕 찌르기 시트 열기 */
export function openPoke(p) {
  const name = p.nickname || '크루';
  const st = { status: null, err: '', pick: 0, custom: '', sending: false };
  S.crewPushStatus(p.id, 'poke').then(r => { st.status = r; renderSheet(); }).catch(e => { st.err = S.errText(e); renderSheet(); });
  const text = () => (st.pick < 0 ? st.custom : POKE_PRESETS[st.pick]);
  openSheet({
    title: `${name}님 콕 찌르기`,
    render: () => {
      const why = st.status ? pokeReason(st.status.reason, name) : null;
      const blocked = !!why || !!st.err || !st.status;
      return `<div class="pk-sheet">
        <div class="pk-preview" aria-hidden="true"><span class="pk-app">YONGWON GYM</span><b>👉 ${esc(S.social.me?.nickname || '나')}님이 콕 찔렀어요</b><small>${esc(pokeText(text()))}</small></div>
        <div class="pk-chips" role="group" aria-label="한마디 고르기">${POKE_PRESETS.map((t, i) => `<button type="button" class="${st.pick === i ? 'on' : ''}" aria-pressed="${st.pick === i}" data-action="pk-pick" data-v="${i}">${esc(t)}</button>`).join('')}
          <button type="button" class="${st.pick < 0 ? 'on' : ''}" aria-pressed="${st.pick < 0}" data-action="pk-pick" data-v="-1">✏️ 직접 쓰기</button></div>
        ${st.pick < 0 ? `<input id="pk-custom" class="input pk-input" maxlength="${POKE_MAX}" placeholder="하고 싶은 말 (${POKE_MAX}자까지)" value="${esc(st.custom)}" autofocus>` : ''}
        <p class="pk-note ${why || st.err ? 'warn' : ''}">${esc(st.err || why || (st.status ? `오늘 ${name}님에게 ${st.status.left}번 더 보낼 수 있어요` : '받을 수 있는지 확인하는 중…'))}</p>
        <button type="button" class="btn primary pk-send" data-action="pk-send" ${blocked || st.sending ? 'disabled' : ''}>${st.sending ? '보내는 중…' : '💪 콕 보내기'}</button>
      </div>`;
    },
    onInput: el => { if (el.id === 'pk-custom') { st.custom = el.value; const s = document.querySelector('.pk-preview small'); if (s) s.textContent = pokeText(st.custom); } return false; },
    onAction: (a, el) => {
      if (a === 'pk-pick') { st.pick = +el.dataset.v; return true; }
      if (a !== 'pk-send' || st.sending) return false;
      if (st.pick < 0 && !st.custom.trim()) { toast('보낼 말을 써 주세요', 'warn'); return false; }
      st.sending = true;
      S.sendCrewPush(p.id, 'poke', pokeText(text())).then(r => {
        st.sending = false;
        if (r?.ok) { toast(`${name}님에게 콕! 보냈어요 💪`); closeSheet(); return; }
        st.status = r; renderSheet();
      }).catch(e => { st.sending = false; st.err = S.errText(e); renderSheet(); });
      return true;
    },
  });
}

// ---------- 받는 쪽: 「크루 알림 받기」 켜기/끄기 (크루 → 멤버 탭 맨 위, 2026-12-15 사용자 요청으로 MY에서 옮김) ----------
/** 지금 이 기기에서 크루 알림을 받는 중인지 (설정 + 알림 권한) */
export const crewPushOn = s => pushSupported() && s?.crewPush !== false && globalThis.Notification?.permission === 'granted';

function crewPushHint(on) {
  if (!pushSupported()) return installEnv().ios && !installEnv().standalone ? '홈 화면에 추가한 앱에서 켜야 받을 수 있어요' : '이 브라우저에서는 받을 수 없어요';
  return on ? '💪 콕·👏 박수를 잠금 화면으로 받아요' : '켜면 크루의 💪 콕·👏 박수를 받아요';
}

/** 멤버 탭 맨 위 한 줄: 🔔 크루 알림 받기 [스위치] */
export function crewPushRow(s) {
  const on = crewPushOn(s);
  return `<label class="pk-recv ${on ? 'on' : ''}"><span class="pk-recv-ico" aria-hidden="true">🔔</span>
    <span class="pk-recv-txt"><b>크루 알림 받기</b><small>${esc(crewPushHint(on))}</small></span>
    <input type="checkbox" class="switch" data-change="crew-push" ${on ? 'checked' : ''} ${pushSupported() ? '' : 'disabled'}></label>`;
}

/** 켜기가 실패한 까닭 → 사람이 읽는 말 (code: 'perm-wait'|'denied'|'sw'|'subscribe'|'server'|'push') */
export function crewPushFail(code, samsung = false) {
  const where = samsung ? '삼성 인터넷 설정 → 사이트 및 다운로드 → 알림' : '휴대폰 설정 → 이 앱(또는 브라우저)의 알림';
  switch (code) {
    case 'perm-wait': return `알림 허용 창이 뜨지 않았어요. ${where}에서 이 사이트를 허용한 뒤 다시 켜 주세요`;
    case 'denied': return `알림이 막혀 있어요. ${where}에서 이 사이트를 허용해 주세요`;
    case 'sw': case 'subscribe': return '이 폰에서 알림 등록이 멈췄어요. 앱을 완전히 닫았다가 다시 열고 켜 주세요';
    case 'server': return '인터넷이 약해 등록하지 못했어요. 잠시 뒤 다시 켜 주세요';
    default: return '크루 알림 등록에 실패했어요. 앱을 다시 열고 켜 주세요';
  }
}

/** 스위치를 바꿨을 때: 켜기 = 알림 권한 → 이 기기 서버 등록 → 서버 「받기」, 끄기 = 서버 「받지 않기」 (기기 등록은 휴식 알림이 함께 쓰므로 그대로)
 *  (2026-12-19) 단계마다 시간 제한 — 멈추면 스위치를 되돌리고 까닭을 알려 준다. 기다리는 동안은 스위치를 잠근다. */
export async function toggleCrewPush(el) {
  if (el.checked) {
    if (!globalThis.Notification) { toast('이 브라우저는 알림을 지원하지 않습니다', 'warn'); el.checked = false; return true; }
    const samsung = /SamsungBrowser/i.test(globalThis.navigator?.userAgent || '');
    const small = el.closest('.pk-recv')?.querySelector('small');
    const before = small?.textContent;
    el.disabled = true;
    if (small) small.textContent = '켜는 중…';
    try {
      const perm = Notification.permission === 'default'
        ? await withTimeout(new Promise(ok => { const r = Notification.requestPermission(ok); if (r?.then) r.then(ok); }), 60000, 'perm-wait')
        : Notification.permission;
      if (perm !== 'granted') throw Object.assign(Error('perm'), { code: perm === 'denied' ? 'denied' : 'perm-wait' });
      if (!(await ensurePush({ force: true }))) throw Object.assign(Error('push'), { code: 'push' });
      await withTimeout(S.setCrewPushOff(false), 15000, 'server');
      updateSettings({ crewPush: true });
      toast('이제 크루가 보낸 콕·박수가 잠금 화면에 와요');
    } catch (e) {
      el.checked = false;
      if (small) small.textContent = before;
      toast(crewPushFail(e?.code, samsung), 'warn');
    } finally { el.disabled = false; }
    return true;
  }
  try { await S.setCrewPushOff(true); updateSettings({ crewPush: false }); toast('크루 알림을 받지 않아요'); } catch (e) { toast(S.errText(e), 'warn'); el.checked = true; }
  return true;
}
