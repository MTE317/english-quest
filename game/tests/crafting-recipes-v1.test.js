import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData,loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {visibleEquipmentRecipes,unlockedEquipmentRoutes,equipmentRecipe,defaultEquipmentChoice,
  quoteEquipmentCraft,executeEquipmentCraft,setEquipmentCraftTarget,equipmentCraftTarget,
  normalizeEquipmentCraftTarget,equipmentEverCrafted,targetMaterialRequirements,targetMaterialConflicts,planCraftLootSearchPayment} from '../js/crafting-recipes-v1.js';
import {SEARCH_ROWS,RARE_SOURCE_SITES} from '../js/crafting-recipe-support-v1-data.js';
import {CRAFT_DROP_ROWS} from '../js/crafting-loot-v1-data.js';
import {magicMaterialPresentation} from '../js/ui/magic-material-disclosure.js';
import {adventureContextV4,quoteAdventureEffectsV4,payAdventureEffectsV4,commitAdventurePaymentV4,retainAdventurePaymentV4} from '../js/adventure-effects-v4.js';
import {fixedStockRows} from '../js/ui/new-equipment-view.js';
import {catalogMonster} from '../js/monster-catalog.js';
import {craftingMonsterDropsAtSite,siteUncollectedMaterials} from '../js/ui/unique-material-hints.js';
import {materialCatalogRows} from '../js/ui/material-catalog-view.js';
import { MAGIC_STONE_RECIPES } from '../js/magic-stone-recipe-data.js';
import { magicStoneContext } from '../js/magic-stone-town.js';
import { quoteMagicStoneCraft,planMagicStoneCommand } from '../js/magic-stone-transactions.js';
import { sellStack } from '../js/shop-selling.js';
import {equipmentCraftingWorkshop} from '../js/ui/equipment-crafting-view.js';

const dataPromise=loadLiveData({fixedEquipmentPublicRelease:true,craftingLootV1:true});
const progress=(game,star)=>{game.magicStoneRecipeProgress={star,pendingFrom:null};};
const gameFor=data=>createNewGame(data,defaultPartySpecs(data));
const choice=(id,r,o,qty=1)=>({itemId:id,routeId:r.id,optionId:o.id,qty});
const fill=(game,ids,count=100)=>{game.gold=100000000;game.storage.materials=Object.fromEntries(ids.map(id=>[id,count]));};
const flat=recipes=>recipes.flatMap(e=>e.routes.flatMap(r=>r.options.map(o=>({e,r,o}))));

test('live registration: 1457 gear IDs and all 3605 options; advancement visibility AND first retained acquisition',async()=>{
  const data=await dataPromise, game=gameFor(data),live=await loadPublicGameData();
  assert.equal(live.craftingRecipesV1,undefined);
  assert.deepEqual(visibleEquipmentRecipes(live,game),[]);
  for(let star=1;star<=12;star++){
    progress(game,star);
    const visible=visibleEquipmentRecipes(data,game);
    assert.ok(visible.every(e=>e.star<=star));
    assert.equal(visible.length,data.fixedEquipmentCatalog.models.filter(e=>e.star<=star).length);
  }
  const advances=data.fixedEquipmentCatalog.models.flatMap(m=>equipmentRecipe(m.id).routes.filter(r=>r.type==='advance').map(r=>({id:m.id,r})));
  assert.equal(advances.length,194);
  for(const {id,r} of advances){
    const game=gameFor(data);progress(game,r.sourceStar);game.storage.materials={};game.discoveredMaterials={};
    assert.equal(unlockedEquipmentRoutes(data,game,id).some(x=>x.id===r.id),false);
    for(const o of r.options){
      game.discoveredMaterials={[o.unlockMaterialId]:true};
      assert.deepEqual(unlockedEquipmentRoutes(data,game,id).find(x=>x.id===r.id).options.map(x=>x.id),r.options.filter(x=>x.unlockMaterialId===o.unlockMaterialId).map(x=>x.id));
      if(r.sourceStar>1){progress(game,r.sourceStar-1);assert.equal(unlockedEquipmentRoutes(data,game,id).length,0);progress(game,r.sourceStar);}
      game.discoveredMaterials={};game.storage.materials={[o.unlockMaterialId]:1};
      assert.ok(unlockedEquipmentRoutes(data,game,id).some(x=>x.id===r.id));game.storage.materials={};
    }
  }
  progress(game,12);fill(game,[...data.materials.keys()]);
  const rows=visibleEquipmentRecipes(data,game);assert.equal(rows.length,1457);
  assert.equal(flat(rows).length,3605);
  for(const {e,r,o} of flat(rows)){
    const q=quoteEquipmentCraft(data,game,choice(e.id,r,o,2));
    assert.equal(q.gold,r.gold*2);
    assert.deepEqual(q.payments,Object.fromEntries(o.ingredients.map(m=>[m.id,m.qty*2])));
    assert.ok(q.affordable);
  }
  for(const e of rows){
    const def=defaultEquipmentChoice(data,game,e.id),q=quoteEquipmentCraft(data,game,def);
    assert.ok(q.affordable);
    if(e.routes.some(r=>r.options.some(o=>!o.ingredients.some(m=>m.id.startsWith('ms_unique_')))))assert.ok(!q.materials.some(m=>m.id.startsWith('ms_unique_')));
  }
});

