// 운동 그림 라이브러리 검수: 파일 존재·해시·중복, 운동 DB 연결, 공통 컴포넌트 주소
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import LIBRARY from '../assets/exercises/library.js';
import { BUILTIN_EXERCISES } from '../js/data/exerciseDb.js';
import { exerciseImageSrc, ExerciseImage } from '../js/ui/exerciseImage.js';

const json = JSON.parse(readFileSync(new URL('../assets/exercises/library.json', import.meta.url), 'utf8'));
const file = (entry, ver, name) => new URL(`../assets/exercises/${entry.category}/${entry.slug}/v${ver.v}/${name}`, import.meta.url);

test('library.js 는 library.json 과 같은 내용이다 (도구가 함께 써야 한다)', () => {
  assert.deepEqual(LIBRARY, json);
});

test('모든 버전의 파일이 있고 기록된 해시와 같으며 원본은 중복 저장되지 않는다', () => {
  const seen = new Map();
  for (const [id, entry] of Object.entries(LIBRARY.images)) {
    assert.equal(entry.slug, id, `${id}: 폴더 이름은 종목 ID`);
    for (const ver of entry.versions) {
      for (const [variant, name] of Object.entries(ver.files)) {
        const path = file(entry, ver, name);
        assert.ok(existsSync(path), `${id} v${ver.v} ${variant} 파일 없음`);
        assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), ver.hashes[variant], `${id} v${ver.v} ${variant} 해시`);
      }
      const hash = ver.hashes.original;
      assert.ok(!seen.has(hash), `${id} v${ver.v} 은 ${seen.get(hash)} 와 같은 그림`);
      seen.set(hash, `${id} v${ver.v}`);
    }
  }
});

test('서비스 중인 버전은 검수 완료 상태이고 운동 DB 종목에 연결된다', () => {
  for (const [id, entry] of Object.entries(LIBRARY.images)) {
    if (entry.current == null) continue;
    assert.equal(entry.versions.find(v => v.v === entry.current)?.status, 'approved', id);
    if (BUILTIN_EXERCISES.some(ex => ex.id === id)) assert.match(exerciseImageSrc(id), /^\.\/assets\/exercises\/[a-z-]+\/[a-z0-9-]+\/v\d+\//);
  }
});

test('공통 ExerciseImage: 그림 없는 종목은 빈 문자열, 있는 종목은 img 태그', () => {
  assert.equal(ExerciseImage('no-such-exercise'), '');
  assert.equal(exerciseImageSrc('no-such-exercise'), '');
  assert.match(ExerciseImage('squat', { alt: '스쿼트' }), /<img [^>]*src="\.\/assets\/exercises\/legs\/squat\/v\d+\/thumbnail\.webp" alt="스쿼트">/);
});
