import assert from 'node:assert/strict';
import test from 'node:test';
import {existsSync,readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {withEnemyStatPreview,readEnemyStatPreview} from '../verification/star-enemy-stats/pilot.mjs';
import {measureSupply} from '../verification/monster-materials-v2/supply.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {levelBand,pinEnemyStatPreview,installEncounterStatPreview} from '../js/encounter-stat-preview.js';
import {worldDataForRun} from '../js/world-journey.js';
import {makeEncounter} from '../js/encounter.js';
import {makeEnemy} from '../js/battle.js';
import {rollBattleLoot} from '../js/loot.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage,seededRng} from './helpers.js';

const published=await loadLiveData();
const live=published.previousEnemyRedesignWorld;
const stars=[3,4,5,6,7].filter(s=>existsSync(new URL(`../verification/star-enemy-stats/star${s}.json`,import.meta.url)));
const trial=withEnemyStatPreview(live,stars);
const supply=measureSupply(live);
const pinned={}; pinEnemyStatPreview(trial,pinned);
const active=worldDataForRun(trial,pinned);

const dataFloor=id=>live.dungeonFloors.find(row=>row.dungeonId===id);

test('★7 tuned stats retain prior expedition revision, tactics and rewards',()=>{
  const fresh={worldLayout:'map1',worldEncounterRevision:live.worldRoutes.encounterRevision};
  const old={...fresh,enemyStatRevisions:{...live.encounterStatPreview.active,7:2}};
  pinEnemyStatPreview(live,fresh);
  const previous=worldDataForRun(live,JSON.parse(JSON.stringify(old)));
  const current=worldDataForRun(live,fresh);
  for(const [id,site,expected] of [
    ["map5_null_azravel","map5_sector_zero",{"maxHp":[17626,15100],"mag":[2060,1450]}],
  ]){
    const opts={dungeonId:site,boss:true};
    const before=makeEnemy(previous,id,opts),after=makeEnemy(current,id,opts);
    for(const [k,[oldValue,newValue]] of Object.entries(expected)){
      assert.equal(before[k],oldValue);assert.equal(after[k],newValue);
    }
    for(const k of ['lv','maxHp','str','mag','def','res','spd','mp','statusAffinity','skillProfile','weak','resist','rewardProfile']){
      if(!Object.hasOwn(expected,k))assert.deepEqual(after[k],before[k],k);
    }
  }
  const midboss={dungeonId:"map5_sector_zero",boss:true};
  assert.deepEqual(makeEnemy(current,"map5_null_orthez",midboss),makeEnemy(previous,"map5_null_orthez",midboss));
  for(const star of [1,2,3,4,5,6])assert.deepEqual(previous.encounterStatsByStar.get(star),current.encounterStatsByStar.get(star));
});

test('production pins the reviewed revisions only to new expeditions',()=>{
  const versions={1:3,2:2,3:4,4:2,5:3,6:3,7:3};
  assert.deepEqual(live.encounterStatPreview.active,versions);
  const before={...live,encounterStatPreview:undefined};
  test('★6 tuned stats retain prior expedition revision, tactics and rewards',()=>{
  const fresh={worldLayout:'map1',worldEncounterRevision:live.worldRoutes.encounterRevision};
  const old={...fresh,enemyStatRevisions:{...live.encounterStatPreview.active,6:2}};
  pinEnemyStatPreview(live,fresh);
  const previous=worldDataForRun(live,JSON.parse(JSON.stringify(old)));
  const current=worldDataForRun(live,fresh);
  for(const [id,site,expected] of [
    ["map5_tower_arkon","map5_central_elevator",{"maxHp":[13031,11900]}],
    ["map4_canopy_orion","map4_firmament_altar",{"maxHp":[8296,7500]}],
  ]){
    const opts={dungeonId:site,boss:true};
    const before=makeEnemy(previous,id,opts),after=makeEnemy(current,id,opts);
    for(const [k,[oldValue,newValue]] of Object.entries(expected)){
      assert.equal(before[k],oldValue);assert.equal(after[k],newValue);
    }
    for(const k of ['lv','maxHp','str','mag','def','res','spd','mp','statusAffinity','skillProfile','weak','resist','rewardProfile']){
      if(!Object.hasOwn(expected,k))assert.deepEqual(after[k],before[k],k);
    }
  }
  for(const star of [1,2,3,4,5,7])assert.deepEqual(previous.encounterStatsByStar.get(star),current.encounterStatsByStar.get(star));
});

for(const star of stars){
    const revision=versions[star];
    const reviewed=readEnemyStatPreview(star);
    const step6Path=new URL(`../verification/difficulty-step6/star${star}-adopted.json`,import.meta.url);
    const changes=existsSync(step6Path)?JSON.parse(readFileSync(step6Path,'utf8'))[star]:{};
    const expected=Object.fromEntries(Object.entries(reviewed.profiles).map(([id,stats])=>[id,{...stats,...changes[id]}]));
    assert.deepEqual(Object.fromEntries(live.encounterStatPreview.revisions.get(star+':'+revision)),expected);
    for(let older=1;older<revision;older++){
      const archived=older===reviewed.revision?reviewed:readEnemyStatPreview(star,older);
      assert.deepEqual(Object.fromEntries(live.encounterStatPreview.revisions.get(star+':'+older)),archived.profiles);
    }
  }
  const begin=data=>{
    const storage=new MemoryStorage(), session=new GameSession({storage});
    session.startNew(createNewGame(data,defaultPartySpecs(data)));
    startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',worldStoneId:'map_stone_origin',seed:201});
    return new GameSession({storage});
  };
  const old=begin(before), fresh=begin(live);
  assert.equal(old.run.enemyStatRevisions,undefined);
  startNextBattle(live,old);
  assert.equal(old.run.enemyStatRevisions,undefined);
  assert.deepEqual(fresh.run.enemyStatRevisions,versions);
  const sample='map1_valley_burrower', opts={dungeonId:'map1_valley'};
  assert.equal(makeEnemy(worldDataForRun(live,old.run),sample,opts).lv,makeEnemy(before,sample,opts).lv);
  assert.equal(makeEnemy(worldDataForRun(live,fresh.run),sample,opts).lv,readEnemyStatPreview(3).profiles[sample].level);
  assert.equal(worldDataForRun(trial,{worldLayout:'map1'}).encounterStatsByStar,undefined);
  assert.equal(worldDataForRun(trial,undefined).encounterStatsByStar,undefined);
  assert.throws(()=>worldDataForRun(before,pinned),/再開するには/);
});

test('★1 revision 2 preserves the road boss HP shortcut in archived expeditions',()=>{
  const revised={worldLayout:'map1',worldEncounterRevision:live.worldRoutes.encounterRevision,
    enemyStatRevisions:{...live.encounterStatPreview.active,1:2}};
  const old={...revised,enemyStatRevisions:{...revised.enemyStatRevisions,1:1}};
  const id='map1_old_road_knight',opts={dungeonId:'map1_old_road',boss:true};
  const before=makeEnemy(worldDataForRun(live,JSON.parse(JSON.stringify(old))),id,opts);
  const after=makeEnemy(worldDataForRun(live,revised),id,opts);
  assert.equal(before.maxHp,2400);
  assert.equal(after.maxHp,2100);
  assert.equal(after.lv,before.lv);
  for(const k of ['str','mag','def','res','spd','mp','statusAffinity','skillProfile','weak','resist','rewardProfile'])assert.deepEqual(after[k],before[k],k);
  assert.deepEqual(worldDataForRun(live,old).encounterStatsByStar.get(2),worldDataForRun(live,revised).encounterStatsByStar.get(2));
});

test('★1の保存済み能力版3は全出現敵のSTR・MAGのみを引き上げ、旧遠征は旧版で再開する', () => {
  const begin = revision => {
    const storage = new MemoryStorage();
    const session = new GameSession({ storage });
    session.startNew(createNewGame(published, defaultPartySpecs(published)));
    startRun(published, session, {
      dungeonId: 'map1_grassland', stoneId: '00', worldStoneId: 'map_stone_origin', seed: 201,
    });
    if (revision) session.updateRun(run => { run.enemyStatRevisions[1] = revision; });
    return new GameSession({ storage });
  };
  const fresh = begin(3);
  const archived = begin(2);
  assert.equal(fresh.run.enemyStatRevisions[1], 3);
  assert.equal(archived.run.enemyStatRevisions[1], 2);
  const current = worldDataForRun(published, fresh.run);
  const previous = worldDataForRun(published, archived.run);
  const roster = new Set();
  for (const { id: dungeonId, star, foes, bountyFoes } of measureSupply(published)) {
    if (star !== 1) continue;
    for (const [id, weight] of [...Object.entries(foes), ...Object.entries(bountyFoes)]) {
      if (weight <= 0) continue;
      roster.add(id);
      const options = { dungeonId };
      const { str: oldStr, mag: oldMag, ...base } = makeEnemy(previous, id, options).baseStats;
      const { str, mag, ...other } = makeEnemy(current, id, options).baseStats;
      assert.equal(str, Math.round(oldStr * 1.3), id);
      assert.equal(mag, Math.round(oldMag * 1.3), id);
      assert.deepEqual(other, base, id);
    }
  }
  assert.deepEqual(roster, new Set(current.encounterStatsByStar.get(1).keys()));
  for (const star of [2, 3, 4, 5, 6, 7]) {
    assert.deepEqual(current.encounterStatsByStar.get(star), previous.encounterStatsByStar.get(star));
  }

  const before = startNextBattle(published, archived).enemies;
  const after = startNextBattle(published, fresh).enemies;
  assert.deepEqual(after.map(enemy => enemy.monsterId), before.map(enemy => enemy.monsterId));
  for (const [i, enemy] of after.entries()) {
    assert.ok(enemy.str > before[i].str && enemy.mag > before[i].mag);
  }
});

test('★2 Nox HP revision is isolated from already-departed saves and other stars',()=>{
  const fresh={worldLayout:'map1',worldEncounterRevision:live.worldRoutes.encounterRevision};
  const old={...fresh,enemyStatRevisions:{...live.encounterStatPreview.active,2:1}};
  pinEnemyStatPreview(live,fresh);
  const id='map2_catacombs_nox',opts={dungeonId:'map2_old_catacombs',boss:true};
  const before=makeEnemy(worldDataForRun(live,JSON.parse(JSON.stringify(old))),id,opts);
  const after=makeEnemy(worldDataForRun(live,fresh),id,opts);
  assert.equal(before.maxHp,4456);assert.equal(after.maxHp,4020);
  for(const k of ['lv','str','mag','def','res','spd','mp','statusAffinity','skillProfile','weak','resist','rewardProfile'])assert.deepEqual(after[k],before[k],k);
  for(const star of [1,3,4,5,6,7])
    assert.deepEqual(worldDataForRun(live,old).encounterStatsByStar.get(star),worldDataForRun(live,fresh).encounterStatsByStar.get(star));
});

test('★3 shorter Bulk and Valstorm do not alter archived expeditions, tactics or rewards',()=>{
  const fresh={worldLayout:'map1',worldEncounterRevision:live.worldRoutes.encounterRevision};
  const old={...fresh,enemyStatRevisions:{...live.encounterStatPreview.active,3:3}};
  pinEnemyStatPreview(live,fresh);
  const previous=worldDataForRun(live,JSON.parse(JSON.stringify(old)));
  const current=worldDataForRun(live,fresh);
  for(const [id,site,oldHp,newHp] of [
    ['map2_gate_bulk','map2_forest_king_gate',3418,3000],
    ['map2_trail_valstorm','map2_windward_trail',3601,3280],
  ]){
    const opts={dungeonId:site,boss:true};
    const before=makeEnemy(previous,id,opts),after=makeEnemy(current,id,opts);
    assert.equal(before.maxHp,oldHp);assert.equal(after.maxHp,newHp);
    for(const k of ['lv','str','mag','def','res','spd','mp','statusAffinity','skillProfile','weak','resist','rewardProfile'])assert.deepEqual(after[k],before[k],k);
  }
  for(const star of [1,2,4,5,6,7])
    assert.deepEqual(previous.encounterStatsByStar.get(star),current.encounterStatsByStar.get(star));
});

test('★4 Neris, Selene and Neptos do not alter archived expeditions, tactics or rewards',()=>{
  const fresh={worldLayout:'map1',worldEncounterRevision:live.worldRoutes.encounterRevision};
  const old={...fresh,enemyStatRevisions:{...live.encounterStatPreview.active,4:1}};
  pinEnemyStatPreview(live,fresh);
  const previous=worldDataForRun(live,JSON.parse(JSON.stringify(old)));
  const current=worldDataForRun(live,fresh);
  for(const [id,site,field,oldValue,newValue] of [
    ['map3_city_neris','map3_drowned_quarter','maxHp',6829,6050],
    ['map3_altar_selene','map3_moontide_altar','maxHp',6721,6060],
    ['map3_palace_neptos','map3_ocean_palace','str',633,550],
  ]){
    const opts={dungeonId:site,boss:true};
    const before=makeEnemy(previous,id,opts),after=makeEnemy(current,id,opts);
    assert.equal(before[field],oldValue);assert.equal(after[field],newValue);
    for(const k of ['lv','maxHp','str','mag','def','res','spd','mp','statusAffinity','skillProfile','weak','resist','rewardProfile'])if(k!==field)assert.deepEqual(after[k],before[k],k);
  }
  for(const star of [1,2,3,5,6,7])
    assert.deepEqual(previous.encounterStatsByStar.get(star),current.encounterStatsByStar.get(star));
});

test('★5 shorter Gramus and Bastion do not alter archived expeditions, tactics or rewards',()=>{
  const fresh={worldLayout:'map1',worldEncounterRevision:live.worldRoutes.encounterRevision};
  const old={...fresh,enemyStatRevisions:{...live.encounterStatPreview.active,5:2}};
  pinEnemyStatPreview(live,fresh);
  const previous=worldDataForRun(live,JSON.parse(JSON.stringify(old)));
  const current=worldDataForRun(live,fresh);
  for(const [id,site,oldHp,newHp] of [
    ['map5_seal_gramus','map5_sealed_corridor',5664,5100],
    ['map5_foundry_bastion','map5_abandoned_foundry',8155,7400],
  ]){
    const opts={dungeonId:site,boss:true};
    const before=makeEnemy(previous,id,opts),after=makeEnemy(current,id,opts);
    assert.equal(before.maxHp,oldHp);assert.equal(after.maxHp,newHp);
    for(const k of ['lv','str','mag','def','res','spd','mp','statusAffinity','skillProfile','weak','resist','rewardProfile'])assert.deepEqual(after[k],before[k],k);
  }
  for(const star of [1,2,3,4,6,7])
    assert.deepEqual(previous.encounterStatsByStar.get(star),current.encounterStatsByStar.get(star));
});

for(const star of stars) test(`★${star}: all four seasons, formations, fixed escorts and bounty escorts have exact validated rows`,()=>{
  const placements=supply.filter(r=>r.star===star);
  const rows=active.encounterStatsByStar.get(star);
  const roster=new Set(placements.flatMap(r=>[...Object.keys(r.foes),...Object.keys(r.bountyFoes)]));
  assert.deepEqual(new Set(rows.keys()),roster);
  for(const {id:site,foes,bountyFoes} of placements) for(const id of new Set([...Object.keys(foes),...Object.keys(bountyFoes)])) {
    const options={dungeonId:site,lv:1};
    const old=makeEnemy(live,id,options), now=makeEnemy(active,id,options), p=rows.get(id), m=live.monsters.get(id);
    const role=live.monsterMaterialDrops.drops.get(id).role, [min,max]=levelBand(star,role);
    assert(now.lv>=min&&now.lv<=max,`${site}/${id}`);
    assert.deepEqual(now.baseStats,p);
    assert.equal(now.star,star);
    for(const key of ['monsterId','name','boss','statusAffinity','tactics','weak','resist','strongWeak','immune','skillProfile',
      'rewardProfile','statusRate','attackElement']) assert.deepEqual(now[key],old[key],`${site}/${id}/${key}`);
    if(m.eliteEligible&&!m.isBoss) {
      const elite=makeEnemy(active,id,{...options,eliteId:'elite'});
      assert(elite.lv>=star*10-2&&elite.lv<=star*10,id);
      assert.equal(elite.eliteId,'elite');
    }
  }
  const row=placements.find(p=>Object.keys(p.foes).some(id=>!live.monsters.get(id).isBoss));
  const foe=Object.keys(row.foes).find(id=>!live.monsters.get(id).isBoss);
  const game=createNewGame(live,defaultPartySpecs(live));
  let observed=0,mana=0;
  for(let seed=1;seed<=35;seed++){
    const old=rollBattleLoot(live,structuredClone(game),row.id,1,[makeEnemy(live,foe,{dungeonId:row.id})],seededRng(seed));
    const fresh=rollBattleLoot(active,structuredClone(game),row.id,1,[makeEnemy(active,foe,{dungeonId:row.id})],seededRng(seed));
    assert.deepEqual(fresh,old);
    for(const gear of fresh.gear) {assert.equal(active.equipment.get(gear.id)?.star,star);observed++;}
    for(const entry of fresh.materials.filter(m=>m.id.startsWith('mana_star_'))) {assert.equal(entry.id,`mana_star_${star}`);mana++;}
  }
  assert(observed&&mana);
  for(const [i,entry] of placements.entries()){
    const row=dataFloor(entry.id);
    const opts={season:entry.season,elites:true,maxElites:1,rowOverride:row};
    const controls=makeEncounter(live,entry.id,row.floor,seededRng(i+19),opts);
    const altered=makeEncounter(active,entry.id,row.floor,seededRng(i+19),opts);
    const matchup=e=>[e.monsterId,e.boss,e.eliteId,e.attackElement,e.weak,e.statusRate];
    assert.deepEqual(altered.map(matchup),controls.map(matchup));
    for(const e of altered)assert.equal(e.star,star);
  }
});

test('a shared monster uses its ★3 profile without changing the ★2 record',()=>{
  const enemy='wind_spirit';
  const node=supply.find(x=>x.star===2&&x.foes[enemy]);
  const star3=supply.find(x=>x.star===3&&x.foes[enemy]);
  assert(node&&star3);
  const old=makeEnemy(live,enemy,{dungeonId:node.id});
  assert.deepEqual(makeEnemy(active,enemy,{dungeonId:node.id}),old);
  assert.notEqual(makeEnemy(active,enemy,{dungeonId:star3.id}).lv,old.lv);
});

test('saved expedition retains its exact revision after changing the active one',()=>{
  const old=readEnemyStatPreview(3);
  const next=structuredClone(old);next.revision=old.revision+1;
  const sample='map1_valley_burrower';next.profiles[sample].hp+=10;
  const others=stars.filter(star=>star!==3).map(star=>readEnemyStatPreview(star));
  const newTrial=installEncounterStatPreview({...live},[{...old,enabled:false},next,...others]);
  const storage=new MemoryStorage(), s=new GameSession({storage});
  s.startNew(createNewGame(live,defaultPartySpecs(live)));
  startRun(trial,s,{dungeonId:'map1_grassland',stoneId:'00',worldStoneId:'map_stone_origin',seed:201});
  assert.equal(new GameSession({storage}).run.enemyStatRevisions[3],old.revision);
  const oldRun=new GameSession({storage});
  assert.equal(makeEnemy(worldDataForRun(newTrial,oldRun.run),sample,{dungeonId:'map1_valley'}).hp,old.profiles[sample].hp);
  const revised={};pinEnemyStatPreview(newTrial,revised);
  assert.equal(makeEnemy(worldDataForRun(newTrial,revised),sample,{dungeonId:'map1_valley'}).hp,next.profiles[sample].hp);
  startNextBattle(newTrial,oldRun);
  assert.deepEqual(new GameSession({storage}).run.battle.enemies,oldRun.run.battle.enemies);
});
