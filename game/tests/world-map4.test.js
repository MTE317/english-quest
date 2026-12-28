import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData, rngFor } from '../../sim/balance.mjs';
import { MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot, returnToTown, chooseWorldExit, surveyWorldExit, enterWorldFrontier } from '../js/dungeon.js';
import { floorRow, makeEncounter, makeWorldBountyOffer, planWorldBounty } from '../js/encounter.js';
import { materialsForEnemy, rollBattleLoot } from '../js/loot.js';
import { snapshotRewardProfile } from '../js/monster-rewards.js';
import { convertMaterials } from '../js/essences.js';
import { canCraft, craft } from '../verification/legacy-adventure-v3/workshop.js';
import { exitChoices, worldEntries, worldNode } from '../js/world-journey.js';

const data=loadData({ rules:'legacy', worldLayout:'map4'});
const map4=data.worldRoutes.nodes.filter(n=>n.region===4);
const node=key=>worldNode(data,key);
function fixture({unlocked=true}={}){
  const storage=new MemoryStorage(), s=new GameSession({storage});
  s.startNew(createNewGame(data,defaultPartySpecs(data)));
  if(unlocked) s.game.worldJourney.stones.push('map_stone_4');
  return {storage,s};
}
function go(s,key,stone='map_stone_4'){
  startRun(data,s,{dungeonId:node(key).id,worldStoneId:stone,seed:1980});
}
function win(s){
  if(!s.run.battle) startNextBattle(data,s);
  if(s.run.state==='bounty_choice') chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
  const b=s.run.battle;
  assert.ok(b);
  b.enemies.forEach(e=>e.hp=0);
  b.result='win';
  afterBattle(data,s);
  flushPendingLoot(data,s);
}
function clear(s){
  while (s.run.state==='ready') win(s);
  assert.equal(s.run.state,'cleared',s.run.dungeonId);
}
function move(s,dir){
  const visit=s.run.worldVisit;
  surveyWorldExit(data,s,dir,visit);
  return chooseWorldExit(data,s,dir,visit);
}

test('MAP4は#253の9地点、3つの地域出口、素材周回の32と任意の竜窟36を持つ',()=>{
  const expected={
    '28':[4,4,[20,25],{left:'29',forward:'30',right:'31'},[]],
    '29':[4,4,[21,25],{forward:'32'},[]],
    '30':[5,5,[22,27],{forward:'33'},[]],
    '31':[5,4,[22,27],{forward:'34'},[]],
    '32':[5,5,[23,28],{},[]],
    '33':[5,4,[25,30],{left:'map_stone_12',forward:'35',right:'36'},[[4,32,'earth','地域ボス']]],
    '34':[5,3,[24,29],{forward:'map_stone_13'},[[3,31,'dark','地域ボス']]],
    '35':[6,6,[28,32],{forward:'map_stone_14'},[[3,32,'blunt','中ボス'],[6,35,'pierce','地域ボス']]],
    '36':[6,9,[34,38],{},[[5,36,'ice','中ボス'],[9,40,'water','任意ボス']]],
  };
  const summaries=Object.fromEntries(map4.map(n=>[n.key,[n.rank,n.battles,n.plannedLevels,
    Object.fromEntries(n.exits.map(e=>[e.direction,e.to])),
    Object.entries(n.fixedBattles).map(([floor,pack])=>{
      const main=data.monsters.get(pack.boss);
      assert.deepEqual(pack.enemies,[pack.boss]);
      assert.deepEqual(pack.displayOrder,[pack.boss]);
      assert.equal(main.isBoss,true);
      assert.equal(main.weak.length,1);
      return [Number(floor),main.fixedStats.level,main.weak[0],pack.label];
    })]]));
  assert.deepEqual(summaries,expected);
  assert.equal(Object.keys(summaries).length,9);
  assert.deepEqual(data.worldRoutes.stones.find(s=>s.id==='map_stone_4').entries,['28']);
  assert.deepEqual(data.worldRoutes.stones.filter(s=>[12,13,14].includes(s.region)).map(s=>[s.region,s.entries]),[[12,[]],[13,[]],[14,[]]]);
  const inEdges=map4.flatMap(n=>n.exits.map(e=>[n.key,e.direction,e.to]));
  assert.deepEqual(inEdges.filter(([, ,to])=>to==='36'),[['33','right','36']]);
  for(const n of map4) for(const exit of n.exits) assert.equal(Boolean(exit.requiresFinalBoss),exit.to.startsWith('map_stone'));
});

