import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {materialASite,jewelId,jewelPayment,jewelMultiplier,rollBattleMaterialA,rollClearMaterialA,guildMaterialA,MATERIAL_A_CONFIG as C} from '../js/material-economy-a.js';
import {MATERIAL_A_JEWELS} from '../js/material-economy-a-data.js';
import {STONE_V3,equipStone,imprintStone} from '../js/adventure-stones-v3.js';
import {adventureContextV4,quoteAdventureEffectsV4,payAdventureEffectsV4} from '../js/adventure-effects-v4.js';
import {dropRefreshMaterialCandidates,rollDropRefreshMaterials} from '../js/drop-refresh-materials.js';
import {enhancementMana} from '../js/mana.js';
import {studyMaterialKinds} from '../js/study-journal.js';
const data=await loadLiveData(),nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
test('A登録164種・旧魔素を拒否・新規セーブのみ',()=>{
 assert.equal(data.materials.size,164);assert.equal(data.materialCleanupVersion,2);
 assert.equal([...data.materials.keys()].filter(id=>id.startsWith('adventure_jewel_')).length,20);
 assert(![...data.materials.keys()].some(id=>id.startsWith('mana_star_')||id.startsWith('essence')));
 const g=fresh();normalizeGame(data,g);g.materialCleanupVersion=1;assert.throws(()=>normalizeGame(data,g),/初期化/);
 assert.equal(enhancementMana(data,g,1,3),null);
 assert.deepEqual(studyMaterialKinds(data).map(x=>x[0]),['gold','luck']);
});
test('123地点と★1〜6の全27装備・34刻印・20宝珠の産地・抽選候補',()=>{
 assert.equal(nodes.length,123);
 const e=new Set(),i=new Set(),j=new Set();
 for(const n of nodes){
  const p=materialASite(n.id);assert.equal(p.star,n.rank);
  assert.deepEqual(p.equip.map(x=>x[1]),[70,30]);assert.deepEqual(p.imprint.map(x=>x[1]),[70,30]);
  if(n.rank<=6){p.equip.forEach(x=>e.add(x[0]));p.imprint.forEach(x=>i.add(x[0]));j.add(p.jewel);}
  for(const r of C.roleOrder){
   const out=rollBattleMaterialA(n.id,n.rank,[{role:r}],()=>0);
   assert(out[equipStone(p.equip[0][0])]);assert(out[imprintStone(p.imprint[0][0],0)]);
   assert.equal(out[jewelId(p.jewel)]??0,r==='bounty'&&p.jewel==='bounty'?0:1);
   for(const id of Object.keys(out))assert(data.materials.has(id),id);
  }
  const choice={kind:p.equip[1][0],family:p.imprint[1][0]},clear=rollClearMaterialA(n.id,n.rank,true,()=>.999999,choice);
  assert(clear[equipStone(choice.kind)]);assert(clear[imprintStone(choice.family,0)]);
  assert.throws(()=>rollClearMaterialA(n.id,n.rank,true,()=>0,{kind:'invalid',family:'invalid'}));
  assert.deepEqual(dropRefreshMaterialCandidates(data,n.habitat[0].id,n.rank,'normal'),[]);
  assert.deepEqual(rollDropRefreshMaterials(data,{monsterId:n.habitat[0].id},n.rank,'normal',()=>0),[]);
 }
 assert.equal(e.size,Object.keys(STONE_V3.equipNames).length);assert.equal(i.size,Object.keys(STONE_V3.imprintNames).length);assert.equal(j.size,20);
});
test('全★20宝珠の価格・個数・不足時の拒否・3枠決済',()=>{
 for(let star=1;star<=12;star++){
  const n=nodes.find(n=>n.rank===star),g=fresh();g.gold=1e9;
  const ctx=adventureContextV4(data,g,n.id);
  for(const family of Object.keys(MATERIAL_A_JEWELS)){
   const [k,target]=family.split(':'),key={off:'offense',ward:'element_guard',status:'status_guard',bounty:'bounty'}[k];
   if(key==='bounty'&&!ctx.hasBounty)continue;
   const entry={key,...(target?{target}:{})},cost=jewelPayment(star,key,target);
   assert.equal(cost.count,C.jewelCosts[star-1]+(key==='bounty'?1:0));
   assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[entry]),/宝珠/);
   g.storage.materials[cost.id]=cost.count;const q=quoteAdventureEffectsV4(g,ctx,[entry]);
   assert.deepEqual(q.materials,{[cost.id]:cost.count});assert.equal(q.gold,cost.gold);
   const paid=payAdventureEffectsV4(g,ctx,[entry],q);assert(!paid.game.storage.materials[cost.id]);delete g.storage.materials[cost.id];
  }
  const trio=[{key:'offense',target:'physical'},{key:'element_guard',target:'fire'},{key:'status_guard',target:'limit'}];
  for(const p of trio){const c=jewelPayment(star,p.key,p.target);g.storage.materials[c.id]=c.count;}
  const q=quoteAdventureEffectsV4(g,ctx,trio);assert.equal(Object.values(q.materials).reduce((a,b)=>a+b,0),3*C.jewelCosts[star-1]);
  assert.deepEqual(quoteAdventureEffectsV4(g,{...ctx,hasMonster:true},[{key:'monster'}]).materials,{});
 }
});
test('希少種同族刻印を取り消し、格下補正は宝珠だけ、図鑑初回選択は地点限定',()=>{
 const n=nodes.find(n=>materialASite(n.id).imprint[0][0].startsWith('race:')),p=materialASite(n.id),type=p.imprint[0][0].split(':')[1];
 const out=rollBattleMaterialA(n.id,n.rank,[{role:'normal'}],()=>0,{rareType:type,rare:{reward:'crystal'}});
 assert(!Object.keys(out).some(id=>id.startsWith('imprint_stone_race_'+type)));assert(out.star_luck_low>=2);
 const g=fresh();const highest=nodes.find(n=>n.rank===12&&data.worldDiscovery.kindByKey[n.key]==='main');g.cleared[highest.id]=1;
 assert.equal(jewelMultiplier(data,g,8),.65);assert.equal(jewelMultiplier(data,g,7),.25);assert.equal(jewelMultiplier(data,g,10),1);
 const reward=guildMaterialA('site:'+n.id+':observe',{});assert(reward);assert(reward.choices.every(id=>p.equip.some(([k])=>id===equipStone(k))||p.imprint.some(([k])=>id===imprintStone(k,0))));
});
test('実際の遠征精算で宝珠初回配布・再踏破・分解経路を確認',async()=>{
 const {GameSession}=await import('../js/save.js'),{MemoryStorage}=await import('./helpers.js');
 const {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty}=await import('../js/dungeon.js');
 const {makeGear}=await import('../js/character.js'),{dismantle}=await import('../js/workshop.js');
 const g=fresh(),s=new GameSession({storage:new MemoryStorage()});s.startNew(g);
 const n=nodes.find(n=>n.id==='map1_grassland');
 for(let repeat=0;repeat<2;repeat++){
  const q=quoteAdventureEffectsV4(s.game,adventureContextV4(data,s.game,n.id),[]);
  startRun(data,s,{dungeonId:n.id,seed:112+repeat,adventureSelection:[],adventureQuote:q});
  let final=null;
  for(let step=0;s.run&&step<40;step++){
   flushPendingLoot(data,s);
   if(s.run.state==='cleared'){returnToTown(data,s);break;}
   if(s.run.state==='bounty_choice'){chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);continue;}
   if(!s.run.battle)startNextBattle(data,s);
   if(!s.run.battle)continue;
   s.run.battle.enemies.forEach(e=>e.hp=0);s.run.battle.result='win';
   const result=afterBattle(data,s);if(result.loot.clearMaterials)final=result.loot.clearMaterials;
  }
  assert.equal(s.run,null);assert.equal(s.game.cleared[n.id],repeat+1);
  assert(final);
  if(!repeat)assert(final.find(x=>x.id===jewelId('status:limit')).count>=2);
  else assert((final.find(x=>x.id===jewelId('status:limit'))?.count??0)<=1);
  assert(Object.keys(s.game.storage.materials).every(id=>data.materials.has(id)));
 }
 const def=[...data.equipment.values()].find(e=>e.star===1&&e.slot==='weapon'&&!e.unique),item=makeGear(s.game,def.id,{rarity:'epic'});
 s.game.storage.gear.push(item);const before={...s.game.storage.materials};
 dismantle(data,s.game,item,()=>0);
 for(const [id,count] of Object.entries(s.game.storage.materials)){
  if(/^(equipment_stone_|imprint_stone_|adventure_jewel_)/.test(id))assert.equal(count,before[id]);
 }
 assert(Object.entries(s.game.storage.materials).some(([id,count])=>id.startsWith('enhancement_stone_star_')&&count>(before[id]??0)));
});
