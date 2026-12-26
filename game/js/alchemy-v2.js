import { essenceGrade } from './essence-grades.js?v=essence-refresh-1';
import { commonWeaponAvailable } from './common-weapon-drops.js';
import { playerSupport, roundState } from './player-support-rules.js?v=player-support-1';
// 現行調合：10系統すべて対象★帯。帰還の羽は店売り。
export const ALCHEMY_TIERS = Object.freeze([
  {grade:1,name:'初級',minStar:1,maxStar:2,minEssence:1,maxEssence:1},
  {grade:2,name:'中級',minStar:3,maxStar:4,minEssence:2,maxEssence:2},
  {grade:3,name:'上級',minStar:5,maxStar:8,minEssence:3,maxEssence:4},
  {grade:4,name:'特級',minStar:9,maxStar:12,minEssence:5,maxEssence:5},
].map(Object.freeze));
export const alchemyGrade = essenceGrade;
export const alchemyApplies = (info, star) => !!info && (info.minStar == null
  ? info.star === star : star >= info.minStar && star <= info.maxStar);
export const alchemyRangeLabel = info => info?.minStar == null
  ? '★'+info?.star : info.grade === 0 ? '全★共通' : '★'+info.minStar+'〜'+info.maxStar;
// Keep persisted combat keys stable; all three now accept any incense category.
export const INCENSE_SLOTS = Object.freeze(['combat','combat2','combat3']);
export const COMBAT_INCENSE_SLOTS = INCENSE_SLOTS;
export const OFFENSIVE_INCENSE = 'offense_incense';
export const OFFENSIVE_INCENSE_MODES = Object.freeze({
 physical:Object.freeze({name:'物理攻勢',value:15}),
 magic:Object.freeze({name:'魔法攻勢',value:15}),
 weak:Object.freeze({name:'弱点攻勢',value:20}),
});
const bands = [
 ['offense', '攻勢の香', OFFENSIVE_INCENSE, 15, '物理・魔法与ダメージ＋15% または弱点部分＋20%（3戦）',1,'essence',[180,650,2200,10000],'combat',null,3],
 ['search','探索香','alchemy_search',0,'装備カテゴリの抽選重みを増加（出発時に選択）',2,null,[250,900,2500,12000],'reward'],
 ['search_precise','精密探索香','alchemy_search',0,'装備種の抽選重みを増加（出発時に選択）',3,'essence',[450,1800,4500,22000],'reward'],
 ['reward_essence','精霊招きの香','alchemy_reward',20,'エッセンス獲得率＋20pt（上限90%）',1,null,[150,500,1600,7500],'reward','essence'],
 ['reward_gold','財宝の香','alchemy_reward',30,'戦闘獲得G＋30%（固定賞金・売却・調査報酬は対象外）',1,null,[250,1000,2500,14000],'reward','gold'],
 ['bounty_lure','賞金首のおびき寄せ香','alchemy_encounter',70,'対象地点への入場1回の賞金首遭遇率＋70pt（上限80%）',1,null,[100,500,1200,5000],'encounter','bounty'],
 ['element_guard','属性結界の香','resist_elem_all',30,'選んだ1属性の味方全員の耐性＋30pt（3戦）',1,'essence',[150,400,1050,4500],'combat',null,3],
 ['status_guard','浄化の香','resist_status_all',40,'選んだ1系統の味方全員の状態異常耐性＋40pt（3戦）',1,'essence',[200,500,1400,5500],'combat',null,3],
 ['reward_powder','付与師の香','alchemy_reward',100,'エンチャント粉獲得量＋100%',2,'powder',[300,450,700,1000],'reward','powder'],
 ['monster_lure','魔物寄せの香','alchemy_encounter',5,'未討伐の通常敵を含む編成5倍・討伐数1〜4の編成3倍',1,null,[150,300,700,2000],'encounter','monster'],
];
export function alchemyCatalog(maxStar=12) {
 if (!Number.isInteger(maxStar)||maxStar<1||maxStar>12) throw Error('調合★範囲が不正');
 const items=[],recipes=[];
 const add=(row,tier)=>{
  const [family,name,effect,value,description,mana,extra,prices,slot,key=null,battles=null]=row;
  const {grade,minStar,maxStar:maxTier,minEssence,maxEssence}=tier;
  const ceiling=Math.min(maxStar,maxTier);
  const id=family+'_g'+grade;
  const materials=['mana_band_'+minStar+'_'+ceiling+':'+mana];
  if(extra==='essence')materials.push('essence_band_'+minEssence+'_'+Math.min(maxEssence,essenceGrade(ceiling))+':1');
  if(extra==='powder')materials.push('enchant_powder:1');
  const gold=prices[grade-1];
  items.push({id,name:name+'・'+tier.name,effect,target:slot==='combat'?'allies':'self',
    value,description,turns:null,battles,source:'調合のみ',shopRank:Infinity,price:0,
    alchemyV2:{family,grade,minStar,maxStar:ceiling,key,slot}});
  recipes.push({id:'rc_'+id,result:id,qty:'1',workshop_rank:1,materials:materials.join('|'),gold,alchemyV2:true});
 };
 for(const tier of ALCHEMY_TIERS)if(tier.minStar<=maxStar)for(const row of bands)add(row,tier);
 return {items,recipes};
}

