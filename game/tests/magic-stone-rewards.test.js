import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty,seededRng} from '../js/dungeon.js';
import {rollBattleMaterialA,rollClearMaterialA,jewelId,materialASite,guildMaterialA,MATERIAL_A_CONFIG} from '../js/material-economy-a.js';
import {MAGIC_CORE_CLEAR_ROLLS,magicCoreId,magicSiteImprints,rollMagicClearCores,rollMagicBountyCore,rollMagicUniqueMaterials,isRetiredFixedMaterial} from '../js/magic-stone-economy.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../js/magic-stone-unique-data.js';
import {rollBattleLoot} from '../js/loot.js';
const data=await loadLiveData({includeFixedEquipmentCatalog:true});
const fresh=()=>createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
const nodeById=id=>data.worldRoutes.nodes.find(n=>n.id===id);
const grass='map1_grassland';
const count=(out,prefix)=>Object.entries(out).filter(([id])=>id.startsWith(prefix)).reduce((n,[,v])=>n+v,0);
const seq=values=>{let i=0;const r=()=>values[i++]??assert.fail('unexpected draw');r.count=()=>i;return r;};
const opts=magicRng=>({fixedEquipment:true,magicRng});
const no=()=>.999999, yes=()=>0;
test('rare imprint bonus adds exactly three independent local picks only on defeat',async()=>{
 const {makeRare,rareDefeat}=await import('../js/rare-species.js');
 let sites=0;
 for(const n of data.worldRoutes.nodes){
   const rare=makeRare(n.id);
   if(rare?.rare.reward!=='crystal')continue;
   sites++;
   const ids=magicSiteImprints(n.id);
   const foe={role:'normal',types:[]};
   const reward=enemy=>rollBattleMaterialA(n.id,n.rank,[foe],no,{...opts(seq([.999,0,0,.999])),rare:rareDefeat([enemy])?.rare});
   assert.deepEqual(reward({...rare,hp:0}),{[ids[0]]:2,[ids.at(-1)]:1});
   assert.deepEqual(reward({...rare,hp:0,fled:true}),{});
 }
 assert.equal(sites,21);
});
test('原石は初踏破・再踏破共通、全独立抽選パターンと境界で0〜最大個数',()=>{
 assert.deepEqual(MAGIC_CORE_CLEAR_ROLLS,[[.8,2],[.6,3],[.45,5]]);
 for(let star=1;star<=12;star++){
  const [chance,quantity]=MAGIC_CORE_CLEAR_ROLLS[(star-1)>>2];
  for(const first of [true,false])for(let mask=0;mask<(1<<quantity);mask++){
   const draws=Array.from({length:quantity},(_,i)=>mask&(1<<i)?chance-1e-6:chance);
   const rng=seq(draws);
   assert.equal(rollMagicClearCores(star,first,rng),draws.filter(n=>n<chance).length);
   assert.equal(rng.count(),quantity);
  }
  assert.ok(Math.abs(10*chance*quantity-[16,18,22.5][(star-1)>>2])<1e-8);
 }
});
test('B-2 all 123 sites offer 5–6 unique candidates, 660 slots, each ID ten sites and no retired ID',()=>{
 const histogram={};let slots=0;
 const sites=data.worldRoutes.nodes.filter(n=>!n.pending);
 assert.equal(sites.length,123);
 for(const n of sites){
  const ids=magicSiteImprints(n.id);assert.ok(ids.length===5||ids.length===6,n.id);assert.equal(new Set(ids).size,ids.length);
  slots+=ids.length;
  for(const id of ids){histogram[id]=(histogram[id]??0)+1;assert.ok(data.materials.has(id)&&!isRetiredFixedMaterial(id),id);}
  const rolls=[2,3,5][(n.rank-1)>>2];
  const first=rollClearMaterialA(n.id,n.rank,true,no,undefined,.25,opts(seq([0,.999999,...Array(rolls).fill(.999999)])));
  const repeatFail=rollClearMaterialA(n.id,n.rank,false,no,undefined,.25,opts(seq([0,...Array(rolls).fill(.999999)])));
  const repeatWin=rollClearMaterialA(n.id,n.rank,false,no,undefined,.25,opts(seq([0,...Array(rolls).fill(0)])));
  const firstWin=rollClearMaterialA(n.id,n.rank,true,no,undefined,.25,opts(seq([0,.999999,...Array(rolls).fill(0)])));
  assert.equal(first[magicCoreId(n.rank)],undefined);
  assert.equal(repeatFail[magicCoreId(n.rank)],undefined);
  assert.equal(repeatWin[magicCoreId(n.rank)],rolls);
  assert.equal(firstWin[magicCoreId(n.rank)],rolls);
  assert.equal(first[ids[0]],1);assert.equal(first[ids.at(-1)],1);
  assert.equal(count(first,'ms_imprint_'),2);assert.equal(count(repeatFail,'ms_imprint_'),1);
  // Guild's pre-existing site reward only draws from this site, not the old imprint family table.
  for(const stage of ['observe','complete','boss']){
   const r=guildMaterialA('site:'+n.id+':'+stage,{},undefined,{fixedEquipment:true,nodes:sites});
   if(r)assert.ok([...r.choices,...Object.keys(r.materials)].filter(k=>k.startsWith('ms_imprint_')).every(k=>ids.includes(k)));
  }
 }
 assert.equal(slots,660);assert.equal(Object.keys(histogram).length,66);
 assert.ok(Object.values(histogram).every(n=>n===10));
});
test('B-2 highest role once, independent picks & retained low-star decay not applied to clear',()=>{
 const ids=magicSiteImprints(grass);
 const roles=['normal','strong','midboss','boss','bounty'];
 for(const [i,role] of roles.entries()){
  const rate=MATERIAL_A_CONFIG.perBattle.imprint[i];
  for(const multiplier of [.25,.65,1]){
   const near=rate*multiplier-1e-6;
   const enemies=[{role:'normal'},{role},{role:'normal'}];
   const r=seq([near,0,...(role==='bounty'?[0]:[])]);
   const loot=rollBattleMaterialA(grass,1,enemies,no,{...opts(r),multiplier});
   assert.equal(loot[ids[0]],role==='bounty'?2:1);
   assert.equal(r.count(),role==='bounty'?3:2);
   const miss=rollBattleMaterialA(grass,1,enemies,no,{...opts(seq([rate*multiplier])),multiplier});
   assert.equal(count(miss,'ms_imprint_'),0);
  }
 }
 const two=rollBattleMaterialA(grass,1,[{role:'bounty'}],no,opts(seq([0,0,.99999])));
 assert.equal(two[ids[0]],1);assert.equal(two[ids.at(-1)],1);
 // Existing jewel stream receives exactly the same calls for magic success and failure.
 const regular=seq([0,0,0,0,0,0]), other=seq([0,0,0,0,0,0]);
 const a=rollBattleMaterialA(grass,1,[{id:'other',role:'normal',types:['beast']}],regular,opts(yes));
 const b=rollBattleMaterialA(grass,1,[{id:'other',role:'normal',types:['beast']}],other,opts(no));
 const nonMagic=o=>Object.fromEntries(Object.entries(o).filter(([k])=>!k.startsWith('ms_imprint_')&&!k.startsWith('ms_unique_')));
 assert.deepEqual(nonMagic(a),nonMagic(b));assert.equal(regular.count(),other.count());
 assert.equal(a[jewelId(materialASite(grass).jewel)],1);
});
test('B-3 355 unique material IDs use deterministic individual draws; same ID duplicate and alive/fled excluded',()=>{
 assert.equal(MAGIC_STONE_UNIQUE_MATERIALS.length,355);
 const classes={};
 for(const row of MAGIC_STONE_UNIQUE_MATERIALS){
  classes[row.role]=(classes[row.role]??0)+1;
  const e={id:row.enemyId,role:row.role,hp:0};
  const r=seq([row.chance-1e-6]);assert.deepEqual(rollMagicUniqueMaterials(1,[e,e],r),{[row.id]:1});assert.equal(r.count(),1);
  assert.deepEqual(rollMagicUniqueMaterials(12,[e],()=>row.chance),{});
  assert.deepEqual(rollMagicUniqueMaterials(6,[{...e,fled:true},{...e,hp:100}],()=>assert.fail('not defeated')),{});
  assert.deepEqual(rollMagicUniqueMaterials(6,[{...e,hp:100,statuses:{petrify:{turns:99}}}],yes),{[row.id]:1});
  assert.ok(data.materials.has(row.id));
 }
 assert.deepEqual(classes,{bounty:45,midboss:26,boss:71,normal:86,strong:127});
 const [first,second]=MAGIC_STONE_UNIQUE_MATERIALS.filter(r=>r.role==='boss');
 const enemies=[first,second,first].map(r=>({id:r.enemyId,role:r.role,hp:0}));
 assert.deepEqual(rollMagicUniqueMaterials(12,enemies,seq([0,0])),{[first.id]:1,[second.id]:1});
});
test('B-1 bounty core attempted only on defeated bounty; miss and hit both persisted by caller',()=>{
 const run={};const e={bounty:true,hp:0};
 assert.equal(rollMagicBountyCore(run,[{...e,fled:true}],()=>assert.fail()),0);
 assert.equal(rollMagicBountyCore(run,[{...e,hp:1}],()=>assert.fail()),0);
 assert.equal(run.magicStoneBountyCoreRolled,undefined);
 assert.equal(rollMagicBountyCore(run,[e],()=>.5),0);
 assert.equal(run.magicStoneBountyCoreRolled,true);
 assert.equal(rollMagicBountyCore(structuredClone(run),[e],()=>assert.fail()),0);
 assert.equal(rollMagicBountyCore({},[{...e,hp:100,statuses:{petrify:{turns:99}}}],()=>.499999),1);
});
const make=(seed=112)=>{const storage=new MemoryStorage(),s=new GameSession({storage});assert.ok(s.startNew(fresh()));startRun(data,s,{dungeonId:grass,seed});return {s,storage};};
function start(s,choice='skip'){
 if(!s.run.battle&&s.run.state==='ready')startNextBattle(data,s);
 if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,choice,s.run.bountyEncounter.instanceId);
}
function win(s,{stone=false}={}){
 const b=s.run.battle;assert.ok(b);
 for(const e of b.enemies)if(stone)e.statuses.petrify={turns:99,n:1};else e.hp=0;
 b.result='win';return afterBattle(data,s);
}
test('B-7 real settlement: independent magic RNG, saved battle resume deterministic, failure/retry atomic',()=>{
 const {s,storage}=make();start(s);s.save();
 const copy=structuredClone(s.state);
 const failed=new GameSession({storage});const state=structuredClone(failed.state);
 failed.run.battle.enemies.forEach(e=>e.hp=0);failed.run.battle.result='win';
 const before=structuredClone(failed.state);
 const write=failed.store.write.bind(failed.store);failed.store.write=()=>false;
 assert.throws(()=>afterBattle(data,failed),/保存/);assert.deepEqual(failed.state,before);
 failed.store.write=write;const retry=afterBattle(data,failed);
 assert.throws(()=>afterBattle(data,failed),/戦闘はまだ/);
 const after=new GameSession({storage});assert.equal(after.run.magicStoneRewardRng,failed.run.magicStoneRewardRng);
 assert.deepEqual(after.run.backpack,failed.run.backpack);
 // Test copy of the same real encounter. Change magic-only draw outcomes and
 // assert equipment and general RNG streams (including catalysts) stay invariant.
 const roll=(magicRng)=>{const g=structuredClone(copy.game),r=structuredClone(copy.run);const foes=r.battle.enemies;foes.forEach(e=>e.hp=0);
   const loot=rollBattleLoot(data,g,r.dungeonId,r.floor,foes,seededRng(r),{ruleSnapshot:r,equipmentRng:seededRng(r,'fixedEquipmentRng'),magicRng});return [loot.gold,loot.gear,loot.materials.filter(x=>!x.id.startsWith('ms_unique_')&&!x.id.startsWith('ms_imprint_')),r.rng,r.fixedEquipmentRng];};
 assert.deepEqual(roll(yes),roll(no));assert.ok(retry.loot);
});
test('B-7 real bounty flee earns no core, separate petrified victory uses one roll, no duplicate after reload',()=>{
 // Find an actual scheduled optional bounty; no injected enemies or rewards.
 let pair;
 for(const seed of [1980,5000,10000,100000,123456,789012,456789,987654,20261229]){const p=make(seed);if(p.s.run.bounty?.optional){pair=p;break;}}
 assert.ok(pair,'no actual bounty scheduled');const {s,storage}=pair;
 for(let i=0;i<10&&s.run.state!=='bounty_choice';i++){
   if(!s.run.battle)startNextBattle(data,s);
   if(s.run.state==='bounty_choice')break;
   win(s);flushPendingLoot(data,s);
 }
 assert.equal(s.run.state,'bounty_choice');
 const instance=s.run.bountyEncounter.instanceId;
 chooseWorldBounty(data,s,'challenge',instance);
 const victoryStorage=new MemoryStorage();
 const victory=new GameSession({storage:victoryStorage});
 assert.ok(victory.store.write(structuredClone(s.state)));
 const bounty=s.run.battle.enemies.find(e=>e.bounty);assert.ok(bounty);bounty.hp=0;s.run.battle.result='fled';
 assert.equal(afterBattle(data,s).loot,null);
 assert.equal(s.run.magicStoneBountyCoreRolled,undefined);
 let reloaded=new GameSession({storage});
 assert.equal(reloaded.run.state,'ready');
 startNextBattle(data,reloaded);
 assert.ok(reloaded.run.battle.enemies.every(e=>!e.bounty));
 win(reloaded);
 assert.equal(reloaded.run.magicStoneBountyCoreRolled,undefined);
 reloaded=new GameSession({storage:victoryStorage});
 const result=win(reloaded,{stone:true});assert.equal(reloaded.run.magicStoneBountyCoreRolled,true);
 const prev=structuredClone(reloaded.run.backpack);
 reloaded=new GameSession({storage:victoryStorage});assert.throws(()=>afterBattle(data,reloaded),/戦闘はまだ/);
 assert.deepEqual(reloaded.run.backpack,prev);assert.ok(result.loot);
});

