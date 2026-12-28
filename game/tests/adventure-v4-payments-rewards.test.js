import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {startRun,startNextBattle,afterBattle,updateAdventureCombatV4,incenseBuffs,flushPendingLoot,chooseWorldBounty} from '../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4,activeAdventureEffectsV4,starLuckCrystalId} from '../js/adventure-effects-v4.js';
import {installAdventureRewardsV4,STAR_LUCK_MATERIALS} from '../js/adventure-rewards-v4.js';
import {rollBattleLoot} from '../js/loot.js';
import {dropRefreshPool,dropRefreshRole} from '../js/drop-refresh.js';
import {crystalDropSnapshot,RARITY_CRYSTAL_IDS} from '../js/rarity-items.js?v=affix-transfer-1';
import {bulkDismantleYield,availableAlchemyRecipes} from '../verification/legacy-adventure-v3/workshop.js';
import {makeGear} from '../js/character.js';
import {rareHabitatId} from '../js/rare-species.js';
import {habitatRewardState,claimHabitatReward} from '../js/guild-habitat-rewards.js';
import {ADVENTURE_DESIGN_V4} from '../js/adventure-design-v4-data.js';
import {essenceGradeId,essenceGrade} from '../js/essence-grades.js?v=essence-refresh-1';
import {refreshEssenceRow} from '../js/drop-refresh-materials.js?v=step9-debug-cleanup-1';
import {materialsForEnemy} from '../js/loot.js';

