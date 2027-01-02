import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData,loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {mintFixedEquipmentBatch,makeFixedEquipmentGear,fixedEquipmentPerformance} from '../js/fixed-equipment.js?v=fixed-equipment-v1';
import {assertFixedParty,fixedSiteForNode,rollFixedRareEquipment,fixedVictoryEquipmentDescriptors} from '../js/fixed-equipment-acquisition.js?v=loot-search-1';
import {rollFixedEquipmentDrops} from '../js/fixed-equipment-drops.js?v=loot-search-1';
import {rollBattleLoot} from '../js/loot.js';
import {CRAFT_DROP_ROWS} from '../js/crafting-loot-v1-data.js';
import {visibleEquipmentRecipes,defaultEquipmentChoice,quoteEquipmentCraft,executeEquipmentCraft} from '../js/crafting-recipes-v1.js';
import {bulkSellTargets,bulkSellQuote,sellGearMany} from '../js/bulk-gear-selling.js?v=collection-xp-d-1';
import {sellPrice} from '../js/town.js?v=collection-xp-d-1';
import {fixedGearView} from '../js/ui/fixed-equipment-bridge.js?v=collection-xp-d-1';
import {fixedGearHeading,fixedGearDetails} from '../js/ui/fixed-gear-card.js?v=equipment-names-magic-1';
import {fixedCatalogView,fixedDisposalView} from '../js/ui/new-equipment-view.js';
import {CRAFTING_BASE_ROWS} from '../js/crafting-no-quality-v1-data.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
const flags={fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true};
const dp=loadLiveData({...flags,craftingNoQualityV1:true}),previous=loadLiveData(flags);
const gp=d=>createNewGame(d,defaultPartySpecs(d));
test('all 1499 models expose approved design base, not legacy quality 0; unchanged traits and recipes',async()=>{
  const [d,old,live]=await Promise.all([dp,previous,loadPublicGameData()]);
  assert.equal(d.fixedEquipmentCatalog.size,1499);assert.equal(old.fixedEquipmentCatalog.size,1499);assert.equal(live.fixedEquipmentCatalog.size,1457);
  assert.equal(d.craftingNoQualityV1,true);assert.equal(old.craftingNoQualityV1,undefined);
  const g=gp(d),initial=g.nextUid,approved=new Map(CRAFTING_BASE_ROWS);let changed=0;
  for(const row of d.fixedEquipmentCatalog.models){
    const ref=old.fixedEquipmentCatalog.get(row.id);
    assert.equal(row.qualityBase.length,1);assert.deepEqual(row.qualityBase[0],approved.get(row.id));
    if(!row.bossUnique){assert.notDeepEqual(row.qualityBase[0],ref.qualityBase[0]);changed++;}else assert.deepEqual(row.qualityBase[0],ref.qualityBase[0]);
    assert.deepEqual(row.fixed,ref.fixed);
    const current=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,row.id);
    const p=fixedEquipmentPerformance(d.fixedEquipmentCatalog,current);
    assert.equal(p.noQuality,true);assert.equal(p.quality,0);
    assert.throws(()=>makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,row.id,1),/品質/);
    assert.throws(()=>fixedEquipmentPerformance(d.fixedEquipmentCatalog,{...current,quality:1}),/品質/);
    if(!row.bossUnique)assert.equal(ref.qualityBase.length,4);
  }
  assert.equal(g.nextUid,initial+1499);assert.equal(changed,1457);
  // Catalog exposes get(), not a size property. Verify all 738 actual
  // recipes rather than accidentally comparing undefined with undefined.
  const stones=magicStoneCatalog.listItems();
  assert.equal(stones.length,738);
  for(const {itemId} of stones){
    const current=d.magicStoneRecipesV1.get(itemId);
    assert.ok(current);
    assert.deepEqual(current,old.magicStoneRecipesV1.get(itemId));
    assert.deepEqual(current,live.magicStoneRecipesV1.get(itemId));
  }
  assert.equal(d.materials.size,old.materials.size);
  const oldGame=gp(old);
  const ordinary=old.fixedEquipmentCatalog.models.find(r=>!r.bossUnique);
  assert.equal(makeFixedEquipmentGear(old.fixedEquipmentCatalog,oldGame,ordinary.id,3).quality,3);
});
test('new save profile and invalid-quality batches: no mutation of old saves, no silent downgrade, valid reload',async()=>{
  const [d,old]=await Promise.all([dp,previous]);const g=gp(d),o=gp(old);
  const before=structuredClone(o),beforeNew=structuredClone(g);
  assert.throws(()=>normalizeGame(d,o),/専用/);assert.deepEqual(o,before);
  assert.throws(()=>normalizeGame(old,g),/専用/);assert.deepEqual(g,beforeNew);
  const row=d.fixedEquipmentCatalog.models[0],uid=g.nextUid;
  assert.throws(()=>mintFixedEquipmentBatch(d.fixedEquipmentCatalog,g,[{id:row.id,quality:0},{id:row.id,quality:3}]));assert.equal(g.nextUid,uid);
  const bad=structuredClone(g);bad.party[0].equip.weapon.quality=1;assert.throws(()=>assertFixedParty(d,bad));
  const storage=new Map(),ss={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
  const sess=new GameSession({storage:ss});assert.equal(sess.startNew(g),true);normalizeSessionGame(d,sess);
  const reloaded=new GameSession({storage:ss});normalizeSessionGame(d,reloaded);
  assert.equal(reloaded.game.craftingNoQualityV1,true);assertFixedParty(d,reloaded.game);
  const snapshot=[...storage];const wrong=new GameSession({storage:ss});
  assert.throws(()=>normalizeSessionGame(old,wrong),/専用/);assert.deepEqual([...storage],snapshot);
});
test('both ordinary and unique craft, exact price, and star-only batch selling retain UID/lock safeguards',async()=>{
  const d=await dp,g=gp(d);g.gold=1e8;g.magicStoneRecipeProgress={star:12,pendingFrom:null};
  g.storage.materials=Object.fromEntries([...d.materials.keys()].map(k=>[k,1000]));
  const recipes=visibleEquipmentRecipes(d,g);
  assert.equal(recipes.length,1499);
  const a=recipes.find(r=>!r.model.bossUnique),b=recipes.find(r=>r.model.bossUnique);
  for(const r of [a,b]){
    let c=defaultEquipmentChoice(d,g,r.id);c={...c,qty:2};
    const q=quoteEquipmentCraft(d,g,c),before=g.nextUid;
    executeEquipmentCraft(d,g,c,q.token);
    const held=g.storage.gear.filter(x=>x.id===r.id);assert.ok(held.length>=2);
    assert.equal(held.at(-1).quality,0);assert.equal(g.nextUid,before+2);
    held.at(-1).locked=true;
  }
  const stars=[a.star,b.star],filter={stars,qualities:[3]}; // hidden quality filter cannot affect no-quality mode
  const targets=bulkSellTargets(d,g,filter);assert.ok(targets.length>=2);
  assert.ok(targets.every(x=>x.quality===0&&!x.locked));
  const q=bulkSellQuote(d,targets);
  assert.equal(q.total,targets.reduce((s,x)=>s+sellPrice(d,x),0));
  const gold=g.gold;assert.equal(sellGearMany(d,g,filter,q).total,q.total);assert.equal(g.gold,gold+q.total);
  assert.ok(g.storage.gear.some(g=>g.locked));assertFixedParty(d,g);
});
test('direct loot and rare direct gear disabled without RNG; staged real victory is materials only; mismatched expedition rejected',async()=>{
  const d=await dp,g=gp(d),cat=d.fixedEquipmentCatalog;
  const unexpected=()=>{throw Error('old loot RNG must not be called');};
  assert.deepEqual(rollFixedEquipmentDrops(cat,{star:1,role:'boss'},unexpected),[]);
  assert.deepEqual(rollFixedRareEquipment(cat,1,unexpected),[]);
  assert.deepEqual(fixedVictoryEquipmentDescriptors(cat,{},'x',1,['boss'],unexpected,{rareEquipment:true}),[]);
  assert.deepEqual(d.previewFixedEquipmentDrops({star:1,role:'boss'},unexpected),[]);
  const [id,star]=CRAFT_DROP_ROWS[0],site=d.worldRoutes.nodes.find(n=>n.rank===star&&!n.pending).id;
  const run={fixedEquipmentSchema:g.fixedEquipmentSchema,fixedEquipmentDropSite:fixedSiteForNode(star,site),affixDesignVersion:4,adventureSiteV4:site,adventureEffectsV4:[],craftingLootV1:true,bossCraftingV1:true,craftingNoQualityV1:true};
  const options={ruleSnapshot:run,equipmentRng:()=>0,magicRng:()=>0};
  const before=g.nextUid,loot=rollBattleLoot(d,g,site,1,[{monsterId:id,hp:0,statuses:{}}],()=>0,options);
  assert.deepEqual(loot.gear,[]);assert.ok(loot.materials.length>0);assert.equal(g.nextUid,before);
  assert.throws(()=>rollBattleLoot(d,g,site,1,[{monsterId:id,hp:0}],()=>0,{...options,ruleSnapshot:{...run,craftingNoQualityV1:false}}));
});
// DOM contract: actual cards/details and disposal view, no quality label or
// stale filter. The public/previous profile keeps its old display.
class FakeNode{
  constructor(tag,text=''){this.tagName=tag;this.attrs={};this.children=[];this.text=text;this.listeners={};}
  setAttribute(k,v){this.attrs[k]=String(v);}
  addEventListener(k,v){this.listeners[k]=v;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  get textContent(){return this.text+this.children.map(c=>c.textContent??String(c)).join('');}
  get dataset(){return {};}
}
test('gear cards/details, equipment catalog and disposal view hide quality, old profile unchanged',async()=>{
  const [d,old]=await Promise.all([dp,previous]),g=gp(d),o=gp(old),row=d.fixedEquipmentCatalog.models[0];
  const item=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,row.id),prev=makeFixedEquipmentGear(old.fixedEquipmentCatalog,o,row.id);
  g.storage.gear.push(item);o.storage.gear.push(prev);g.catalog.gear=[row.id];
  const oldDoc=globalThis.document,oldNode=globalThis.Node;
  globalThis.Node=FakeNode;globalThis.document={createElement:t=>new FakeNode(t),createTextNode:t=>new FakeNode('#text',t)};
  try{
    const view=fixedGearView(d,item),ov=fixedGearView(old,prev);
    const heading=fixedGearHeading(view),detail=fixedGearDetails(d,view,{versions:[view]});
    const catalog=fixedCatalogView(d,g,{star:row.star,page:0}),disposal=fixedDisposalView(d,g,{quality:'3',page:0},()=>{});
    for(const n of [heading,detail,catalog,disposal])assert.ok(!n.textContent.includes('品質'));
    assert.ok(disposal.textContent.includes('1個'));
    assert.ok(fixedGearHeading(ov).textContent.includes('品質 +0'));
    assert.ok(fixedDisposalView(old,o,{page:0},()=>{}).textContent.includes('品質'));
    const all=n=>[n,...n.children.flatMap(c=>c instanceof FakeNode?all(c):[])];
    assert.ok(!all(disposal).some(n=>n.attrs['aria-label']==='処分対象品質'));
  }finally{globalThis.document=oldDoc;globalThis.Node=oldNode;}
});
import {worldEntries} from '../js/world-journey.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
test('actual departure and battle restart keep the new-save and reward rules pinned',async()=>{
  const [d,old]=await Promise.all([dp,previous]),g=gp(d);g.gold=1e6;
  const storage=new Map(),ss={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
  const session=new GameSession({storage:ss});session.startNew(g);normalizeSessionGame(d,session);
  const site=worldEntries(d,session.game,d.worldRoutes.startStone)[0];assert.ok(site);
  startRun(d,session,{dungeonId:site.id,worldStoneId:d.worldRoutes.startStone,seed:42,quizState:{},adventureSelection:[],itemCarrySelection:{}});
  assert.equal(session.run.craftingNoQualityV1,true);assert.equal(session.run.craftingLootV1,true);assert.equal(session.run.bossCraftingV1,true);
  assert.equal(session.run.snapshot.craftingNoQualityV1,true);
  const reload=new GameSession({storage:ss});normalizeSessionGame(d,reload);
  assert.equal(reload.run.craftingNoQualityV1,true);
  for(const flag of ['craftingLootV1','bossCraftingV1']){
    const broken=structuredClone(reload.run),copy=structuredClone(reload.game),before=structuredClone(copy);
    delete broken[flag];assert.throws(()=>normalizeGame(d,copy,broken),/スナップショット/);assert.deepEqual(copy,before);
  }
  startNextBattle(d,reload);assert.ok(reload.run.battle);
  const again=new GameSession({storage:ss});normalizeSessionGame(d,again);
  assert.ok(again.run.battle);assert.equal(again.run.craftingNoQualityV1,true);
  const before=[...storage];const wrong=new GameSession({storage:ss});
  assert.throws(()=>normalizeSessionGame(old,wrong),/専用/);assert.deepEqual([...storage],before);
});
