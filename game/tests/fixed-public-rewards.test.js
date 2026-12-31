import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, seededRng } from '../js/dungeon.js';
import { makeEnemy } from '../js/battle.js';
import { rollBattleLoot } from '../js/loot.js';
import { MemoryStorage } from './helpers.js';

const data = await loadPublicGameData();
const oldFields = {
  dropLineupGeneration: 1, namedDropGeneration: 1, mndAffixGeneration: 1,
  onHitAffixGeneration: 1, ordinaryRarityWeights: [...data.balance.loot_refresh.rarityFirst.ordinaryWeights],
};

function depart(storage = new MemoryStorage()) {
  const session = new GameSession({storage});
  assert.ok(session.startNew(createNewGame(data, defaultPartySpecs(data))));
  startRun(data, session, {dungeonId:'map1_grassland', worldStoneId:data.worldRoutes.startStone, seed:117});
  return session;
}

function settle(session, enemies, oldSave = false) {
  const game = structuredClone(session.game), run = structuredClone(session.run);
  // 旧抽選条件に依存すれば、結果がたまたま同じでも失敗させる。
  if (!oldSave) for (const key of Object.keys(oldFields)) {
    Object.defineProperty(run, key, {get() { throw Error('旧装備条件への参照 ' + key); }});
  }
  const next = game.nextUid;
  const loot = rollBattleLoot(data, game, run.dungeonId, 1, enemies, seededRng(run), {
    ruleSnapshot:run, equipmentRng:seededRng(run,'fixedEquipmentRng'), magicRng:seededRng(run,'magicStoneRewardRng'),
  });
  assert.equal(game.nextUid, next + loot.gear.length);
  return {loot, rng:run.rng, equipment:run.fixedEquipmentRng, magic:run.magicStoneRewardRng, next:game.nextUid};
}

test('固定装備の新規遠征は旧抽選値を保存しない。既存遠征に値が残っても報酬・乱数・UIDは一致する', () => {
  const storage = new MemoryStorage();
  const session = depart(storage);
  for (const key of Object.keys(oldFields)) assert.ok(!Object.hasOwn(session.run,key),key);
  assert.equal(session.run.affixDesignVersion,4);
  assert.equal(session.run.dropRarityGeneration,1);
  assert.equal(session.run.adventureStonesV3,true);
  const defeated = {...makeEnemy(data,'slime',{lv:1}), hp:0};
  const expected = settle(session, [defeated]);
  Object.assign(session.run, oldFields);
  assert.ok(session.save());
  const loaded = new GameSession({storage});
  assert.equal(loaded.loadStatus,'ok');
  normalizeSessionGame(data,loaded);
  assert.deepEqual(settle(loaded,[defeated],true), expected);
});

test('撃破と石化で装備・素材の精算は同一。逃走・未撃破は装備対象外で希少種の追加装備は撃破時のみ', () => {
  const session = depart();
  const enemy = {...makeEnemy(data,'slime',{lv:1}), hp:0};
  const missed = settle(session,[enemy]); // departure seed 117: first attempt misses
  assert.deepEqual(missed.loot.gear,[]);
  assert.equal(missed.next,session.game.nextUid);
  session.run.fixedEquipmentRng=1982; // first roll .0042 succeeds at 20%; only equipment RNG changes
  const win = settle(session,[enemy]);
  assert.equal(missed.loot.gold,win.loot.gold);
  assert.deepEqual(missed.loot.materials,win.loot.materials);
  assert.equal(missed.rng,win.rng);
  assert.equal(missed.magic,win.magic);
  assert.ok(win.loot.gear.length > 0);
  assert.deepEqual(settle(session,[{...enemy,hp:1,statuses:{petrify:1}}]),win);
  for (const patch of [{fled:true},{hp:1},{fled:true,hp:1,statuses:{petrify:1}}]) {
    const result = settle(session,[{...enemy,...patch}]);
    assert.deepEqual(result.loot.gear,[]);
    assert.equal(result.equipment,session.run.fixedEquipmentRng);
  }
  const rare = {...enemy,rare:{reward:'equipment'}};
  assert.equal(settle(session,[enemy,rare]).loot.gear.length,win.loot.gear.length+3);
  assert.deepEqual(settle(session,[enemy,{...rare,fled:true}]).loot.gear,win.loot.gear);
});


test('live revisions 6–9: identical enemies each award equipment/catalysts, legacy revision 5 caps both',()=>{
  const session=depart();
  const enemy={...makeEnemy(data,'slime',{lv:1}),hp:0};
  const enemies=[enemy,{...enemy},{...enemy,fled:true},{...enemy,hp:1},
    {...enemy,hp:1,statuses:{petrify:1}}];
  const sample=(revision,equipmentRoll=0)=>{
    const game=structuredClone(session.game),run=structuredClone(session.run);
    run.fixedEquipmentDropSite.revision=revision;
    return rollBattleLoot(data,game,run.dungeonId,1,enemies,()=>0,{
      ruleSnapshot:run,equipmentRng:()=>equipmentRoll,magicRng:()=>0
    });
  };
  for(const [revision,count] of [[5,1],[6,3],[7,3],[8,3],[9,3]]){
    const loot=sample(revision);
    assert.equal(loot.gear.length,count);
    assert.equal(loot.materials.find(x=>x.id==='ms_catalyst_blade')?.count,count);
  }
  const rev6=sample(6,.25), previous=sample(7,.25), current=sample(9,.25);
  assert.equal(rev6.gear.length,3);
  assert.equal(previous.gear.length,0);
  assert.equal(current.gear.length,3);
  assert.equal(sample(8,.5).gear.length,0);
  assert.equal(sample(9,.5).gear.length,0);
  assert.deepEqual(current.materials,previous.materials);
  assert.equal(current.gold,previous.gold);
});
