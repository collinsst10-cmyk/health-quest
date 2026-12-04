// 관리자 · 이미지 라이브러리 — 운동 그림 전체 갤러리, 등록 현황, 버전 이력, 제작·재제작 요청, 백업.
// 그림 파일과 메타데이터는 저장소의 assets/exercises 에 있고 배포와 함께 모든 기기에 같은 파일이 나간다.
// 이 화면은 서버 없이 동작하므로 등록·검수·복원 같은 쓰기 작업은 명령(npm run images)과 요청 파일로 넘긴다.
import { esc } from '../utils/dom.js';
import { toast } from '../ui/components.js';
import { imageLibrary, imageEntry, versionPath, exerciseImageSrc } from '../ui/exerciseImage.js';
import { BODY_PARTS, bodyPartOf, exerciseImagePrompt } from '../data/bodyParts.js';

const ui = { part: '', status: '', selected: null };
const STATUS = { served: '서비스 중', review: '검수 대기', queued: '제작 대기', failed: '제작 실패', missing: '미등록' };
const VERSION_STATUS = { approved: '서비스 중', review: '검수 대기', archived: '이전 버전', rejected: '반려' };

/** 종목 하나의 그림 상태 */
export function imageState(id) {
  const entry = imageEntry(id);
  const queue = imageLibrary().queue?.[id];
  const pending = entry?.versions?.find(v => v.status === 'review');
  const served = entry?.current != null;
  const status = served ? 'served' : pending ? 'review'
    : queue?.status === 'failed' ? 'failed' : queue?.status === 'pending' ? 'queued' : 'missing';
  return { entry, queue, served, pending, status };
}

const categoryOf = ex => imageEntry(ex.id)?.category || bodyPartOf(ex)?.id || 'etc';
const previewSrc = (id, st) => exerciseImageSrc(id) || (st.pending ? versionPath(st.entry, st.pending, st.pending.files.thumbnail || st.pending.files.original) : '');
const date = iso => (iso ? new Date(iso).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '');

export function renderImageLibrary(exercises) {
  const rows = exercises.map(ex => ({ ex, st: imageState(ex.id) }));
  const count = key => rows.filter(r => r.st.status === key).length;
  const bp = BODY_PARTS.find(p => p.id === ui.part);
  const list = rows.filter(({ ex, st }) => (!bp || categoryOf(ex) === bp.id) && (!ui.status || st.status === ui.status))
    .sort((a, b) => a.ex.ko.localeCompare(b.ex.ko, 'ko'));
  const sel = rows.find(r => r.ex.id === ui.selected);
  const chip = (action, value, label, on) => `<button type="button" class="btn sm ${on ? 'primary' : 'ghost'}" data-action="${action}" data-v="${esc(value)}" aria-pressed="${on}">${label}</button>`;
  const lib = imageLibrary();
  return `<div class="img-lib">
    <section class="panel">
      <p class="img-lib-summary">${Object.entries(STATUS).map(([key, label]) => `<span class="img-badge ${key}">${label} <b>${count(key)}</b></span>`).join('')}
        <small class="muted">전체 ${rows.length}종목 · 메타데이터 갱신 ${esc(date(lib.updatedAt)) || '없음'}</small></p>
      <div class="img-lib-filters" role="group" aria-label="부위">${chip('img-part', '', '전체 부위', !ui.part)}${BODY_PARTS.map(p => chip('img-part', p.id, p.ko, ui.part === p.id)).join('')}</div>
      <div class="img-lib-filters" role="group" aria-label="등록 상태">${chip('img-status', '', '전체 상태', !ui.status)}${Object.entries(STATUS).map(([k, l]) => chip('img-status', k, l, ui.status === k)).join('')}</div>
      <div class="img-lib-actions">
        <button type="button" class="btn primary sm" data-action="img-request-missing">미등록 ${list.filter(r => r.st.status === 'missing' || r.st.status === 'failed').length}건 일괄 제작 요청 파일 받기</button>
        <button type="button" class="btn ghost sm" data-action="img-backup">메타데이터 백업 받기</button>
      </div>
      <p class="muted sm">그림 등록·검수·교체·복원은 저장소에서 <code>npm run images</code> 명령으로 처리하며, 배포하면 모든 기기에 같은 그림이 나갑니다.
        요청 파일은 <code>npm run images -- queue --from 파일</code> 로 대기열에 넣습니다. 전체 그림 백업은 <code>npm run images -- backup</code>.</p>
    </section>
    <div class="img-lib-body">
      <ul class="img-grid">${list.map(({ ex, st }) => {
        const src = previewSrc(ex.id, st);
        return `<li><button type="button" data-action="img-select" data-v="${esc(ex.id)}" aria-pressed="${ui.selected === ex.id}">
          <span class="img-frame">${src ? `<img loading="lazy" decoding="async" src="${esc(src)}" alt="">` : '<span class="img-empty">그림 없음</span>'}</span>
          <b>${esc(ex.ko)}</b><span class="img-badge ${st.status}">${STATUS[st.status]}${st.entry?.current ? ` · v${st.entry.current}` : ''}</span>
        </button></li>`;
      }).join('') || '<li class="muted">조건에 맞는 종목이 없습니다</li>'}</ul>
      ${sel ? detail(sel.ex, sel.st) : '<section class="panel img-detail muted">종목을 고르면 버전 이력과 원본을 볼 수 있습니다</section>'}
    </div>
  </div>`;
}

