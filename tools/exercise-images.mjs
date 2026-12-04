#!/usr/bin/env node
// 운동 그림 라이브러리 관리 도구 — 그림 파일과 메타데이터(assets/exercises/library.json)를 함께 관리한다.
//
// 저장 구조: assets/exercises/{부위}/{종목ID}/v{버전}/original.* · thumbnail.webp · start.* · end.*
//   버전 폴더는 한 번 만들면 바꾸지 않는다. 교체하면 새 버전 폴더가 생기고 옛 버전은 그대로 남아 언제든 되돌릴 수 있다.
//   library.json 이 원본 기록이고, 앱이 읽는 library.js 는 이 도구가 함께 써 준다(직접 고치지 않는다).
//
// 사용법 (npm run images -- <명령>):
//   status                       전체 등록 현황 + 파일 존재·해시 검사 (문제가 있으면 종료 코드 1)
//   queue [ID…] [--regenerate] [--from 요청.json] [--prompt "…"]
//                                제작 대기열에 넣기. ID를 안 주면 미등록 종목 전부. 등록된 종목은 --regenerate 일 때만
//   prompts                      대기열의 제작 프롬프트 출력 (그림 생성기에 붙여 넣을 내용)
//   ingest                       _inbox 폴더의 그림을 한꺼번에 등록 ({ID}.png, {ID}.start.png, {ID}.end.png, {ID}.prompt.txt)
//   ingest --id ID --file 경로 [--start 경로] [--end 경로] [--prompt "…"] [--source "…"] [--approve]
//   approve ID [버전]             검수 통과 → 앱에 반영 (버전 생략 시 최신)
//   reject ID 버전                검수 반려 (파일은 지우지 않는다)
//   restore ID 버전               이전 버전으로 되돌리기
//   backup [폴더]                 그림 + 메타데이터 전체를 tar.gz 하나로 백업 (기본 backups/)
//   restore-backup 파일           백업 파일을 assets/exercises 로 되살리기
//   thumbnails                   목록용 thumbnail.webp 가 없는 버전에 만들어 넣기 (원본은 건드리지 않음, sharp 필요)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LIB_DIR = join(ROOT, 'assets', 'exercises');
const DB = join(LIB_DIR, 'library.json');
const DB_JS = join(LIB_DIR, 'library.js');
const INBOX = join(LIB_DIR, '_inbox');
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp'];
const ID_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const VARIANTS = ['original', 'start', 'end'];

const { BUILTIN_EXERCISES } = await import('../js/data/exerciseDb.js');
const { bodyPartOf, exerciseImagePrompt } = await import('../js/data/bodyParts.js');

// ── 메타데이터 읽기·쓰기 ──────────────────────────────────────────────
const now = () => new Date().toISOString();
const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');

function load() {
  if (!existsSync(DB)) return { schema: 1, updatedAt: null, images: {}, queue: {} };
  const db = JSON.parse(readFileSync(DB, 'utf8'));
  db.images ||= {}; db.queue ||= {};
  return db;
}

function save(db) {
  db.updatedAt = now();
  const sorted = obj => Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
  db.images = sorted(db.images); db.queue = sorted(db.queue);
  const json = JSON.stringify(db, null, 2) + '\n';
  // 중간에 끊겨도 반쯤 쓴 파일이 남지 않도록 임시 파일에 쓴 뒤 바꿔 끼운다
  writeFileSync(DB + '.tmp', json); renameSync(DB + '.tmp', DB);
  const js = '// 자동 생성 파일 — tools/exercise-images.mjs 가 library.json 에서 만든다. 직접 고치지 마세요.\n'
    + `export default ${JSON.stringify(db)};\n`;
  writeFileSync(DB_JS + '.tmp', js); renameSync(DB_JS + '.tmp', DB_JS);
}

