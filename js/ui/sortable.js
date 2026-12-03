// 드래그로 순서 바꾸기 — 마우스·터치 공용(Pointer Events).
// 목록: [data-sort="이름"], 항목: [data-sort-item], 손잡이: [data-drag]
// 놓으면 목록 요소에서 'sorted' 이벤트(detail: {name, from, to})가 발생한다.

export function initSortable(root = document) {
  root.addEventListener('pointerdown', e => {
    const handle = e.target.closest('[data-drag]');
    if (!handle || e.button > 0) return;
    const item = handle.closest('[data-sort-item]');
    const list = item?.closest('[data-sort]');
    if (!item || !list) return;
    e.preventDefault();
    const items = () => [...list.querySelectorAll(':scope > [data-sort-item]')];
    const from = items().indexOf(item);
    const startPageY = e.clientY + scrollY;
    const origTop = item.getBoundingClientRect().top + scrollY;
    item.classList.add('dragging');
    list.classList.add('sorting');
    handle.setPointerCapture?.(e.pointerId);
    let ty = 0;

    const move = ev => {
      for (const o of items()) {
        if (o === item) continue;
        const r = o.getBoundingClientRect();
        const mid = r.top + r.height / 2;
        const before = item.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_PRECEDING;
        if (before && ev.clientY < mid) { list.insertBefore(item, o); break; }
        if (!before && ev.clientY > mid) o.after(item);
      }
      const naturalTop = item.getBoundingClientRect().top + scrollY - ty;
      ty = (ev.clientY + scrollY - startPageY) - (naturalTop - origTop);
      item.style.transform = `translateY(${ty}px)`;
      // 화면 끝에서 자동 스크롤
      if (ev.clientY < 80) window.scrollBy(0, -12);
      else if (ev.clientY > innerHeight - 120) window.scrollBy(0, 12);
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      item.classList.remove('dragging');
      list.classList.remove('sorting');
      item.style.transform = '';
      const to = items().indexOf(item);
      if (to !== from) list.dispatchEvent(new CustomEvent('sorted', { bubbles: true, detail: { name: list.dataset.sort, from, to } }));
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
}
