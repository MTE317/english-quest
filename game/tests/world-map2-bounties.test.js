import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage, readJson } from './helpers.js';
import { loadData, rngFor } from '../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { afterBattle, chooseWorldBounty, flushPendingLoot, startNextBattle, startRun } from '../js/dungeon.js';
import { floorRow, makeWorldBountyOffer, planWorldBounty } from '../js/encounter.js';
import { fixedBattleRewards, monsterLootSummary, snapshotRewardProfile } from '../js/monster-rewards.js';
import { worldNode } from '../js/world-journey.js';

const data = loadData({worldLayout:'map2'});
const conversions = readJson('essences.json').conversions;
const placements = [
  { keys: ['05'], id: 'map2_bounty_morvan', lv: 10, star: 2, species: 'undead', reference: 'rogue_mage',
    material: 'skeleton_mat', essence: 'essence_soul_1', gold: 3000, fame: 150, stone: 1 },
  { keys: ['09', '17'], id: 'map2_bounty_gald', lv: 11, star: 2, species: 'golem', reference: 'rock_troll',
    material: 'stone_statue_mat', essence: 'essence_machine_1', gold: 3000, fame: 150, stone: 1 },
  { keys: ['11'], id: 'map2_bounty_aerok', lv: 15, star: 3, species: 'bird', reference: 'm03_006',
    material: 'owl_sage_mat', essence: 'essence_wing_bug_1', gold: 8000, fame: 250, stone: 2 },
  { keys: ['18'], id: 'map2_bounty_naglas', lv: 23, star: 4, species: 'aquatic', reference: 'iron_worm',
    material: 'map2_reservoir_varnaga_mat', essence: 'essence_life_2', gold: 12000, fame: 350, stone: 2 },
];

test('MAP1既存3種と重複せず、MAP2の4種・5地点を賞金首用の固定Lv・種族・現行素材に接続する', () => {
  const map2Ids = new Set(data.worldRoutes.nodes.filter(n=>n.region===2).flatMap(n=>n.bounties.map(b=>b.id)));
  const map1Ids = new Set(data.worldRoutes.nodes.filter(n=>n.id.startsWith('map1_')).flatMap(n=>n.bounties.map(b=>b.id)));
  assert.equal(map1Ids.size,3);
  assert.deepEqual([...map2Ids].sort(), placements.map(p=>p.id).sort());
  for (const p of placements) {
    const monster = data.monsters.get(p.id);
    assert.equal(monster.role,'bounty');
    assert.equal(monster.isBoss,false);
    assert.equal(monster.season,'all');
    assert.equal(monster.fixedStats.level,p.lv);
    assert.equal(monster.skillProfile.level,p.lv);
    assert.equal(monster.rank,p.star);
    assert.deepEqual(monster.types,[p.species]);
    assert.equal(monster.weak.length,2);
    const drops = snapshotRewardProfile(data,p.id);
    const benchmark = data.monsters.get(p.reference);
    assert.equal(benchmark.role,'normal');
    assert.equal(benchmark.fixedStats.level,p.lv);
    assert.deepEqual([drops.referenceId,drops.exp,drops.ap,drops.gold,drops.fame],
      [p.reference,benchmark.baseExp*3,benchmark.baseAp*3,p.gold,p.fame]);
    assert.deepEqual(drops.common,{id:p.material,min:5,max:10});
    assert.deepEqual(drops.extras,[{id:'enchant_powder',min:2,max:2,chance:.30},
      {id:`enhancement_stone_${p.stone}`,min:1,max:1,chance:.20}]);
    assert.deepEqual(monsterLootSummary(data,monster).steal,[]);
    const mat = data.materials.get(p.material);
    assert.equal(mat.kind,'common');
    assert.equal(conversions[p.material],p.essence);
    assert.ok(data.monsters.get(mat.sourceMonster).types.includes(p.species));
    assert.deepEqual(data.worldRoutes.nodes.filter(n=>n.bounties.some(b=>b.id===p.id)).map(n=>n.key),p.keys);
    for (const key of p.keys) {
      const n=worldNode(data,key);
      assert.deepEqual(n.habitat.find(h=>h.id===p.id),{id:p.id,season:'all'});
      assert.ok(!n.pool.includes(p.id));
      const option=n.bounties.find(b=>b.id===p.id);
      assert.equal(option.rewardStar,p.star);
      assert.equal(option.rewardGold,p.gold);
      assert.equal(option.material,p.material);
      assert.ok(option.floors.every(f=>f<=n.battles&&!n.fixedBattles[f]));
    }
  }
});

