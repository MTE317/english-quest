import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun } from '../js/dungeon.js';
import { rollBattleLoot } from '../js/loot.js';
import { mint } from '../verification/equipment-lineup-release/audit.mjs';
import { gearDef } from '../js/character.js';
import { dropRefreshPool, selectDropRefreshCommon, rollDropRefreshGearSet } from '../js/drop-refresh.js';
import { dropRefreshCollectionRows } from '../js/ui/drop-refresh-catalog.js';
import { alchemySearchTargets, selectAlchemyExpedition } from '../js/alchemy-v2.js';
import { MemoryStorage, seededRng } from './helpers.js';

const data = await loadLiveData({adventureV4:false});
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const weapon = row => row.category === 'weapon';
const blocked = {1:['gun','whip','scythe'], 2:['whip']};

test('共通装備の武器枠40%を★1は13種、★2は15種に均等配分し、他の部位と★3以降は維持', () => {
  for (let star=1; star<=7; star++) {
    const before = dropRefreshPool(data,star,2);
    const current = dropRefreshPool(data,star);
    const weapons = current.filter(weapon);
    const expected = before.filter(weapon).filter(row=>!blocked[star]?.includes(row.kind));
    assert.deepEqual(weapons.map(r=>r.defs), expected.map(r=>r.defs));
    assert.equal(weapons.length, star===1 ? 13 : star===2 ? 15 : 16);
    assert.ok(weapons.every(row=>row.weight === 40/weapons.length));
    assert.deepEqual(current.filter(r=>!weapon(r)), before.filter(r=>!weapon(r)));
    if (star>=3) assert.deepEqual(current,before);
    if (star>2) continue;
    assert.equal(weapons.flatMap(row=>row.defs).length, star===1 ? 43 : 62);
    // 実際の抽選関数に等間隔の乱数を渡し、端数や銘柄数で偏らないことを確認。
    const counts = new Map();
    for (let i=0; i<weapons.length*100; i++) {
      const def = selectDropRefreshCommon(data,star,()=>(i+.5)/(weapons.length*100));
      if (def.slot==='weapon') counts.set(def.kind,(counts.get(def.kind)??0)+1);
    }
    assert.deepEqual(counts,new Map(weapons.map(row=>[row.kind,40])));
  }
  const game = fresh();
  game.catalog = {gear:['gun_t2','whip_t4','sword_t2']};
  assert.deepEqual(dropRefreshCollectionRows(data,game).slice(0,2),[
    {star:1,total:97,collected:1},{star:2,total:134,collected:0},
  ]);
});

test('共通枠に残した全銘柄で、同じ乱数から生成される装備は第2世代と一致する', () => {
  for (let star=1; star<=7; star++) {
    for (const row of dropRefreshPool(data,star)) {
      for (const def of row.defs) {
        assert.deepEqual(mint(data,def.id,star,3,'rare'),mint(data,def.id,star,2,'rare'),def.id);
      }
    }
  }
});

test('出発時の世代を再開後も使用し、旧遠征の現物と固有報酬を維持する', () => {
  const storage = new MemoryStorage(), session = new GameSession({storage});
  session.startNew(fresh());
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:29});
  const run = new GameSession({storage}).run;
  assert.equal(run.dropLineupGeneration,3);
  const game = fresh();
  const roll = snapshot => {
    const rng = seededRng(417);
    return Array.from({length:200},()=>rollBattleLoot(data,game,run.dungeonId,1,
      [{monsterId:'slime'}],rng,{ruleSnapshot:snapshot}).gear).flat();
  };
  const excluded = item => blocked[1].includes(gearDef(data,item).kind);
  const oldItems = roll({...run,dropLineupGeneration:2}).filter(excluded);
  assert.deepEqual(new Set(oldItems.map(item=>gearDef(data,item).kind)),new Set(blocked[1]));
  assert.ok(!roll(run).some(excluded));
  const boss = {monsterId:'map1_old_road_knight',boss:true};
  const rewards = rollDropRefreshGearSet(data,game,boss,1,()=>0,undefined,true,true,{lineupGeneration:3});
  assert.equal(rewards.length,2);
  const oldRewards = rollDropRefreshGearSet(data,fresh(),boss,1,()=>0,undefined,true,true,{lineupGeneration:2});
  assert.deepEqual({...rewards[0],uid:0},{...oldRewards[0],uid:0});
  assert.equal(rewards[0].id,'u_old_road_knight_shield');
  assert.ok(!excluded(rewards[1]));
});

test('精密探索香の選択肢と出発時の検証は、出発地点の★の共通武器種に一致する', () => {
  const game = fresh();
  for (const star of [1,2,3]) {
    const rewardId = 'search_precise_g'+(star<=2?1:2);
    game.items[rewardId] = 1;
    const allowed = dropRefreshPool(data,star).filter(weapon).map(row=>row.kind);
    const choices = alchemySearchTargets(data,true,star).filter(([c])=>c==='weapon');
    assert.deepEqual(new Set(choices.map(([,k])=>k)),new Set(allowed));
    for (const kind of data.weaponTypes.keys()) {
      const select = () => selectAlchemyExpedition(data,game,{rewardId,searchTarget:{category:'weapon',kind}},star);
      if (allowed.includes(kind)) assert.equal(select().search.multiplier,10);
      else assert.throws(select,/精密探索対象/);
      assert.equal(game.items[rewardId],1);
    }
  }
});
