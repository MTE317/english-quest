import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { afterBattle, chooseWorldBounty, flushPendingLoot, startNextBattle, startRun, travelWorldExit } from '../js/dungeon.js';
import { floorRow, makeEncounter, makeWorldBountyOffer } from '../js/encounter.js';
import { nextTurn, resolvePending, setPending } from '../js/battle.js';
import { equipmentPerformance, gearDef, maxHp } from '../js/character.js';
import { NAMED_BALANCE } from '../js/named-drop-balance.js';
import { dropRefreshRole } from '../js/drop-refresh.js';
import { definitionWeight } from '../js/equipment-weight.js';
import { rollBattleLoot } from '../js/loot.js';
import { RARITY_CRYSTAL_IDS, isRarityCrystal } from '../js/rarity-items.js';
import { worldDataForRun } from '../js/world-journey.js';

const data = (await loadLiveData({adventureV4:false,legacyBattleFixtures:true})).previousEnemyRedesignWorld;
const meadow = 'map1_grassland', road = 'map1_old_road', well = 'map1_well';
const knight = 'map1_old_road_knight', shield = 'u_old_road_knight_shield';
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const node = id => data.worldRoutes.nodes.find(n => n.id === id);

function expedition(world = data) {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(fresh());
  startRun(world, session, { dungeonId: meadow, stoneId: '00', seed: 127 });
  return { session, storage };
}

function win(session) {
  while (session.run.state === 'ready') {
    startNextBattle(data, session);
    if (session.run.state === 'bounty_choice') {
      chooseWorldBounty(data, session, 'skip', session.run.bountyEncounter.instanceId);
    }
    session.run.battle.result = 'win';
    afterBattle(data, session);
    flushPendingLoot(data, session);
  }
  assert.equal(session.run.state, 'cleared');
}

test('新遠征の★1全7地点で、通常・季節、強敵、固定戦、賞金首のLv帯が揃う', () => {
  const sites = data.worldRoutes.nodes.filter(n => n.rank === 1);
  assert.equal(sites.length, 7);
  const bosses = [];
  for (const site of sites) {
    for (const section of site.sections) for (const pattern of section.formation.patterns) {
      const strong = section.formation.strong;
      const ids = [...pattern.enemies, ...Object.values(pattern.seasonal_variants).map(variant => variant.to)];
      assert.ok(ids.filter(id => strong.includes(id)).length <= 1);
      for (const id of ids) {
        const lv = data.monsters.get(id).fixedStats.level;
        assert.ok(strong.includes(id) ? lv >= 8 && lv <= 10 : lv >= 1 && lv <= 7, site.id + ' ' + id);
      }
    }
    for (const fixed of Object.values(site.fixedBattles)) {
      const lv = data.monsters.get(fixed.boss).fixedStats.level;
      assert.ok(fixed.label === '中ボス' ? lv >= 7 && lv <= 9 : lv === 10);
      bosses.push(fixed.boss);
    }
    for (const bounty of site.bounties) {
      const lv = data.monsters.get(bounty.id).fixedStats.level;
      assert.ok(lv >= 8 && lv <= 10);
    }
  }
  assert.deepEqual(bosses, ['map1_well_keeper', knight]);
  const gram = makeEncounter(data, well, 3, () => 0, { boss: true });
  assert.deepEqual(gram.map(e => e.monsterId), ['map1_well_keeper', 'slime', 'cave_bat']);
  assert.deepEqual(gram[0].baseStats, { level: 7, hp: 1450, mp: 22, str: 80, mag: 120, def: 21, res: 19, spd: 25 });
  assert.equal(dropRefreshRole(data, gram[0]), 'midboss');
});

