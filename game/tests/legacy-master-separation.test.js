import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GAME_FILES, LEGACY_COMPARISON_FILES, LEGACY_OPTIONAL_EQUIPMENT_FILES, PUBLIC_CORE_FILES } from '../js/gamedata.js';

const root = new URL('../../data/', import.meta.url);
const legacyOnly = [
  ...Object.values(LEGACY_COMPARISON_FILES),
  ...Object.values(LEGACY_OPTIONAL_EQUIPMENT_FILES),
  'arena.json', 'arena_battles.csv', 'arena_tiers.csv', 'arena_shop.csv',
  'arena_job_bosses.json', 'inn_rooms.csv', 'quest_chains.csv', 'extra_game_data.json',
];

test('廃止済みマスターを公開閲覧・起動の一覧から分離し旧比較用の原本を維持する', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8'));
  for (const file of legacyOnly) {
    assert.ok(!manifest.includes(file), file);
    assert.ok(!Object.values(PUBLIC_CORE_FILES).includes(file), file);
    assert.ok((await readFile(new URL(file, root))).length > 0, file);
  }
  for (const [key, file] of Object.entries(LEGACY_COMPARISON_FILES)) {
    assert.equal(GAME_FILES[key], file);
  }
  // 旧名でも現行マスターの組立に必要なデータは保持する。
  for (const file of ['economy_by_rank.csv', 'facility_ranks.csv', 'equipment_affix_legacy.json', 'enchant_sources.csv', 'enchant_overrides.csv']) {
    assert.ok(Object.values(PUBLIC_CORE_FILES).includes(file), file);
  }
});

test('旧ファイルが存在しない公開環境でも現行ゲームを構成し旧マスターを要求しない', async t => {
  const fetched = [];
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input);
    assert.ok(url.href.startsWith(root.href), url.href);
    const file = decodeURIComponent(url.pathname.slice(root.pathname.length));
    fetched.push(file);
    if (legacyOnly.includes(file)) return new Response(null, { status: 404 });
    try {
      return new Response(await readFile(url), { status: 200 });
    } catch (error) {
      if (error.code === 'ENOENT') return new Response(null, { status: 404 });
      throw error;
    }
  });
  // 別インスタンスでキャッシュに依存せず実際の公開ローダーを実行する。
  const { loadGameData } = await import('../js/gamedata.js?legacy-master-separation');
  const data = await loadGameData();
  assert.deepEqual(fetched.filter(file => legacyOnly.includes(file)), []);
  assert.ok(fetched.includes('arena_job_bosses_v2.json'));
  assert.equal(data.jobs.length, 50);
  assert.equal(data.ranks.length, 0);
  assert.equal(data.backpackTiers.length, 0);
  assert.equal(data.worldRoutes.nodes.length, 123);
  assert.equal(data.dungeons.size,123);
  assert.equal(data.dropTables.size,123);
  assert.equal(data.dungeonFloors.length,602);
  assert.ok(data.dungeonFloors.every(row=>data.dungeons.has(row.dungeonId)));
  assert.ok(fetched.includes('world_source_templates.json'));
  assert.equal(data.seasonCalendarRetired, true);
  assert.ok(data.facilities.length > 0);
  assert.equal(data.currentEquipmentOnly,true);
  assert.equal(data.kokuinSlots.length,0);
  assert.equal(data.recipeUnlocks,undefined);
});