const data=await loadLiveData({adventureStonesV3:false});
data.balance.loot_refresh.adventureV4={enabled:true};
installAdventureRewardsV4(data);
const site='map1_grassland';
const stock=()=>({mana_star_1:20,star_luck_crystal_1:10,...Object.fromEntries(Object.keys(ADVENTURE_DESIGN_V4.essenceNames).map(f=>[essenceGradeId(f,1),10]))});
class Storage {
  m=new Map();fail=false;
  getItem(k){return this.m.get(k)??null;}
  setItem(k,v){if(this.fail&&k==='englishQuest.save.v5')throw Error('fixture quota');this.m.set(k,String(v));}
  removeItem(k){this.m.delete(k);}
}
function session(){
  const storage=new Storage(),s=new GameSession({storage});
  const g=createNewGame(data,defaultPartySpecs(data));g.gold=10000;g.storage.materials=stock();g.cleared={[site]:1};
  s.startNew(g);return {s,storage};
}
const quote=(s,selection)=>quoteAdventureEffectsV4(s.game,adventureContextV4(data,s.game,site),selection);
const depart=(s,selection,q=quote(s,selection))=>startRun(data,s,{dungeonId:site,stoneId:'00',seed:198,adventureSelection:selection,adventureQuote:q});
const selection=[{key:'precise',target:{category:'weapon',kind:'sword'}},{key:'rarity'},{key:'status_guard',target:'dot',essence:'life'}];
const rng=(seed=123)=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
test('直接消費と3枠を実遠征に保存・再読込。探索と星運は固定、結界は3戦',()=>{
  const {s,storage}=session(),q=quote(s,selection),before=s.game.gold;
  depart(s,selection,q);
  assert.equal(s.game.gold,before-q.gold-data.worldRoutes.expeditionFee);
  assert.deepEqual(s.run.adventureLockedSlotsV4,['combat','combat2']);
  assert.equal(s.run.incense.combat3.battles,3);
  assert.equal(activeAdventureEffectsV4(s.run,site).length,2);
  assert.equal(activeAdventureEffectsV4(s.run,'map1_well').length,0);
  assert.deepEqual(incenseBuffs(s.run,1)['sresv4:poison'],[.4,9999]);
  assert.equal(incenseBuffs(s.run,1)['sresv4:sleep'],undefined);
  for(const [id,n] of Object.entries(q.materials))assert.equal(s.game.storage.materials[id],stock()[id]-n);
  const reopened=new GameSession({storage});
  assert.deepEqual(reopened.game,s.game);assert.deepEqual(reopened.run.adventurePaidV4,s.run.adventurePaidV4);
  startNextBattle(data,reopened);
  if(reopened.run.state==='bounty_choice')chooseWorldBounty(data,reopened,'skip',reopened.run.bountyEncounter.instanceId);
  assert.deepEqual(reopened.run.battle.incenseBuffs['sresv4:poison'],[.4,9999]);
  const offense={key:'offense',target:'physical'};
  assert.throws(()=>updateAdventureCombatV4(data,reopened,'combat3',offense,quote(reopened,[offense])),/戦闘の合間/);
  reopened.run.battle.enemies.forEach(e=>e.hp=0);reopened.run.battle.result='win';
  afterBattle(data,reopened);flushPendingLoot(data,reopened);
  assert.equal(reopened.run.incense.combat3.battles,2);
});
test('古い見積り、保存失敗、固定枠、重複で素材を消費しない。更新成功後だけ3戦へ戻す',()=>{
  const {s,storage}=session(),q=quote(s,selection),initial=structuredClone(s.game);
  assert.throws(()=>depart(s,[{key:'search',target:{category:'weapon'}}],q),/変わりました/);
  assert.deepEqual(s.game,initial);assert.equal(s.run,null);
  storage.fail=true;
  assert.throws(()=>depart(s,selection,q),/保存できない/);
  assert.deepEqual(s.game,initial);assert.equal(s.run,null);
  storage.fail=false;depart(s,selection,q);
  const entry={key:'offense',target:'physical'},offer=quote(s,[entry]),before=structuredClone(s.game);
  assert.throws(()=>updateAdventureCombatV4(data,s,'combat',entry,offer),/固定/);
  assert.deepEqual(s.game,before);
  storage.fail=true;
  assert.throws(()=>updateAdventureCombatV4(data,s,'combat3',entry,offer),/保存できなかった/);
  assert.deepEqual(s.game,before);assert.equal(s.run.incense.combat3.key,'sresv4:dot');
  storage.fail=false;updateAdventureCombatV4(data,s,'combat3',entry,offer);
  assert.deepEqual(incenseBuffs(s.run,1)['odmg:physical'],[.15,9999]);
  assert.equal(s.game.gold,before.gold-offer.gold);assert.equal(s.run.incense.combat3.battles,3);
});
test('敗北で旧スナップショットに戻る場合でも購入済み追加効果は返金しない',()=>{
  const {s}=session(),q=quote(s,selection),before=s.game.gold;
  depart(s,selection,q);
  startNextBattle(data,s);if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
  s.run.battle.result='lose';
  // A living party on round-limit defeat uses the rollback branch.
  afterBattle(data,s);
  assert.equal(s.run,null);assert.equal(s.game.gold,before-q.gold);
  for(const [id,n] of Object.entries(q.materials))assert.equal(s.game.storage.materials[id],stock()[id]-n);
});
test('全★戦利品に旧晶石・粉なし。旧6種を同帯に合算し、晶石希少種は2個確定',()=>{
  assert.equal(availableAlchemyRecipes(data,{}).length,0);
  assert.ok([...data.items.values()].every(x=>!x.alchemyV2));
  for(const mat of STAR_LUCK_MATERIALS)assert.equal(data.materials.get(mat.id).name,mat.name);
  for(let star=1;star<=12;star++){
    const node=data.worldRoutes.nodes.find(n=>n.rank===star&&!n.pending);
    const normal=node.habitat.find(({id})=>dropRefreshRole(data,{monsterId:id})==='normal')??node.habitat[0];
    const game=createNewGame(data,defaultPartySpecs(data));
    const rates=Object.fromEntries(RARITY_CRYSTAL_IDS.map(id=>[id,[1,1,1]]));
    const snapshot={worldVersion:2,affixDesignVersion:4,dropRarityGeneration:1,dropLineupGeneration:data.dropRefreshRoleIdentityVersion,
      namedDropGeneration:2,rarityCrystalDrops:rates,ordinaryRarityWeights:data.balance.loot_refresh.rarityFirst.ordinaryWeights};
    const draw=rollBattleLoot(data,game,node.id,1,[{monsterId:normal.id}],rng(star),{ruleSnapshot:snapshot});
    assert.equal(draw.materials.find(x=>x.id===starLuckCrystalId(star))?.count,25);
    assert.ok(draw.materials.every(x=>x.id!=='enchant_powder'&&!RARITY_CRYSTAL_IDS.includes(x.id)));
    const rare=rollBattleLoot(data,game,node.id,1,[{monsterId:'rare_jewel',rare:{reward:'crystal'},hp:0}],rng(star),{ruleSnapshot:snapshot});
    assert.deepEqual(rare.materials,[{id:starLuckCrystalId(star),count:2}]);
    const def=dropRefreshPool(data,star)[0].defs[0],rarities=['epic','legendary','artifact','origin'];
    const gear=rarities.map(rarity=>makeGear(game,def.id,{rarity,effectSchema:2,affixContext:{designVersion:4}}));
    const y=bulkDismantleYield(data,gear);
    assert.deepEqual(y.crystalRolls,[.05,.08,.12,.15].map(chance=>({id:starLuckCrystalId(star),chance})));
  }
});
test('エッセンス増加は20pt加算・90%上限、他地点に持ち越さない',()=>{
  const node=data.worldRoutes.nodes.find(n=>n.id===site),enemy=node.habitat.map(x=>({monsterId:x.id})).find(e=>refreshEssenceRow(data,e.monsterId,1,dropRefreshRole(data,e))?.chance<.9);
  assert.ok(enemy);
  const row=refreshEssenceRow(data,enemy.monsterId,1,dropRefreshRole(data,enemy));
  const roll=(p)=>{const seq=[0,p];return ()=>seq.shift()??p;};
  const base={affixDesignVersion:4,worldVersion:2,adventureSiteV4:site,adventureEffectsV4:[]};
  const boosted={...base,adventureEffectsV4:[{key:'essence_gain'}]};
  const sample=(snap,p)=>materialsForEnemy(data,site,enemy,roll(p),0,snap).some(x=>x.id===row.id);
  const probe=(row.chance+Math.min(row.chance+.2,.9))/2;
  assert.equal(sample(base,probe),false);assert.equal(sample(boosted,probe),true);
  assert.equal(sample({...boosted,adventureSiteV4:'map1_well'},probe),false);
  assert.equal(sample(boosted,.91),false);
});
test('図鑑の地点・MAP・全体報酬は最高★帯の晶石へ一度だけ置換',()=>{
  const g=createNewGame(data,defaultPartySpecs(data)),state=habitatRewardState(data,g);
  assert.ok(state.rows.length>10);
  for(const row of state.rows)for(const id of Object.keys(row.materials))assert.ok(id.startsWith('star_luck_crystal_'));
  assert.deepEqual(state.worldAll.materials,{star_luck_crystal_4:18});
});