export function installAlchemyV2(data){
 if(data.balance?.alchemy_v2?.enabled!==true)return data;
 if(data.balance?.loot_refresh?.active!==true||data.balance.loot_refresh.essenceRefresh?.enabled!==true)throw Error('新調合には新素材が必要');
 const {items,recipes}=alchemyCatalog(data.balance.alchemy_v2.maxStar??12);
 for(const r of recipes)for(const part of r.materials.split('|')){
  const id=part.split(':')[0],band=/^(mana|essence)_band_(\d+)_(\d+)$/.exec(id);
  if(band){
   for(let i=Number(band[2]);i<=Number(band[3]);i++){
    if(band[1]==='mana'?!data.materials.has('mana_star_'+i):![...data.materials.values()].some(m=>m.essenceGradeVersion===2&&m.essenceStage===i))
     throw Error('調合素材の等級が未登録：'+id);
   }
  }else if(!data.materials.has(id))throw Error('新調合素材が未登録：'+id);
 }
 for(const old of data.alchemyRecipes??[])data.items.delete(old.result);
 for(const [id,item] of data.items)if(item.dropIncense||item.alchemyV2||item.effect==='bounty_lure'||item.effect?.startsWith('buff_')||
   ['receive_heal','alchemy_buff','alchemy_debuff','alchemy_attack','resist_elem_all','resist_status_all',OFFENSIVE_INCENSE].includes(item.effect))data.items.delete(id);
 for(const item of items)data.items.set(item.id,item);
 // この時点ではG単位の換算済み。表示価格5,000Gをそのまま設定する。
 data.items.set('return_feather',{id:'return_feather',name:'帰還の羽',effect:'return_town',target:'party',
   description:'戦闘の合間に使うと戦利品を持ち帰って町に戻る',source:'店',shopRank:1,price:5000});
 data.alchemyRecipes=recipes;
 data.materialAlchemyRecipes={};
 data.alchemyConsolidated=true;
 return data;
}

