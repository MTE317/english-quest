import { lootSearchCost } from './loot-search.js?v=magic-stone-economy-2';
// Staged equipment creation. All transactions use the existing fixed catalog,
// shared storage and the save session's atomic town transaction.
import { magicStoneReturnedStar } from './magic-stone-unlocks.js';
import { fixedEquipmentRun, assertFixedParty } from './fixed-equipment-acquisition.js?v=loot-search-1';
import { mintFixedEquipmentBatch } from './fixed-equipment.js?v=fixed-equipment-v1';

const fail=message=>{throw Error(message);};
const need=(ok,message)=>{if(!ok)fail(message);};
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const validStar=n=>integer(n)&&n>=1&&n<=12;
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const buildRows=(a,b,c,d)=>freeze([...a,...b,...c,...d].map(([id,star,routes])=>({id,star,routes:routes.map(([id,type,sourceStar,requiredProgressStar,gold,options])=>({id,type,sourceStar,requiredProgressStar,gold,options:options.map(([id,unlockMaterialId,ingredients])=>({id,unlockMaterialId,ingredients:ingredients.map(([id,qty])=>({id,qty}))}))}))})));
let rows=Object.freeze([]),map=new Map(),search=new Map(),bossRows=Object.freeze([]),bossMap=new Map();
const stock=game=>game.storage?.materials??{};
const acquired=(game,id)=>game.discoveredMaterials?.[id]===true||(stock(game)[id]??0)>0;
export const EQUIPMENT_CRAFT_MAX=1000;
export const craftingRecipesActive=data=>data?.craftingLootV1===true&&data.craftingRecipesV1===true;
export const equipmentRecipe=id=>map.get(id)??bossMap.get(id);
export async function installCraftingRecipesV1(data){
  need(data.craftingLootV1===true&&!data.craftingRecipesV1,'装備制作の検証モードが不正です。');
  // Public/legacy profiles never download the staged recipe packs.
  const [a,b,c,d,support]=await Promise.all([
    import('./crafting-recipes-v1-data-1.js'),import('./crafting-recipes-v1-data-2.js'),
    import('./crafting-recipes-v1-data-3.js'),import('./crafting-recipes-v1-data-4.js'),
    import('./crafting-recipe-support-v1-data.js'),
  ]);
  const candidateRows=buildRows(a.rows,b.rows,c.rows,d.rows);
  const candidateBoss=data.bossCraftingV1===true?data.bossRecipeRows:[];
  const candidateMap=new Map(candidateRows.map(r=>[r.id,r]));
  const candidateSearch=new Map(support.SEARCH_ROWS.map(([star,eligible])=>[star,freeze(eligible)]));
  need(candidateRows.length===1457&&candidateMap.size===candidateRows.length&&candidateRows.length+candidateBoss.length===data.fixedEquipmentCatalog.size,'装備制作レシピの件数が不正です。');
  let options=0;
  const routeIds=new Set(),optionIds=new Set();
  for(const recipe of candidateRows){
    need(data.fixedEquipmentCatalog.get(recipe.id)?.star===recipe.star,'装備制作の品ID・★が不正です。');
    for(const r of recipe.routes){
      need(!routeIds.has(r.id)&&validStar(r.sourceStar)&&validStar(r.requiredProgressStar)&&integer(r.gold)&&r.gold>0
        &&['normal','special','advance'].includes(r.type)&&r.options.length>0
        &&(r.type==='advance'?r.sourceStar===recipe.star-1&&r.requiredProgressStar===r.sourceStar:r.sourceStar===recipe.star&&r.requiredProgressStar===recipe.star),'装備制作経路が不正です。');
      routeIds.add(r.id);
      for(const o of r.options){
        options++;const ids=new Set();
        need(!optionIds.has(r.id+":"+o.id)&&o.ingredients.length>0,'制作材料の組み合わせが不正です。');optionIds.add(r.id+":"+o.id);
        for(const {id,qty} of o.ingredients){
          need(data.materials.has(id)&&!ids.has(id)&&integer(qty)&&qty>0&&!id.startsWith('ms_core_'),'装備制作素材が不正です。');
          ids.add(id);
        }
        need(r.type==='advance'?!!o.unlockMaterialId&&ids.has(o.unlockMaterialId):o.unlockMaterialId===null,'先行制作の解放条件が不正です。');
      }
    }
  }
  need(options===3605&&routeIds.size===1651&&candidateSearch.size===12,'装備制作の集計が不正です。');
  for(const [star,eligible] of candidateSearch){
    need(validStar(star)&&new Set(eligible.map(([id])=>id)).size===eligible.length,'探索素材一覧が不正です。');
    for(const [id,reserve] of eligible)need(data.materials.has(id)&&(/^(craft_rare_|ms_unique_|ms_imprint_|ms_catalyst_)/.test(id))&&reserve===(id.startsWith('ms_catalyst_')?6:4),'戦利品探索の保護素材が不正です。');
  }
  if(data.bossCraftingV1===true){
    need(candidateBoss.length===42,'固有装備のレシピ件数が不正');
    for(const r of candidateBoss){
      const route=r.routes[0],o=route.options[0];
      need(!candidateMap.has(r.id)&&data.fixedEquipmentCatalog.get(r.id)?.bossUnique===true&&route.type==='boss'&&route.requiredProgressStar===null&&route.gold>0&&o.unlockMaterialId&&o.ingredients.some(i=>i.id===o.unlockMaterialId)&&o.ingredients.every(i=>data.materials.has(i.id)&&integer(i.qty)&&i.qty>0),'固有装備のレシピが不正');
    }
    bossRows=freeze(candidateBoss);bossMap=new Map(bossRows.map(r=>[r.id,r]));
  }
  rows=candidateRows;map=candidateMap;search=candidateSearch;
  data.craftingRareSourceSitesV1=new Map(support.RARE_SOURCE_SITES);
  data.equipmentCraftMaterialIdsV1=new Set([...candidateRows,...candidateBoss].flatMap(e=>e.routes.flatMap(r=>r.options.flatMap(o=>o.ingredients.map(m=>m.id)))));
  data.craftingRecipesV1=true;
  return data;
}