test('旧道の通常戦の配分、強敵10%の枠、羽音の野原と花咲く丘の出現階を維持する', () => {
  const roadIds = (floor, rolls) => makeEncounter(data, road, floor, () => rolls.shift(), { season: 'spring' }).map(e => e.monsterId);
  assert.deepEqual(roadIds(1, [0, .49]), ['goblin', 'wolf_pup']);
  assert.deepEqual(roadIds(1, [0, .50]), ['m01_002', 'wolf_pup']);
  assert.deepEqual(roadIds(2, [.74, .65]), ['eq3_shadow_scout', 'wolf_pup']);
  assert.deepEqual(roadIds(2, [.74, .68]), ['eq3_shadow_scout', 'm01_002']);
  assert.deepEqual(roadIds(2, [.75, 0]), ['eq3_shadow_scout', 'goblin', 'wolf_pup']);
  for (const [site, floor, lv, excluded] of [
    ['map1_highway', 3, 8], ['map1_field', 4, 9, 'wolf_pup'], ['map1_hill', 3, 10, 'm01_006'],
  ]) {
    const strong = makeEncounter(data, site, floor, () => .099, { season: 'spring' });
    assert.equal(strong.length, 1);
    assert.equal(strong[0].lv, lv);
    assert.equal(dropRefreshRole(data, strong[0]), 'strong');
    assert.ok(makeEncounter(data, site, floor, () => .101, { season: 'spring' }).every(e => e.lv < 8));
    assert.ok(!node(site).sections.slice(0, 2).some(s => s.pool.includes(excluded)));
    for (const b of node(site).bounties) {
      const offer = makeWorldBountyOffer(data, site, floorRow(data, site, 2), b, 'spring', () => .99);
      assert.ok(!offer.escortMonsterIds.includes(excluded));
    }
  }
});

test('井戸から旧道を3戦で抜けてストーン2を解放し、花咲く丘と古い街道の出口も使える', () => {
  const { session } = expedition();
  for (const [site, direction] of [[meadow, 'left'], [well, 'forward'], [road, 'forward']]) {
    assert.equal(session.run.dungeonId, site);
    assert.equal(session.run.route.length, 3);
    win(session);
    travelWorldExit(data, session, direction, session.run.worldVisit);
  }
  assert.ok(session.game.worldJourney.stones.includes('map_stone_2'));
  for (const site of ['map1_hill', 'map1_highway']) {
    const { session } = expedition();
    win(session);
    travelWorldExit(data, session, site === 'map1_hill' ? 'left' : 'forward', session.run.worldVisit);
    if (site === 'map1_hill') {
      win(session);
      travelWorldExit(data, session, 'right', session.run.worldVisit);
      win(session);
      travelWorldExit(data, session, 'right', session.run.worldVisit);
    }
    assert.equal(session.run.dungeonId, site);
    win(session);
    travelWorldExit(data, session, 'forward', session.run.worldVisit);
    assert.ok(session.game.worldJourney.stones.includes('map_stone_2'));
  }
});

test('バージョン2の遠征を再開して井戸から進んでも旧編成を使用する', () => {
  const { storage } = expedition(data.previousEnemyRedesignWorld);
  const resumed = new GameSession({ storage });
  const old = worldDataForRun(data, resumed.run);
  assert.equal(old.worldRoutes.encounterRevision, 'world-enemy-v2');
  win(resumed);
  travelWorldExit(data, resumed, 'left', resumed.run.worldVisit);
  win(resumed);
  travelWorldExit(data, resumed, 'forward', resumed.run.worldVisit);
  assert.equal(resumed.run.route[2].lastBattleIsBoss, false);
  assert.equal(old.monsters.get('map1_well_keeper').fixedStats.level, 4);
  assert.equal(old.monsters.has(knight), false);
});