// v5の所持品のみ町で一度精算。遠征中の写しや戦闘結果は変えない。
const formerGold=[600,1200,2400,3600,6000,7500,10500,15000,21000,30000,40000,50000];
const formerShared = new Set(['element_guard','status_guard','reward_powder','monster_lure']);
function reachedAlchemyGrade(data,game){
 const visited=new Set(game.worldJourney?.visited??[]);
 const nodes=(data.worldRoutes?.nodes??[]).filter(n=>visited.has(n.key)||game.cleared?.[n.id]>0);
 const star=Math.max(1,...nodes.map(n=>n.rank??1));
 return ALCHEMY_TIERS.find(t=>alchemyApplies(t,Math.min(star,data.balance?.alchemy_v2?.maxStar??12)))?.grade??1;
}
function retiredAlchemyItem(id,sharedGrade=1){
 if(formerShared.has(id))return {to:id+'_g'+sharedGrade};
 const oldShared=/^(eres_[a-z]+|sres_[a-z]+|reward_powder|monster_lure)_(\d+)$/.exec(id);
 if(oldShared){
  const family=oldShared[1].startsWith('eres_')?'element_guard':oldShared[1].startsWith('sres_')?'status_guard':oldShared[1];
  const tier=ALCHEMY_TIERS.find(t=>alchemyApplies(t,Number(oldShared[2])));
  return tier?{to:family+'_g'+tier.grade}:null;
 }
 let m=/^(search_precise|search|reward_essence|reward_gold|bounty_lure)_(\d+)$/.exec(id);
 if(m){const tier=ALCHEMY_TIERS.find(t=>alchemyApplies(t,Number(m[2])));return tier?{to:m[1]+'_g'+tier.grade}:null;}
 m=/^(buff_[a-z]+|debuff_[a-z]+|attack_(?:single|aoe)_[a-z]+|reward_(?:mana|stone))_(\d+)$/.exec(id);
 if(m&&formerGold[Number(m[2])-1])return {gold:Math.floor(formerGold[Number(m[2])-1]/(m[1].startsWith('attack_')?3:2))};
 return null;
}
// v5の出発記録は、所持品とは独立に正規化する。以前の耐性2枠または
// 戦闘3枠＋報酬・遭遇の記録は、戦闘枠を優先して共通3枠に収める。
export function previousIncensePlan(last){
 if(last?.slots)return last.slots;
 const plan={};
 const put=choice=>{
  const slot=INCENSE_SLOTS.find(key=>!plan[key]);
  if(slot&&choice)plan[slot]=typeof choice==='string'?{id:choice}:choice;
 };
 for(const key of INCENSE_SLOTS){
  const choice=last?.resistance?.[key];
  if(choice)plan[key]=typeof choice==='string'?{id:choice}:choice;
 }
 for(const key of ['element','status'])put(last?.resistance?.[key]);
 for(const [id,target] of [[last?.alchemy?.rewardId,last?.alchemy?.searchTarget],[last?.alchemy?.encounterId,undefined]]){
  if(id)put({id,...(target===undefined?{}:{target})});
 }
 return plan;
}
const formerStatusTargets={dot:'継続ダメージ',lock:'行動を封じる',limit:'行動を制限',weak:'弱体化'};
function currentDeparturePlan(data,game){
 const last=game.worldJourney?.lastDeparture;
 if(!data.alchemyConsolidated||!last||(!last.slots&&!last.resistance&&!last.alchemy))return null;
 const grade=reachedAlchemyGrade(data,game),plan={};
 const previous=previousIncensePlan(last);
 for(const key of INCENSE_SLOTS){
  const raw=previous[key],choice=typeof raw==='string'?{id:raw}:raw;
  if(!choice?.id)continue;
  if(data.items.get(choice.id)?.alchemyV2){plan[key]=choice;continue;}
  const retired=retiredAlchemyItem(choice.id,grade);
  if(!retired?.to||!data.items.get(retired.to)?.alchemyV2)continue;
  const element=/^eres_([a-z]+)_\d+$/.exec(choice.id);
  const status=/^sres_([a-z]+)_\d+$/.exec(choice.id);
  if(status&&!formerStatusTargets[status[1]])continue;
  const target=element?.[1]??formerStatusTargets[status?.[1]]??choice.target;
  plan[key]={id:retired.to,...(target===undefined?{}:{target})};
 }
 return last.slots&&JSON.stringify(last.slots)===JSON.stringify(plan)?null:plan;
}
export const hasRetiredAlchemyItems=(data,game)=>data.alchemyConsolidated===true&&Object.entries(game.items??{}).some(([id,n])=>
 !data.items.has(id)&&Number.isSafeInteger(n)&&n>0&&retiredAlchemyItem(id));
export const needsAlchemySettlement=(data,game)=>hasRetiredAlchemyItems(data,game)||currentDeparturePlan(data,game)!==null;
export function settleRetiredAlchemy(data,game){
 if(!data.alchemyConsolidated)return;
 const plan=currentDeparturePlan(data,game);
 if(plan!==null){
  const departure=game.worldJourney.lastDeparture;
  departure.slots=plan;
  delete departure.alchemy;
  delete departure.resistance;
 }
 if(!hasRetiredAlchemyItems(data,game))return;
 const sharedGrade=reachedAlchemyGrade(data,game);
 let converted=0,gold=0;
 for(const [id,n] of Object.entries(game.items)){
  if(data.items.has(id))continue;
  const old=retiredAlchemyItem(id,sharedGrade);
  if(!old||!Number.isSafeInteger(n)||n<1)continue;
  if(old.to&&data.items.has(old.to)){game.items[old.to]=(game.items[old.to]??0)+n;converted+=n;}
  else if(old.gold)gold+=old.gold*n;
  else continue;
  delete game.items[id];
 }
 if(!converted&&!gold)return;
 game.gold+=gold;
 game.notices??=[];
 game.notices.push('調合の整理：お香'+converted+'個を新しい種類に統合し、廃止品の調合費相当'+gold.toLocaleString()+'Gを返還しました。');
}

