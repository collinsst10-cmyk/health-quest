// COMMUNITY — 친구·피드·공동 목표는 회원 서버(4단계)가 필요하다.
// 서버가 없는 지금은 실제로 동작하는 기능(운동 결과 공유, 루틴 코드 공유·가져오기)만 제공하고,
// 나머지는 준비 중임을 명확히 표시한다. 시연용 친구 데이터(js/data/community.js)는 보존하되 표시하지 않는다.
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { promptSheet } from '../ui/sheet.js';
import { doneSessions, sessionSummary } from '../workout/calc.js';
import { routines as R } from '../workout/state.js';
import { shareText } from '../ui/share.js';
import { shareSummary } from './training.js';
import { sessionRow } from './shared.js';
import { dur, vol } from '../ui/format.js';

const SCOPE = { public: '전체 공개', friends: '친구 공개', private: '비공개' };

export function render(root, st) {
  const recent = doneSessions(st.sessions).slice(-3).reverse();
  const last = recent[0];
  const sm = last && sessionSummary(last);
  root.innerHTML = `
  <div class="page-head"><h1>커뮤니티</h1></div>
  <div class="community">
    <section class="panel">
      <h2 class="block-title">운동 결과 공유</h2>
      ${last ? `<div class="share-preview">
          ${sessionRow(last, { href: `#/history?id=${encodeURIComponent(last.id)}` })}
          <div class="muted sm">${dur(sm.durationSec)} · ${sm.exercises}종목 · ${sm.sets}세트${sm.volume ? ` · ${vol(sm.volume)}` : ''}</div>
        </div>
        <button type="button" class="btn primary" data-action="share-last">${icon('share')} 최근 운동 공유</button>`
        : '<div class="empty">완료한 운동이 있으면 메신저 등으로 결과를 공유할 수 있습니다</div>'}
    </section>

    <section class="panel">
      <h2 class="block-title">루틴 주고받기</h2>
      <p class="muted sm">루틴 메뉴의 ⋯ → 공유 코드로 친구에게 루틴을 보내고, 받은 코드는 여기서 가져올 수 있습니다.</p>
      <div class="btn-row">
        <button type="button" class="btn ghost" data-action="import">${icon('download')} 친구 루틴 가져오기</button>
        <a href="#/routine" class="btn ghost">${icon('routine')} 내 루틴</a>
      </div>
    </section>

    <section class="panel">
      <h2 class="block-title">친구 초대</h2>
      <button type="button" class="btn ghost" data-action="invite">${icon('link')} 초대 링크 공유</button>
    </section>

    <section class="panel soon">
      <h2 class="block-title">친구 · 피드 · 공동 목표 <span class="tag">준비 중</span></h2>
      <ul class="soon-list">
        <li>${icon('community')} 친구 검색·요청·수락, 친구별 운동 기록</li>
        <li>${icon('share')} 운동 완료 피드, 좋아요·댓글</li>
        <li>${icon('trophy')} 주간 운동 횟수 공동 목표</li>
      </ul>
      <p class="muted sm">계정 서버 연동 후 제공됩니다. 현재 기록은 이 기기에만 저장되며 다른 사람에게 공개되지 않습니다.</p>
      <div class="privacy-now">${icon('lock')} 공개 범위 설정: 운동 기록 <b>${SCOPE[st.settings.shareWorkouts]}</b> · 신체 정보 <b>${SCOPE[st.settings.shareBody]}</b> <a href="#/mypage" class="link">변경</a></div>
    </section>
  </div>`;
  void esc;
}

export function onAction(action, el, root, st) {
  switch (action) {
    case 'share-last': {
      const last = doneSessions(st.sessions).pop();
      if (last) shareText(shareSummary(last));
      return false;
    }
    case 'import':
      promptSheet('친구 루틴 가져오기', { placeholder: '받은 메시지나 ZTR1. 코드를 붙여 넣으세요', multiline: true, ok: '가져오기', maxlength: 20000 }).then(v => {
        if (v == null) return;
        const r = R.fromCode(v);
        toast(r ? `「${r.name}」 루틴을 가져왔습니다` : '올바른 루틴 코드가 아닙니다', r ? '' : 'warn');
      });
      return false;
    case 'invite':
      shareText(`Z-TRAINING으로 같이 운동 기록해요 → ${location.origin}${location.pathname}`);
      return false;
    default: return false;
  }
}