test('朽門の騎士は同じ対象へ門砕きを1回。再開後も予告を保持し、防御で被害を抑えられる', () => {
  const { session, storage } = expedition();
  session.updateRun(run => {
    Object.assign(run, { dungeonId: road, floor: 3, route: data.dungeonFloors.filter(row => row.dungeonId === road) });
    delete run.bounty;
  });
  startNextBattle(data, session);
  const battle = session.run.battle;
  const [enemy] = battle.enemies;
  assert.equal(enemy.monsterId, knight);
  assert.deepEqual(enemy.weak, ['blunt', 'thunder']);
  assert.deepEqual(enemy.resist, ['slash', 'ice']);
  const target = 0;
  enemy.sureHit = true;
  const chargeThreshold = Math.floor(enemy.maxHp * .65);
  enemy.hp = chargeThreshold;
  const enemyTurn = (game, battle, round) => {
    battle.round = round;
    battle.turn = null;
    battle.queue = [{ side: 'enemy', i: 0 }, { side: 'ally', i: 0 }];
    const seen = [];
    nextTurn(data, game, battle, { onEnemyAction: (_, name) => seen.push(name) });
    return seen;
  };
  assert.notEqual(enemyTurn(session.game, battle, 1)[0], '力をためている');
  enemy.hp = chargeThreshold + 1;
  assert.notEqual(enemyTurn(session.game, battle, 2)[0], '力をためている');
  enemy.hp = chargeThreshold;
  session.game.party.forEach((member, i) => { member.hp = Math.floor(maxHp(data, member) * (i === target ? .8 : 1)); });
  const beforeMp = enemy.mp;
  assert.deepEqual(enemyTurn(session.game, battle, 2), ['力をためている']);
  assert.deepEqual(enemy.redesignCharge.targets, [target]);
  assert.ok(battle.log.includes(`${enemy.name}は力をためている`));
  assert.equal(enemy.mp, beforeMp - 4);
  session.save();
  const unguarded = new GameSession({ storage });
  const guarded = new GameSession({ storage });
  assert.deepEqual(guarded.run.battle.enemies[0].redesignCharge, enemy.redesignCharge);
  const damage = (branch, guard) => {
    const b = branch.run.battle;
    const hp = branch.game.party[target].hp;
    branch.game.party[3].hp = 1;
    b.round = 3;
    if (guard) {
      b.turn = { side: 'ally', i: target };
      setPending(b, { type: 'redesignGuard' }, {});
      resolvePending(data, branch.game, b, true);
    }
    b.turn = null;
    b.queue = [];
    const names = [];
    nextTurn(data, branch.game, b, { onEnemyAction: (_, name) => names.push(name) });
    assert.ok(names.includes('門砕き'));
    assert.equal(branch.game.party[3].hp, 1);
    assert.equal(b.enemies[0].mp, beforeMp - 4);
    assert.equal(b.enemies[0].skillUses[knight + '_crush'], 1);
    const taken = hp - branch.game.party[target].hp;
    assert.ok(!enemyTurn(branch.game, b, 7).includes('力をためている'));
    return taken;
  };
  assert.ok(damage(guarded, true) < damage(unguarded, false));
});

test('新ボスの素材と共通装備は★1。固有盾は65%で別枠抽選され、性能・重量を保持する', () => {
  const { session } = expedition();
  const foes = makeEncounter(data, road, 3, () => .5, { boss: true });
  const loot = (roll, namedDropGeneration=session.run.namedDropGeneration) => {
    const numbers = [0, roll];
    return rollBattleLoot(data, session.game, road, 3, foes, () => numbers.shift() ?? roll, { ruleSnapshot: {...session.run,namedDropGeneration} });
  };
  const success = loot(0);
  assert.deepEqual(success.materials.filter(item => !isRarityCrystal(item.id)), [
    { id: 'mana_star_1', count: 5 }, { id: 'essence_v2_machine_1', count: 3 }, { id: 'enchant_powder', count: 5 },
  ]);
  assert.deepEqual(success.materials.filter(item => isRarityCrystal(item.id)),
    RARITY_CRYSTAL_IDS.map(id => ({ id, count: 1 })));
  const [gear, common] = success.gear;
  assert.equal(gear.id, shield);
  assert.equal(gear.rarity, 'rare');
  assert.equal(gearDef(data, common).star, 1);
  assert.equal(gearDef(data, common).unique, false);
  const missed = loot(.65);
  assert.equal(missed.gear.length, 1);
  assert.equal(missed.materials.some(item => isRarityCrystal(item.id)), false);
  const def = gearDef(data, gear);
  assert.equal(definitionWeight(data, def), 3);
  assert.deepEqual(equipmentPerformance(data, null, { ...gear, rarity: 'common', dropRarityFill: 0 }), {
    base: { def: 6, res: 2, hp: 2 }, fixed: NAMED_BALANCE.get(shield).fixed, canEnhance: true,
  });
  const [previous]=loot(0,2).gear;
  assert.equal(previous.id,shield);
  assert.equal(previous.namedBalanceGeneration,undefined);
  assert.deepEqual(equipmentPerformance(data,null,{...previous,rarity:'common',dropRarityFill:0}),{
    base:{def:6,res:2,hp:2},fixed:{PHYS_CUT:3},canEnhance:true,
  });
});
