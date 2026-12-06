import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { realGameData, MemoryStorage } from './helpers.js';
import { makeEnemy, stealableIds, stolenItem } from '../js/battle.js';
import { materialsForEnemy, rollBattleLoot } from '../js/loot.js';
import { fixedBattleRewards, installMonsterRewardProfiles, monsterLootSummary, publicMonsterReward } from '../js/monster-rewards.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot } from '../js/dungeon.js';
import { worldNode } from '../js/world-journey.js';

const dataWithoutProfiles = () => {
  const d = realGameData({world:'map2'});
  delete d.rewardProfiles;
  return d;
};
const seq = (...calls) => () => { assert.ok(calls.length, '抽選回数が多すぎる'); return calls.shift(); };
const meadow = 'map1_grassland';
const rare = (type,id,min,max,chance) => ({type,id,min,max,chance});
const stone = 'enhancement_stone_1';
const powder = 'enchant_powder';

test('敵に追加素材3〜5個、通常枠と合算して4〜6個。外れ・上限・エリート補正も一度だけ', () => {
  const d = dataWithoutProfiles(), m = d.monsters.get('slime');
  installMonsterRewardProfiles(d,{slime:{role:'normal',rare:rare('common',null,3,5,.1)}});
  const enemy = makeEnemy(d,'slime',{dungeonId:meadow,lv:1});
  for (const [pick,count] of [[0,4],[.4,5],[.9,6]]) {
    assert.deepEqual(materialsForEnemy(d,meadow,enemy,seq(0,.09,pick)),[{id:m.materialCommon,count}]);
  }
  assert.deepEqual(materialsForEnemy(d,meadow,enemy,seq(.999,0,0)),[{id:m.materialCommon,count:3}]);
  assert.deepEqual(materialsForEnemy(d,meadow,enemy,seq(.999,.1)),[]);
  const mult = d.monsterElites.rareMaterialMultiplier, elite = {...enemy,eliteId:'elite'};
  assert.ok(mult > 1);
  assert.equal(materialsForEnemy(d,meadow,elite,seq(.999,.1 * mult - .001,0))[0].count,3);
  assert.deepEqual(materialsForEnemy(d,meadow,elite,seq(.999,.1 * mult)),[]);
  assert.deepEqual(stealableIds(d, enemy),[m.materialCommon]);
  assert.deepEqual(monsterLootSummary(d,m).materials.map(x=>x.max),[1,5]);
});

test('粉・石は勝利専用。なしは追加の乱数を消費せず、旧スナップショットは従来のレア枠', () => {
  const d = dataWithoutProfiles(), m = d.monsters.get('slime'), before = makeEnemy(d,'slime',{dungeonId:meadow,lv:1});
  for (const [type,id,min,max,chance] of [['powder',powder,1,2,.08],['stone',stone,1,1,.03],['none',null,0,0,0]]) {
    installMonsterRewardProfiles(d,{slime:{role:'normal',rare:rare(type,id,min,max,chance)}});
    const after = makeEnemy(d,'slime',{dungeonId:meadow,lv:1});
    const rng = type==='none' ? seq(.999) : max===min ? seq(.999,chance-.001) : seq(.999,chance-.001,.99);
    assert.deepEqual(materialsForEnemy(d,meadow,after,rng),type==='none' ? [] : [{id,count:max}]);
    assert.deepEqual(stealableIds(d,after),[m.materialCommon]);
    assert.equal(stolenItem(d,{rng:0},after),m.materialCommon);
    assert.deepEqual(monsterLootSummary(d,m).materials.map(x=>x.id),type==='none' ? [m.materialCommon] : [m.materialCommon,id]);
    assert.deepEqual(materialsForEnemy(d,meadow,before,seq(.999,0)),[{id:m.materialRare,count:1}]);
  }
});

test('専用のレア素材は盗品候補。選択されない旧レア素材は図鑑・戦利品・盗品から外れる', () => {
  const d = dataWithoutProfiles(), m = d.monsters.get('slime');
  installMonsterRewardProfiles(d,{slime:{role:'normal',rare:rare('material','wolf_pup_rare',1,1,.24)}});
  const e = makeEnemy(d,'slime',{dungeonId:meadow,lv:1});
  assert.deepEqual(stealableIds(d,e),[m.materialCommon,'wolf_pup_rare']);
  assert.deepEqual(monsterLootSummary(d,m).steal,stealableIds(d,e));
  assert.deepEqual(materialsForEnemy(d,meadow,e,seq(.999,0)),[{id:'wolf_pup_rare',count:1}]);
  assert.throws(()=>installMonsterRewardProfiles(d,{slime:{role:'normal',rare:rare('stone',powder,1,1,.03)}}),/slime/);
});

