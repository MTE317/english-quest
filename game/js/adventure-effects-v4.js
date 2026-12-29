import { BASE_DROP_COUNT } from './fixed-equipment-drops.js?v=fixed-equipment-v1';
import { currentMonsterRole } from './enemy-placement-role.js';
import { fixedEquipmentRun, FIXED_CONTROL_KEYS, fixedControlRequirement } from './fixed-equipment-acquisition.js';
import { EXPLORATION_FEES, hasExplorationMonsters } from './exploration-effects.js';
import { hasDiscoveryBoost } from './world-discovery.js?v=exploration-3';
import { materialAActive, jewelPayment } from './material-economy-a.js';
import { materialCleanupActive } from "./material-cleanup.js";
// V4 direct-expedition payment engine. The caller must commit the returned state
// together with expedition creation; quoting never mutates or consumes inventory.
import { stoneV3Active, stoneOptions, stoneEffectCost, stoneGrade, STONE_V3 } from './adventure-stones-v3.js';
import { ADVENTURE_DESIGN_V4 as design } from './adventure-design-v4-data.js';
import { essenceGrade, essenceGradeId } from './essence-grades.js?v=essence-refresh-1';
import { manaMaterialId } from './drop-refresh-materials.js?v=step9-debug-cleanup-1';
import { dropRefreshPool } from './drop-refresh.js?v=perf-step8-1';
import { affixV4Candidates } from './affix-design-v4.js';

const price = Object.freeze({
  search:[180,700,2200,7500], precise:[250,1200,3900,14000],
  enchant:[150,650,2000,7500], rarity:[200,800,2500,8500],
  bounty:[150,500,1500,6500], monster:[130,300,700,2200], discovery:[0,0,0,0],
  essence_gain:[130,420,1400,4800], offense:[160,500,1700,6500],
  element_guard:[150,400,1250,4500], status_guard:[180,500,1500,5000],
});
const categories = ['weapon','armor','shield','cloak','accessory'];
const bands = [[1,2],[3,4],[5,8],[9,12]];
const integer = n => Number.isSafeInteger(n)&&n>=0;
const own = (o,k) => Object.hasOwn(o,k);
const need = (condition,message) => { if(!condition) throw Error(message); };
const add = (o,k,n) => { if(n) o[k]=(o[k]??0)+n; };
// Build from the actual public pool, so a caller cannot accidentally include
// an unavailable weapon subtype or a named-only definition in a quote.
export function adventureContextV4(data,game,siteId) {
  const node=data.worldRoutes.nodes.find(n=>n.id===siteId&&!n.pending);
  need(node,'遠征先が存在しません。');
  const fixed=fixedEquipmentRun(game);
  const fixedCatalog=fixed?data.fixedEquipmentCatalog:null;
  if(fixed&&!fixedCatalog)throw Error('固定装備のマスターが未読込です。');
  const pool=fixed?fixedCatalog.atStar(node.rank).map(r=>({category:r.category,kind:r.subtype,def:{slot:r.slot,armorWeight:r.subtype}}))
    :dropRefreshPool(data,node.rank).flatMap(row=>row.defs.map(def=>({category:row.category,kind:row.kind,def})));
  const plannedBattles=fixed?data.dungeonFloors.filter(r=>r.dungeonId===siteId).reduce((n,r)=>n+r.battles,0):undefined;
  // One roll per fixed fight, including dual bosses. Optional bounties never raise the quote.
  const expectedGear=fixed?Object.values(node.fixedBattles??{}).reduce((count,battle)=>{
    const role=currentMonsterRole(data,battle.boss)==='midboss'?'midboss':'boss';
    return count+BASE_DROP_COUNT[role]-BASE_DROP_COUNT.normal;
  },plannedBattles*BASE_DROP_COUNT.normal):0;
  return {star:node.rank,siteId,pool,...(fixed?{fixedEquipment:true,fixedCatalog,plannedBattles,expectedGear,
    baseSale:data.balance.equipment_economy.sale.baseByStar[node.rank-1]}:{}),stoneV3:stoneV3Active(data),materialCleanup:materialCleanupActive(data),materialEconomyA:materialAActive(data),cleared:(game.cleared?.[siteId]??0)>0,
    hasMonster:materialAActive(data)&&hasExplorationMonsters(data,game,siteId), hasDiscovery:materialAActive(data)&&hasDiscoveryBoost(data,game,node),
    hasBounty:!node.bounties||node.bounties.length>0};
}
export function adventureBand(star) {
  need(Number.isInteger(star)&&star>=1&&star<=12,'遠征先の★が不正です。');
  return bands.findIndex(([lo,hi])=>star>=lo&&star<=hi);
}
export function starLuckCrystalId(star) { return 'star_luck_crystal_'+(adventureBand(star)+1); }
export const STAR_LUCK_COSTS = Object.freeze([2,3,4,4]);
export const STAR_LUCK_WEIGHTS = Object.freeze([
  Object.freeze([17,24,29,22,5.5,2,.5]),
  Object.freeze([14,22,27,25,8,3,1]),
  Object.freeze([12,20,24,26,11,5,2]),
  Object.freeze([10,18,22,25,14,7,4]),
]);
const crystalCounts = Object.freeze({rarity_crystal_epic:1,rarity_crystal_legendary:2,
  rarity_crystal_artifact:4,rarity_crystal_origin:8,rarity_promotion_crystal:8,rarity_transfer_crystal:2});
