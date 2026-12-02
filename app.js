// Health Quest — 기록 중심 프로토타입 (localStorage 저장)

const STORE_KEY = 'hq.entries.v1';

// 기록 종류: 입력 필드, 요약 문구, 획득 XP 규칙
const TYPES = {
  workout: {
    label: '운동', icon: '🏋️',
    fields: [
      { k: 'kind', label: '종류', type: 'select', options: ['근력', '유산소', '스트레칭', '요가', '구기', '기타'] },
      { k: 'name', label: '운동 이름', type: 'text', placeholder: '예: 스쿼트, 러닝' },
      { k: 'minutes', label: '시간(분)', type: 'number', min: 1, required: true },
      { k: 'intensity', label: '강도', type: 'select', options: ['보통', '가볍게', '힘들게'] },
      { k: 'note', label: '메모', type: 'text', wide: true },
    ],
    title: d => d.name || d.kind,
    sub: d => `${d.kind} · ${d.minutes}분 · ${d.intensity}${d.note ? ' · ' + d.note : ''}`,
    xp: d => {
      const mult = { '가볍게': 0.7, '보통': 1, '힘들게': 1.5 }[d.intensity] || 1;
      return 10 + Math.round(Math.min(+d.minutes || 0, 90) * mult);
    },
  },
  meal: {
    label: '식단', icon: '🍱',
    fields: [
      { k: 'meal', label: '끼니', type: 'select', options: ['아침', '점심', '저녁', '간식'] },
      { k: 'menu', label: '메뉴', type: 'text', placeholder: '예: 닭가슴살 샐러드', required: true },
      { k: 'kcal', label: '칼로리(선택)', type: 'number', min: 0 },
      { k: 'protein', label: '단백질 g(선택)', type: 'number', min: 0 },
    ],
    title: d => `${d.meal} · ${d.menu}`,
    sub: d => [d.kcal && `${d.kcal} kcal`, d.protein && `단백질 ${d.protein}g`].filter(Boolean).join(' · ') || '영양 정보 없음',
    xp: () => 10,
  },
  water: {
    label: '물', icon: '💧',
    fields: [{ k: 'cups', label: '컵 수 (1컵 = 250ml)', type: 'number', min: 1, required: true, value: 1 }],
    title: d => `물 ${d.cups}컵`,
    sub: d => `${d.cups * 250}ml`,
    xp: d => 2 * (+d.cups || 0),
  },
  sleep: {
    label: '수면', icon: '😴',
    fields: [
      { k: 'hours', label: '수면 시간(시간)', type: 'number', min: 0, step: 0.5, required: true },
      { k: 'quality', label: '수면 질', type: 'select', options: ['보통', '좋음', '나쁨'] },
    ],
    title: d => `수면 ${d.hours}시간`,
    sub: d => `수면 질: ${d.quality}`,
    xp: d => (+d.hours >= 7 ? 20 : 10),
  },
  weight: {
    label: '체중', icon: '⚖️',
    fields: [
      { k: 'kg', label: '체중(kg)', type: 'number', min: 0, step: 0.1, required: true },
      { k: 'fat', label: '체지방률 %(선택)', type: 'number', min: 0, step: 0.1 },
    ],
    title: d => `체중 ${d.kg}kg`,
    sub: d => (d.fat ? `체지방 ${d.fat}%` : ''),
    xp: () => 10,
  },
  mood: {
    label: '컨디션', icon: '🙂',
    fields: [
      { k: 'level', label: '컨디션', type: 'select', options: ['😄 최고', '🙂 좋음', '😐 보통', '😩 피곤', '🤒 아픔'] },
      { k: 'note', label: '한 줄 메모', type: 'text', wide: true },
    ],
    title: d => d.level,
    sub: d => d.note || '',
    xp: () => 5,
  },
};

// ---------- 저장소 ----------
let entries = load();
function load() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; } catch { return []; }
}
function save() { localStorage.setItem(STORE_KEY, JSON.stringify(entries)); }

// ---------- 유틸 ----------
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => dateKey(new Date());
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sortEntries = list => list.slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

function toast(msg, cls = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast show ${cls}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = 'toast'), cls ? 2600 : 1600);
}

// ---------- 레벨 / 스트릭 ----------
const xpForLevel = lv => 100 + (lv - 1) * 50; // 다음 레벨까지 필요 XP