test('ボスは確定素材、旧IDユニークの継承、専用枠15%と汎用装備を別に抽選する', () => {
  const d = dataWithoutProfiles(), old = [...d.equipment.values()].find(x=>x.unique && x.source==='stone_giant');
  assert.ok(old);
  const monsterId = 'map2_pass_grondel', node = 'map2_stoneguard_pass', m = d.monsters.get(monsterId);
  const source = {role:'boss',guaranteed:{id:m.materialRare,count:2},unique:{id:old.id,chance:.15},legacyUniqueSource:old.source};
  installMonsterRewardProfiles(d,{[monsterId]:source});
  const boss = makeEnemy(d,monsterId,{dungeonId:node,boss:true});
  const loot = rollBattleLoot(d,{party:[],nextUid:1},node,4,[boss],()=>0);
  assert.equal(loot.materials.find(row=>row.id === m.materialRare).count,2);
  assert.equal(loot.gear.filter(row=>row.id === old.id).length,1);
  assert.ok(loot.gear.some(row=>row.id !== old.id));
  assert.deepEqual(monsterLootSummary(d,m).unique,[old.id]);
  const missesSpecial = rollBattleLoot(d,{party:[],nextUid:1},node,4,[boss],()=>.15);
  assert.ok(missesSpecial.gear.every(row=>row.id !== old.id));
  const oldLoot = rollBattleLoot(d,{party:[],nextUid:1},node,4,[{...boss,rewardProfile:undefined}],()=>0);
  assert.equal(oldLoot.materials.find(row=>row.id === m.materialRare).count,1);
});

test('保証素材が既存の通常ボス素材の場合も重複しない。旧レア1枠は維持する', () => {
  const d = dataWithoutProfiles(), id = 'map2_pass_grondel', node = 'map2_stoneguard_pass', m = d.monsters.get(id);
  const old = [...d.equipment.values()].find(x=>x.unique && x.source==='stone_giant');
  installMonsterRewardProfiles(d,{[id]:{role:'boss',guaranteed:{id:m.materialCommon,count:2},unique:{id:old.id,chance:.15}}});
  const boss = makeEnemy(d,id,{dungeonId:node,boss:true});
  assert.deepEqual(materialsForEnemy(d,node,boss,seq(0)),[{id:m.materialCommon,count:2},{id:m.materialRare,count:1}]);
  assert.deepEqual(monsterLootSummary(d,m).materials,[{id:m.materialCommon,min:2,max:2},{id:m.materialRare,min:1,max:1}]);
  assert.equal(makeEnemy(d,id,{boss:true}).rewardProfile,undefined);
  assert.equal(makeEnemy(d,id,{dungeonId:'ruined_fort',boss:true}).rewardProfile,undefined);
});

test('賞金首・同行敵を別々に計算し、勝利時の報酬は逃走後の再戦・再読込でも一回だけ', () => {
  const d = dataWithoutProfiles();
  const node = worldNode(d,'01'), id = node.bounties[0].id, referenceId = 'cave_rat';
  const m = d.monsters.get(id), ref = d.monsters.get(referenceId);
  const prize = { role:'bounty',referenceId,experienceMultiplier:3,apMultiplier:3,gold:1000,fame:50,
    common:{id:ref.materialCommon,min:5,max:10},
    extras:[{id:powder,min:2,max:2,chance:.3},{id:stone,min:1,max:1,chance:.2}] };
  installMonsterRewardProfiles(d,{[id]:prize});
  assert.throws(()=>installMonsterRewardProfiles(d,{[id]:{...prize,referenceId:'slime'}}),/賞金首|報酬定義/);
  const data = d, storage = new MemoryStorage();
  let s = new GameSession({storage});
  s.startNew(createNewGame(data,defaultPartySpecs(data)));
  startRun(data,s,{dungeonId:node.id,stoneId:'00',quizState:null,seed:48312});
  // 安定した試験は実際の候補から固定した日程を使う。
  const b = node.bounties[0], floor = b.floors[0];
  s.run.floor = floor;
  s.run.battleIndex = 0;
  s.run.bounty = {...b,monsterId:b.id,battle:0,floor,optional:true,state:'planned'};
  startNextBattle(data,s);
  const offer = s.run.bountyEncounter;
  assert.equal(offer.enemies[0].monsterId,id);
  assert.deepEqual(stealableIds(data,offer.enemies[0]),[]);
  assert.equal(publicMonsterReward(data,m).exp,ref.baseExp*3);
  const counts = materialsForEnemy(data,node.id,offer.enemies[0],seq(.999,0,0));
  assert.deepEqual(counts,[{id:prize.common.id,count:10},{id:powder,count:2},{id:stone,count:1}]);
  const escort = makeEnemy(data,referenceId,{dungeonId:node.id});
  assert.deepEqual(fixedBattleRewards(data,[offer.enemies[0],escort],node.id),[
    {exp:ref.baseExp*3,ap:ref.baseAp*3},{exp:ref.baseExp,ap:ref.baseAp},
  ]);
  chooseWorldBounty(data,s,'challenge',offer.instanceId);
  s.run.battle.result='fled';
  afterBattle(data,s);
  assert.equal(s.run.earned.gold,0);
  assert.deepEqual(s.run.backpack.materials,{});
  s = new GameSession({storage});
  data.rewardProfiles[id].gold=5000;
  data.rewardProfiles[id].common.min=50;
  data.rewardProfiles[id].common.max=50;
  chooseWorldBounty(data,s,'challenge',offer.instanceId);
  assert.equal(s.run.battle.enemies[0].rewardProfile.gold,1000);
  s.run.battle.enemies.forEach(e=>{e.hp=0;});
  s.run.battle.result='win';
  const result = afterBattle(data,s);
  flushPendingLoot(data,s);
  assert.ok(result.loot.gold>=1000 && result.loot.gold<5000);
  assert.ok(s.run.backpack.materials[prize.common.id]>=5 && s.run.backpack.materials[prize.common.id]<50);
  assert.equal(s.run.backpack.materials[b.material] ?? 0,0);
  assert.equal(s.game.rankPoints,50);
  s = new GameSession({storage});
  assert.throws(()=>afterBattle(data,s),/戦闘はまだ終わっていません/);
});