export function alchemyGuardTargets(data,item){
 if(item?.alchemyV2?.slot!=='combat')return [];
 if(item.effect===OFFENSIVE_INCENSE)return Object.entries(OFFENSIVE_INCENSE_MODES).map(([id,m])=>[id,m.name+' ＋'+m.value+'%']);
 if(item.effect==='resist_elem_all')return [...data.elements.values()].map(e=>[e.id,e.name]);
 if(item.effect==='resist_status_all')return [...new Set([...data.statusEffects.values()].map(e=>e.group))].filter(Boolean).map(group=>[group,group]);
 return [];
}

// 共通の選択検証。値と排他キーを出発・途中使用・UIで共有する。
export function combatIncenseEffect(data,item,target){
 if(!alchemyGuardTargets(data,item).some(([id])=>id===target))throw Error('お香の効果対象を選択してください。');
 const offense=item.effect===OFFENSIVE_INCENSE;
 const key=(offense?'odmg':item.effect==='resist_elem_all'?'eres':'sres')+':'+target;
 return {key,value:(offense?OFFENSIVE_INCENSE_MODES[target].value:item.value)/100,
   target, exclusive:offense?'offense':key};
}
export const incenseExclusive = entry => entry.key?.startsWith('odmg:')?'offense':entry.key;
// 勝敗・属性補正を変えず、実際に計算された直接ダメージの該当部分だけに乗算。
export function offensiveIncenseMultiplier(b,physical,weak) {
 const value=key=>{const x=b.incenseBuffs?.['odmg:'+key];return x?.[1]>0?x[0]:0;};
 return 1+Math.max(value(physical?'physical':'magic'),weak?value('weak'):0);
}

export const alchemyEffect = (unit,key) => unit.alchemyEffects?.[key]?.value??0;
// 同じ系統は最大値。同値は延長、下位は延長不可。
export function putAlchemyEffect(unit,key,value,turns=4,skipCurrent=false,b=null){
 if(!(value>0))return;
 const effects=unit.alchemyEffects??={};
 const old=effects[key],full=playerSupport(b)?.alchemy_full_rounds;
 const through=full==null?null:b.round+Math.max(turns,full);
 const next=through===null?{value,turns,skipCurrent}:{value,...roundState(b,through,'turns')};
 if(!old||value>old.value)effects[key]=next;
 else if(value===old.value){
   old.turns=Math.max(old.turns,next.turns);
   if(through!==null)old.roundThrough=Math.max(old.roundThrough??-1,through);
   else old.skipCurrent=old.skipCurrent||skipCurrent;
 }
}
export function tickAlchemyEffects(unit){
 for(const [key,e] of Object.entries(unit.alchemyEffects??{})){
  if(Number.isInteger(e.roundThrough))continue;
  if(e.skipCurrent){e.skipCurrent=false;continue;}
  if(--e.turns<=0)delete unit.alchemyEffects[key];
 }
}
export function stochasticExtra(base,rate,rng){
 const extra=base*rate,whole=Math.floor(extra),fraction=extra-whole;
 return whole+(fraction>0&&rng()<fraction?1:0);
}
export function expeditionAlchemyEntries(run,category){
 if(run?.alchemySlots)return Object.values(run.alchemySlots).filter(x=>x.slot===category);
 const entry=category==='reward'?run?.alchemyReward:run?.alchemyEncounter;
 return entry?[entry]:[];
}
export function rewardForAlchemyRun(run,star,key){
 const incense=expeditionAlchemyEntries(run,'reward').find(x=>alchemyApplies(x,star)&&(key===undefined||x.key===key));
 return key===undefined?incense?.key??null:incense??null;
}
export function encounterForAlchemyRun(run,key){
 return expeditionAlchemyEntries(run,'encounter').find(x=>x.key===key);
}
// Two search variants alter the same drop draw; all other distinct rewards/encounters can coexist.
export const departureIncenseExclusive = item => item.effect==='alchemy_search'?'search':item.alchemyV2.family;