test('B-7 compatibility cursor matches former shared-stream reward schedule, never awards retired materials',()=>{
 const roles=['normal','strong','midboss','boss','bounty'];
 const oldRates=[.30,.48,.72,.95,1];
 const {perBattle:config,clear}=MATERIAL_A_CONFIG;
 // Old normal + unique window fixture, old single-star unique fixture,
 // plus a new-only enemy ID. Use both duplicates and different ★.
 const oldWindows=new Map([['map5_foundry_riol',[5,8]],['map8_garm',[8,8]]]);
 for(const star of [1,5,8,9,12])for(const role of roles)for(const multiplier of [1,.65,.25])for(const seed of [1,2,11111,987654,20261229]){
  const enemies=[{id:'map5_foundry_riol',role,types:['beast']},{id:'map5_foundry_riol',role,types:['beast']},{id:'map8_garm',role:'normal',types:['golem']},{id:'map1_bounty_almiraj',role:'normal',types:['beast']}];
  const state={rng:seed}, ref={rng:seed}, rng=seededRng(ref), index=roles.indexOf(role);
  const expected={};
  const id=jewelId(materialASite(grass).jewel);
  // Reproduce the previous call sequence independently, using the literal
  // pre-change rates/window fixture; former magic goods are NOT added.
  if(rng()<oldRates[index]*multiplier){rng();if(role==='bounty')rng();}
  if(rng()<config.jewel[index]*multiplier&&!(role==='bounty'&&materialASite(grass).jewel==='bounty'))expected[id]=1;
  rng();rng(); // Retired control materials consume only their prior RNG positions.
  for(const [lo,hi] of oldWindows.values())if(star>=lo&&star<=hi)rng();
  if(rng()<[.12,.20,.30,.45,.60][index])expected.ms_catalyst_assault=1;
  const out=rollBattleMaterialA(grass,star,enemies,seededRng(state),{...opts(yes),multiplier});
  assert.deepEqual(state,ref);
  assert.deepEqual(Object.fromEntries(Object.entries(out).filter(([id])=>!id.startsWith('ms_imprint_')&&!id.startsWith('ms_unique_'))),expected);
  assert.ok(Object.keys(out).every(id=>!isRetiredFixedMaterial(id)));
  for(const first of [true,false]){
   const a={rng:seed}, b={rng:seed}, reference=seededRng(b);
   if(reference()<.50*multiplier)reference();
   reference(); // jewel
   reference(); // exploration
   rollClearMaterialA(grass,star,first,seededRng(a),undefined,multiplier,opts(yes));
   assert.deepEqual(a,b);
  }
 }
 // Both core success and failure burn the same old cursor exactly once.
 for(const makeMagic of [yes,no]){
  const run={},old=seq([.7]);
  const foe={bounty:true,hp:0};
  rollMagicBountyCore(run,[foe],makeMagic,old);
  rollMagicBountyCore(run,[foe],makeMagic,old);
  assert.equal(old.count(),1);
 }
});