function levelInfo(totalXp) {
  let lv = 1, rest = totalXp;
  while (rest >= xpForLevel(lv)) { rest -= xpForLevel(lv); lv++; }
  return { lv, cur: rest, need: xpForLevel(lv) };
}
const totalXp = () => entries.reduce((s, e) => s + (e.xp || 0), 0);

function streak() {
  const days = new Set(entries.map(e => e.date));
  const d = new Date();
  if (!days.has(dateKey(d))) d.setDate(d.getDate() - 1); // 오늘 아직 기록 없으면 어제부터 셈
  let n = 0;
  while (days.has(dateKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// 레벨별 칭호
const TITLES = [[1, '헬린이'], [3, '운동 견습생'], [5, '꾸준러'], [10, '철인'], [15, '헬스 레전드']];
const titleFor = lv => TITLES.filter(([min]) => lv >= min).pop()[1];

// 오늘의 목표: 오늘 기록에서 값을 계산
const GOALS = [
  { type: 'workout', icon: '🏋️', label: '운동', target: 30, unit: '분', calc: t => sumOf(t, 'workout', 'minutes') },
  { type: 'water', icon: '💧', label: '물', target: 8, unit: '컵', calc: t => sumOf(t, 'water', 'cups') },
  { type: 'meal', icon: '🍱', label: '식사 기록', target: 3, unit: '회', calc: t => t.filter(e => e.type === 'meal').length },
  { type: 'sleep', icon: '😴', label: '수면', target: 7, unit: '시간', calc: t => sumOf(t, 'sleep', 'hours') },
];
const sumOf = (list, type, k) => list.filter(e => e.type === type).reduce((s, e) => s + (+e.data[k] || 0), 0);

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return '늦은 밤이에요, 푹 쉬는 것도 훈련이에요 🌙';
  if (h < 12) return '좋은 아침! 오늘의 퀘스트를 시작해 볼까요? ☀️';
  if (h < 18) return '오후도 힘내요! 물 한 컵 어때요? 💪';
  return '오늘 하루 수고했어요. 기록으로 마무리해요 ✨';
}

function showView(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === name));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${name}`));
  window.scrollTo(0, 0);
}

// ---------- 폼 ----------
let currentType = 'workout';

function renderChips() {
  $('#typechips').innerHTML = Object.entries(TYPES).map(([k, t]) =>
    `<button type="button" class="chip ${k === currentType ? 'active' : ''}" data-type="${k}">${t.icon} ${t.label}</button>`
  ).join('');
}

function renderFields() {
  $('#fields').innerHTML = TYPES[currentType].fields.map(f => {
    const attrs = [
      `name="${f.k}"`,
      f.required ? 'required' : '',
      f.min != null ? `min="${f.min}"` : '',
      f.step ? `step="${f.step}"` : (f.type === 'number' ? 'step="any"' : ''),
      f.placeholder ? `placeholder="${esc(f.placeholder)}"` : '',
      f.value != null ? `value="${f.value}"` : '',
    ].join(' ');
    const input = f.type === 'select'
      ? `<select ${attrs}>${f.options.map(o => `<option>${esc(o)}</option>`).join('')}</select>`
      : `<input type="${f.type}" ${attrs}>`;
    return `<label class="${f.wide ? 'wide' : ''}">${f.label}${input}</label>`;
  }).join('');
}

function resetDateTime() {
  $('#f-date').value = todayKey();
  $('#f-time').value = nowTime();
}

function addEntry(type, data, date = todayKey(), time = nowTime()) {
  const before = levelInfo(totalXp()).lv;
  const xp = TYPES[type].xp(data);
  entries.push({ id: crypto.randomUUID(), type, date, time, data, xp });
  save();
  render();
  const after = levelInfo(totalXp()).lv;
  if (after > before) toast(`🎉 레벨 업! Lv.${after}`, 'levelup');
  else toast(`${TYPES[type].icon} 기록 완료 +${xp} XP`);
}

function deleteEntry(id) {
  const e = entries.find(x => x.id === id);
  if (!e || !confirm(`"${TYPES[e.type].title(e.data)}" 기록을 삭제할까요?`)) return;
  entries = entries.filter(x => x.id !== id);
  save();
  render();
}

// ---------- 렌더링 ----------
function entryHtml(e) {
  const t = TYPES[e.type];
  return `<li class="entry">
    <div class="icon">${t.icon}</div>
    <div class="body">
      <div class="title">${esc(t.title(e.data))}</div>
      <div class="sub">${esc(e.time)}${t.sub(e.data) ? ' · ' + esc(t.sub(e.data)) : ''}</div>
    </div>
    <div class="xp">+${e.xp} XP</div>
    <button class="del" data-id="${e.id}" title="삭제">✕</button>
  </li>`;
}

function renderPlayer() {
  const { lv, cur, need } = levelInfo(totalXp());
  $('#level').textContent = lv;
  $('#xpcur').textContent = cur;
  $('#xpneed').textContent = need;
  $('#xpfill').style.width = `${(cur / need) * 100}%`;
  $('#streak').textContent = streak();
}

function renderSummary() {
  const today = entries.filter(e => e.date === todayKey());
  const sum = (type, k) => today.filter(e => e.type === type).reduce((s, e) => s + (+e.data[k] || 0), 0);
  const lastWeight = sortEntries(entries.filter(e => e.type === 'weight'))[0];
  const todayXp = today.reduce((s, e) => s + e.xp, 0);

  $('#summary').innerHTML = `
    <div class="stat"><div class="k">🏋️ 운동</div><div class="v">${sum('workout', 'minutes')}<small> 분</small></div></div>
    <div class="stat"><div class="k">💧 물</div><div class="v">${sum('water', 'cups')}<small> / 8컵</small></div>
      <div class="quick"><button data-quick="water">+1컵</button></div></div>
    <div class="stat"><div class="k">🍱 식사</div><div class="v">${today.filter(e => e.type === 'meal').length}<small> 회</small></div></div>
    <div class="stat"><div class="k">😴 수면</div><div class="v">${sum('sleep', 'hours')}<small> 시간</small></div></div>
    <div class="stat"><div class="k">⚖️ 최근 체중</div><div class="v">${lastWeight ? lastWeight.data.kg : '-'}<small> kg</small></div></div>
    <div class="stat"><div class="k">✨ 오늘 XP</div><div class="v">${todayXp}</div></div>`;
}

function renderToday() {
  const list = sortEntries(entries.filter(e => e.date === todayKey()));
  $('#todaylist').innerHTML = list.length ? list.map(entryHtml).join('') : '<li class="empty">아직 오늘 기록이 없어요. 첫 기록을 남겨 보세요!</li>';
}

function renderHistory() {
  const filter = $('#h-filter').value;
  const list = sortEntries(entries.filter(e => filter === 'all' || e.type === filter));
  if (!list.length) { $('#historylist').innerHTML = '<div class="empty">기록이 없어요.</div>'; return; }
  const groups = {};
  list.forEach(e => (groups[e.date] ||= []).push(e));
  $('#historylist').innerHTML = Object.entries(groups).map(([date, es]) => `
    <div class="daygroup">
      <h3>${date}${date === todayKey() ? ' (오늘)' : ''} <span>+${es.reduce((s, e) => s + e.xp, 0)} XP</span></h3>
      <ul class="entries">${es.map(entryHtml).join('')}</ul>
    </div>`).join('');
}

function renderHome() {
  const xp = totalXp();
  const { lv, cur, need } = levelInfo(xp);
  const st = streak();
  const today = entries.filter(e => e.date === todayKey());

  $('#hero').innerHTML = `
    <div class="hero-avatar">${lv >= 10 ? '🦾' : lv >= 5 ? '🏃' : '🐣'}</div>
    <div class="hero-body">
      <div class="hero-greet">${greeting()}</div>
      <div class="hero-title">Lv.${lv} <span>${titleFor(lv)}</span></div>
      <div class="xpbar big"><div style="width:${(cur / need) * 100}%"></div></div>
      <div class="hero-meta">다음 레벨까지 ${need - cur} XP · 누적 ${xp} XP · 🔥 ${st}일 연속 · 총 ${entries.length}개 기록</div>
    </div>`;

  let done = 0;
  $('#goals').innerHTML = GOALS.map(g => {
    const v = g.calc(today);
    const pct = Math.min(100, (v / g.target) * 100);
    if (pct >= 100) done++;
    return `<button class="goal ${pct >= 100 ? 'done' : ''}" data-log="${g.type}">
      <div class="goal-head"><span>${g.icon} ${g.label}</span><span>${pct >= 100 ? '✅' : `${v} / ${g.target}${g.unit}`}</span></div>
      <div class="goal-bar"><div style="width:${pct}%"></div></div>
    </button>`;
  }).join('') + `<div class="goal-total">${done === GOALS.length
    ? '🏆 오늘의 목표를 모두 달성했어요!'
    : `목표 ${done} / ${GOALS.length} 달성 — 목표를 누르면 바로 기록할 수 있어요`}</div>`;

  $('#quicklog').innerHTML = Object.entries(TYPES).map(([k, t]) =>
    `<button data-log="${k}"><span>${t.icon}</span>${t.label}</button>`
  ).join('') + `<button data-quick="water" class="accent"><span>💧</span>물 +1컵</button>`;

  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = dateKey(d);
    const es = entries.filter(e => e.date === key);
    days.push({ key, dow: '일월화수목금토'[d.getDay()], n: es.length, xp: es.reduce((s, e) => s + e.xp, 0), today: i === 0 });
  }
  const maxXp = Math.max(1, ...days.map(d => d.xp));
  $('#week').innerHTML = days.map(d => `
    <div class="day ${d.n ? 'on' : ''} ${d.today ? 'today' : ''}" title="${d.key}: 기록 ${d.n}개, ${d.xp} XP">
      <div class="day-bar"><div style="height:${(d.xp / maxXp) * 100}%"></div></div>
      <div class="day-dot">${d.n ? '🔥' : '·'}</div>
      <div class="day-dow">${d.dow}</div>
    </div>`).join('');

  const recent = sortEntries(entries).slice(0, 5);
  $('#recentlist').innerHTML = recent.length
    ? recent.map(e => entryHtml(e).replace('<div class="sub">', `<div class="sub">${e.date === todayKey() ? '오늘' : e.date} `)).join('')
    : '<li class="empty">아직 기록이 없어요. 위의 빠른 기록으로 모험을 시작하세요!</li>';
}

function render() {
  renderHome();
  renderPlayer();
  renderSummary();
  renderToday();
  renderHistory();
}

// ---------- 이벤트 ----------
$('#typechips').addEventListener('click', e => {
  const b = e.target.closest('.chip');
  if (!b) return;
  currentType = b.dataset.type;
  renderChips();
  renderFields();
});

$('#entryform').addEventListener('submit', e => {
  e.preventDefault();
  const data = {};
  TYPES[currentType].fields.forEach(f => {
    const v = e.target.elements[f.k].value.trim();
    if (v !== '') data[f.k] = f.type === 'number' ? +v : v;
  });
  addEntry(currentType, data, $('#f-date').value, $('#f-time').value);
  renderFields();
  resetDateTime();
});

document.addEventListener('click', e => {
  const del = e.target.closest('.del');
  if (del) return deleteEntry(del.dataset.id);
  const q = e.target.closest('[data-quick="water"]');
  if (q) return addEntry('water', { cups: 1 });
  const log = e.target.closest('[data-log]');
  if (log) {
    currentType = log.dataset.log;
    renderChips();
    renderFields();
    resetDateTime();
    showView('today');
    $('#fields input, #fields select')?.focus();
    return;
  }
  const tab = e.target.closest('.tab');
  if (tab) showView(tab.dataset.view);
});

$('#h-filter').innerHTML += Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t.icon} ${t.label}</option>`).join('');
$('#h-filter').addEventListener('change', renderHistory);

$('#exportbtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `health-quest-${todayKey()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$('#importfile').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data) || !data.every(x => x && TYPES[x.type] && x.date && x.data)) throw new Error();
    const ids = new Set(entries.map(x => x.id));
    const fresh = data.filter(x => !ids.has(x.id));
    entries = entries.concat(fresh);
    save();
    render();
    toast(`${fresh.length}개 기록을 가져왔어요`);
  } catch {
    toast('올바른 Health Quest 백업 파일이 아니에요');
  }
  e.target.value = '';
});

$('#resetbtn').addEventListener('click', () => {
  if (!confirm('모든 기록을 삭제할까요? 되돌릴 수 없어요.')) return;
  entries = [];
  save();
  render();
});

// ---------- 시작 ----------
renderChips();
renderFields();
resetDateTime();
render();
