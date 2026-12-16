// 안드로이드 홈 화면 앱은 뒤에 살아 있다가 다시 열려서, 돌아올 때 서버 버전을 확인한다 (app.js visibilitychange)
import test from 'node:test';
import assert from 'node:assert/strict';
import { isNewerVersion, latestVersion } from '../js/ui/updates.js';

test('버전 비교: 새 버전만 true', () => {
  assert.equal(isNewerVersion('1.30.0', '1.29.5'), true);
  assert.equal(isNewerVersion('1.29.10', '1.29.9'), true);
  assert.equal(isNewerVersion('1.29.5', '1.29.5'), false);
  assert.equal(isNewerVersion('1.29.4', '1.29.5'), false); // 저장본이 옛 파일을 줘도 다시 불러오기를 반복하지 않는다
  assert.equal(isNewerVersion('2.0', '1.99.9'), true);
});

test('서버 version.js에서 번호 읽기', async () => {
  const body = "// 설명\nexport const APP_VERSION = '1.30.1';\n";
  let asked;
  const v = await latestVersion(async (url, opts) => { asked = { url, opts }; return { ok: true, text: async () => body }; });
  assert.equal(v, '1.30.1');
  assert.match(asked.url, /version\.js\?check=\d+/);
  assert.equal(asked.opts.cache, 'no-store');
  assert.equal(await latestVersion(async () => ({ ok: false })), null);
  assert.equal(await latestVersion(async () => { throw Error('offline'); }), null);
});