export function convertStarLuckDrops(star,ids) {
  const id=starLuckCrystalId(star);
  const count=ids.reduce((sum,key)=>{need(own(crystalCounts,key),'魔晶石の抽選IDが不正です。');return sum+crystalCounts[key];},0);
  return count?{[id]:count}:{};
}
export const adventureRarityWeights = (star, rarityBoost, ordinaryWeights, isCommon=true) =>
  rarityBoost!==false&&rarityBoost!=null&&isCommon ? (Number.isInteger(rarityBoost)?STONE_V3.boost[rarityBoost]:STAR_LUCK_WEIGHTS[adventureBand(star)]) : ordinaryWeights;
export const adventureEssenceChance = (chance,enabled) => enabled?Math.min(.9,chance+.2):chance;

// The drop pool adapter supplies concrete common definitions only, not named/rare loot.
export function adventureSearchMatches(row,target,precise=false) {
  if(row.category!==target?.category) return false;
  if(!precise) return true;
  if(row.category==='armor'){
    const weight=row.def?.armorWeight??row.kind?.split(':')[0];
    return weight===target.kind&&(!target.part||(row.def?.slot??row.kind?.split(':')[1])===target.part);
  }
  return row.kind===target.kind;
}
export function adventureSearchMultiplier(target,precise=false) {
  if(!precise)return ({weapon:2,armor:2,shield:5,cloak:5,accessory:3})[target.category];
  return ({weapon:15,armor:target.part?12:7,shield:10,accessory:12,cloak:5})[target.category];
}
export function adventureSearchWeight(row,search) {
  return search&&adventureSearchMatches(row,search.target,search.key==='precise')
    ? adventureSearchMultiplier(search.target,search.key==='precise') : 1;
}
function validateSearch(entry,rows,v3=false) {
  const {target,key}=entry;
  need(target&&categories.includes(target.category),'装備探索の対象を指定してください。');
  if(v3)need(key==='precise'&&!target.part&&Object.hasOwn(STONE_V3.equipNames,target.kind)&&STONE_V3.kindCategory[target.kind]===target.category,'装備の種類を指定してください。');
  if(key==='precise'){
    need((v3||target.category!=='cloak')&&typeof target.kind==='string'&&target.kind.length>0,'詳細探索の対象が不正です。');
    need(!target.part||(target.category==='armor'&&['head','body','arm'].includes(target.part)),'防具部位が不正です。');
  }else need(target.kind==null&&target.part==null,'大分類探索に個別の対象を指定できません。');
  need(rows.some(row=>adventureSearchMatches(row,target,key==='precise')),'この地点に対象の共通装備がありません。');
}