export function unlockedEquipmentRoutes(data,game,id){
  if(!craftingRecipesActive(data)||!fixedEquipmentRun(game))return [];
  const recipe=map.get(id)??(data.bossCraftingV1===true?bossMap.get(id):null);
  if(!recipe)return [];
  const progress=magicStoneReturnedStar(data,game);
  return recipe.routes.filter(r=>r.type==="boss"||progress>=r.requiredProgressStar).map(r=>({...r,options:r.options.filter(o=>!o.unlockMaterialId||acquired(game,o.unlockMaterialId))})).filter(r=>r.options.length);
}
export function visibleEquipmentRecipes(data,game){
  if(!craftingRecipesActive(data)||!fixedEquipmentRun(game))return [];
  return [...rows,...(data.bossCraftingV1===true?bossRows:[])].flatMap(recipe=>{
    const routes=unlockedEquipmentRoutes(data,game,recipe.id);
    return routes.length?[{id:recipe.id,star:recipe.star,model:data.fixedEquipmentCatalog.get(recipe.id),routes}]:[];
  });
}
function findChoice(data,game,{itemId,routeId,optionId}={}){
  const route=unlockedEquipmentRoutes(data,game,itemId).find(r=>r.id===routeId);
  const option=route?.options.find(o=>o.id===optionId);
  need(route&&option,'選択した装備制作レシピは利用できません。');
  return {route,option};
}
function lookupTarget(target){
  if(target?.version!==1||typeof target.itemId!=='string'||typeof target.routeId!=='string'||typeof target.optionId!=='string')return null;
  const route=equipmentRecipe(target.itemId)?.routes.find(r=>r.id===target.routeId);
  const option=route?.options.find(o=>o.id===target.optionId);
  return option?{route,option}:null;
}
// Only accepted, completed crafts count; starter gear and currently-owned gear
// do not imply a craft. Retain the fact after selling or moving a copy.
export function equipmentEverCrafted(data,game,id){
  return craftingRecipesActive(data)&&!!data.fixedEquipmentCatalog.get(id)&&game.craftedEquipmentV1?.[id]===true;
}
export function normalizeEquipmentCraftHistory(data,game){
  if(!craftingRecipesActive(data))return;
  const raw=game.craftedEquipmentV1;
  game.craftedEquipmentV1=Object.fromEntries(Object.entries(raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{})
    .filter(([id,value])=>value===true&&!!data.fixedEquipmentCatalog.get(id)));
}
export function normalizeEquipmentCraftTarget(data,game){
  if(!craftingRecipesActive(data))return;
  if(game.craftingTargetV1!=null&&(!lookupTarget(game.craftingTargetV1)||(data.bossCraftingV1!==true&&bossMap.has(game.craftingTargetV1.itemId)))){
    game.craftingTargetV1=null;game.craftingTargetInvalidatedV1=true;
  }
}
export function equipmentCraftTarget(data,game){
  const t=game.craftingTargetV1;
  if(!craftingRecipesActive(data)||!lookupTarget(t))return null;
  try{
    const {route,option}=findChoice(data,game,t);
    return {target:{version:1,itemId:t.itemId,routeId:t.routeId,optionId:t.optionId},route,option,model:data.fixedEquipmentCatalog.get(t.itemId)};
  }catch{return null;}
}
export function setEquipmentCraftTarget(data,game,choice){
  need(craftingRecipesActive(data)&&fixedEquipmentRun(game),'装備制作は利用できません。');
  if(choice===null){game.craftingTargetV1=null;delete game.craftingTargetInvalidatedV1;return null;}
  findChoice(data,game,choice);
  game.craftingTargetV1={version:1,itemId:choice.itemId,routeId:choice.routeId,optionId:choice.optionId};
  delete game.craftingTargetInvalidatedV1;
  return game.craftingTargetV1;
}
export function targetMaterialRequirements(data,game){
  return Object.fromEntries((equipmentCraftTarget(data,game)?.option.ingredients??[]).map(({id,qty})=>[id,qty]));
}
// A warning, not a hard lock. Only actual spending that leaves a reserved
// ingredient short is indicated; crafting the selected item clears the target.
export function targetMaterialConflicts(data,game,payments,itemId=null){
  if(itemId&&game.craftingTargetV1?.itemId===itemId)return [];
  const req=targetMaterialRequirements(data,game);
  return Object.entries(payments).filter(([id,n])=>n>0&&req[id]>0&&(stock(game)[id]??0)-n<req[id]).map(([id])=>id);
}
export function quoteEquipmentCraft(data,game,choice){
  const {route,option}=findChoice(data,game,choice);
  const qty=choice.qty??1;
  need(integer(qty)&&qty>=1&&qty<=EQUIPMENT_CRAFT_MAX,'制作数が不正です。');
  need(integer(game.gold)&&Object.values(stock(game)).every(integer),'所持素材・ゴールドが不正です。');
  const payments=Object.fromEntries(option.ingredients.map(m=>[m.id,m.qty*qty]));
  const gold=route.gold*qty;
  need(integer(gold)&&Object.values(payments).every(integer),'制作費が不正です。');
  const materials=option.ingredients.map(({id,qty:unit})=>({id,unit,qty:payments[id],owned:stock(game)[id]??0,missing:Math.max(0,payments[id]-(stock(game)[id]??0))}));
  const maxCraftable=Math.min(EQUIPMENT_CRAFT_MAX,Math.floor(game.gold/route.gold),...materials.map(m=>Math.floor(m.owned/m.unit)));
  const conflicts=targetMaterialConflicts(data,game,payments,choice.itemId);
  const q={itemId:choice.itemId,routeId:route.id,optionId:option.id,qty,gold,goldOwned:game.gold,materials,payments,maxCraftable,affordable:qty<=maxCraftable,conflicts};
  return {...q,token:JSON.stringify({...q,nextUid:game.nextUid,target:game.craftingTargetV1??null})};
}
export function defaultEquipmentChoice(data,game,id,routeId=null){
  const choices=unlockedEquipmentRoutes(data,game,id).filter(r=>!routeId||r.id===routeId).flatMap(r=>r.options.map(o=>({itemId:id,routeId:r.id,optionId:o.id,qty:1})));
  const scores=choices.map(choice=>({choice,q:quoteEquipmentCraft(data,game,choice)}));
  const affordable=scores.filter(x=>x.q.affordable);
  // Prefer not consuming shared magic unique ingredients when both paths pay.
  return (affordable.find(x=>!x.q.materials.some(m=>m.id.startsWith('ms_unique_')))??affordable[0]??scores[0])?.choice??null;
}
export function executeEquipmentCraft(data,game,choice,expectedToken){
  need(!game.run,'遠征中に装備制作はできません。');assertFixedParty(data,game);
  const q=quoteEquipmentCraft(data,game,choice);
  need(typeof expectedToken==='string'&&q.token===expectedToken,'制作内容が変わりました。もう一度確認してください。');
  need(q.affordable,'制作に必要な素材またはゴールドが不足しています。');
  // Mint against a temporary UID only. No changes before all checks succeed.
  const mintState={nextUid:game.nextUid};
  const gear=mintFixedEquipmentBatch(data.fixedEquipmentCatalog,mintState,Array.from({length:q.qty},()=>({id:q.itemId,quality:0})));
  const materials={...stock(game)},discovered={...game.discoveredMaterials};
  for(const [id,count] of Object.entries(q.payments)){discovered[id]=true;materials[id]-=count;if(!materials[id])delete materials[id];}
  game.storage={...game.storage,materials,gear:[...game.storage.gear,...gear]};
  game.gold-=q.gold;game.nextUid=mintState.nextUid;game.discoveredMaterials=discovered;
  game.craftedEquipmentV1={...game.craftedEquipmentV1,[q.itemId]:true};
  // The town transaction commits discovery with the item, rather than waiting
  // for the next reload to fill the gear catalog from current inventory.
  const catalog=game.catalog??={};
  catalog.gear=[...new Set([...(catalog.gear??[]),q.itemId])];
  if(game.craftingTargetV1?.itemId===q.itemId)game.craftingTargetV1=null;
  return {itemId:q.itemId,qty:q.qty,gear};
}

// Scope protection to the selected destination★. Use exact reviewed lists,
// spend only surplus above baseline plus the active one-copy equipment goal.
export function planCraftLootSearchPayment(data,game,star,priorPayments={}){
  need(craftingRecipesActive(data)&&validStar(star),'戦利品探索の検証モードが不正です。');
  const eligible=search.get(star),req=targetMaterialRequirements(data,game);
  const cost=lootSearchCost(star),materials={};
  const details=eligible.map(([id,base])=>{
    const held=stock(game)[id]??0,prior=priorPayments[id]??0,target=req[id]??0;
    need(integer(held)&&integer(prior)&&held>=prior,'戦利品探索の所持素材が不正です。');
    return {id,held,base,target,usable:Math.max(0,held-prior-base-target)};
  }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const available=details.reduce((sum,r)=>sum+r.usable,0);
  need(integer(available),'戦利品探索の素材数が不正です。');
  if(available>=cost)for(let i=0;i<cost;i++){
    let best=null,max=0;
    for(const row of details){const count=row.usable-(materials[row.id]??0);if(count>max){best=row.id;max=count;}}
    need(best,'戦利品探索の支払計画が不正です。');materials[best]=(materials[best]??0)+1;
  }
  return {cost,available,materials,details};
}
