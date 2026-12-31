import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {FIXED_EQUIPMENT_SCHEMA} from '../js/fixed-equipment.js';
import {fixedEquipmentRun,fixedDropSite} from '../js/fixed-equipment-acquisition.js';
import {equipmentWeight} from '../js/equipment-weight.js';
import {adventureContextV4,quoteAdventureEffectsV4,payAdventureEffectsV4} from '../js/adventure-effects-v4.js';
import {jewelPayment} from '../js/material-economy-a.js';
import {dungeonProfileV4} from '../js/affix-design-v4.js';
import {rollBattleLoot} from '../js/loot.js';
import {makeEnemy} from '../js/battle.js';
import {chooseWorldBounty,startRun,startNextBattle,afterBattle,seededRng,updateAdventureCombatV4,incenseBuffs,flushPendingLoot} from '../js/dungeon.js';
import {GameSession} from '../js/save.js';
import {worldEntries} from '../js/world-journey.js';
const d=await loadLiveData({includeFixedEquipmentCatalog:true}), c=d.fixedEquipmentCatalog;
const fresh=()=>createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
test('opt-in starter is 17 quality-zero pieces, legal weight; old game stays old',()=>{
  const g=fresh(),gear=g.party.flatMap(m=>Object.values(m.equip).filter(Boolean));
  assert.equal(gear.length,17);assert.equal(new Set(gear.map(x=>x.uid)).size,17);
  assert.ok(gear.every(x=>x.equipmentSchema===FIXED_EQUIPMENT_SCHEMA&&x.quality===0&&c.get(x.id).star===1));
  assert.ok(g.party.every(m=>equipmentWeight(d,m).ok));
  assert.equal(c.get(g.party.find(m=>m.job==='knight').equip.weapon.id).subtype,'spear');
  assert.equal(normalizeGame(d,g),g);
  assert.ok(!fixedEquipmentRun(createNewGame(d,defaultPartySpecs(d))));
});
const selection3=[{key:'offense',target:'physical'},{key:'element_guard',target:'fire'},{key:'status_guard',target:'lock'}];
const supply=star=>Object.fromEntries(selection3.map(({key,target})=>{
  const {id,count}=jewelPayment(star,key,target);return [id,count];
}));
test('all public sites charge the three jewels once and reject obsolete and stale choices',()=>{
  const g=fresh();g.gold=99999999;
  for(const site of d.worldRoutes.nodes.filter(n=>!n.pending)){
    const ctx=adventureContextV4(d,g,site.id);
    g.storage.materials=supply(site.rank);
    const q=quoteAdventureEffectsV4(g,ctx,selection3);
    assert.deepEqual(q.materials,g.storage.materials);
    assert.equal(q.gold,3*[1000,2000,3500,7500,12000,18000,27500,41000,64000,104000,117000,230000][site.rank-1]);
    const paid=payAdventureEffectsV4(g,ctx,selection3,q);
    assert.deepEqual(paid.game.storage.materials,{});
    assert.equal(paid.game.gold,g.gold-q.gold);
    assert.throws(()=>payAdventureEffectsV4(g,ctx,selection3,{...q,gold:q.gold+1}),/変わりました/);
    for(const key of ['search','precise','quantity','quality','enchant','rarity'])
      assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key}]),/廃止|不正/);
    assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[...selection3,{key:'discovery'}]),/3枠/);
    assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[selection3[0],{key:'offense',target:'magic'}]),/重複/);
    assert.throws(()=>quoteAdventureEffectsV4({...g,storage:{materials:{}}},ctx,selection3),/不足/);
  }
});
test('real reward assembly: identical material and gold stream with or without equipment control; exact UID count',()=>{
  const site=d.worldRoutes.nodes.find(n=>!n.pending&&n.rank===1);
  const g=fresh(),n=g.nextUid;
  const original={fixedEquipmentSchema:FIXED_EQUIPMENT_SCHEMA,worldVersion:2,affixDesignVersion:4,dropRarityGeneration:1,
    adventureStonesV3:true,adventureSiteV4:site.id,fixedEquipmentDropSite:fixedDropSite(site.rank,site.id,dungeonProfileV4(site.id)?.category??null),jewelDropMultiplier:1};
  const enemy=makeEnemy(d,'goblin',{lv:1});enemy.hp=0;
  const run=boost=>{
    const game=structuredClone(g);
    const loot=rollBattleLoot(d,game,site.id,1,[structuredClone(enemy)],seededRng({rng:123}),{
      ruleSnapshot:{...original,adventureEffectsV4:boost?[{key:'quantity'},{key:'quality'}]:[]},equipmentRng:seededRng({rng:1})});
    assert.equal(game.nextUid,n+loot.gear.length);
    assert.ok(loot.gear.length>=1&&loot.gear.length<=2&&loot.gear.every(x=>x.equipmentSchema===FIXED_EQUIPMENT_SCHEMA&&!('affixes'in x)&&!('rarity'in x)));
    return loot;
  };
  const a=run(false),b=run(true);assert.deepEqual(a.gear,b.gear);assert.equal(a.gold,b.gold);assert.deepEqual(a.materials,b.materials);
  assert.ok(a.materials.every(x=>!x.id.startsWith('equipment_stone_')));
});
test('settled victory: only defeated enemies contribute to catalysts, including petrification',()=>{
  const site=d.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  const ruleSnapshot={fixedEquipmentSchema:FIXED_EQUIPMENT_SCHEMA,worldVersion:2,affixDesignVersion:4,dropRarityGeneration:1,
    adventureStonesV3:true,adventureSiteV4:site.id,fixedEquipmentDropSite:fixedDropSite(1,site.id)};
  const enemy=makeEnemy(d,'slime',{lv:1});
  const earn=patch=>rollBattleLoot(d,fresh(),site.id,1,[{...enemy,hp:0,...patch}],()=>0,
    {ruleSnapshot,equipmentRng:()=>.5}).materials.filter(m=>m.id.startsWith('ms_catalyst_'));
  assert.deepEqual(earn({}),[{id:'ms_catalyst_blade',count:1}]);
  assert.deepEqual(earn({hp:1,statuses:{petrify:1}}),earn({}));
  assert.deepEqual(earn({fled:true}),[]);
  assert.deepEqual(earn({hp:1}),[]);
});
test('actual departure ignores retired equipment focus, settles victory, reloads and does not pay twice',()=>{
  const mem=storage(),session=new GameSession({storage:mem});const g=fresh();
  g.gold=1000000;g.storage.materials=supply(1);
  const site=worldEntries(d,g,d.worldRoutes.startStone).find(n=>n.id==='map1_grassland')??worldEntries(d,g,d.worldRoutes.startStone).find(n=>n.rank===1&&!n.bounties?.length);
  assert.ok(site);
  const selection=selection3;
  const quote=quoteAdventureEffectsV4(g,adventureContextV4(d,g,site.id),selection);
  const equipmentFocus={mode:'precise',category:'weapon',subtype:'sword'};
  g.worldJourney.lastDeparture={worldStoneId:d.worldRoutes.startStone,dungeonId:site.id,equipmentFocus};
  assert.ok(session.startNew(g));
  const options={dungeonId:site.id,seed:1234,quizState:{},adventureSelection:selection,adventureQuote:quote};
  const baseline=new GameSession({storage:storage()});
  assert.ok(baseline.startNew(structuredClone(g)));
  startRun(d,baseline,options);
  startRun(d,session,{...options,equipmentFocus});
  assert.deepEqual(session.run.fixedEquipmentDropSite,baseline.run.fixedEquipmentDropSite);
  assert.equal(session.run.fixedEquipmentRng,baseline.run.fixedEquipmentRng);
  assert.equal(session.run.equipmentFocus,undefined);
  assert.equal(session.run.fixedEquipmentDropSite.focus,undefined);
  assert.equal(session.game.worldJourney.lastDeparture.equipmentFocus,undefined);
  assert.ok(fixedEquipmentRun(session.run));assert.deepEqual(session.game.storage.materials,{});
  const startingUid=session.game.nextUid;
  startNextBattle(d,session);
  assert.ok(session.run.battle);
  const battle=structuredClone(session.run.battle);battle.enemies.forEach(e=>{e.hp=0;});battle.result='win';
  session.setBattle(battle);
  const saved=structuredClone(session.state);
  const write=session.store.write;
  session.store.write=()=>false;
  assert.throws(()=>afterBattle(d,session),/保存/);
  assert.deepEqual(session.state,saved);
  session.store.write=write;
  const r=afterBattle(d,session);
  assert.ok(r.loot.gear.length>=1&&r.loot.gear.length<=4);
  assert.equal(session.run.fixedEquipmentDropSite.revision,4);
  const count=r.loot.gear.length;
  assert.equal(session.game.nextUid,startingUid+count);
  const reload=new GameSession({storage:mem});
  assert.equal(reload.run.fixedEquipmentDropSite.revision,4);
  assert.equal(reload.run.equipmentFocus,undefined);
  assert.equal(reload.run.fixedEquipmentDropSite.focus,undefined);
  assert.equal(reload.game.worldJourney.lastDeparture.equipmentFocus,undefined);
  assert.equal(reload.loadStatus,'ok');assert.equal(reload.run.backpack.gear.length,count);
  assert.equal(reload.game.nextUid,startingUid+count);
  assert.throws(()=>afterBattle(d,reload),/戦闘はまだ終わっていません/);
  assert.equal(reload.game.nextUid,startingUid+count);
});
test('three bonuses survive escape, reload, the fourth fight and boss, then end on clear',()=>{
  const site=d.worldRoutes.nodes.find(n=>n.battles>=4&&n.fixedBattles?.[n.battles]);
  const stone=d.worldRoutes.stones.find(st=>st.region===(site.region??1));
  const mem=storage(),g=fresh();
  if(!g.worldJourney.stones.includes(stone.id))g.worldJourney.stones.push(stone.id);
  if(!g.worldJourney.seen.includes(site.key))g.worldJourney.seen.push(site.key);
  g.gold=1000000;g.storage.materials=supply(site.rank);
  let s=new GameSession({storage:mem});assert.ok(s.startNew(g));
  const q=quoteAdventureEffectsV4(g,adventureContextV4(d,g,site.id),selection3);
  startRun(d,s,{worldStoneId:stone.id,dungeonId:site.id,seed:48312,adventureSelection:selection3,adventureQuote:q});
  for(let i=0;i<=site.battles;i++){
    const state=structuredClone(s.state);
    assert.throws(()=>updateAdventureCombatV4(d,s,'combat',selection3[0],q),/出発前/);
    assert.deepEqual(s.state,state);
    startNextBattle(d,s);
    if(s.run.state==='bounty_choice')chooseWorldBounty(d,s,'skip',s.run.bountyEncounter.instanceId);
    const b=s.run.battle;
    assert.equal(b.incenseBuffs['odmg:physical'][0],.15);
    assert.equal(b.incenseBuffs['eres:fire'][0],.30);
    assert.equal(b.incenseBuffs['sresv4:sleep'][0],.40);
    if(i===0)b.result='fled';
    else{b.enemies.forEach(e=>e.hp=0);b.result='win';}
    afterBattle(d,s);
    if(s.run.pendingLoot?.length)flushPendingLoot(d,s);
    s=new GameSession({storage:mem});
    assert.equal(s.loadStatus,'ok');
  }
  assert.ok(s.run.cleared);
  assert.deepEqual(incenseBuffs(s.run,site.rank),{});
});
test('matched release smoke across 12 stars: sampled equipment, gold and full-resource fights',async ()=>{
  const {compareDrops}=await import('../verification/drop-b/paired.mjs');
  const rows=compareDrops(await loadLiveData({fixedEquipmentPublicRelease:true}),{
    onRow:row=>console.log('DROP_B '+JSON.stringify(row)),
  });
  assert.equal(rows.length,24);
  for(let i=0;i<rows.length;i+=2){
    const old=rows[i],current=rows[i+1];
    assert.equal(current.gold,old.gold);
    assert.ok(current.gear<old.gear&&current.gear>0);
    assert.equal(old.catalysts,0);
    assert.equal(current.star,i/2+1);
    assert.equal(old.star,current.star);
    assert.ok(Number.isSafeInteger(current.sale)&&current.sale>=0);
    assert.ok(current.field[1]>0&&current.fixed[1]>0);
    assert.equal(current.field[1],old.field[1]);
    assert.equal(current.fixed[1],old.fixed[1]);
  }
  const groups=new Set(rows.flatMap(row=>Object.keys(row.byGroup)));
  assert.deepEqual([...groups].sort(),['assault','blade','focus','ranged','reach']);
});
