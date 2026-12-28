import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {dropRefreshPool,dropRefreshRole} from '../js/drop-refresh.js';
import {adventureContextV4,quoteAdventureEffectsV4,payAdventureEffectsV4,adventureRarityWeights} from '../js/adventure-effects-v4.js';
import { GameSession } from '../js/save.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,returnToTown} from '../js/dungeon.js';
import {rollBattleLoot} from '../js/loot.js';
import {bulkDismantleYield,dismantle} from '../js/workshop.js';
import {makeGear} from '../js/character.js';
import {makeRare} from '../js/rare-species.js';
import {habitatRewardState,claimHabitatReward} from '../js/guild-habitat-rewards.js';
import {guildHabitatInfo,buyGuildHabitat} from '../js/guild-habitat.js';
import {STONE_V3 as S,STONE_MATERIALS,stoneV3Active,equipStone,imprintStone,luckStone,stoneEquipmentKind,rollClearStones,rollBattleStones,stoneSalvageRolls,guildStoneReward,guildStoneChoices,isAdventureStone} from '../js/adventure-stones-v3.js';

const data=await loadLiveData({materialCleanup:true,materialEconomyA:false}), nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const rng=(seed=77)=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const snapshot={worldVersion:2,affixDesignVersion:4,adventureStonesV3:true,dropRarityGeneration:1,dropLineupGeneration:data.dropRefreshRoleIdentityVersion,namedDropGeneration:2,mndAffixGeneration:1,onHitAffixGeneration:1,ordinaryRarityWeights:data.balance.loot_refresh.rarityFirst.ordinaryWeights};
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
test('公開データ全123地点・681敵・132素材・144指定と合法装備を照合',()=>{
 assert.ok(stoneV3Active(data));assert.equal(STONE_MATERIALS.length,132);assert.equal(Object.keys(S.enemy).length,681);assert.equal(Object.keys(S.site).length,123);assert.equal(Object.keys(S.targetFamily).length,144);
 for(const m of STONE_MATERIALS)assert.equal(data.materials.get(m.id).name,m.name);
 for(const id of ['star_luck_crystal_1','star_luck_crystal_2','star_luck_crystal_3','star_luck_crystal_4'])assert.ok(!data.materials.has(id));
 for(const n of nodes){
  const kinds=new Set(dropRefreshPool(data,n.rank).flatMap(row=>row.defs.map(stoneEquipmentKind)));
  assert.deepEqual([...kinds].sort(),[...S.kindsByStar[n.rank]].sort(),n.id);
  assert.ok(S.site[n.id].equip.every(([k])=>kinds.has(k)),n.id);
  for(const h of n.habitat){
   const p=S.enemy[h.id];if(!p)continue;assert.ok(p.equip.every(([k])=>kinds.has(k)),h.id);
   assert.equal(new Set(p.imprint.map(([k])=>k)).size,p.imprint.length);
  }
 }
});
test('★1〜12で対象魔石＋指定等級刻印石＋星運1個ずつ・Gを一括決済、三枠同時',()=>{
 for(let star=1;star<=12;star++){
  const n=nodes.find(n=>n.rank===star),g=fresh();g.gold=1e6;g.cleared={[n.id]:1};
  g.storage.materials={[equipStone('sword')]:2,[imprintStone('warrior',2)]:2,[luckStone(1)]:2};
  const sel=[{key:'precise',target:{category:'weapon',kind:'sword'}},{key:'enchant',target:'STR',stone:imprintStone('warrior',2)},{key:'rarity',stone:luckStone(1)}];
  const ctx=adventureContextV4(data,g,n.id),q=quoteAdventureEffectsV4(g,ctx,sel);
  assert.equal(q.gold,S.cost.equip[star-1]+S.cost.imprint[star-1]+S.cost.luck[star-1]);
  assert.deepEqual(q.materials,{[equipStone('sword')]:1,[imprintStone('warrior',2)]:1,[luckStone(1)]:1});
  const paid=payAdventureEffectsV4(g,ctx,sel,q);assert.equal(paid.game.gold,g.gold-q.gold);assert.equal(paid.effects[1].stoneGrade,2);assert.equal(paid.effects[2].stoneGrade,1);assert.equal(g.storage.materials[equipStone('sword')],2);
  assert.throws(()=>quoteAdventureEffectsV4(g,{...ctx,cleared:false},sel),/踏破済み/);
 }
 const g=fresh();g.gold=1e6;g.storage.materials={[equipStone('cloak')]:1};
 const ctx=adventureContextV4(data,g,nodes.find(n=>n.rank>=3).id);
 assert.deepEqual(quoteAdventureEffectsV4(g,ctx,[{key:'precise',target:{category:'cloak',kind:'cloak'}}]).materials,{[equipStone('cloak')]:1});
 assert.equal(adventureRarityWeights(12,0,[]),S.boost[0]);
});
test('全地点の実戦戦利品関数・希少種・賞金首、対象外素材や未討伐敵のドロップなし',()=>{
 for(const node of nodes){
  const g=fresh(),rand=rng(node.key.length+node.rank),h=node.habitat.find(h=>S.enemy[h.id]&&!h.id.startsWith('rare_'));
  for(let i=0;i<8;i++){
   const e={monsterId:h.id,hp:0},out=rollBattleLoot(data,g,node.id,1,[e],rand,{ruleSnapshot:snapshot});
   for(const {id} of out.materials)assert.ok(data.materials.has(id),node.id+':'+id);
   const rare=makeRare(node.id);if(rare){rare.hp=0;const loot=rollBattleLoot(data,g,node.id,1,[rare],rand,{ruleSnapshot:snapshot});assert.equal(loot.materials.filter(x=>x.id.startsWith('equipment_stone_')).reduce((n,x)=>n+x.count,0),1);assert.equal(loot.materials.filter(x=>x.id.startsWith('imprint_stone_')).reduce((n,x)=>n+x.count,0),1);}
  }
  const clear=rollClearStones(node.id,node.rank,true,[],()=>.999,{kind:S.kindsByStar[node.rank][0],family:'warrior'});
  assert.equal(clear[equipStone(S.kindsByStar[node.rank][0])],1);assert.equal(clear[imprintStone('warrior',0)],1);
 }
 assert.deepEqual(rollBattleStones(nodes[0].id,1,[],()=>0),{});
});
test('分解は装備種固定・実際の付与系統・星運の等級別独立抽選、見積は純粋',()=>{
 const g=fresh(),def=dropRefreshPool(data,1).find(r=>r.kind==='sword').defs[0];
 const gear=makeGear(g,def.id,{rarity:'origin',affixes:{STR:10,'ELEM_DMG:fire':8},affixContext:{designVersion:4}});g.storage.gear.push(gear);
 const rolls=stoneSalvageRolls(def,gear,'origin');assert.equal(rolls[0].id,equipStone('sword'));assert.ok(rolls[1].choices.every(([id])=>[imprintStone('warrior',2),imprintStone('element:fire',2)].includes(id)));assert.equal(rolls[2].choices[0][0],luckStone(2));
 const before=structuredClone(g);bulkDismantleYield(data,[gear]);assert.deepEqual(g,before);
 dismantle(data,g,gear,()=>0);assert.equal(g.storage.materials[equipStone('sword')],1);assert.equal(g.storage.materials[luckStone(2)],1);
});
test('全ギルド報酬370件・星運252個、観測時の素材選択・二重請求禁止',()=>{
 const g=fresh();g.gold=1e8;
 g.catalog={monsters:[...Object.keys(S.enemy)],defeats:Object.fromEntries(Object.keys(S.enemy).map(id=>[id,5]))};g.worldJourney.stones=data.worldRoutes.stones.map(s=>s.id);g.worldJourney.seen=nodes.map(n=>n.key);
 for(const n of nodes){buyGuildHabitat(data,g,n.id);g.cleared[n.id]=1;}
 const state=habitatRewardState(data,g);assert.equal(state.rows.length,370);
 let luck=0;for(const r of state.rows)for(const [id,n] of Object.entries(r.materials)){assert.ok(isAdventureStone(id));if(id.startsWith('star_luck_'))luck+=n;}
 assert.equal(luck,252);const r=state.rows.find(r=>r.complete&&r.choices?.length);
 assert.ok(r);const selected=r.choices.at(-1),before=g.storage.materials[selected]??0;
 claimHabitatReward(data,g,r.key,selected);assert.equal(g.storage.materials[selected],before+1);assert.throws(()=>claimHabitatReward(data,g,r.key,selected),/受取済/);
 assert.deepEqual(guildStoneReward('world:map1-20:complete'),{[luckStone(1)]:2,[luckStone(2)]:3});
});
test('実際の出発・保存・報酬精算・帰還でV3をピンし、初踏破素材を一度だけ保証',()=>{
 const g=fresh();g.gold=10000;g.storage.materials[equipStone('sword')]=2;
 const site='map1_grassland',sel=[{key:'precise',target:{category:'weapon',kind:'sword'}}];
 const session=new GameSession({storage:new Storage()});session.startNew(g);
 const q=quoteAdventureEffectsV4(g,adventureContextV4(data,g,site),sel);q.firstStoneChoice={kind:'sword',family:'warrior'};
 startRun(data,session,{dungeonId:site,worldStoneId:data.worldRoutes.startStone,stoneId:'00',seed:31,adventureSelection:sel,adventureQuote:q});
 assert.equal(session.run.adventureStonesV3,true);assert.equal(session.game.storage.materials[equipStone('sword')],1);
 while(session.run&&session.run.state!=='cleared'){
  if(session.run.state==='bounty_choice'){chooseWorldBounty(data,session,'skip',session.run.bountyEncounter.instanceId);continue;}
  if(session.run.pendingLoot.length){flushPendingLoot(data,session);continue;}
  startNextBattle(data,session);if(!session.run.battle)continue;
  // Settlement contract only; real combat is verified separately.
  session.run.battle.enemies.forEach(e=>e.hp=0);session.run.battle.result='win';afterBattle(data,session);
 }
 returnToTown(data,session);assert.equal(session.game.cleared[site],1);
 assert.ok(session.game.storage.materials[equipStone('sword')]>=2);assert.ok(session.game.storage.materials[imprintStone('warrior',0)]>=1);
});