test('exact quote, MAX, batch quality 0, stale quote rollback, target set/clear and retained history',async()=>{
  const data=await dataPromise, game=gameFor(data);fill(game,[...data.materials.keys()],10);
  const e=visibleEquipmentRecipes(data,game).find(e=>e.routes.some(r=>r.type==='special'));
  const r=e.routes[0],o=r.options[0],c=choice(e.id,r,o,2);
  setEquipmentCraftTarget(data,game,c);const before=structuredClone(game),q=quoteEquipmentCraft(data,game,c);
  assert.equal(q.maxCraftable,Math.min(...o.ingredients.map(m=>Math.floor(10/m.qty))));
  assert.throws(()=>executeEquipmentCraft(data,game,c,'stale'));assert.deepEqual(game,before);
  assert.throws(()=>quoteEquipmentCraft(data,game,{...c,qty:0}));
  assert.throws(()=>quoteEquipmentCraft(data,game,{...c,qty:1001}));
  const invalid={...c,optionId:'wrong'};assert.throws(()=>quoteEquipmentCraft(data,game,invalid));
  const result=executeEquipmentCraft(data,game,c,q.token);
  assert.equal(result.gear.length,2);assert.ok(result.gear.every((g,i)=>g.quality===0&&g.uid===before.nextUid+i&&g.id===e.id));
  assert.equal(game.gold,before.gold-q.gold);assert.equal(game.nextUid,before.nextUid+2);
  assert.equal(game.craftingTargetV1,null);
  for(const [id,n] of Object.entries(q.payments)){assert.equal(game.storage.materials[id],before.storage.materials[id]-n);assert.equal(game.discoveredMaterials[id],true);}
  setEquipmentCraftTarget(data,game,c);
  assert.ok(targetMaterialConflicts(data,game,{[o.ingredients[0].id]:100}).length);
  assert.deepEqual(targetMaterialConflicts(data,game,{[o.ingredients[0].id]:100},e.id),[]);
  const q2=quoteEquipmentCraft(data,game,c);game.gold--;const after=structuredClone(game);
  assert.throws(()=>executeEquipmentCraft(data,game,c,q2.token));assert.deepEqual(game,after);
  const goal=structuredClone(game.craftingTargetV1);setEquipmentCraftTarget(data,game,null);assert.equal(game.craftingTargetV1,null);
  game.craftingTargetV1={...goal,optionId:'retired'};normalizeEquipmentCraftTarget(data,game);
  assert.equal(game.craftingTargetV1,null);assert.equal(game.craftingTargetInvalidatedV1,true);
});

