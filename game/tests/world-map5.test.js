import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData, rngFor } from '../../sim/balance.mjs';
import { enemyIntent } from '../js/battle.js';
import { MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, chooseWorldBounty, continueRun, afterBattle, flushPendingLoot, returnToTown, chooseWorldExit, surveyWorldExit, enterWorldFrontier } from '../js/dungeon.js';
import { floorRow, makeEncounter, makeWorldBountyOffer, planWorldBounty } from '../js/encounter.js';
import { materialsForEnemy, rollBattleLoot } from '../js/loot.js';
import { snapshotRewardProfile } from '../js/monster-rewards.js';
import { convertMaterials } from '../js/essences.js';
import { canCraft, craft, canBrew, brew } from '../verification/legacy-adventure-v3/workshop.js';
import { exitChoices, worldEntries, worldNode } from '../js/world-journey.js';

const data=loadData({adventureV4:false,worldLayout:'map5'});
const map5=data.worldRoutes.nodes.filter(n=>n.region===5);
const node=key=>worldNode(data,key);
function fixture({unlocked=true}={}){
  const storage=new MemoryStorage(), s=new GameSession({storage});
  s.startNew(createNewGame(data,defaultPartySpecs(data)));
  if(unlocked) s.game.worldJourney.stones.push('map_stone_5');
  return {storage,s};
}
function go(s,key,stone='map_stone_5'){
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
  if(s.run.state==='return_point') continueRun(s);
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

test('MAP5は#253の9地点:2つの地域出口、40最終中ボス、43→45の専用枝',()=>{
  const expected={
    '37':[5,4,[25,30],{left:'38',forward:'39',right:'40'},[]],
    '38':[5,4,[26,31],{left:'map_stone_15',forward:'41'},[[4,32,'water','地域ボス']]],
    '39':[5,5,[27,32],{forward:'42'},[]],
    '40':[5,4,[27,33],{forward:'43'},[[4,34,'light','中ボス']]],
    '41':[5,4,[28,33],{},[]],
    '42':[6,4,[30,35],{forward:'44'},[[4,37,'earth','地域ボス']]],
    '43':[6,5,[30,36],{right:'45'},[]],
    '44':[6,7,[33,38],{forward:'map_stone_16'},[[3,36,'blunt','中ボス'],[7,40,'thunder','地域ボス']]],
    '45':[7,10,[40,45],{},[[5,44,'ice','中ボス'],[10,48,'slash','任意ボス']]],
  };
  const summaries=Object.fromEntries(map5.map(n=>[n.key,[n.rank,n.battles,n.plannedLevels,
    Object.fromEntries(n.exits.map(e=>[e.direction,e.to])),
    Object.entries(n.fixedBattles).map(([floor,pack])=>{
      const m=data.monsters.get(pack.boss);
      assert.deepEqual(pack.enemies,[pack.boss]);
      assert.deepEqual(pack.displayOrder,[pack.boss]);
      assert.equal(m.isBoss,true);
      assert.equal(m.weak.length,1);
      return [Number(floor),m.fixedStats.level,m.weak[0],pack.label];
    })]]));
  assert.deepEqual(summaries,expected);
  assert.equal(node('37').id,'map5_transport');
  assert.equal(node('40').bossId,undefined);
  assert.deepEqual(data.worldRoutes.stones.find(s=>s.id==='map_stone_5').entries,['37']);
  assert.deepEqual(data.worldRoutes.stones.filter(s=>[15,16].includes(s.region)).map(s=>[s.region,s.entries]),[[15,[]],[16,[]]]);
  const inEdges=map5.flatMap(n=>n.exits.map(e=>[n.key,e.direction,e.to]));
  assert.deepEqual(inEdges.filter(([, ,to])=>to==='44'),[['42','forward','44']]);
  assert.deepEqual(inEdges.filter(([, ,to])=>to==='45'),[['43','right','45']]);
  for(const n of map5) for(const exit of n.exits) assert.equal(Boolean(exit.requiresFinalBoss),exit.to.startsWith('map_stone'));
});

test('MAP1の02中ボスを越えた左からストーン5へ。MAP2〜4を開放する必要はない',()=>{
  let {storage,s}=fixture({unlocked:false});
  assert.deepEqual(worldEntries(data,s.game,'map_stone_5'),[]);
  assert.throws(()=>go(s,'37'),/この転移石/);
  s.game.worldJourney.visited.push('02');
  go(s,'02','map_stone_origin');
  win(s);win(s);
  assert.equal(s.run.floor,3);
  assert.throws(()=>surveyWorldExit(data,s,'left',s.run.worldVisit),/現在は出口を選べません/);
  startNextBattle(data,s);
  assert.equal(s.run.battle.enemies[0].monsterId,'map1_well_keeper');
  assert.equal(s.run.battle.enemies[0].boss,true);
  win(s);
  assert.equal(s.run.state,'cleared');
  assert.equal(move(s,'left').stoneId,'map_stone_5');
  assert.equal(s.run.worldFrontier,'map_stone_5');
  assert.ok(!s.game.worldJourney.visited.includes('37'));
  s=new GameSession({storage});
  assert.throws(()=>enterWorldFrontier(data,s,node('38').id,s.run.worldVisit),/公開された入口/);
  enterWorldFrontier(data,s,node('37').id,s.run.worldVisit);
  assert.equal(s.run.dungeonId,node('37').id);
  assert.ok(s.game.worldJourney.stones.includes('map_stone_5'));
  assert.ok([2,3,4].every(region=>!s.game.worldJourney.stones.includes(`map_stone_${region}`)));
});

test('38/44の地域出口、41/45の町帰還・再訪、旧43→44合流は使用不可',()=>{
  for(const [route,target] of [
    [['left','left'],'map_stone_15'],
    [['left','forward'],'41'],
    [['forward','forward','forward','forward'],'map_stone_16'],
    [['right','forward','right'],'45'],
  ]){
    let {storage,s}=fixture();
    go(s,'37');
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
      assert.ok(worldEntries(data,s.game,'map_stone_5').some(n=>n.id===node(target).id));
    }
  }
  const {s}=fixture();
  go(s,'37');
  clear(s);move(s,'right');
  clear(s);move(s,'forward');
  clear(s);
  const forward=exitChoices(data,s.game,s.run,s.run.worldSeason).find(e=>e.direction==='forward');
  assert.equal(forward.town,true);
  assert.equal(forward.target,undefined);
  assert.equal(s.game.worldJourney.visited.includes('44'),false);
});