// 出発画面からの選択を検証。選択済みの内容を遠征へ固定する。
export function selectAlchemyExpedition(data,game,{rewardId,encounterId,searchTarget}={},star){
 const select=(id,slot)=>{
  if(!id)return null;
  const item=data.items.get(id),info=item?.alchemyV2;
  if(!info||info.slot!==slot||!(game.items[id]>0))throw Error('使用できる香がありません');
  if(star!=null&&!alchemyApplies(info,star))throw Error('この地点では効果のない香です');
  return {id,...info,value:item.value};
 };
 const reward=select(rewardId,'reward'),encounter=select(encounterId,'encounter');
 let search=null;
 if(reward?.family==='search'||reward?.family==='search_precise'){
  const broad={weapon:2,armor:2,shield:5,cloak:5,accessory:3};
  let category=searchTarget?.category,kind=searchTarget?.kind??null,multiplier;
  if(reward.family==='search'){
   if(!Object.hasOwn(broad,category)||kind!==null)throw Error('探索対象を選択してください');
   multiplier=broad[category];
  }else{
   if(category==='weapon'&&data.weaponTypes.has(kind)&&commonWeaponAvailable(star??reward.minStar??reward.star,kind,data.dropRefreshRoleIdentityVersion))multiplier=10;
   else if(category==='armor'&&['heavy','medium','light'].includes(kind))multiplier=5;
   else if(category==='accessory'&&['ring','bracelet','necklace','charm'].includes(kind))multiplier=10;
   else throw Error('精密探索対象を選択してください');
  }
  search={...reward,category,kind,multiplier,name:data.items.get(reward.id).name};
 }else if(searchTarget)throw Error('探索香を選択してください');
 return {reward,encounter,search};
}
export function applyAlchemyExpedition(game,run,selection){
 if(!selection)return;
 const {reward,encounter,search}=selection;
 for(const chosen of [reward,encounter])if(chosen&&!(game.items[chosen.id]>0))throw Error('香の在庫が不足しています');
 if(reward){
  if(run.alchemyReward||run.dropIncense)throw Error('探索・報酬の香は1枠です');
  run.alchemyReward=reward;
  if(search)run.dropIncense=search;
 }
 if(encounter){
  if(run.alchemyEncounter)throw Error('遭遇調整の香は1枠です');
  run.alchemyEncounter=encounter;
 }
 for(const selected of [reward,encounter]){
  if(!selected)continue;
  game.items[selected.id]--;
  if(game.items[selected.id]===0)delete game.items[selected.id];
 }
}
export function monsterLurePatternWeight(data,game,pattern){
 let best=1;
 for(const id of pattern.enemies){
  const m=data.monsters.get(id);
  const role=data.monsterMaterialDrops?.drops.get(id)?.role ?? m?.role;
  if(!m||role!=='normal'||(m.season&&m.season!=='all'))continue;
  const defeats=game.catalog?.defeats?.[id]??0;
  best=Math.max(best,defeats===0?5:defeats<5?3:1);
 }
 return best;
}

export const ALCHEMY_CATEGORIES=Object.freeze([['combat','戦闘補助'],['reward','探索・報酬'],['encounter','遭遇調整']]);
export function alchemyCategory(item){
 return item?.alchemyV2?.slot??null;
}
export function alchemySearchTargets(data,precise,star){
 if(!precise)return [['weapon',null,'武器（2倍）'],['armor',null,'防具（2倍）'],['shield',null,'盾（5倍）'],['cloak',null,'マント（5倍）'],['accessory',null,'装飾品（3倍）']];
 return [...[...data.weaponTypes]
   .filter(([id])=>commonWeaponAvailable(star,id,data.dropRefreshRoleIdentityVersion))
   .map(([id,w])=>['weapon',id,w.name+'（10倍）']),
 ...[['heavy','重装'],['medium','中装'],['light','軽装']].map(([id,label])=>['armor',id,label+'（5倍）']),
 ...[['ring','指輪'],['bracelet','腕輪'],['necklace','首飾り'],['charm','お守り']].map(([id,label])=>['accessory',id,label+'（10倍）'])];
}
export function battleItemCategory(item){
 if(item.effect==='alchemy_attack')return 'attack';
 if(item.effect==='alchemy_buff'||item.effect?.startsWith('buff_'))return 'buff';
 if(item.effect==='alchemy_debuff')return 'debuff';
 if(item.effect?.startsWith('heal_')||item.effect==='revive_pct'||item.effect==='cure_status')return 'heal';
 return 'other';
}