function normalizedSelection(selection,context) {
  const {star,siteId,pool,cleared=false,hasBounty=false,hasMonster=false,hasDiscovery=false,stoneV3=false,materialCleanup=false,materialEconomyA=false}=context;
  const band=adventureBand(star);
  need(design.sites[siteId]?.[0]===star,'遠征先が不正です。');
  need(Array.isArray(pool)&&pool.length>0,'共通装備候補がありません。');
  need(Array.isArray(selection)&&selection.length<=3,'冒険追加効果は3枠までです。');
  const unique=new Set(),result=[];
  for(const entry of selection){
    need(entry&&(own(price,entry.key)||context.fixedEquipment&&FIXED_CONTROL_KEYS.includes(entry.key)),'冒険追加効果が不正です。');
    const {key,essence}=entry;
    if(context.fixedEquipment)need(!['enchant','rarity','essence_gain'].includes(key),'廃止された冒険追加効果です。');
    if(materialCleanup)need(key!=='essence_gain'&&essence===undefined,'廃止された冒険追加効果・素材です。');
    if(key==='discovery')need(materialEconomyA&&hasDiscovery,'この地点には発見率を上げられる道がありません。');
    if(materialEconomyA&&key==='monster')need(hasMonster,'この地点には未遭遇・未討伐の対象がいません。');
    const target=entry.target&&typeof entry.target==='object'?{category:entry.target.category,
      ...(entry.target.kind===undefined?{}:{kind:entry.target.kind}),...(entry.target.part===undefined?{}:{part:entry.target.part})}:entry.target;
    if(['rarity','bounty','monster','discovery','essence_gain'].includes(key))need(target===undefined,'この効果に対象指定はありません。');
    const exclusive=['search','precise'].includes(key)?'search':(['element_guard','status_guard'].includes(key)?key+':'+target:key);
    need(!unique.has(exclusive),'同じ冒険追加効果を重複して選択できません。');unique.add(exclusive);
    if(context.fixedEquipment&&FIXED_CONTROL_KEYS.includes(key)){
      const requirement=fixedControlRequirement(context.fixedCatalog,context,entry);
      result.push({key,...(target===undefined?{}:{target}),options:[],mana:0,crystal:0,gold:requirement.gold,
        ...(requirement.material?{fixedPayment:requirement.material}:{})});
      continue;
    }
    let options=[],mana=1,crystal=0;
    if(key==='search'||key==='precise'){validateSearch(entry,pool,stoneV3);mana=band===0?1:2;}
    else if(key==='enchant'){
      need(typeof target==='string'&&own(design.targets,target),'指定するエンチャントが不正です。');
      options=design.targets[target].essences;
    }else if(key==='rarity'){need(cleared,'レアリティ上昇は踏破済みの地点で使用できます。');mana=0;crystal=STAR_LUCK_COSTS[band];}
    else{
      if(key==='bounty')need(hasBounty,'この地点には対象の賞金首がいません。');
      if(key==='offense')need(['physical','magic','weakness'].includes(target),'攻勢の対象が不正です。');
      if(key==='status_guard')need(own(design.statusGroups,target),'状態異常結界の対象が不正です。');
      if(key==='element_guard')need(own(design.otherEffects.element_guard,target),'属性結界の対象が不正です。');
      options=materialCleanup?[]:key==='element_guard'?design.otherEffects.element_guard[target]:design.otherEffects[key];
    }
    let stones=null;
    if(stoneV3&&['search','precise','enchant','rarity'].includes(key)){
      stones=stoneOptions(key,target);
      if(entry.stone!==undefined){need(stones.includes(entry.stone),'指定素材が不正です。');stones=[entry.stone];}
      need(essence===undefined,'専用素材を使用してください。');options=[];mana=0;crystal=0;
    }else need(entry.stone===undefined,'この効果は専用素材を使用できません。');
    const jewel=materialEconomyA&&['offense','element_guard','status_guard','bounty'].includes(key)?jewelPayment(star,key,target):null;
    const exploration=materialEconomyA&&own(EXPLORATION_FEES,key);
    if(jewel||exploration)mana=0;
    if(essence!==undefined)need(options.includes(essence),'この効果には指定素材を使えません。');
    result.push({key,...(target===undefined?{}:{target}),options:essence===undefined?options:[essence],
      ...(essence===undefined?{}:{essence}),gold:exploration?EXPLORATION_FEES[key][star-1]:jewel?jewel.gold:stones?stoneEffectCost(star,key,target?.kind):price[key][band],mana,crystal,...(jewel?{jewel}:{}),...(stones?{stones}:{})});
  }
  const search=result.find(e=>e.key==='search'||e.key==='precise');
  const enchant=result.find(e=>e.key==='enchant');
  if(enchant){
    const rows=search?pool.filter(row=>adventureSearchMatches(row,search.target,search.key==='precise')):pool;
    need(rows.some(row=>affixV4Candidates(row.def).some(t=>t.id===enchant.target)),'指定エンチャントを付与できる探索対象がありません。');
  }
  return result;
}