test('MAP1の13右からのみストーン4に入り、MAP2/3未踏でも3出口と任意枝を選べる',()=>{
  {
    let {storage,s}=fixture({unlocked:false});
    assert.deepEqual(worldEntries(data,s.game,'map_stone_4'),[]);
    assert.throws(()=>go(s,'28'),/この転移石/);
    s.game.worldJourney.visited.push('13');
    go(s,'13','map_stone_origin');
    clear(s);
    assert.equal(move(s,'right').stoneId,'map_stone_4');
    assert.equal(s.run.worldFrontier,'map_stone_4');
    assert.ok(!s.game.worldJourney.visited.includes('28'));
    s=new GameSession({storage});
    assert.throws(()=>enterWorldFrontier(data,s,node('29').id,s.run.worldVisit),/公開された入口/);
    enterWorldFrontier(data,s,node('28').id,s.run.worldVisit);
    assert.equal(s.run.dungeonId,node('28').id);
  }
  for(const [route,target] of [
    [['left','forward'],'32'],
    [['forward','forward','left'],'map_stone_12'],
    [['right','forward','forward'],'map_stone_13'],
    [['forward','forward','forward','forward'],'map_stone_14'],
    [['forward','forward','right'],'36'],
  ]){
    let {storage,s}=fixture();
    go(s,'28');
    for(const dir of route){
      assert.throws(()=>surveyWorldExit(data,s,dir,s.run.worldVisit),/現在は出口を選べません/);
      clear(s);
      move(s,dir);
    }
    s=new GameSession({storage});
    if(target.startsWith('map_stone')){
      assert.equal(s.run.worldFrontier,target);
      assert.ok(s.game.worldJourney.stones.includes(target));
      assert.deepEqual(worldEntries(data,s.game,target),[]);
    } else {
      assert.equal(s.run.dungeonId,node(target).id);
      clear(s);
      assert.ok(exitChoices(data,s.game,s.run,s.run.worldSeason).every(e=>e.town));
      returnToTown(data,s);
      assert.equal(s.run,null);
      assert.ok(!worldEntries(data,s.game,'map_stone_origin').some(n=>n.id===node(target).id));
      assert.ok(worldEntries(data,s.game,'map_stone_4').some(n=>n.id===node(target).id));
    }
  }
});

test('35/36の中ボスや最終ボスで逃げても階を飛ばさず、再読込後に全回復した固定個体を出す',()=>{
  for(const [key,mid,final] of [['35',3,6],['36',5,9]]){
    let {storage,s}=fixture();
    s.game.worldJourney.visited.push(key);
    go(s,key,'map_stone_4');
    for(const target of [mid,final]){
      while(s.run.floor<target) win(s);
      startNextBattle(data,s);
      const original=structuredClone(s.run.battle.enemies[0]);
      assert.equal(original.monsterId,node(key).fixedBattles[target].boss);
      assert.ok(original.boss);
      assert.throws(()=>chooseWorldExit(data,s,'forward',s.run.worldVisit),/現在は出口を選べません/);
      s.run.battle.enemies[0].hp=1;
      s.run.battle.enemies[0].mp=0;
      s.run.battle.result='fled';
      afterBattle(data,s);
      assert.equal(s.run.floor,target);
      s=new GameSession({storage});
      startNextBattle(data,s);
      assert.deepEqual(s.run.battle.enemies[0].baseStats,original.baseStats);
      assert.equal(s.run.battle.enemies[0].monsterId,original.monsterId);
      assert.equal(s.run.battle.enemies[0].hp,original.maxHp);
      assert.equal(s.run.battle.enemies[0].mp,original.maxMp);
      win(s);
    }
    assert.equal(s.run.state,'cleared');
  }
});

