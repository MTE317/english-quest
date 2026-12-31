import test from 'node:test';
import assert from 'node:assert/strict';
import { resistanceValue } from '../js/ally-resistance.js';

test('味方の耐性は増加と軽減をそれぞれ境界で区切り、等倍や微小な変化は「-」で示す', () => {
  for (const [factor, symbol, rate, effect] of [
    [1.25, '×', '×1.25', '25%増加'],
    [1.249999, '▲', '×1.25未満', '25%未満増加'],
    [1.10, '▲', '×1.10', '10%増加'],
    [1.099999, '-', '×1.10未満', '10%未満増加'],
    [1, '-', '×1.00', '等倍'],
    [.98, '-', '×0.98', '2%軽減'],
    [.92345, '-', '×0.92', '8%軽減'],
    [.9999, '-', '×1.00未満', '1%未満軽減'],
    [.750001, '-', '×0.75超', '25%未満軽減'],
    [.75, '○', '×0.75', '25%軽減'],
    [.500001, '○', '×0.50超', '50%未満軽減'],
    [.50, '◎', '×0.50', '50%軽減'],
    [.000001, '◎', '×0.00超', '100%未満軽減'],
    [0, '★', '無効', ''],
  ]) {
    const value = resistanceValue(factor);
    assert.deepEqual([value.symbol, value.rate, value.effect], [symbol, rate, effect], String(factor));
  }
});