test('賞金首を倒し切る前の全滅で素材・賞金・名声・討伐記録を付与しない', () => {
  const d = dataWithoutProfiles(), node = worldNode(d,'01'), b = node.bounties[0], ref = d.monsters.get('cave_rat');
  const profile = {role:'bounty',referenceId:ref.id,experienceMultiplier:3,apMultiplier:3,gold:1000,fame:50,
    common:{id:ref.materialCommon,min:5,max:10},extras:[]};
  installMonsterRewardProfiles(d,{[b.id]:profile});
  const storage = new MemoryStorage(), s = new GameSession({storage});
  s.startNew(createNewGame(d,defaultPartySpecs(d)));
  const preGold = s.game.gold;
  startRun(d,s,{dungeonId:node.id,stoneId:'00',quizState:null,seed:48312});
  s.run.floor = b.floors[0];
  s.run.battleIndex = 0;
  s.run.bounty = {...b,monsterId:b.id,battle:0,floor:s.run.floor,optional:true,state:'planned'};
  startNextBattle(d,s);
  chooseWorldBounty(d,s,'challenge',s.run.bountyEncounter.instanceId);
  s.run.battle.enemies[0].hp=0;
  s.game.party.forEach(m=>{m.hp=0;});
  s.run.battle.result='lose';
  assert.ok(afterBattle(d,s).wiped);
  const loaded = new GameSession({storage});
  assert.equal(loaded.run,null);
  assert.equal(loaded.game.gold,preGold);
  assert.equal(loaded.game.rankPoints,0);
  assert.equal(loaded.game.storage.materials[profile.common.id]??0,0);
  assert.equal(loaded.game.catalog.defeats[b.id]??0,0);
});

test('序盤2種の強化石Iは15%で1個。旧遭遇・他素材・装備抽選に波及しない', () => {
  const d = loadData({ worldLayout: 'map5' });
  const pairs = [['map1_carabus', 'map1_grassland'], ['map1_aper', 'map1_old_road']];
  for (const [monsterId, dungeonId] of pairs) {
    const enemy = makeEnemy(d, monsterId, { dungeonId });
    assert.deepEqual(enemy.rewardProfile.rare, rare('stone',stone,1,1,.15));
    const old = structuredClone(enemy);
    old.rewardProfile.rare.chance = .03;
    assert.deepEqual(materialsForEnemy(d,dungeonId,old,()=>.10).filter(x=>x.id===stone),[]);
    assert.deepEqual(materialsForEnemy(d,dungeonId,enemy,()=>.149).filter(x=>x.id===stone),[{id:stone,count:1}]);
    assert.deepEqual(materialsForEnemy(d,dungeonId,enemy,()=>.15).filter(x=>x.id===stone),[]);
    const game = () => ({party:[],nextUid:1,affixRulesGeneration:d.equipmentRules.activeAffixGeneration});
    const before = rollBattleLoot(d,game(),dungeonId,1,[old],()=>.10);
    const after = rollBattleLoot(d,game(),dungeonId,1,[enemy],()=>.10);
    assert.deepEqual({...after,materials:after.materials.filter(m=>m.id!==stone)},before);
    assert.deepEqual(fixedBattleRewards(d,[enemy],dungeonId),fixedBattleRewards(d,[old],dungeonId));
    assert.ok(!stealableIds(d,enemy).includes(stone));
  }
});