test('all 12 search eligibility lists: no common/core/legend, exact reserve, one-copy target, tie ordering and launch transaction',async()=>{
  const data=await dataPromise, game=gameFor(data);
  fill(game,[...data.materials.keys()],30);
  for(const [star,eligible] of SEARCH_ROWS){
    const p=planCraftLootSearchPayment(data,game,star);
    assert.equal(p.details.length,eligible.length);assert.equal(p.cost,star<=8?20:30);
    assert.equal(Object.values(p.materials).reduce((a,b)=>a+b,0),p.cost);
    for(const [id,n] of Object.entries(p.materials)){
      const row=p.details.find(x=>x.id===id);assert.ok(row);assert.ok(game.storage.materials[id]-n>=row.base);
      assert.ok(/^(craft_rare_|ms_unique_|ms_imprint_|ms_catalyst_)/.test(id));
    }
  }
  progress(game,1);
  const {e,r,o}=flat(visibleEquipmentRecipes(data,game)).find(x=>x.o.ingredients.some(m=>SEARCH_ROWS[0][1].some(([id])=>id===m.id)));
  setEquipmentCraftTarget(data,game,choice(e.id,r,o));
  const req=targetMaterialRequirements(data,game);
  const eligible=SEARCH_ROWS[0][1];
  // Only target material has exactly baseline + goal. Another stack has 22 surplus.
  const targetId=Object.keys(req).find(id=>eligible.some(([x])=>x===id));
  const [second,base]=eligible.find(([id])=>!req[id]);
  const targetBase=eligible.find(([id])=>id===targetId)[1];
  game.storage.materials={[targetId]:targetBase+req[targetId],[second]:base+22};
  const p=planCraftLootSearchPayment(data,game,1);assert.equal(p.available,22);assert.deepEqual(p.materials,{[second]:20});
  assert.equal(p.details.find(r=>r.id===targetId).usable,0);
  const site=data.worldRoutes.nodes.find(n=>n.rank===1&&!n.pending).id;
  const ctx=adventureContextV4(data,game,site),sel=[{key:'loot_search'}];
  const before=structuredClone(game),q=quoteAdventureEffectsV4(game,ctx,sel);
  assert.equal(q.gold,0);assert.deepEqual(q.materials,p.materials);
  assert.deepEqual(game,before);
  const run={};commitAdventurePaymentV4(game,run,adventureContextV4(data,game,site),sel,q);
  assert.equal(game.storage.materials[targetId],before.storage.materials[targetId]);
  assert.equal(game.storage.materials[second],base+2);
  assert.throws(()=>payAdventureEffectsV4(game,ctx,sel,q));
  const wiped=structuredClone(before);retainAdventurePaymentV4(wiped,run);assert.deepEqual(wiped.storage.materials,game.storage.materials);
  setEquipmentCraftTarget(data,game,null);assert.equal(planCraftLootSearchPayment(data,game,1).available,2+req[targetId]);
});

test('shared magic crafting and material sale warn but remain available without clearing equipment target',async()=>{
  const data=await dataPromise,game=gameFor(data);progress(game,12);fill(game,[...data.materials.keys()],100);
  const ids=new Set(MAGIC_STONE_RECIPES.flatMap(r=>r.options.flatMap(o=>o.map(m=>m.id))));
  const {e,r,o}=flat(visibleEquipmentRecipes(data,game)).find(x=>x.o.ingredients.some(m=>m.id.startsWith('ms_unique_')&&ids.has(m.id)));
  const material=o.ingredients.find(m=>m.id.startsWith('ms_unique_')&&ids.has(m.id));
  const recipe=MAGIC_STONE_RECIPES.find(r=>r.options.some(o=>o.some(m=>m.id===material.id)));
  const recipeIndex=recipe.options.findIndex(o=>o.some(m=>m.id===material.id));
  const selection={itemId:recipe.itemId,recipeIndex,qty:1};
  setEquipmentCraftTarget(data,game,choice(e.id,r,o));
  const target=structuredClone(game.craftingTargetV1);
  const initial=quoteMagicStoneCraft(game,magicStoneContext(data,game),selection);
  const needed=initial.payments.find(m=>m.id===material.id).qty;
  game.storage.materials[material.id]=Math.max(needed,material.qty);
  const q=quoteMagicStoneCraft(game,magicStoneContext(data,game),selection);
  assert.ok(q.affordable);
  assert.ok(targetMaterialConflicts(data,game,Object.fromEntries(q.payments.map(m=>[m.id,m.qty]))).includes(material.id));
  const result=planMagicStoneCommand(game,magicStoneContext(data,game),{...selection,type:'craft',requestId:'step93-shared-test',expectedRevision:game.magicStoneV1.revision,quoteToken:q.quoteToken});
  assert.deepEqual(result.nextGame.craftingTargetV1,target);
  assert.equal(result.nextGame.storage.materials[material.id]??0,game.storage.materials[material.id]-needed);
  assert.ok(targetMaterialConflicts(data,game,{[material.id]:game.storage.materials[material.id]}).includes(material.id));
  sellStack(data,game,'material',material.id,game.storage.materials[material.id]);
  assert.deepEqual(game.craftingTargetV1,target);assert.equal(game.discoveredMaterials[material.id],true);
});