// <=3 essence expenses; enumerate all legal assignments to avoid a greedy
// choice consuming the sole candidate of a later slot. Preserve reserve when
// possible, but never prevent the player from consciously using their stock.
function assignEssences(entries, stock, reserve,grade) {
  let best=null;
  function walk(i,used,chosen){
    if(i===entries.length){
      let shortage=0, surplus=0;
      for(const [id,count] of Object.entries(used)){
        shortage+=Math.max(0,(reserve[id]??0)-((stock[id]??0)-count));
        surplus+=(stock[id]??0)-count;
      }
      if(!best||shortage<best.shortage||(shortage===best.shortage&&surplus>best.surplus))
        best={used:{...used},chosen:[...chosen],shortage,surplus};
      return;
    }
    const entry=entries[i];
    if(!entry.options.length){walk(i+1,used,[...chosen,null]);return;}
    for(const family of entry.options){
      const id=essenceGradeId(family,grade);
      if((stock[id]??0)<(used[id]??0)+1)continue;
      const next={...used};add(next,id,1);walk(i+1,next,[...chosen,id]);
    }
  }
  walk(0,{},[]);
  need(best,'対応する同等級のエッセンスが不足しています。');
  return best;
}
export function quoteAdventureEffectsV4(game,context,selection,{reserve={}}={}) {
  const {star}=context,band=adventureBand(star),entries=normalizedSelection(selection,context);
  const stock=game.storage?.materials??{},balance=game.gold;
  need(integer(balance)&&Object.values(stock).every(integer)&&Object.values(reserve).every(integer),'素材・ゴールドの残数が不正です。');
  const golden=entries.reduce((n,e)=>n+e.gold,0);
  need(balance>=golden,'ゴールドが不足しています。');
  const materialPayment={},mana=entries.reduce((n,e)=>n+e.mana,0);
  let remaining=mana;
  const [lo,hi]=bands[band];
  for(let s=lo;s<=hi&&remaining;s++){
    const id=manaMaterialId(s),take=Math.min(stock[id]??0,remaining);
    add(materialPayment,id,take);remaining-=take;
  }
  need(!remaining,'対象等級帯の魔素が不足しています。');
  const crystal=entries.reduce((n,e)=>n+e.crystal,0),crystalId=starLuckCrystalId(star);
  need((stock[crystalId]??0)>=crystal,'星運の魔晶石が不足しています。');add(materialPayment,crystalId,crystal);
  for(const e of entries)if(e.jewel){
    need((stock[e.jewel.id]??0)>=(materialPayment[e.jewel.id]??0)+e.jewel.count,'対応する宝珠が不足しています。');
    add(materialPayment,e.jewel.id,e.jewel.count);
  }
  for(const e of entries)if(e.fixedPayment){
    const {id,count}=e.fixedPayment;
    need((stock[id]??0)>=(materialPayment[id]??0)+count,'探索の結晶・星運の魔晶石が不足しています。');
    add(materialPayment,id,count);
  }
  const paidStones=entries.map(e=>{
    if(!e.stones)return null;
    const id=e.stones.find(id=>(stock[id]??0)>(materialPayment[id]??0));
    need(id,'対応する装備魔石・刻印石・星運の魔晶石が不足しています。');
    add(materialPayment,id,1);return id;
  });
  const assigned=context.materialCleanup?{used:{},chosen:entries.map(()=>null)}:assignEssences(entries,stock,reserve,essenceGrade(star));
  for(const [id,count] of Object.entries(assigned.used))add(materialPayment,id,count);
  const warnings=Object.keys(materialPayment).filter(id=>(stock[id]??0)-materialPayment[id]<(reserve[id]??0));
  return {siteId:context.siteId,star,gold:golden,materials:materialPayment,warnings,
    slots:entries.map(({key,target},i)=>({key,...(target===undefined?{}:{target}),...(assigned.chosen[i]?{essenceId:assigned.chosen[i]}:{}),...(paidStones[i]?{stoneId:paidStones[i],...(stoneGrade(paidStones[i])>=0?{stoneGrade:stoneGrade(paidStones[i])}:{})}:{})}))};
}
const stable = o => JSON.stringify(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)));
// Returns a NEW game value. The integration must store run+game in one save transaction.
export function payAdventureEffectsV4(game,context,selection,expected,options) {
  need(expected,'出発前に消費素材を確認してください。');
  const actual=quoteAdventureEffectsV4(game,context,selection,options);
  need(actual.siteId===expected.siteId&&actual.star===expected.star&&actual.gold===expected.gold
    &&stable(actual.materials)===stable(expected.materials)&&JSON.stringify(actual.slots)===JSON.stringify(expected.slots),
    '素材の消費内容が変わりました。もう一度確認してください。');
  const materials={...(game.storage?.materials??{})};
  for(const [id,n] of Object.entries(actual.materials)){
    materials[id]-=n;if(!materials[id])delete materials[id];
  }
  return {game:{...game,gold:game.gold-actual.gold,storage:{...game.storage,materials}},effects:actual.slots};
}

