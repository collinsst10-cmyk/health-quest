import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_EXERCISES } from '../js/data/exerciseDb.js';
import { BODY_PARTS, inBodyPart } from '../js/data/bodyParts.js';
import { SUB_PARTS } from '../js/data/subParts.js';

test('세부 부위 칩: 어깨 전면·측면·후면 등이 주동근으로 나뉘고 빈 칩이 없다', () => {
  for (const [id, subs] of Object.entries(SUB_PARTS)) {
    const bp = BODY_PARTS.find(b => b.id === id);
    const all = BUILTIN_EXERCISES.filter(ex => inBodyPart(ex, bp));
    for (const sp of subs) assert.ok(all.some(sp.test), `${bp.ko} ${sp.ko}에 운동이 없음`);
  }
  const sh = BUILTIN_EXERCISES.filter(ex => ex.part === '어깨');
  const side = sh.filter(SUB_PARTS.shoulders.find(s => s.id === 'side').test).map(x => x.id);
  assert.ok(side.includes('lateral-raise') || side.some(id => /lateral/.test(id)));
  assert.ok(!sh.filter(SUB_PARTS.shoulders.find(s => s.id === 'rear').test).some(x => /lateral-raise$/.test(x.id)));
});
