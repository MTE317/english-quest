import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { GAME_FILES, LEGACY_COMPARISON_FILES, LEGACY_OPTIONAL_EQUIPMENT_FILES, PUBLIC_CORE_FILES } from '../js/gamedata.js';

const root = new URL('../../data/', import.meta.url);
const legacyOnly = [
  ...Object.values(LEGACY_COMPARISON_FILES),
  ...Object.values(LEGACY_OPTIONAL_EQUIPMENT_FILES),
  ...['arena.json', 'arena_battles.csv', 'arena_tiers.csv', 'arena_shop.csv',
    'arena_job_bosses.json', 'inn_rooms.csv'].map(name => 'legacy/'+name),
];

const archivedRolls = ['affixes.csv', 'equipment_affix_legacy.json', 'enchant_sources.csv', 'enchant_overrides.csv', 'enhance_rates.csv'];

const removed = ['quest_chains.csv', 'extra_game_data.json'];
const oldPaths = [...legacyOnly.map(file => file.slice('legacy/'.length)), ...removed];
const blocked = file => file.startsWith('legacy/') || oldPaths.includes(file);

test('旧マスターをlegacyへ移し、現行一覧と旧ルートの参照を廃止する', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8'));
  for (const file of legacyOnly) {
    assert.ok(file.startsWith('legacy/'),file);
    assert.ok(!manifest.includes(file), file);
    assert.ok(!existsSync(new URL(file.slice('legacy/'.length),root)), file);
    assert.ok(!Object.values(PUBLIC_CORE_FILES).includes(file), file);
    assert.ok((await readFile(new URL(file, root))).length > 0, file);
  }
  for (const file of removed) {
    assert.ok(!existsSync(new URL(file,root)),file);
    assert.ok(!manifest.includes(file),file);
  }
  assert.ok(!manifest.some(blocked));
  for (const [key, file] of Object.entries(LEGACY_COMPARISON_FILES)) {
    assert.equal(GAME_FILES[key], file);
  }
  // 旧名でも現行マスターの組立に必要なデータは保持する。
  for (const file of ['economy_by_rank.csv', 'facility_ranks.csv']) {
    assert.ok(Object.values(PUBLIC_CORE_FILES).includes(file), file);
  }
  // 旧神殿の解放表は比較・生成元の契約だけ残す。
  assert.ok(!Object.values(PUBLIC_CORE_FILES).includes('job_unlocks.csv'));
  assert.equal(GAME_FILES.jobUnlocks, 'job_unlocks.csv');
  assert.ok((await readFile(new URL(GAME_FILES.jobUnlocks, root))).length > 0);
  for (const file of archivedRolls) {
    assert.ok(!Object.values(PUBLIC_CORE_FILES).includes(file), file);
    assert.ok(Object.values(GAME_FILES).includes(file), file);
    assert.ok((await readFile(new URL(file, root))).length > 0, file);
  }
});

test('旧ルート用ファイルがなくても現行ワールドと比較用の旧装備を構成できる', async t => {
  const fetched = [];
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input);
    assert.ok(url.href.startsWith(root.href), url.href);
    const file = decodeURIComponent(url.pathname.slice(root.pathname.length));
    fetched.push(file);
    if (blocked(file)) return new Response(null, { status: 404 });
    try {
      return new Response(await readFile(url), { status: 200 });
    } catch (error) {
      if (error.code === 'ENOENT') return new Response(null, { status: 404 });
      throw error;
    }
  });
  // 固定装備を指定しない比較プロファイル。キャッシュのないローダーで旧抽選表も照合する。
  const { loadGameData } = await import('../js/gamedata.js?legacy-master-separation');
  const data = await loadGameData();
  assert.deepEqual(fetched.filter(blocked), []);
  for (const file of archivedRolls) assert.ok(fetched.includes(file), file);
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
  assert.ok(!fetched.includes('job_mastery.csv'));
  assert.ok(fetched.includes('job_unlocks.csv'));
  assert.equal(data.jobUnlocks.size,42);
  assert.deepEqual(data.jobMastery, []);
  assert.equal(data.seasonCalendarRetired, true);
  assert.ok(data.facilities.length > 0);
  assert.equal(data.currentEquipmentOnly,true);
  assert.equal(data.kokuinSlots.length,0);
  assert.equal(data.recipeUnlocks,undefined);
});