test('全38通常戦を固定Lv・個別EXP/APで引き、竜・巨人・神獣の通年枠と最大2体編成を満たす',()=>{
  const reusedIds=new Set(['iron_worm','cursed_idol','map1_castle_weaver','map3_trench_reference_mola']);
  const previous=loadData({worldLayout:'map3'});
  for(const id of reusedIds){
    const a=data.monsters.get(id), old=previous.monsters.get(id);
    assert.deepEqual([a.fixedStats,a.baseExp,a.baseAp,a.skillProfile,a.materialCommon],
      [old.fixedStats,old.baseExp,old.baseAp,old.skillProfile,old.materialCommon],id);
  }
  assert.ok(node('34').pool.includes('map3_trench_reference_mola'));
  let draws=0;
  const kinds=new Set();
  for(const n of map4){
    const monsters=n.sections.flatMap(sec=>sec.pool).map(id=>data.monsters.get(id));
    assert.deepEqual([Math.min(...monsters.map(m=>m.fixedStats.level)),Math.max(...monsters.map(m=>m.fixedStats.level))],n.plannedLevels,n.key);
    for(const m of monsters) for(const kind of m.types) kinds.add(kind);
    for(const sec of n.sections) for(const floor of sec.floorNumbers) for(const {id:season} of data.seasons) for(let i=1;i<=8;i++){
      const es=makeEncounter(data,n.id,floor,rngFor(Math.imul(i,2654435761)),{season});
      assert.ok(es.length>0&&es.length<=2);
      assert.ok(es.filter(e=>sec.formation.strong.includes(e.monsterId)).length<=1);
      assert.ok(es.every(e=>{
        const m=data.monsters.get(e.monsterId);
        return !e.boss&&!e.bounty&&e.lv===m.fixedStats.level&&Number.isSafeInteger(m.baseExp)&&Number.isSafeInteger(m.baseAp);
      }));
      draws++;
    }
  }
  assert.equal(draws,1216);
  for(const type of ['dragon','giant','divine_beast','fairy','insect','humanoid']) assert.ok(kinds.has(type),type);
});

test('賞金首4種と7地点の全抽選。御供は現地、本人だけ同Lvの3倍、36の賞金首は単独',()=>{
  const expected={
    map4_bounty_ashkarn:[28,['28','30'],'map4_ridge_ravok','essence_beast_dragon_2',12000,350,2],
    map4_bounty_obsidurn:[31,['29','32'],'map4_sky_draen','essence_machine_2',18000,500,3],
    map4_bounty_stellar:[34,['31','34'],'map4_den_rhodra','essence_soul_2',18000,500,3],
    map4_bounty_kaized:[43,['36'],'map4_future_berio','essence_beast_dragon_2',26000,650,3],
  };
  const game=fixture().s.game;
  let draws=0;
  assert.deepEqual(new Set(map4.flatMap(n=>n.bounties.map(b=>b.id))),new Set(Object.keys(expected)));
  assert.ok(!map4.some(n=>n.pool.includes('map4_future_berio')));
  for(const [id,[lv,keys,ref,ess,gold,fame,stone]] of Object.entries(expected)){
    const m=data.monsters.get(id), benchmark=data.monsters.get(ref), profile=snapshotRewardProfile(data,id);
    assert.equal(m.fixedStats.level,lv);
    assert.equal(benchmark.fixedStats.level,lv);
    assert.equal(benchmark.role,'normal');
    assert.deepEqual([profile.referenceId,profile.exp,profile.ap,profile.gold,profile.fame],
      [ref,benchmark.baseExp*3,benchmark.baseAp*3,gold,fame]);
    assert.deepEqual([profile.common.min,profile.common.max],[5,10]);
    assert.equal(data.essences.conversions[profile.common.id],ess);
    assert.deepEqual(profile.extras,[{id:'enchant_powder',min:2,max:2,chance:.3},
      {id:`enhancement_stone_${stone}`,min:1,max:1,chance:.2}]);
    assert.deepEqual(map4.filter(n=>n.bounties.some(b=>b.id===id)).map(n=>n.key),keys);
    for(const key of keys){
      const n=node(key), option=planWorldBounty(data,game,n,()=>0);
      assert.equal(option.id,id);
      assert.equal(option.optional,true);
      assert.ok(n.habitat.some(h=>h.id===id&&h.season==='all'));
      for(const floor of option.floors) for(const {id:season} of data.seasons) for(const sample of [.01,.99]){
        let first=true;
        const row=floorRow(data,n.id,floor);
        const offered=makeWorldBountyOffer(data,n.id,row,option,season,()=>{
          if(first){first=false;return sample;}
          return .55;
        });
        assert.equal(offered.escortCount,sample<.5?0:Number(option.escortCounts[1]!=null));
        assert.ok(offered.enemies[0].bounty&&!offered.enemies[0].boss);
        assert.ok(offered.escortMonsterIds.every(id=>row.worldEncounter.pool.includes(id)&&!row.worldEncounter.formation.strong.includes(id)));
        draws++;
      }
    }
  }
  assert.equal(draws,112);
});