test('零号の終盤の大技は技名を表示し、次から連続して威力が上がる', () => {
  const [boss] = makeEncounter(data, node('45').id, 10, () => 0, { boss: true });
  const normal = enemyIntent(data, boss, 2);
  const precedingSweep = enemyIntent(data, boss, 6);
  assert.equal(normal.sweep, true);
  assert.equal(precedingSweep.power, normal.power);
  assert.equal(precedingSweep.label, normal.skill.name);
  for (const round of [7, 8]) {
    const intent = enemyIntent(data, boss, round);
    assert.equal(intent.sweep, true);
    assert.equal(intent.power, normal.power * boss.enragedSweep.power);
    assert.equal(intent.skill.element, normal.skill.element);
  }
});

test('40/44/45固定ボスから逃げても戦闘を飛ばせない。公開遠征に旧名声報酬が復活しない',()=>{
  for(const [key,targets] of [['40',[4]],['44',[3,7]],['45',[5,10]]]){
    let {storage,s}=fixture();
    s.game.worldJourney.visited.push(key);
    go(s,key,'map_stone_5');
    for(const floor of targets){
      while(s.run.floor<floor) win(s);
      startNextBattle(data,s);
      const original=structuredClone(s.run.battle.enemies[0]);
      assert.equal(original.monsterId,node(key).fixedBattles[floor].boss);
      assert.ok(original.boss);
      assert.throws(()=>chooseWorldExit(data,s,'forward',s.run.worldVisit),/現在は出口を選べません/);
      s.run.battle.enemies[0].hp=1;
      s.run.battle.enemies[0].mp=0;
      s.run.battle.result='fled';
      afterBattle(data,s);
      assert.equal(s.run.floor,floor);
      s=new GameSession({storage});
      startNextBattle(data,s);
      assert.deepEqual(s.run.battle.enemies[0].baseStats,original.baseStats);
      assert.equal(s.run.battle.enemies[0].hp,original.maxHp);
      assert.equal(s.run.battle.enemies[0].mp,original.maxMp);
      win(s);
      assert.equal(s.run.guildPoints,undefined);
      assert.ok(!s.game.guildRecords.bosses.includes(original.monsterId));
    }
    assert.equal(s.run.state,'cleared');
  }
});

