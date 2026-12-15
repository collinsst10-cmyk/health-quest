// 종목별 무게 단위(kg/lb): 기록 화면에서 종목마다 고르고, 저장은 늘 kg
import test from 'node:test';
import assert from 'node:assert/strict';
import { initState, getState, updateSettings } from '../js/workout/state.js';
import { unit, withUnit, inKg, exUnit, toW, fromW, w } from '../js/ui/format.js';

const m = new Map();
initState({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) });

test('고른 적 없는 종목은 기록 설정 단위, 고른 종목은 그 단위', () => {
  updateSettings({ unit: 'kg', exUnit: { 'bench-press': 'lb' } });
  assert.equal(exUnit('squat'), 'kg');
  assert.equal(exUnit('bench-press'), 'lb');
  updateSettings({ exUnit: { 'bench-press': 'oz' } });
  assert.equal(exUnit('bench-press'), 'kg', '이상한 값은 무시');
  updateSettings({ exUnit: {} });
});

test('withUnit 안에서만 그 단위로 보이고 입력되며, 저장값은 kg', () => {
  updateSettings({ unit: 'kg' });
  assert.equal(unit(), 'kg');
  withUnit('lb', () => {
    assert.equal(unit(), 'lb');
    assert.ok(Math.abs(fromW(135) - 61.235) < 0.001, '135lb → kg로 저장');
    assert.equal(toW(fromW(135)), 135, '다시 보면 그대로 135lb');
    assert.equal(w(60), '132.3lb');
    assert.equal(inKg(() => w(60)), '60kg', '크루·공유는 안쪽에서도 kg');
  });
  assert.equal(unit(), 'kg', '끝나면 원래대로');
  assert.equal(withUnit(null, () => unit()), 'kg', '단위가 없으면 바꾸지 않음');
  assert.equal(getState().settings.unit, 'kg');
});