test('配置された全階・四季・御供パターンで、通常戦を変えずに地元候補だけを出す', () => {
  const game=createNewGame(data,defaultPartySpecs(data));
  let cases=0;
  for (const p of placements) for (const key of p.keys) {
    const n=worldNode(data,key);
    const option=planWorldBounty(data,game,n,()=>0);
    assert.ok(option.optional);
    assert.equal(option.id,p.id);
    assert.equal(planWorldBounty(data,game,n,()=>0,{presented:[p.id]}),null);
    for(const floor of option.floors) {
      const row=floorRow(data,n.id,floor);
      assert.equal(row.lastBattleIsBoss,false);
      for (const {id:season} of data.seasons) {
        let start=0;
        for (const [count,weight] of Object.entries(option.escortCounts)) {
          for(const random of [.05,.95]){
            let first=true;
            const offer=makeWorldBountyOffer(data,n.id,row,option,season,()=>{
              if(!first)return random;
              first=false;
              return (start+weight/2)/100;
            });
            assert.equal(offer.escortCount,Number(count));
            assert.ok(offer.enemies[0].bounty);
            assert.equal(offer.enemies[0].boss,false);
            assert.ok(offer.enemies.slice(1).every(e=>!e.eliteId&&!e.bounty&&!e.boss));
            const list=offer.escortMonsterIds;
            assert.ok(list.every(id=>row.worldEncounter.pool.includes(id)&&!row.worldEncounter.formation?.strong.includes(id)));
            assert.ok(list.every(id=>['all',season].includes(data.monsters.get(id).season)));
            cases++;
          }
          start+=weight;
        }
        assert.equal(start,100);
      }
    }
  }
  assert.equal(cases,128);
});

function completeCurrentBattle(session) {
  for(const enemy of session.run.battle.enemies) enemy.hp=0;
  session.run.battle.result='win';
  const result=afterBattle(data,session);
  flushPendingLoot(data,session);
  return result;
}

test('全5地点の実遠征で賞金首を提示し、現地の御供のEXP・APは3倍にしない', () => {
  for(const p of placements) for(const key of p.keys){
    const node=worldNode(data,key);
    const option=node.bounties.find(b=>b.id===p.id);
    const expectEscort=Boolean(option.escortCounts[1]);
    const session=new GameSession({storage:new MemoryStorage()});
    session.startNew(createNewGame(data,defaultPartySpecs(data)));
    session.game.worldJourney.visited.push(key);
    session.game.worldJourney.stones.push('map_stone_2');
    startRun(data,session,{dungeonId:node.id,worldStoneId:'map_stone_2',stoneId:'00',seed:1980});
    assert.equal(session.run.bounty?.id,p.id,key);
    while(session.run.floor<session.run.bounty.floor){
      startNextBattle(data,session);
      completeCurrentBattle(session);
    }
    // 配置先は実遠征の予定を使う。御供ありの個体だけ抽選の初期値を固定して確認する。
    if(expectEscort){
      for(let seed=1;seed<10000;seed++) if(rngFor(seed)()>.9){
        session.run.rng=seed;
        break;
      }
    }
    assert.equal(startNextBattle(data,session),null);
    const offer=session.run.bountyEncounter;
    assert.equal(offer.escortCount, expectEscort ? 1 : 0,key);
    chooseWorldBounty(data,session,'challenge',offer.instanceId);
    const es=session.run.battle.enemies;
    assert.equal(es[0].monsterId,p.id);
    assert.equal(es[0].lv,p.lv);
    const rs=fixedBattleRewards(data,es,node.id), bounty=snapshotRewardProfile(data,p.id);
    assert.deepEqual(rs[0],{exp:bounty.exp,ap:bounty.ap});
    for(const [i,w] of rs.slice(1).entries()){
      const escort=data.monsters.get(es[i+1].monsterId);
      assert.deepEqual(w,escort.baseExp==null?null:{exp:escort.baseExp,ap:escort.baseAp});
    }
    assert.ok(offer.escortMonsterIds.every(id=>floorRow(data,node.id,session.run.floor).worldEncounter.pool.includes(id)));
    assert.equal(session.run.battle.encounterKind,'bounty');
  }
});