test('固定装備の公開版は廃止した抽選・強化表に依存せず、必須表の失敗後は再試行できる', async t => {
  const fetched = new Set();
  let count = 0, bytes = 0;
  let missingHpMp = false;
  const retiredPublic = new Set([...archivedRolls, 'job_unlocks.csv']);
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input);
    assert.ok(url.href.startsWith(root.href), url.href);
    const file = decodeURIComponent(url.pathname.slice(root.pathname.length));
    fetched.add(file);
    if (blocked(file) || retiredPublic.has(file) || (missingHpMp && file === 'fixed_equipment_hpmp_v1.json')) {
      return new Response(null, { status: 404 });
    }
    const body = await readFile(url);
    count++;
    bytes += body.length;
    return new Response(body);
  });
  const { loadGameData } = await import('../js/gamedata.js?fixed-public-masters');
  const profile = {fixedEquipmentPublicRelease:true};
  const data = await loadGameData(profile);
  assert.strictEqual(data, await loadGameData(profile));
  t.diagnostic(JSON.stringify({publicMasterRequests:count, uncompressedBytes:bytes}));
  // 固定装備カタログのキャッシュが効く再試行と、上の初回取得の実測を分ける。
  const { loadGameData: retry } = await import('../js/gamedata.js?fixed-hpmp-retry');
  missingHpMp = true;
  await assert.rejects(retry(profile), /fixed_equipment_hpmp_v1\.json.*HTTP 404/);
  missingHpMp = false;
  const recovered = await retry(profile);
  assert.deepEqual(recovered.fixedEquipmentHpMp,data.fixedEquipmentHpMp);
  assert.strictEqual(recovered,await retry(profile));
  assert.deepEqual([...fetched].filter(file => blocked(file) || retiredPublic.has(file)), []);
  assert.equal(data.jobUnlocks.size, 0);
  assert.equal(data.arenaJobProgression, true);
  assert.ok(!fetched.has('alchemy_recipes.csv'));
  assert.equal(data.fixedEquipmentCatalog.size, 1457);
  assert.equal(data.materials.size, 327);
  assert.equal(data.dungeons.size, 123);
  assert.equal(data.affixes.length, 0);
  assert.equal(data.enhanceRates.length, 0);
  assert.equal(data.enchantOverrides.length, 0);
  assert.equal(data.enchantSources.length, 0);
  assert.equal(data.legacyEquipmentAffixes, undefined);
  const { MAGIC_STONE_RECIPES } = await import('../js/magic-stone-recipe-data.js');
  assert.equal(MAGIC_STONE_RECIPES.length, 738);
  for (const {itemId, options} of MAGIC_STONE_RECIPES) {
    const recipe = data.magicStoneRecipesV1.get(itemId);
    assert.equal(recipe.gold, {low:5000,mid:50000,high:300000}[itemId.split('_').at(-1)]);
    assert.deepEqual(recipe.options, options);
  }
});

test('旧神殿の解放表が404でも、公開固定装備の新規ゲーム・17地点の闘技場解放・無料転職が成立する', async t => {
  const fetched = [];
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input);
    const file = decodeURIComponent(url.pathname.slice(root.pathname.length));
    fetched.push(file);
    if (file === 'job_unlocks.csv') return new Response(null, {status:404});
    return new Response(await readFile(url), {status:200});
  });
  const {loadGameData} = await import('../js/gamedata.js?fixed-job-unlocks');
  const {createNewGame,defaultPartySpecs,normalizeGame} = await import('../js/game-state.js');
  const {availableJobs,changeJob,jobWeightPlan} = await import('../js/growth.js');
  const {unlockJob,discoverJobs} = await import('../js/temple.js');
  const {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,INHERITANCE_GATE_VERSION,
    inheritanceCanChallenge,settleJobArenaVictory} = await import('../js/arena-jobs.js');
  const data = await loadGameData({fixedEquipmentPublicRelease:true});
  assert.ok(!fetched.includes('job_unlocks.csv'));
  const game = createNewGame(data,defaultPartySpecs(data));
  assert.equal(game.party.length,6);
  assert.equal(availableJobs(data,game).length,8);
  assert.throws(()=>unlockJob(data,game,JOB_ARENA_TIERS[0].jobs[0]),/闘技場/);
  discoverJobs(data,game,JOB_ARENA_TIERS[0].gateSiteId,()=>0);
  assert.equal(availableJobs(data,game).length,8);
  let gates = 0;
  for(const tier of JOB_ARENA_TIERS) {
    assert.equal(inheritanceCanChallenge(game,tier.id), false);
    for(const gate of tier.gateSites) {
      const probe = structuredClone(game);
      probe.cleared[gate.siteId] = 1;
      assert.equal(inheritanceCanChallenge(probe,tier.id), true);
      gates++;
    }
    game.cleared[tier.gateSites.at(-1).siteId] = 1;
    const run = {challenge:'arena',arenaTier:tier.id,jobArenaVersion:JOB_ARENA_VERSION,
      jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION,
      battlesDone:1,battle:null,snapshot:structuredClone(game)};
    assert.deepEqual(settleJobArenaVictory(data,game,run),tier.jobs);
    assert.deepEqual(settleJobArenaVictory(data,game,run),[]);
    const job = tier.jobs[0];
    const before = {gold:game.gold,materials:structuredClone(game.storage.materials),ap:game.party[0].ap};
    const plan = jobWeightPlan(data,game.party[0],job);
    changeJob(data,game,0,job,{removeUids:plan?.removed?.map(g=>g.uid)??[]});
    assert.equal(game.party[0].job,job);
    assert.deepEqual({gold:game.gold,materials:game.storage.materials,ap:game.party[0].ap},before);
    normalizeGame(data,game);
  }
  assert.equal(gates,17);
  assert.equal(availableJobs(data,game).length,50);
});

test('固定装備と明示旧戦闘fixtureを組み合わせる比較プロファイルには旧解放表を残す', async () => {
  const {loadLiveData} = await import('../verification/difficulty-design/live-data.mjs');
  const comparison = await loadLiveData({fixedEquipmentPublicRelease:true,legacyBattleFixtures:true});
  assert.ok(!comparison.currentBattleOnly);
  assert.equal(comparison.fixedEquipmentPublicRelease,true);
  assert.equal(comparison.jobUnlocks.size,42);
});