test('熱・機巧・雷は通常敵から変換でき、任意の36・賞金首・専用品は必要ない',()=>{
  const samples=[
    ['28','map4_ash_ignis','essence_fire_2'],
    ['29','map4_obsid_sord','essence_machine_2'],
    ['32','map4_melt_shara','essence_fire_2'],
    ['32','map4_melt_volk','essence_earth_2'],
    ['33','map4_ridge_volten','essence_thunder_2'],
    ['34','map3_trench_reference_mola','essence_spirit_2'],
  ];
  const game=fixture().s.game;
  for(const [key,id,target] of samples){
    const n=node(key), m=data.monsters.get(id), section=n.sections.find(s=>s.pool.includes(id));
    assert.ok(section);
    assert.equal(m.season,'all');
    const floor=section.floorNumbers[0], single=section.formation.patterns.filter(p=>p.count===1);
    let first=true;
    const enemy=makeEncounter(data,n.id,floor,()=>{
      if(first){first=false;return 0;}
      return (single.findIndex(p=>p.enemies[0]===id)+.5)/single.length;
    },{season:'spring'})[0];
    assert.equal(enemy.monsterId,id);
    assert.ok(materialsForEnemy(data,n.id,enemy,()=>0).some(r=>r.id===m.materialCommon));
    assert.equal(data.essences.conversions[m.materialCommon],target);
    game.storage.materials[m.materialCommon]=5;
  }
  convertMaterials(data,game);
  assert.equal(game.storage.materials.essence_fire_2,2);
  for(const id of new Set(samples.map(m=>m[2]).filter(id=>id!=='essence_fire_2'))) assert.equal(game.storage.materials[id],1,id);
});
test('地域ボス固有素材2個確定、15%装備抽選は制作品と別。中ボスには固有追加なし',()=>{
  for(const n of map4) for(const [number,fixed] of Object.entries(n.fixedBattles)){
    const floor=Number(number), main=makeEncounter(data,n.id,floor,()=>0,{boss:true})[0];
    const profile=snapshotRewardProfile(data,fixed.boss);
    assert.deepEqual(main.rewardProfile,profile);
    if(fixed.label==='中ボス'){
      assert.equal(profile.role,'midboss');
      assert.equal(profile.guaranteed,undefined);
      assert.equal(profile.unique,undefined);
      continue;
    }
    assert.equal(profile.role,'boss');
    assert.equal(profile.unique.chance,.15);
    const game=fixture().s.game;
    const fixedMats=materialsForEnemy(data,n.id,main,()=>.99);
    assert.deepEqual(fixedMats.filter(r=>r.id===profile.guaranteed.id),[{id:profile.guaranteed.id,count:2}]);
    const drop=rollBattleLoot(data,game,n.id,floor,[main],()=>0);
    assert.equal(drop.gear.filter(g=>g.id===profile.unique.id).length,1);
    const row=data.recipes.find(r=>r.materials.includes(`${profile.guaranteed.id}:3`));
    assert.ok(row);
    const def=data.equipment.get(row.id);
    assert.notEqual(row.id,profile.unique.id);
    game.gold=Number(row.gold);
    game.facilities.workshop=Number(row.workshop_rank);
    const ess=/\b(essence_[a-z_]+_\d):(\d)\b/.exec(row.materials);
    assert.ok(ess);
    game.storage.materials={[profile.guaranteed.id]:2,[ess[1]]:Number(ess[2])};
    assert.equal(canCraft(data,game,def),false);
    game.storage.materials[profile.guaranteed.id]+=2;
    assert.equal(canCraft(data,game,def),true);
    craft(data,game,def,()=>0);
    assert.equal(game.storage.gear.at(-1).id,def.id);
    assert.equal(game.storage.materials[profile.guaranteed.id],1);
    assert.equal(game.gold,0);
  }
});
