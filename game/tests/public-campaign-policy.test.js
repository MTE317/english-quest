import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,updateAdventureCombatV4} from '../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../js/adventure-effects-v4.js';
import {jewelPayment} from '../js/material-economy-a.js';
import {publicEquipmentFocus,campaignFocusMode,publicDepartureSelection,campaignStopSatisfied,observedArenaGates,bountyDecision,campaignCommonStoneRecipes} from '../verification/magic-b7/public-campaign-policy.mjs';
import {JOB_ARENA_TIERS} from '../js/arena-jobs.js';
import {matchesDropFocus} from '../js/fixed-equipment-focus.js';

const d=await loadPublicGameData();
const node=d.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
const fresh=()=>createNewGame(d,defaultPartySpecs(d));
const policy={mode:'standard',slots:3,budget:.2,tough:true,progression:false};

test('旧装備絞り込み比較用ヘルパーは実★だけの合法対象を選ぶ',()=>{
 const g=fresh();
 for(const star of Array.from({length:12},(_,i)=>i+1)){
  const site=d.worldRoutes.nodes.find(n=>n.rank===star&&!n.pending);
  const row=d.fixedEquipmentCatalog.atStar(star).find(r=>r.category==='weapon');
  const exact=publicEquipmentFocus(d,site,{kind:row.subtype,weaponStar:star-1,quality:0});
  assert.equal(exact.mode,'precise');
  assert(matchesDropFocus(row,exact));
  const missing=publicEquipmentFocus(d,site,{kind:'not-a-weapon',weaponStar:0,quality:0});
  assert.deepEqual(missing,{mode:'category',category:'weapon'});
  assert.equal(publicEquipmentFocus(d,site,{enabled:false}),null);
 }
 const none=publicDepartureSelection(d,g,node,{...policy,mode:'none'});
 assert.deepEqual(none.chosen,[]);
 assert.deepEqual(none.quote.materials,{});
 assert.equal(none.quote.gold,0);
});

test('現行公開版の自然進行は廃止済み装備絞り込みを要求しない',()=>{
 const live={publicCampaign:true,fixedRelease:true};
 assert.equal(campaignFocusMode(live),'none');
 assert.equal(campaignFocusMode({...live,requested:'none'}),'none');
 assert.throws(()=>campaignFocusMode({...live,requested:'auto'}),/廃止済み/);
 // Historical verification policy remains available in a non-public fixture.
 assert.equal(campaignFocusMode({publicCampaign:false,fixedRelease:true}),'auto');
});

test('公開版の追加効果だけを既存素材・残金で見積り、出発時に一度だけ支払い固定する',()=>{
 // Isolated payment fixture: no synthetic fixture enters a campaign balance result.
 const g=fresh();g.gold=100000;
 const ctx=adventureContextV4(d,g,node.id);
 assert(ctx.hasMonster&&ctx.hasBounty);
 const required=jewelPayment(node.rank,'offense','physical'),bounty=jewelPayment(node.rank,'bounty');
 const unaffordable=publicDepartureSelection(d,g,node,policy);
 assert(!unaffordable.chosen.some(e=>e.key==='offense'));
 g.storage.materials[required.id]=required.count;g.storage.materials[bounty.id]=bounty.count;
 const result=publicDepartureSelection(d,g,node,policy);
 assert.deepEqual(result.chosen.map(e=>e.key),['offense','monster','bounty']);
 assert.deepEqual(result.quote.materials,{[required.id]:required.count,[bounty.id]:bounty.count});
 assert.deepEqual(quoteAdventureEffectsV4(g,ctx,result.chosen),result.quote);
 assert.equal(publicDepartureSelection(d,g,node,{...policy,budget:0}).chosen.length,0);
 assert.equal(publicDepartureSelection(d,g,node,{...policy,slots:1}).chosen.length,1);
 assert.equal(g.storage.materials[required.id],required.count);
 const session=new GameSession({storage:new MemoryStorage()});
 assert(session.startNew(g));
 const focus=publicEquipmentFocus(d,node,{kind:'sword',weaponStar:0,quality:0});
 const before=session.game.gold;
 startRun(d,session,{dungeonId:node.id,stoneId:'00',seed:1,worldStoneId:d.worldRoutes.startStone,
   adventureSelection:result.chosen,adventureQuote:result.quote,equipmentFocus:focus});
 assert.equal(session.run.equipmentFocus,undefined);
 assert.equal(session.run.fixedEquipmentDropSite.focus,undefined);
 assert.equal(session.game.gold,before-result.quote.gold-d.worldRoutes.expeditionFee);
 assert.equal(session.game.storage.materials[required.id]??0,0);
 assert.equal(session.game.storage.materials[bounty.id]??0,0);
 assert.equal(session.run.incense.combat.untilClear,node.id);
 assert.throws(()=>updateAdventureCombatV4(d,session,'combat2',{key:'offense',target:'physical'},result.quote),/出発前/);
});

