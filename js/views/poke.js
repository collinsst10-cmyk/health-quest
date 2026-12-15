// 콕 찌르기: 크루 멤버에게 「운동하러 가자!」 잠금 화면 알림을 보낸다 (서버: supabase/poke.sql → Edge Function rest-push)
// 멤버 화면의 「💪 콕」 버튼 → 시트에서 한마디를 고르거나 직접 써서 보낸다.
// 받는 사람은 로그인 + 알림 허용(홈 화면 앱)일 때만 받는다. 못 받는 사람이면 시트에서 미리 알려 준다.
import { esc } from '../utils/dom.js';
import { toast } from '../ui/components.js';
import { openSheet, renderSheet, closeSheet } from '../ui/sheet.js';
import * as S from '../social/social.js';

export const POKE_MAX = 40;
export const POKE_PRESETS = ['운동하러 가자!', '오늘 같이 운동해요 🔥', '쉬는 날 아니지? 👀', '오늘 하체 어때? 🦵'];

/** 서버 답의 reason → 사람이 읽는 말 (null = 보낼 수 있음) */
export function pokeReason(reason, name = '이 멤버') {
  switch (reason) {
    case null: case undefined: case '': return null;
    case 'off': return `${name}님은 크루 알림 받기를 꺼 두었어요`;
    case 'no_device': return `${name}님은 아직 알림을 켜지 않아 못 받아요. 홈 화면 앱에서 MY → 「크루 알림 받기」를 켜 달라고 해 주세요`;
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

export const pokeButton = p => `<button type="button" class="pk-btn" data-action="poke" data-id="${esc(p.id)}" aria-label="${esc(p.nickname)}님 콕 찌르기"><span aria-hidden="true">💪</span>콕</button>`;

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