test('実行中の見送り・再読込・敵の全回復再戦・勝利精算が同じ戦闘で多重発生しない', () => {
  for(const choice of ['skip','challenge']) {
    const storage=new MemoryStorage();
    let session=new GameSession({storage});
    session.startNew(createNewGame(data,defaultPartySpecs(data)));
    const node=worldNode(data,'05');
    session.game.worldJourney.visited.push(node.key); // 到達済みの町セーブから再遠征
    session.game.worldJourney.stones.push('map_stone_2');
    startRun(data,session,{dungeonId:node.id,worldStoneId:'map_stone_2',stoneId:'00',seed:1980});
    assert.ok(session.run.bounty.optional);
    const {id,floor}=session.run.bounty;
    while(session.run.floor<floor){
      startNextBattle(data,session);
      completeCurrentBattle(session);
    }
    assert.equal(startNextBattle(data,session),null);
    assert.equal(session.run.state,'bounty_choice');
    const offer=structuredClone(session.run.bountyEncounter);
    session=new GameSession({storage});
    assert.deepEqual(session.run.bountyEncounter,offer);
    assert.ok(!session.game.catalog.monsters.includes(id));
    chooseWorldBounty(data,session,choice,offer.instanceId);
    assert.equal(session.run.floor,floor);
    if(choice==='skip') {
      assert.ok(session.run.battle.enemies.every(e=>!e.bounty));
      assert.ok(!session.game.catalog.monsters.includes(id));
      continue;
    }
    assert.equal(session.run.battle.canFlee,true);
    assert.ok(session.game.catalog.monsters.includes(id));
    const before=[session.game.rankPoints,session.run.earned.gold,session.run.backpack.materials.skeleton_mat??0];
    session.run.battle.enemies[0].hp=1;
    session.run.battle.enemies[0].mp=0;
    session.run.battle.result='fled';
    afterBattle(data,session);
    session=new GameSession({storage});
    assert.equal(session.run.floor,floor);
    assert.equal(session.run.state,'bounty_choice');
    assert.deepEqual([session.game.rankPoints,session.run.earned.gold,session.run.backpack.materials.skeleton_mat??0],before);
    assert.equal(session.game.catalog.defeats?.[id]??0,0);
    chooseWorldBounty(data,session,'challenge',offer.instanceId);
    assert.equal(session.run.battle.enemies[0].hp,offer.enemies[0].maxHp);
    assert.equal(session.run.battle.enemies[0].mp,offer.enemies[0].maxMp);
    const result=completeCurrentBattle(session);
    const count=result.loot.materials.find(row=>row.id==='skeleton_mat')?.count;
    assert.ok(count>=5&&count<=10);
    assert.equal(session.run.backpack.materials.skeleton_mat-before[2],count);
    assert.equal(session.game.rankPoints-before[0],0);
    assert.ok(session.run.earned.gold-before[1]>=3000);
    assert.equal(session.game.catalog.defeats[id],1);
    session=new GameSession({storage});
    assert.throws(()=>afterBattle(data,session),/戦闘はまだ終わっていません/);
    assert.equal(session.run.backpack.materials.skeleton_mat-before[2],count);
    assert.equal(session.game.rankPoints-before[0],0);
  }
});
