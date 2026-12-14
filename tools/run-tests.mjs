// npm test: tests/*.test.js 를 모두 node --test 로 돌린다.
// `node --test tests/` 처럼 폴더를 주는 방식은 Node 22부터 폴더를 파일로 읽어 실패하고,
// `tests/*.test.js` 는 Windows(cmd)·Node 20에서 펼쳐지지 않으므로 파일 목록을 직접 만든다.
// 추가 인자는 그대로 넘긴다: npm test -- --test-name-pattern=휴식
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../tests/', import.meta.url));
const files = readdirSync(dir).filter(f => f.endsWith('.test.js')).sort().map(f => dir + f);
const r = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...files], { stdio: 'inherit' });
process.exit(r.status ?? 1);
