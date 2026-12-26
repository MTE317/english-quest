import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { GAME_FILES } from '../js/gamedata.js';
import { readJson } from './helpers.js';

test('廃止済み販売・施設効果・刻印能力の表を現行のデータ一覧やゲームローダーに戻さない', () => {
  const manifest = readJson('manifest.json');
  for (const name of ['shop_inventory.csv', 'facility_effects.csv', 'rune_effects.csv']) {
    assert.ok(!manifest.includes(name), name);
    assert.ok(!Object.values(GAME_FILES).includes(name), name);
    assert.ok(!existsSync(new URL(`../../data/${name}`, import.meta.url)), name);
  }
  // 現行施設/装備と、旧比較に必要な刻印枠の原本は削除対象ではない。
  for (const name of ['facility_ranks.csv', 'items.csv', 'affixes.csv', 'legacy/kokuin_slots.csv']) {
    assert.ok(existsSync(new URL(`../../data/${name}`, import.meta.url)), name);
  }
});
