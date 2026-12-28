import { craftMaterialReservations } from '../js/craft-access.js';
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
import { canCraft, craft, craftAccess } from '../verification/legacy-adventure-v3/workshop.js';
import { exitChoices, worldEntries, worldNode } from '../js/world-journey.js';

const data=loadData({worldLayout:'map3'});
const map3=data.worldRoutes.nodes.filter(n=>n.region===3);
const node=key=>worldNode(data,key);
function fixture({unlocked=true}={}){
  const storage=new MemoryStorage(), s=new GameSession({storage});
  s.startNew(createNewGame(data,defaultPartySpecs(data)));
  if(unlocked) s.game.worldJourney.stones.push('map_stone_3');
  return {storage,s};
}
function go(s,key,stone='map_stone_3'){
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

test('MAP3は#253の9地点、4段、3つの出口、終点27、6つの固定ボス戦を保つ',()=>{
  const expected={
    '19':[3,3,[8,10],{left:'20',forward:'21',right:'22'},[]],
    '20':[3,3,[8,11],{left:'map_stone_9',forward:'23',right:'24'},[[3,12,'thunder']]],
    '21':[3,4,[9,12],{forward:'24'},[]],
    '22':[3,4,[9,12],{forward:'25'},[]],
    '23':[3,4,[10,13],{},[]],
    '24':[4,6,[11,15],{forward:'26'},[[3,14,'blunt'],[6,17,'light']]],
    '25':[4,4,[12,16],{left:'map_stone_10',right:'27'},[[4,18,'dark']]],
    '26':[4,6,[14,18],{forward:'map_stone_11'},[[3,18,'ice'],[6,20,'pierce']]],
    '27':[5,7,[22,26],{},[]],
  };
  assert.deepEqual(map3.map(n=>n.key),Object.keys(expected));
  const actual=Object.fromEntries(map3.map(n=>[n.key,[n.rank,n.battles,n.plannedLevels,
    Object.fromEntries(n.exits.map(e=>[e.direction,e.to])),
    Object.entries(n.fixedBattles).map(([floor,pack])=>{
      const monster=data.monsters.get(pack.boss);
      assert.deepEqual(pack.enemies,[pack.boss]);
      assert.deepEqual(pack.displayOrder,[pack.boss]);
      assert.equal(monster.isBoss,true);
      assert.equal(pack.label, floor==n.battles?'地域ボス':'中ボス');
      assert.equal(monster.weak.length,1);
      return [Number(floor),monster.fixedStats.level,monster.weak[0]];
    })]]));
  assert.deepEqual(actual,expected);
  assert.deepEqual(data.worldRoutes.stones.find(s=>s.id==='map_stone_3').entries,['19']);
  assert.deepEqual(data.worldRoutes.stones.filter(s=>[9,10,11].includes(s.region)).map(s=>[s.region,s.entries]),[[9,[]],[10,[]],[11,[]]]);
  for(const n of map3) for(const exit of n.exits){
    assert.equal(Boolean(exit.requiresFinalBoss),exit.to.startsWith('map_stone'));
  }
});

test('来訪ルート：MAP1から到達、20/25/26の出口、23と27の任意周回で帰還',()=>{
  {
    let {storage,s}=fixture({unlocked:false});
    assert.deepEqual(worldEntries(data,s.game,'map_stone_3'),[]);
    assert.throws(()=>go(s,'19'),/この転移石/);
    s.game.worldJourney.visited.push('14');
    go(s,'14','map_stone_origin');
    clear(s);
    assert.equal(move(s,'left').stoneId,'map_stone_3');
    assert.equal(s.run.worldFrontier,'map_stone_3');
    assert.ok(!s.game.worldJourney.visited.includes('19'));
    s=new GameSession({storage});
    assert.throws(()=>enterWorldFrontier(data,s,node('20').id,s.run.worldVisit),/公開された入口/);
    enterWorldFrontier(data,s,node('19').id,s.run.worldVisit);
    assert.equal(s.run.dungeonId,node('19').id);
  }
  for(const [route,target] of [
    [['left','left'],'map_stone_9'],
    [['left','forward'],'23'],
    [['left','right','forward','forward'],'map_stone_11'],
    [['forward','forward','forward','forward'],'map_stone_11'],
    [['right','forward','left'],'map_stone_10'],
    [['right','forward','right'],'27'],
  ]){
    let {storage,s}=fixture();
    go(s,'19');
    for(const dir of route){clear(s);move(s,dir);}
    s=new GameSession({storage});
    if(target.startsWith('map_stone')){
      assert.equal(s.run.worldFrontier,target);
      assert.ok(s.game.worldJourney.stones.includes(target));
    } else {
      assert.equal(s.run.dungeonId,node(target).id);
      assert.ok(node(target).sections.every(sec=>sec.floorNumbers.every(f=>!node(target).fixedBattles[f])));
      clear(s);
      assert.ok(exitChoices(data,s.game,s.run,s.run.worldSeason).every(e=>e.town));
      returnToTown(data,s);
      assert.equal(s.run,null);
      assert.ok(!worldEntries(data,s.game,'map_stone_origin').some(n=>n.id===node(target).id));
      assert.ok(worldEntries(data,s.game,'map_stone_3').some(n=>n.id===node(target).id));
    }
  }
});

test('24/26の中ボスで出口は開かず、固定ボスから逃げても同じ戦闘・全回復で再戦する',()=>{
  for(const key of ['24','26']){
    let {storage,s}=fixture();
    s.game.worldJourney.visited.push(key);
    go(s,key,'map_stone_3');
    win(s);win(s);
    assert.equal(s.run.floor,3);
    startNextBattle(data,s);
    const original=s.run.battle.enemies[0];
    assert.ok(original.boss);
    assert.throws(()=>surveyWorldExit(data,s,'forward',s.run.worldVisit),/現在は出口を選べません/);
    assert.throws(()=>chooseWorldExit(data,s,'forward',s.run.worldVisit),/現在は出口を選べません/);
    s.run.battle.enemies[0].hp=1;
    s.run.battle.result='fled';
    afterBattle(data,s);
    assert.equal(s.run.floor,3);
    s=new GameSession({storage});
    startNextBattle(data,s);
    assert.equal(s.run.battle.enemies[0].monsterId,original.monsterId);
    assert.equal(s.run.battle.enemies[0].hp,original.maxHp);
    win(s);
    assert.throws(()=>surveyWorldExit(data,s,'forward',s.run.worldVisit),/現在は出口を選べません/);
    assert.throws(()=>chooseWorldExit(data,s,'forward',s.run.worldVisit),/現在は出口を選べません/);
    clear(s);
    assert.ok(exitChoices(data,s.game,s.run,s.run.worldSeason).some(e=>e.open&&!e.town));
    assert.doesNotThrow(()=>surveyWorldExit(data,s,'forward',s.run.worldVisit));
  }
});

test('MAP3全ての通常戦に通年候補があり、固定Lv帯内。夏冬を含め3体まで、強敵2体は同時に出さない',()=>{
  let checks=0;
  for(const n of map3){
    const normal=n.sections.flatMap(s=>s.pool).map(id=>data.monsters.get(id));
    assert.deepEqual([Math.min(...normal.map(m=>m.fixedStats.level)),Math.max(...normal.map(m=>m.fixedStats.level))],n.plannedLevels,n.key);
    for(const section of n.sections) {
      assert.ok(section.pool.some(id=>data.monsters.get(id).season==='all'));
      for(const floor of section.floorNumbers) for(const {id:season} of data.seasons) for(let seed=1;seed<=8;seed++){
        const enemies=makeEncounter(data,n.id,floor,rngFor(Math.imul(seed,2654435761)),{season});
        assert.ok(enemies.length>0&&enemies.length<=3);
        assert.ok(enemies.filter(e=>section.formation.strong.includes(e.monsterId)).length<=1);
        assert.ok(enemies.every(e=>!e.boss&&!e.bounty&&e.lv===data.monsters.get(e.monsterId).fixedStats.level));
        assert.ok(enemies.every(e=>{const m=data.monsters.get(e.monsterId);return Number.isSafeInteger(m.baseExp)&&Number.isSafeInteger(m.baseAp);}),n.key);
        checks++;
      }
    }
  }
  assert.equal(checks,1120);
});

test('賞金首はMAP3に4体・7地点、全季節・全候補戦に現地の合法な御供だけで出る',()=>{
  const options={
    map3_bounty_barl:[12,['19','23']],
    map3_bounty_caelum:[15,['21','22']],
    map3_bounty_delgis:[20,['24','25']],
    map3_bounty_morla:[29,['27']],
  };
  let checked=0;
  const f=fixture();
  for(const [id,[lv,locations]] of Object.entries(options)){
    assert.equal(data.monsters.get(id).fixedStats.level,lv);
    assert.equal(data.monsters.get(id).role,'bounty');
    assert.deepEqual(map3.filter(n=>n.bounties.some(b=>b.id===id)).map(n=>n.key),locations);
    for(const key of locations){
      const n=node(key), offer=planWorldBounty(data,f.s.game,n,()=>0);
      assert.equal(offer.id,id);
      assert.equal(offer.optional,true);
      assert.ok(n.habitat.some(h=>h.id===id&&h.season==='all'));
      assert.ok(!n.pool.includes(id));
      for(const floor of offer.floors) for(const {id:season} of data.seasons) for(const firstRoll of [.01,.99]){
        const row=floorRow(data,n.id,floor);
        let first=true;
        const drawn=makeWorldBountyOffer(data,n.id,row,offer,season,()=>{
          if(!first) return .5;
          first=false;
          return firstRoll;
        });
        assert.equal(drawn.escortCount,firstRoll<.5?0:Number(offer.escortCounts[1]!=null));
        assert.ok(drawn.enemies[0].bounty&&!drawn.enemies[0].boss);
        assert.ok(drawn.escortMonsterIds.every(e=>row.worldEncounter.pool.includes(e)&&!row.worldEncounter.formation.strong.includes(e)));
        checked++;
      }
    }
  }
  assert.equal(checked,112);
});

test('★4以上の調合に使う第2段階15系統は、深淵27や賞金首を必須にせず通常敵から変換できる',()=>{
  const game=fixture().s.game;
  const required=new Set(data.alchemyRecipes.flatMap(recipe=>
    [...recipe.materials.matchAll(/(essence_[a-z_]+_2):/g)].map(m=>m[1])));
  const sources=new Map();
  for(const n of map3.filter(n=>n.key!=='27')) for(const section of n.sections) for(const id of section.pool){
    const m=data.monsters.get(id), family=data.essences.conversions[m.materialCommon];
    if(!required.has(family)||m.season!=='all'||sources.has(family)) continue;
    const floor=section.floorNumbers[0];
    // 対象の通常単体パターンが実際に抽選候補で、素材抽選でも同じ通常素材が出る。
    assert.ok(section.formation.patterns.some(p=>p.count===1&&p.enemies[0]===id),id);
    const enemy=makeEncounter(data,n.id,floor,(()=>{
      let index=0;
      return ()=>{const singles=section.formation.patterns.filter(p=>p.count===1);return index++===0?0:(singles.findIndex(p=>p.enemies[0]===id)+.5)/singles.length;};
    })(),{season:'spring'})[0];
    assert.equal(enemy.monsterId,id);
    assert.ok(materialsForEnemy(data,n.id,enemy,()=>0).some(row=>row.id===m.materialCommon),id);
    sources.set(family,m.materialCommon);
  }
  assert.equal(required.size,15);
  assert.deepEqual(new Set(sources.keys()),required);
  const reserved = craftMaterialReservations(data);
  for(const mat of sources.values()) game.storage.materials[mat] = 10 + (reserved.get(mat) ?? 0);
  convertMaterials(data,game);
  for(const [family, mat] of sources) {
    assert.equal(game.storage.materials[family],2,family);
    assert.equal(game.storage.materials[mat] ?? 0, reserved.get(mat) ?? 0, mat);
  }
});

test('地域ボス固有素材2個確定、15%装備抽選は制作品と別。中ボスには固有追加なし',()=>{
  for(const n of map3) for(const [number,fixed] of Object.entries(n.fixedBattles)){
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
    const rewardId = data.equipment.get('affinity_' + profile.unique.id)?.id ?? profile.unique.id;
    assert.equal(drop.gear.filter(g=>g.id===rewardId).length,1);
    const legacyRow=data.recipes.find(r=>r.materials.includes(`${profile.guaranteed.id}:3`));
    assert.ok(legacyRow);
    const def=data.equipment.get('affinity_' + legacyRow.id) ?? data.equipment.get(legacyRow.id);
    assert.notEqual(def.id,profile.unique.id);
    const row=craftAccess(data,def,11).recipe;
    const bossCount=legacyRow.id==='cr_map3_tide_chest'?2:3;
    assert.ok(row.materials.split('|').includes(`${profile.guaranteed.id}:${bossCount}`));
    const ess=/\b(essence_[a-z_]+_\d):(\d)\b/.exec(row.materials);
    assert.ok(ess);
    if(legacyRow.id==='cr_map3_tide_chest') assert.equal(Number(ess[2]),1);
    game.gold=Number(row.gold);
    game.facilities.workshop=Number(row.workshop_rank);
    game.storage.materials={[profile.guaranteed.id]:bossCount-1,[ess[1]]:Number(ess[2])};
    assert.equal(canCraft(data,game,def),false);
    game.storage.materials[profile.guaranteed.id]+=2;
    assert.equal(canCraft(data,game,def),true);
    craft(data,game,def,()=>0);
    assert.equal(game.storage.gear.at(-1).id,def.id);
    assert.equal(game.storage.materials[profile.guaranteed.id],1);
    assert.equal(game.gold,0);
  }
});

test('4体の賞金首は同Lv通常敵の基礎EXP/APを3倍、賞金・名声と通常素材・粉・石を固定',()=>{
  const inputs={
    map3_bounty_barl:['map3_pearl_niad',8000,250,'essence_life_1',2],
    map3_bounty_caelum:['m03_006',8000,250,'essence_wing_bug_1',2],
    map3_bounty_delgis:['map2_reservoir_mirage_wraith',12000,350,'essence_soul_2',2],
    map3_bounty_morla:['map3_trench_reference_mola',18000,500,'essence_humanoid_demon_2',3],
  };
  const habitats=new Set(map3.flatMap(n=>n.habitat.map(h=>h.id)));
  assert.ok(!habitats.has('map3_trench_reference_mola'));
  for(const [id,[ref,gold,fame,essence,stone]] of Object.entries(inputs)){
    const profile=snapshotRewardProfile(data,id);
    const target=data.monsters.get(ref);
    assert.equal(target.role,'normal');
    assert.equal(target.fixedStats.level,data.monsters.get(id).fixedStats.level);
    assert.deepEqual([profile.referenceId,profile.exp,profile.ap,profile.gold,profile.fame],
      [ref,target.baseExp*3,target.baseAp*3,gold,fame]);
    assert.deepEqual([profile.common.min,profile.common.max],[5,10]);
    assert.equal(data.essences.conversions[profile.common.id],essence);
    assert.deepEqual(profile.extras,[{id:'enchant_powder',min:2,max:2,chance:.3},
      {id:`enhancement_stone_${stone}`,min:1,max:1,chance:.2}]);
  }
});