// ── 종목 정보 ─────────────────────────────────────────────────────────
const builtin = id => BUILTIN_EXERCISES.find(ex => ex.id === id);
function categoryOf(id, db, hint) {
  if (db.images[id]?.category) return db.images[id].category; // 한 번 정한 폴더는 운동명·부위가 바뀌어도 유지
  const ex = builtin(id);
  return (ex && bodyPartOf(ex)?.id) || hint || db.queue[id]?.category || 'etc';
}
const nameOf = (id, db) => builtin(id)?.ko || db.images[id]?.name || db.queue[id]?.name || id;
const promptOf = (id, db) => db.queue[id]?.prompt || exerciseImagePrompt(builtin(id) || { ko: nameOf(id, db) });

const versionDir = (entry, v) => join(LIB_DIR, entry.category, entry.slug, `v${v}`);
const latest = entry => entry.versions.at(-1);
function stateOf(entry) {
  if (!entry) return 'missing';
  if (entry.current != null) return latest(entry).status === 'review' ? 'approved+review' : 'approved';
  return latest(entry)?.status === 'review' ? 'review' : 'missing';
}

// ── 파일 검사 ─────────────────────────────────────────────────────────
function verify(db) {
  const problems = [];
  const owners = new Map();
  for (const [id, entry] of Object.entries(db.images)) {
    for (const ver of entry.versions) {
      for (const [variant, file] of Object.entries(ver.files)) {
        const path = join(versionDir(entry, ver.v), file);
        if (!existsSync(path)) { problems.push(`${id} v${ver.v} ${variant}: 파일 없음 (${relative(ROOT, path)})`); continue; }
        const hash = sha256(path);
        if (ver.hashes?.[variant] && ver.hashes[variant] !== hash) problems.push(`${id} v${ver.v} ${variant}: 해시 불일치 — 파일이 바뀌었습니다`);
        if (variant === 'original') {
          if (owners.has(hash) && owners.get(hash) !== `${id} v${ver.v}`) problems.push(`${id} v${ver.v}: ${owners.get(hash)} 와 같은 그림이 중복 저장됨`);
          owners.set(hash, `${id} v${ver.v}`);
        }
      }
    }
    if (entry.current != null && entry.versions.find(v => v.v === entry.current)?.status !== 'approved') {
      problems.push(`${id}: 서비스 중인 v${entry.current} 가 검수 완료 상태가 아닙니다`);
    }
  }
  return { problems, owners };
}

// ── 서비스용 변환 (sharp 가 설치돼 있으면 webp 로 압축, 없으면 원본을 그대로 쓴다) ──
let sharp;
try { sharp = (await import('sharp')).default; } catch { sharp = null; }
async function toWebp(src, dest, width) {
  if (!sharp) return false;
  await sharp(src).resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toFile(dest);
  return true;
}