test('V4図鑑報酬を実際に受け取り、旧晶石を配らず重複受取も拒否',()=>{
  const g=createNewGame(data,defaultPartySpecs(data));
  const node=data.worldRoutes.nodes.find(n=>n.id===site);
  g.habitatPurchases=[site];
  g.catalog??={};g.catalog.monsters=[...node.habitat.map(row=>row.id)];
  const rare=rareHabitatId(data,site);if(rare)g.catalog.monsters.push(rare);
  const reward=habitatRewardState(data,g).rows.find(row=>row.key===`site:${site}:observe`);
  assert.ok(reward.complete);
  const prior=g.gold;
  assert.ok(claimHabitatReward(data,g,reward.key).some(row=>row.id===starLuckCrystalId(1)));
  assert.equal(g.storage.materials[starLuckCrystalId(1)],2);
  assert.equal(g.gold,prior+reward.gold);
  assert.throws(()=>claimHabitatReward(data,g,reward.key),/受取済み/);
});

test('V4の全4帯・MAP/世界完了報酬を受け取れる',()=>{
  const g=createNewGame(data,defaultPartySpecs(data)),nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
  g.worldJourney.seen=nodes.map(n=>n.key);
  g.habitatPurchases=nodes.map(n=>n.id);
  g.cleared=Object.fromEntries(nodes.map(n=>[n.id,1]));
  const ids=new Set(nodes.flatMap(n=>[...n.habitat.map(row=>row.id),rareHabitatId(data,n.id)].filter(Boolean)));
  g.catalog={monsters:[...ids],defeats:Object.fromEntries([...ids].map(id=>[id,5]))};
  const targets=[1,3,5,9].map(star=>`site:${nodes.find(n=>n.rank===star).id}:complete`);
  targets.push('map:20:complete','world:map1-20:complete');
  for(const key of targets){
    const row=habitatRewardState(data,g).rows.find(r=>r.key===key);
    assert.ok(row?.complete,key);
    const expected=Object.entries(row.materials);
    const before={...g.storage.materials};
    const awards=claimHabitatReward(data,g,key);
    for(const [id,count] of expected){
      assert.ok(id.startsWith('star_luck_crystal_'));
      assert.equal(g.storage.materials[id],(before[id]??0)+count);
      assert.ok(awards.some(a=>a.id===id&&a.count===count));
    }
    assert.throws(()=>claimHabitatReward(data,g,key),/受取済み/);
  }
  assert.ok([...Array(4)].every((_,i)=>g.storage.materials['star_luck_crystal_'+(i+1)]>0));
  assert.ok(Object.keys(g.storage.materials).every(id=>!RARITY_CRYSTAL_IDS.includes(id)));
});
