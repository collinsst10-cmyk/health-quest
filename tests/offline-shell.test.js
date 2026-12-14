// 인터넷이 안 되는 곳(헬스장 지하 등)에서도 홈 화면 앱이 열리는지 지키는 검사.
// 앱이 처음 불러오는 모듈이 서비스워커(gym-worker.js) 저장 목록에 빠지면, 오프라인에서 그 파일을 못 받아 로딩 화면에서 멈춘다.
// 반대로 목록에 없는 파일이 있으면 설치(cache.addAll)가 통째로 실패해 오프라인 저장이 아예 안 된다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

function shellAssets() {
  const src = read('gym-worker.js');
  const start = src.indexOf('const assets = [');
  const end = src.indexOf('\n];', start);
  assert.ok(start >= 0 && end > start, 'gym-worker.js에서 assets 목록을 찾지 못함');
  return new Function('return ' + src.slice(start + 'const assets = '.length, end + 3))();
}

function importGraph(entry) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const m of code.matchAll(/\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]|^\s*import\s*['"](\.{1,2}\/[^'"]+)['"]|\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/gm)) {
      queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1] || m[2] || m[3])));
    }
  }
  return [...seen];
}

test('앱이 불러오는 모든 모듈이 서비스워커 저장 목록에 있다 (오프라인에서도 열림)', () => {
  const listed = new Set(shellAssets().map(a => a.replace(/^\.\//, '').replace(/\?.*$/, '')));
  const missing = importGraph('app.js').filter(f => !listed.has(f));
  assert.deepEqual(missing, [], `gym-worker.js assets에 추가해야 할 파일: ${missing.join(', ')}`);
});

test('서비스워커 저장 목록의 파일이 모두 실제로 있다 (하나라도 없으면 오프라인 저장 전체가 실패)', () => {
  const gone = shellAssets()
    .map(a => a.replace(/^\.\//, '').replace(/\?.*$/, ''))
    .filter(f => f && !fs.existsSync(path.join(root, f)));
  assert.deepEqual(gone, []);
});