// ── 등록 ──────────────────────────────────────────────────────────────
async function ingest(db, id, sources, { prompt, source, approve = false, category } = {}) {
  if (!ID_RE.test(id)) throw Error(`종목 ID 형식이 아닙니다: ${id}`);
  for (const [variant, file] of Object.entries(sources)) {
    if (!existsSync(file)) throw Error(`${variant} 파일이 없습니다: ${file}`);
    if (!IMAGE_EXT.includes(extname(file).toLowerCase())) throw Error(`그림 파일(png·jpg·webp)이 아닙니다: ${file}`);
  }
  if (!sources.original) throw Error('대표 그림(original)이 필요합니다');
  const hash = sha256(sources.original);
  const { owners } = verify(db);
  if (owners.has(hash)) return { skipped: `이미 등록된 그림입니다 (${owners.get(hash)}) — 다시 저장하지 않습니다` };

  const entry = db.images[id] ||= { category: categoryOf(id, db, category), slug: id, name: nameOf(id, db), current: null, versions: [] };
  const v = (latest(entry)?.v || 0) + 1;
  const dir = versionDir(entry, v);
  const tmp = dir + '.tmp';
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  try {
    const files = {}; const hashes = {};
    for (const [variant, file] of Object.entries(sources)) {
      const ext = extname(file).toLowerCase().replace('.jpeg', '.jpg');
      files[variant] = variant + ext;
      copyFileSync(file, join(tmp, files[variant]));
    }
    if (await toWebp(join(tmp, files.original), join(tmp, 'thumbnail.webp'), 640)) files.thumbnail = 'thumbnail.webp';
    for (const variant of ['start', 'end']) {
      if (!files[variant] || files[variant].endsWith('.webp')) continue;
      if (await toWebp(join(tmp, files[variant]), join(tmp, `${variant}.webp`), 640)) {
        rmSync(join(tmp, files[variant])); files[variant] = `${variant}.webp`;
      }
    }
    // 저장된 파일을 다시 읽어 확인한 뒤에야 등록 완료로 처리한다
    for (const [variant, file] of Object.entries(files)) {
      const path = join(tmp, file);
      if (!existsSync(path) || statSync(path).size === 0) throw Error(`${variant} 저장 확인 실패`);
      hashes[variant] = sha256(path);
    }
    if (existsSync(dir)) throw Error(`이미 있는 버전 폴더입니다: ${relative(ROOT, dir)}`);
    renameSync(tmp, dir);
    const version = { v, createdAt: now(), status: approve ? 'approved' : 'review', prompt: prompt || db.queue[id]?.prompt || null, source: source || null, files, hashes };
    entry.versions.push(version);
    entry.name = nameOf(id, db);
    if (approve) entry.current = v;
    if (db.queue[id]) Object.assign(db.queue[id], { status: 'done', updatedAt: now(), error: null });
    return { v, version };
  } catch (error) {
    rmSync(tmp, { recursive: true, force: true });
    if (!entry.versions.length) delete db.images[id];
    db.queue[id] = { ...(db.queue[id] || { reason: 'missing', name: nameOf(id, db), category: categoryOf(id, db, category), prompt: promptOf(id, db), requestedAt: now() }),
      status: 'failed', attempts: (db.queue[id]?.attempts || 0) + 1, error: error.message, updatedAt: now() };
    throw error;
  }
}

function inboxJobs() {
  if (!existsSync(INBOX)) return [];
  const jobs = new Map();
  for (const name of readdirSync(INBOX)) {
    const ext = extname(name).toLowerCase();
    const base = name.slice(0, -ext.length);
    const [id, variant = 'original'] = base.split('.');
    if (!ID_RE.test(id)) continue;
    const job = jobs.get(id) || { id, sources: {}, files: [] };
    if (ext === '.txt' && variant === 'prompt') job.prompt = readFileSync(join(INBOX, name), 'utf8').trim();
    else if (IMAGE_EXT.includes(ext) && VARIANTS.includes(variant)) job.sources[variant] = join(INBOX, name);
    else continue;
    job.files.push(join(INBOX, name));
    jobs.set(id, job);
  }
  return [...jobs.values()];
}

// ── 명령 ──────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const cmd = args.shift() || 'status';
const flag = name => { const i = args.indexOf(name); if (i < 0) return undefined; const [, value] = args.splice(i, 2); return value; };
const bool = name => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const LABEL = { approved: '서비스 중', 'approved+review': '서비스 중 · 새 버전 검수 대기', review: '검수 대기', missing: '미등록' };