test('★12地域ボス目標を★3到達で達成扱いにしない',()=>{
 assert.equal(campaignStopSatisfied({finalBossStar:3},'first-regional-3'),true);
 assert.equal(campaignStopSatisfied({finalBossStar:3},'first-regional-12'),false);
 assert.equal(campaignStopSatisfied({finalBossStar:12},'first-regional-12'),true);
 assert.equal(campaignStopSatisfied({finalBossStar:12,endgameMainCleared:false},'map20-main'),false);
 assert.throws(()=>campaignStopSatisfied({},'typo'));
});

test('闘技場の保存対象は実際の前提踏破を使い、前階級の未制覇を消さない',()=>{
 const g=fresh(),before=structuredClone(g.unlockedJobs);
 assert.deepEqual(observedArenaGates(d,g),[]);
 // Controlled unit-test fixture only: verify the same admission predicate
 // consumed by the game, not a claim of natural victory.
 g.cleared[JOB_ARENA_TIERS[1].gateSiteId]=1;
 const observed=observedArenaGates(d,g);
 const second=observed.find(x=>x.id==='job_arena_2');
 assert.equal(second.gate.bossDefeated,true);
 assert.equal(second.gate.previousCleared,false);
 assert.equal(second.gate.available,false);
 assert(observed.some(x=>x.id==='champion_arena_2'&&x.gate.available));
 assert.deepEqual(g.unlockedJobs,before);
});

test('賞金首の選択方策は自分の装備・消耗だけを見て事前に確定する',()=>{
 const party=Array.from({length:6},()=>({hpRatio:1,mpRatio:1,weaponStar:2,bodyStar:1,disabled:false}));
 const decide=(mode='safe')=>bountyDecision(mode,{star:2,party});
 assert.equal(decide().choice,'challenge');
 assert.equal(decide('skip').choice,'skip');
 party[2].hpRatio=.1;
 assert.equal(decide().reason,'member_hp');
 assert.equal(decide('all').choice,'challenge');
 party[2].hpRatio=1;
 for(const p of party)p.mpRatio=.5;
 assert.equal(decide().reason,'party_mp');
 for(const p of party)p.mpRatio=1;
 for(const p of party.slice(0,3))p.weaponStar=1;
 assert.equal(decide().reason,'weapon_star');
 for(const p of party)p.weaponStar=2;
 for(const p of party.slice(0,3))p.bodyStar=0;
 assert.equal(decide().reason,'body_star');
 assert.throws(()=>decide('unknown'));
});

test('現行の自然進行は帰還済み★で解放した魔石だけを制作見積りの候補にする',async()=>{
 const {magicStoneCatalog}=await import('../js/magic-stone-catalog.js');
 const {magicStoneContext}=await import('../js/magic-stone-town.js');
 const {quoteMagicStoneCraft}=await import('../js/magic-stone-transactions.js');
 const {magicStoneRecipeUnlocked}=await import('../js/magic-stone-unlocks.js');
 const g=fresh(), context=magicStoneContext(d,g);
 assert.equal(context.enforceRecipeProgress,true);
 assert.equal(context.star,1);
 const candidates=campaignCommonStoneRecipes(magicStoneCatalog,context,{newMagic:true});
 const all=magicStoneCatalog.listItems().filter(x=>x.group==='all'&&x.cost===1);
 assert.ok(candidates.length>0&&candidates.length<all.length);
 for(const item of all){
   assert.equal(candidates.includes(item),magicStoneRecipeUnlocked(context,context.recipes.get(item.itemId)));
 }
 for(const item of candidates)assert.doesNotThrow(()=>quoteMagicStoneCraft(g,context,{itemId:item.itemId,recipeIndex:0,qty:1}));
});

test('戦利品探索の自然進行方策は実在庫のみを見積り、素材不足なら未使用',async()=>{
 const {LOOT_SEARCH_MATERIAL_IDS,lootSearchCost}=await import('../js/loot-search.js');
 const g=fresh();
 const mode={...policy,mode:'loot-search'};
 assert.deepEqual(publicDepartureSelection(d,g,node,mode).chosen,[]);
 const id=LOOT_SEARCH_MATERIAL_IDS[0];g.storage.materials[id]=14;
 const before=structuredClone(g);
 const result=publicDepartureSelection(d,g,node,mode);
 assert.deepEqual(result.chosen,[{key:'loot_search'}]);
 assert.equal(result.quote.gold,0);
 assert.equal(result.quote.materials[id],lootSearchCost(1));
 assert.deepEqual(g,before);
});
