// 운동 결과 공유 시트 — 로그인 상태면 피드에 올리기(공개 범위·메모·사진·루틴 포함 선택), 아니면 다른 앱으로 텍스트 공유.
import { esc } from '../utils/dom.js';
import { icon, toast } from '../ui/components.js';
import { openSheet, renderSheet, closeSheet } from '../ui/sheet.js';
import { shareText } from '../ui/share.js';
import { getState } from '../workout/state.js';
import { social, configured, sharePost, routineCodeFor, errText } from '../social/social.js';

export const SCOPES = [['friends', '친구 공개'], ['public', '전체 공개'], ['private', '숨김 (나만 보기)']];

/** 사진을 640px JPEG data URL로 줄인다 (서버 한도 200,000자) */
export function shrinkPhoto(file, max = 640) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      let q = 0.78, out = c.toDataURL('image/jpeg', q);
      while (out.length > 190000 && q > 0.35) { q -= 0.12; out = c.toDataURL('image/jpeg', q); }
      out.length > 190000 ? reject(new Error('too large')) : resolve(out);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export function openShare(session, textFn) {
  if (!session) return;
  if (social.status !== 'in') {
    if (!configured) { shareText(textFn(session)); return; }
    openSheet({
      title: '운동 결과 공유',
      render: () => `<div class="menu-list">
        <button type="button" class="menu-item" data-action="text">${icon('share')}<span>다른 앱으로 공유</span><small>메신저·메모 등</small></button>
        <a class="menu-item" href="#/community" data-sheet-close>${icon('community')}<span>로그인하고 피드에 올리기</span><small>커뮤니티</small></a>
      </div>`,
      onAction: a => { if (a === 'text') { shareText(textFn(session)); return 'close'; } return false; },
    });
    return;
  }
  const f = { visibility: getState().settings.shareWorkouts === 'public' ? 'public' : getState().settings.shareWorkouts === 'private' ? 'private' : 'friends', note: session.note || '', routine: true, photo: null, busy: false, err: '' };
  const already = social.posted.has(session.id);
  openSheet({
    title: already ? '피드 게시물 다시 올리기' : '피드에 공유',
    render: () => `<form class="share-form">
      ${already ? '<p class="muted sm">이미 공유한 운동입니다. 다시 올리면 기존 게시물이 이 내용으로 바뀝니다 (좋아요·댓글은 유지).</p>' : ''}
      <label class="field">공개 범위
        <div class="seg">${SCOPES.map(([v, l]) => `<button type="button" class="${f.visibility === v ? 'active' : ''}" data-action="vis" data-v="${v}">${l}</button>`).join('')}</div></label>
      <label class="field">메모<textarea id="share-note" class="input" rows="3" maxlength="500" placeholder="오늘 운동은 어땠나요?">${esc(f.note)}</textarea></label>
      <div class="field">사진 (선택)
        ${f.photo ? `<div class="share-photo"><img src="${f.photo}" alt="첨부한 사진"><button type="button" class="icon-btn" data-action="nophoto" aria-label="사진 빼기">${icon('x')}</button></div>`
          : '<label class="btn ghost sm file">사진 선택<input type="file" accept="image/*" id="share-photo" hidden></label>'}
      </div>
      <label class="check-line"><input type="checkbox" id="share-routine" ${f.routine ? 'checked' : ''}> 친구가 이 운동을 루틴으로 가져갈 수 있게 하기</label>
      <p class="muted sm">${icon('lock')} 공유되는 것: 운동 이름·날짜·시간, 종목별 세트 수와 대표 세트, 볼륨, PR, 메모·사진. 신체 정보는 올라가지 않습니다.</p>
      ${f.err ? `<p class="danger-text sm">${esc(f.err)}</p>` : ''}
      <div class="btn-row">
        <button type="button" class="btn ghost" data-action="text">${icon('share')} 다른 앱으로</button>
        <button class="btn primary" ${f.busy ? 'disabled' : ''}>${f.busy ? '올리는 중…' : already ? '다시 올리기' : '피드에 올리기'}</button>
      </div>
    </form>`,
    onInput: (el, _root, isChange) => {
      if (el.id === 'share-note') { f.note = el.value; return false; }
      if (el.id === 'share-routine') { f.routine = el.checked; return false; }
      if (el.id === 'share-photo' && isChange && el.files?.[0]) {
        shrinkPhoto(el.files[0]).then(p => { f.photo = p; f.err = ''; }, () => { f.err = '사진을 읽을 수 없거나 너무 큽니다'; }).then(renderSheet);
      }
      return false;
    },
    onAction: (a, el) => {
      if (a === 'vis') { f.visibility = el.dataset.v; return true; }
      if (a === 'nophoto') { f.photo = null; return true; }
      if (a === 'text') { shareText(textFn(session)); return false; }
      if (a === 'submit' && !f.busy) {
        f.busy = true; f.err = '';
        sharePost(session, { visibility: f.visibility, note: f.note.trim() || null, photo: f.photo, routineCode: f.routine ? routineCodeFor(session) : null })
          .then(() => { f.busy = false; toast(f.visibility === 'private' ? '나만 보기로 피드에 저장했습니다' : '피드에 공유했습니다'); closeSheet(true); })
          .catch(e => { f.busy = false; f.err = errText(e); renderSheet(); });
        return true;
      }
      return false;
    },
  });
}