const db = load();
try {
  if (cmd === 'status') {
    const ids = [...new Set([...BUILTIN_EXERCISES.map(ex => ex.id), ...Object.keys(db.images), ...Object.keys(db.queue)])];
    const counts = {};
    const all = bool('--all');
    for (const id of ids) {
      const state = stateOf(db.images[id]);
      counts[state] = (counts[state] || 0) + 1;
      if (all || state !== 'missing') {
        const q = db.queue[id];
        console.log(`${LABEL[state].padEnd(10)} ${id.padEnd(28)} ${nameOf(id, db)}${db.images[id]?.current ? ` (v${db.images[id].current})` : ''}${q && q.status !== 'done' ? ` · 대기열: ${q.status}` : ''}`);
      }
    }
    console.log(`\n전체 ${ids.length}종목 — ${Object.entries(counts).map(([k, n]) => `${LABEL[k]} ${n}`).join(' · ')}`);
    console.log(`대기열: ${Object.values(db.queue).filter(q => q.status === 'pending').length}건 대기 · ${Object.values(db.queue).filter(q => q.status === 'failed').length}건 실패`);
    console.log(`이미지 변환: ${sharp ? 'sharp 사용 (thumbnail.webp 생성)' : 'sharp 없음 — 원본을 그대로 씀 (npm i -D sharp 로 켤 수 있음)'}`);
    const { problems } = verify(db);
    if (problems.length) { console.error(`\n문제 ${problems.length}건:\n- ${problems.join('\n- ')}`); process.exitCode = 1; }
    else console.log('파일 검사: 모든 그림 파일과 해시가 정상입니다');
  } else if (cmd === 'queue') {
    const regenerate = bool('--regenerate');
    const from = flag('--from');
    const prompt = flag('--prompt');
    let items = args.map(id => ({ id }));
    if (from) items = JSON.parse(readFileSync(from, 'utf8')).requests || [];
    if (!items.length) items = BUILTIN_EXERCISES.filter(ex => stateOf(db.images[ex.id]) === 'missing').map(ex => ({ id: ex.id }));
    let added = 0;
    for (const item of items) {
      const { id } = item;
      if (!ID_RE.test(id)) { console.warn(`건너뜀 — ID 형식 오류: ${id}`); continue; }
      const state = stateOf(db.images[id]);
      const again = regenerate || item.reason === 'regenerate';
      if (state !== 'missing' && !again) { console.log(`건너뜀 — ${id}: ${LABEL[state]} (재제작은 --regenerate)`); continue; }
      if (db.queue[id]?.status === 'pending') { console.log(`건너뜀 — ${id}: 이미 대기열에 있음`); continue; }
      db.queue[id] = { reason: state === 'missing' ? 'missing' : 'regenerate', name: item.name || nameOf(id, db), category: item.category || categoryOf(id, db),
        prompt: prompt || item.prompt || promptOf(id, db), status: 'pending', attempts: db.queue[id]?.attempts || 0, error: null, requestedAt: now(), updatedAt: now() };
      added++;
    }
    save(db);
    console.log(`대기열에 ${added}건 추가했습니다. 그림을 만든 뒤 assets/exercises/_inbox/{종목ID}.png 로 넣고 npm run images -- ingest`);
  } else if (cmd === 'prompts') {
    const pending = Object.entries(db.queue).filter(([, q]) => q.status !== 'done');
    if (!pending.length) console.log('대기 중인 제작 요청이 없습니다');
    for (const [id, q] of pending) console.log(`\n# ${id} — ${q.name} [${q.reason === 'regenerate' ? '재제작' : '신규'}${q.status === 'failed' ? ` · 실패 ${q.attempts}회: ${q.error}` : ''}]\n저장 이름: _inbox/${id}.png\n${q.prompt}`);
  } else if (cmd === 'ingest') {
    const id = flag('--id');
    const options = { prompt: flag('--prompt'), source: flag('--source'), category: flag('--category'), approve: bool('--approve') };
    const jobs = id
      ? [{ id, sources: Object.fromEntries([['original', flag('--file')], ['start', flag('--start')], ['end', flag('--end')]].filter(([, f]) => f).map(([k, f]) => [k, resolve(f)])), files: [] }]
      : inboxJobs();
    if (!jobs.length) console.log('등록할 그림이 없습니다 (assets/exercises/_inbox 가 비어 있음)');
    let failed = 0;
    for (const job of jobs) {
      try {
        const result = await ingest(db, job.id, job.sources, { ...options, prompt: options.prompt || job.prompt });
        if (result.skipped) console.log(`건너뜀 — ${job.id}: ${result.skipped}`);
        else console.log(`등록 — ${job.id} v${result.v} (${result.version.status === 'approved' ? '서비스 반영' : '검수 대기'})`);
        job.files.forEach(file => rmSync(file)); // 등록이 끝난 받은 편지함 파일만 치운다
      } catch (error) { failed++; console.error(`실패 — ${job.id}: ${error.message} (대기열에 실패로 기록, 다시 ingest 하면 이어서 진행)`); }
      save(db); // 한 건마다 저장해 중간에 멈춰도 끝난 종목은 남는다
    }
    if (failed) process.exitCode = 1;
  } else if (cmd === 'approve' || cmd === 'reject' || cmd === 'restore') {
    const [id, vArg] = args;
    const entry = db.images[id];
    if (!entry) throw Error(`등록된 그림이 없는 종목입니다: ${id}`);
    const v = Number(vArg || (cmd === 'approve' ? latest(entry).v : NaN));
    const ver = entry.versions.find(x => x.v === v);
    if (!ver) throw Error(`${id} 에 v${vArg} 버전이 없습니다 (있는 버전: ${entry.versions.map(x => 'v' + x.v).join(', ')})`);
    if (cmd === 'reject') {
      if (entry.current === v) throw Error('서비스 중인 버전은 반려할 수 없습니다. 먼저 다른 버전으로 restore 하세요');
      ver.status = 'rejected'; ver.reviewedAt = now();
      console.log(`${id} v${v} 반려 (파일은 보존)`);
    } else {
      for (const other of entry.versions) if (other.status === 'approved' && other.v !== v) other.status = 'archived';
      ver.status = 'approved'; ver.reviewedAt = now(); entry.current = v;
      console.log(`${id}: v${v} 를 서비스에 반영했습니다`);
    }
    save(db);
  } else if (cmd === 'thumbnails') {
    if (!sharp) throw Error('sharp 가 없습니다 — npm i -D sharp 후 다시 실행하세요');
    let made = 0;
    for (const [id, entry] of Object.entries(db.images)) {
      for (const ver of entry.versions) {
        if (ver.files.thumbnail) continue;
        const dir = versionDir(entry, ver.v);
        const dest = join(dir, 'thumbnail.webp');
        await toWebp(join(dir, ver.files.original), dest, 640);
        if (!existsSync(dest) || statSync(dest).size === 0) throw Error(`${id} v${ver.v}: 썸네일 저장 확인 실패`);
        ver.files.thumbnail = 'thumbnail.webp';
        ver.hashes.thumbnail = sha256(dest);
        made++;
        console.log(`썸네일 — ${id} v${ver.v}: ${(statSync(join(dir, ver.files.original)).size / 1024).toFixed(0)}KB → ${(statSync(dest).size / 1024).toFixed(0)}KB`);
        save(db);
      }
    }
    console.log(made ? `${made}개 만들었습니다` : '모든 버전에 썸네일이 이미 있습니다');
  } else if (cmd === 'backup') {
    const dir = resolve(args[0] || join(ROOT, 'backups'));
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `exercise-images-${now().slice(0, 19).replace(/[:T]/g, '-')}.tar.gz`);
    // 경로에 드라이브 문자(C:)가 있으면 tar 가 원격 주소로 오해하므로, assets 폴더 기준 상대 경로로 넘긴다
    execFileSync('tar', ['-czf', relative(join(ROOT, 'assets'), file), '--exclude=_inbox', '--exclude=*.tmp', 'exercises'], { stdio: 'inherit', cwd: join(ROOT, 'assets') });
    console.log(`백업 완료: ${file} (${(statSync(file).size / 1024).toFixed(0)} KB)`);
  } else if (cmd === 'restore-backup') {
    const file = resolve(args[0] || '');
    if (!args[0] || !existsSync(file)) throw Error('되살릴 백업 파일 경로를 주세요');
    execFileSync('tar', ['-xzf', relative(join(ROOT, 'assets'), file)], { stdio: 'inherit', cwd: join(ROOT, 'assets') });
    const { problems } = verify(load());
    console.log(problems.length ? `복원했지만 문제 ${problems.length}건:\n- ${problems.join('\n- ')}` : '복원 완료 — 파일 검사 정상');
  } else {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).slice(0, 20).map(l => l.slice(3)).join('\n'));
  }
} catch (error) {
  save(db);
  console.error(`오류: ${error.message}`);
  process.exitCode = 1;
}