function detail(ex, st) {
  const { entry, queue } = st;
  const cmd = text => `<button type="button" class="img-cmd" data-action="img-copy" data-v="${esc(text)}" title="명령 복사"><code>${esc(text)}</code></button>`;
  const versions = (entry?.versions || []).slice().reverse();
  return `<section class="panel img-detail">
    <h2 class="block-title">${esc(ex.ko)} <small class="muted">${esc(ex.id)} · ${esc(categoryOf(ex))}</small></h2>
    ${ex.inactive ? '<p class="muted sm">비활성 종목입니다. 그림은 지우지 않고 보존합니다.</p>' : ''}
    ${queue && queue.status !== 'done' ? `<p class="sm">대기열: ${queue.reason === 'regenerate' ? '재제작' : '신규'} · ${queue.status === 'failed' ? `실패 ${queue.attempts}회 — ${esc(queue.error || '')}` : '제작 대기'}</p>` : ''}
    <div class="img-lib-actions">
      <button type="button" class="btn ghost sm" data-action="img-request-one" data-v="${esc(ex.id)}">${entry ? '재제작' : '제작'} 요청 파일 받기</button>
      ${st.pending ? cmd(`npm run images -- approve ${ex.id} ${st.pending.v}`) : ''}
    </div>
    ${versions.length ? `<ol class="img-versions">${versions.map(ver => {
      const original = versionPath(entry, ver, ver.files.original);
      return `<li class="${ver.v === entry.current ? 'current' : ''}">
        <a href="${esc(original)}" target="_blank" rel="noopener" class="img-frame"><img loading="lazy" decoding="async" src="${esc(versionPath(entry, ver, ver.files.thumbnail || ver.files.original))}" alt="${esc(ex.ko)} v${ver.v}"></a>
        <div>
          <p><b>v${ver.v}</b> <span class="img-badge ${ver.status === 'approved' ? 'served' : ver.status}">${VERSION_STATUS[ver.status] || ver.status}</span> <small class="muted">${esc(date(ver.createdAt))}</small></p>
          <p class="sm">${ver.prompt ? `프롬프트: ${esc(ver.prompt)}` : '<span class="muted">프롬프트 기록 없음</span>'}</p>
          ${ver.source ? `<p class="sm muted">출처: ${esc(ver.source)}</p>` : ''}
          <p class="sm muted">파일: ${Object.values(ver.files).map(esc).join(', ')} · 해시 ${esc(ver.hashes?.original?.slice(0, 12) || '')}</p>
          <p class="img-lib-actions"><a class="btn ghost sm" href="${esc(original)}" download="${esc(`${ex.id}-v${ver.v}-${ver.files.original}`)}">원본 받기</a>
            ${ver.v !== entry.current && ver.status !== 'review' ? cmd(`npm run images -- restore ${ex.id} ${ver.v}`) : ''}</p>
        </div></li>`;
    }).join('')}</ol>` : '<p class="muted sm">등록된 그림이 없습니다. 지금은 기본 동작 도해·근육 그림으로 보여 줍니다.</p>'}
  </section>`;
}

function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const stamp = () => new Date().toISOString().slice(0, 10);
const request = (ex, reason) => ({ id: ex.id, name: ex.ko, category: categoryOf(ex), reason, prompt: exerciseImagePrompt(ex) });

export function onImageAction(action, el, exercises) {
  const v = el.dataset.v;
  if (action === 'img-part') ui.part = v;
  else if (action === 'img-status') ui.status = v;
  else if (action === 'img-select') ui.selected = ui.selected === v ? null : v;
  else if (action === 'img-copy') {
    navigator.clipboard?.writeText(v).then(() => toast('명령을 복사했습니다'), () => toast(v));
    return false;
  } else if (action === 'img-backup') {
    download(`exercise-images-library-${stamp()}.json`, imageLibrary());
    return false;
  } else if (action === 'img-request-missing' || action === 'img-request-one') {
    const bp = BODY_PARTS.find(p => p.id === ui.part);
    const targets = action === 'img-request-one'
      ? exercises.filter(ex => ex.id === v).map(ex => request(ex, imageState(ex.id).entry ? 'regenerate' : 'missing'))
      : exercises.filter(ex => (!bp || categoryOf(ex) === bp.id) && ['missing', 'failed'].includes(imageState(ex.id).status)).map(ex => request(ex, 'missing'));
    if (!targets.length) { toast('요청할 종목이 없습니다 — 이미 등록된 그림은 다시 만들지 않습니다'); return false; }
    download(`image-requests-${stamp()}.json`, { createdAt: new Date().toISOString(), requests: targets });
    toast(`${targets.length}건 요청 파일을 받았습니다`);
    return false;
  } else return false;
  return true;
}