test('実装の勝利素材抽選がV3の種類別確率と3等級比率に収束する',()=>{
 const n=nodes.find(n=>n.rank===1),id=n.habitat.find(h=>S.enemy[h.id]).id,rand=rng(113);
 const N=12000;
 for(const [i,role] of ['normal','strong','midboss','boss','bounty','rare'].entries()){
  let eq=0,im=0,lk=0;const grades=[0,0,0];
  for(let j=0;j<N;j++){
   const drops=rollBattleStones(n.id,1,role==='rare'?[]:[{id,role}],rand,role==='rare'?{id,reward:'crystal'}:null);
   for(const [k,v] of Object.entries(drops)){
    if(k.startsWith('equipment_stone_'))eq+=v;
    if(k.startsWith('imprint_stone_')){im+=v;grades[['low','mid','high'].findIndex(g=>k.endsWith('_'+g))]+=v;}
    if(k.startsWith('star_luck_'))lk+=v;
   }
  }
  assert.ok(Math.abs(eq/N-S.battleRates.equip[i])<.025,role+' equip');
  assert.ok(Math.abs(im/N-S.battleRates.imprint[i]*(role==='bounty'?2:1))<.04,role+' imprint');
  assert.ok(Math.abs(lk/N-S.battleRates.luck[i]*(['rare','bounty'].includes(role)?2:1))<.04,role+' luck');
  for(let g=0;g<3;g++)assert.ok(Math.abs(grades[g]/im-S.grade[0][i][g]/100)<.035,role+' grade '+g);
 }
});
