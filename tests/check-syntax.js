// 빌드 단계가 없는 정적 사이트이므로, 모든 JS 모듈의 문법을 검사해 "빌드" 검증을 대신한다.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const files = ['app.js'];
const walk = dir => readdirSync(dir).forEach(f => {
  const p = join(dir, f);
  if (statSync(p).isDirectory()) walk(p);
  else if (p.endsWith('.js')) files.push(p);
});
walk('js');

let failed = 0;
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
  catch (err) { failed++; console.error(`✗ ${f}\n${err.stderr}`); }
}
console.log(`${files.length - failed}/${files.length} files OK`);
process.exit(failed ? 1 : 0);