// Effects are purchased for this site only. Combat slots use the existing
// three-battle counter; expedition-only effects cannot be replaced in the field.
export const ADVENTURE_COMBAT_KEYS_V4=Object.freeze(['offense','element_guard','status_guard']);
export const isAdventureCombatV4=entry=>ADVENTURE_COMBAT_KEYS_V4.includes(entry?.key);
export const ADVENTURE_SLOTS_V4=Object.freeze(['combat','combat2','combat3']);
export function activeAdventureEffectsV4(run,siteId){
  return run?.affixDesignVersion===4&&run.adventureSiteV4===siteId ? run.adventureEffectsV4??[] : [];
}
export const adventureEffectV4=(run,siteId,key)=>activeAdventureEffectsV4(run,siteId).find(e=>e.key===key);
export function adventureCombatEntryV4(entry,star){
  const [minStar,maxStar]=bands[adventureBand(star)];
  const type=entry.key==='offense'?'odmg':entry.key==='element_guard'?'eres':'sresv4';
  const target=entry.target==='weakness'&&entry.key==='offense'?'weak':entry.target;
  const value=entry.key==='offense'?(target==='weak'?.20:.15):entry.key==='element_guard'?.30:.40;
  return {key:type+':'+target,value,target,minStar,maxStar,battles:3,adventureV4:true};
}
export function adventureCombatBuffsV4(entry){
  if(!entry.key.startsWith('sresv4:'))return [[entry.key,[entry.value,9999]]];
  return (design.statusGroups[entry.target]??[]).map(id=>['sresv4:'+id,[entry.value,9999]]);
}
export function commitAdventurePaymentV4(game,run,context,selection,expected,options){
  const {game:paid,effects}=payAdventureEffectsV4(game,context,selection,expected,options);
  game.gold=paid.gold;
  game.storage.materials=paid.storage.materials;
  const ledger=run.adventurePaidV4??={gold:0,materials:{}};
  ledger.gold+=expected.gold;
  for(const [id,count] of Object.entries(expected.materials))add(ledger.materials,id,count);
  return effects;
}
// On a defeat rollback the town snapshot predates any purchases. Preserve
// those charges rather than giving a free expedition; earned gold lost to
// defeat never turns into a negative balance.
export function retainAdventurePaymentV4(town,run){
  const ledger=run.adventurePaidV4;
  if(!ledger)return;
  town.gold=Math.max(0,town.gold-ledger.gold);
  for(const [id,count] of Object.entries(ledger.materials)){
    const left=Math.max(0,(town.storage.materials[id]??0)-count);
    if(left)town.storage.materials[id]=left;else delete town.storage.materials[id];
  }
}

// Read-only picker requirements, including options even when inventory cannot pay.
export const adventureRequirementsV4 = (context,selection) => normalizedSelection(selection,context);