test('全40通常戦は固定Lv/個別報酬で最大2体。異形・機械・悪魔・補助種族を通年供給',()=>{
  const reusedIds=new Set(['map4_obsid_quarn','map4_melt_shara','map4_melt_volk','map1_castle_knight','map4_future_berio']);
  const previous=loadData({adventureV4:false,worldLayout:'map4'});
  for(const id of reusedIds){
    const a=data.monsters.get(id), old=previous.monsters.get(id);
    assert.deepEqual([a.fixedStats,a.baseExp,a.baseAp,a.skillProfile,a.materialCommon],
      [old.fixedStats,old.baseExp,old.baseAp,old.skillProfile,old.materialCommon],id);
  }
  assert.ok(node('45').pool.includes('map4_future_berio'));
  let draws=0; const kinds=new Set();
  for(const n of map5){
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
      const control=es.filter(e=>[e.status,...e.skillProfile?.skills.map(s=>s.status)??[]].some(s=>['paralysis','silence','fear','seal','bind'].includes(s)));
      assert.ok(control.length<=1);
      draws++;
    }
  }
  assert.equal(draws,1280);
  for(const type of ['machine','demon','aberration','humanoid','amorphous','golem','undead','ghost']) assert.ok(kinds.has(type),type);
});

test('賞金首4体と7地点の全抽選、本人のみ同Lvの基礎値3倍、45は単独',()=>{
  const expected={
    map5_bounty_gearwulf:[33,['37','41'],'map5_alloy_jargo','essence_machine_2',18000,500,3],
    map5_bounty_voldrant:[38,['39','42'],'map5_core_zenith','essence_machine_2',26000,650,3],
    map5_bounty_asmod:[40,['40','43'],'map5_null_rheza','essence_humanoid_demon_2',26000,650,3],
    map5_bounty_nullox:[50,['45'],'map5_reference_alvane','essence_humanoid_demon_3',36000,850,4],
  };
  const game=fixture().s.game;
  let draws=0;
  assert.deepEqual(new Set(map5.flatMap(n=>n.bounties.map(b=>b.id))),new Set(Object.keys(expected)));
  assert.ok(!map5.some(n=>n.pool.includes('map5_reference_alvane')));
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
    assert.deepEqual(map5.filter(n=>n.bounties.some(b=>b.id===id)).map(n=>n.key),keys);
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

test('45に向かう前に妨害・闇への耐性香I/IIを調合でき、★7対策は任意周回のまま',()=>{
  const game=fixture().s.game;
  const earliest=[
    ['rc_sres_dot_1','essence_life_1'],['rc_sres_lock_1','essence_machine_1'],
    ['rc_sres_limit_1','essence_spirit_1'],['rc_sres_weak_1','essence_soul_1'],
    ['rc_resist_dark_1','essence_dark_1'],['rc_sres_lock_2','essence_machine_2'],
    ['rc_sres_limit_2','essence_spirit_2'],['rc_sres_weak_2','essence_soul_2'],
    ['rc_resist_dark_2','essence_dark_2'],
  ];
  const safe=data.worldRoutes.nodes.filter(n=>n.key!=='45'&&n.key!=='36'&&n.key!=='27'&&n.key!=='18'&&n.key!=='15');
  for(const [recipeId,family] of earliest){
    const recipe=data.alchemyRecipes.find(r=>r.id===recipeId);
    assert.ok(recipe.materials.startsWith(`${family}:`));
    const source=safe.flatMap(n=>n.sections.flatMap(s=>s.pool)).map(id=>data.monsters.get(id)).find(m=>
      m.season==='all'&&data.essences.conversions[m.materialCommon]===family);
    assert.ok(source,family);
    game.gold+=Number(recipe.gold);
    game.facilities.alchemy=Number(recipe.workshop_rank);
    const need=Number(recipe.materials.split(':')[1]);
    game.storage.materials[source.materialCommon]=5*need;
    convertMaterials(data,game,{essenceId:family});
    assert.equal(game.storage.materials[family],need);
    assert.equal(canBrew(data,game,recipe),true);
    brew(data,game,recipe);
    assert.ok(!game.storage.materials[family]);
    assert.equal(game.items[recipe.result],Number(recipe.qty));
  }
  const optional=new Set(node('45').pool.map(id=>data.essences.conversions[data.monsters.get(id).materialCommon]));
  for(const family of ['dark','humanoid_demon','soul','light']) assert.ok(optional.has(`essence_${family}_3`),family);
  assert.ok(map5.filter(n=>n.key!=='45').every(n=>n.pool.every(id=>{
    const m=data.monsters.get(id);
    return !data.essences.conversions[m.materialCommon]?.endsWith('_3');
  })));
});
test('地域ボス固有素材2個確定、15%装備抽選は制作品と別。中ボスには固有追加なし',()=>{
  for(const n of map5) for(const [number,fixed] of Object.entries(n.fixedBattles)){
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