test('new material presentation keeps names and exact sources hidden until known, stock labels respect target',async()=>{
  const data=await dataPromise,game=gameFor(data);game.discoveredMaterials={};game.storage.materials={};
  for(const [id] of RARE_SOURCE_SITES){
    const p=magicMaterialPresentation(data,game,id);
    assert.equal(p.iconId,'material');assert.ok(!p.label.includes(data.materials.get(id).name));assert.deepEqual(p.sites,[]);
    game.discoveredMaterials[id]=true;
    const revealed=magicMaterialPresentation(data,game,id);
    assert.equal(revealed.label,data.materials.get(id).name);assert.deepEqual(revealed.sites,[]);
    delete game.discoveredMaterials[id];
  }
  fill(game,[...data.materials.keys()],10);
  const e=visibleEquipmentRecipes(data,game)[0],c=defaultEquipmentChoice(data,game,e.id);
  setEquipmentCraftTarget(data,game,c);
  const rows=fixedStockRows(data,game);
  for(const [id,qty] of Object.entries(targetMaterialRequirements(data,game))){
    const row=rows.materials.find(r=>r.id==='material:'+id);
    assert.ok(row.extra.includes('制作目標：'+qty+'個必要'));
  }
});

test('bestiary and guild disclosure: 5 kills plus observed/purchased site, both drops, retained history clears hints',async()=>{
  const data=await dataPromise,game=gameFor(data);game.storage.materials={};game.discoveredMaterials={};
  const [enemy,star,common,rare]=CRAFT_DROP_ROWS.find(r=>!r[6]&&data.worldRoutes.nodes.some(n=>!n.pending&&n.rank===r[1]&&n.habitat?.some(h=>h.id===r[0])));
  const site=data.worldRoutes.nodes.find(n=>!n.pending&&n.rank===star&&n.habitat?.some(h=>h.id===enemy));
  const monster=catalogMonster(data,enemy);
  game.catalog.monsters=[enemy];game.catalog.defeats={[enemy]:4};game.catalog.encounterSites={[enemy]:{[site.id]:[1]}};
  game.worldJourney.seen=[site.key];
  assert.deepEqual(craftingMonsterDropsAtSite(data,game,monster,site.id),[]);
  assert.ok(!materialCatalogRows(data,game).some(r=>r.id===rare));
  game.catalog.defeats[enemy]=5;
  assert.deepEqual(craftingMonsterDropsAtSite(data,game,monster,site.id).map(r=>r.id),[common,rare]);
  assert.ok(materialCatalogRows(data,game).some(r=>r.id===rare&&r.sources.some(s=>s.siteId===site.id)));
  assert.ok(siteUncollectedMaterials(data,game,site.id).some(r=>r.id===rare));
  assert.ok(siteUncollectedMaterials(data,game,site.id).some(r=>r.id===common));
  game.discoveredMaterials[rare]=true;game.discoveredMaterials[common]=true;
  assert.ok(!siteUncollectedMaterials(data,game,site.id).some(r=>[common,rare].includes(r.id)));
  const revealed=magicMaterialPresentation(data,game,rare);
  assert.equal(revealed.label,data.materials.get(rare).name);
  assert.ok(revealed.sites.some(s=>s.id===site.id));
  game.catalog.encounterSites={};
  assert.deepEqual(craftingMonsterDropsAtSite(data,game,monster,site.id),[]);
  assert.deepEqual(magicMaterialPresentation(data,game,rare).sites,[]);
});

// Minimal DOM faithful enough to exercise real element building and events.
// Browser layout/real CSS and mobile playtest remain STEP10.
class FakeNode {
  constructor(tag,text=''){this.tagName=tag;this.attrs={};this.children=[];this.text=text;this.listeners={};}
  setAttribute(k,v){this.attrs[k]=String(v);}
  addEventListener(k,v){this.listeners[k]=v;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  get textContent(){return this.text+this.children.map(c=>c.textContent??String(c)).join('');}
  get dataset(){return {};}
}
test('equipment workshop DOM: independent controls, star list and weapon filter, no future item name or raw source ID',async()=>{
  const data=await dataPromise,game=gameFor(data),before=structuredClone(game);
  const originalDocument=globalThis.document,originalNode=globalThis.Node;
  globalThis.Node=FakeNode;globalThis.document={createElement:t=>new FakeNode(t),createTextNode:t=>new FakeNode('#text',t)};
  try{
    const session={game,inDungeon:false,readOnly:false};
    const state={category:'weapon'};
    const root=equipmentCraftingWorkshop(data,session,state,()=>{});
    const all=n=>[n,...n.children.flatMap(c=>c instanceof FakeNode?all(c):[])];
    const nodes=all(root),selects=nodes.filter(n=>n.tagName==='select');
    assert.ok(selects.some(n=>n.attrs['aria-label']==='武器種'));
    const star=selects.find(n=>n.attrs['aria-label']==='装備★');
    assert.equal(star.children.length,1);
    assert.ok(root.textContent.includes('★1'));
    assert.ok(!root.textContent.includes('品質 +'));
    assert.deepEqual(game,before);
    const future=data.fixedEquipmentCatalog.models.find(x=>x.star===12);
    assert.ok(!root.textContent.includes(future.name));
    const category=selects.find(n=>n.attrs['aria-label']==='装備分類');
    category.listeners.change({target:{value:'armor'}});
    assert.ok(!all(root).some(n=>n.attrs['aria-label']==='武器種'));
  }finally{globalThis.document=originalDocument;globalThis.Node=originalNode;}
});

test('actual save session: pin/restore/clear and craft are town transactions, failed write keeps game untouched',async()=>{
  const data=await dataPromise,game=gameFor(data);fill(game,[...data.materials.keys()],10);
  const values=new Map();let failWrite=false;
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>{if(failWrite)throw Error('test write failure');values.set(k,String(v));},removeItem:k=>values.delete(k)};
  const session=new GameSession({storage});assert.equal(session.startNew(game),true);normalizeSessionGame(data,session);
  const e=visibleEquipmentRecipes(data,session.game)[0],c=defaultEquipmentChoice(data,session.game,e.id);
  session.transactTown(g=>setEquipmentCraftTarget(data,g,c));
  const reload=new GameSession({storage});normalizeSessionGame(data,reload);assert.equal(equipmentCraftTarget(data,reload.game).target.itemId,e.id);
  const q=quoteEquipmentCraft(data,reload.game,c),snapshot=structuredClone(reload.game);
  failWrite=true;assert.throws(()=>reload.transactTown(g=>executeEquipmentCraft(data,g,c,q.token)));
  assert.deepEqual(reload.game,snapshot);
  failWrite=false;reload.transactTown(g=>executeEquipmentCraft(data,g,c,q.token));
  assert.equal(reload.game.craftingTargetV1,null);
  assert.equal(reload.game.storage.gear.length,snapshot.storage.gear.length+1);
});

test('crafting history is distinct from starting gear and persists through selling the last copy, reload and UI',async()=>{
  const data=await dataPromise,game=gameFor(data),publicData=await loadPublicGameData();
  const starter=game.party[0].equip.weapon.id;
  assert.equal(equipmentEverCrafted(data,game,starter),false);
  assert.equal(gameFor(publicData).craftedEquipmentV1,undefined);
  fill(game,[...data.materials.keys()],100);
  const recipe=visibleEquipmentRecipes(data,game).find(r=>!game.catalog.gear.includes(r.id));
  const c=defaultEquipmentChoice(data,game,recipe.id);
  const storage=new Map(),ss={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
  const session=new GameSession({storage:ss});assert.equal(session.startNew(game),true);normalizeSessionGame(data,session);
  const q=quoteEquipmentCraft(data,session.game,c);
  assert.equal(equipmentEverCrafted(data,session.game,recipe.id),false);
  session.transactTown(g=>executeEquipmentCraft(data,g,c,q.token));
  assert.equal(equipmentEverCrafted(data,session.game,recipe.id),true);
  assert.ok(session.game.catalog.gear.includes(recipe.id));
  const {bulkSellTargets,bulkSellQuote,sellGearMany}=await import('../js/bulk-gear-selling.js?v=collection-xp-d-1');
  const filter={stars:[recipe.star],qualities:[0]};
  const quote=bulkSellQuote(data,bulkSellTargets(data,session.game,filter));
  session.transactTown(g=>sellGearMany(data,g,filter,quote));
  const loaded=new GameSession({storage:ss});normalizeSessionGame(data,loaded);
  assert.equal(equipmentEverCrafted(data,loaded.game,recipe.id),true);
  assert.ok(loaded.game.catalog.gear.includes(recipe.id));
  assert.ok(!loaded.game.storage.gear.some(g=>g.id===recipe.id));
  const originalDocument=globalThis.document,originalNode=globalThis.Node;
  globalThis.Node=FakeNode;globalThis.document={createElement:t=>new FakeNode(t),createTextNode:t=>new FakeNode('#text',t)};
  try{
    const root=equipmentCraftingWorkshop(data,loaded,{id:recipe.id,star:recipe.star},()=>{});
    assert.ok(root.textContent.includes('制作済み ／ 所持 0個'));
    assert.ok(root.textContent.includes('所持 ')&&root.textContent.includes('必要 '));
  }finally{globalThis.document=originalDocument;globalThis.Node=originalNode;}
});
