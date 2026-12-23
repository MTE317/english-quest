import { essenceGrade } from './essence-grades.js?v=essence-refresh-1';
import { commonWeaponAvailable } from './common-weapon-drops.js';
import { playerSupport, roundState } from './player-support-rules.js?v=player-support-1';
// 調合 v2。公開★1〜12の攻撃基礎威力は単体・全体を別々に設定。
export const ALCHEMY_GOLD = Object.freeze([600,1200,2400,3600,6000,7500,10500,15000,21000,30000,40000,50000]);
export const ALCHEMY_SUPPORT_GOLD = Object.freeze(ALCHEMY_GOLD.map(gold=>gold/2));
export const ALCHEMY_POWER = Object.freeze([125,200,300,325,475,875,1200,2100,2700,3500,4400,5600]);
export const ALCHEMY_AREA_POWER = Object.freeze([50,75,100,150,210,300,400,1050,1350,1750,2200,2800]);
const stats = [
 ['str','力の薬','STR','beast_dragon'],['dex','技巧の薬','DEX','machine'],['mag','叡智の薬','MAG','spirit'],
 ['mnd','慈愛の薬','MND','life'],['def','守りの薬','DEF','machine'],['res','魔除けの薬','RES','soul'],
 ['spd','疾風の薬','SPD','wing_bug'],['luk','幸運の薬','LUK','humanoid_demon'],
 ['crt','鷹の目の薬','会心率','humanoid_demon'],['acc','精密の薬','命中率','machine'],['eva','身かわしの薬','回避率','wing_bug'],
];
const elements = [
 ['slash','斬撃','刃よけ','刃','humanoid_demon'],['pierce','刺突','槍よけ','貫き','wing_bug'],
 ['blunt','打撃','衝撃よけ','破砕','machine'],['fire','炎','炎よけ','火炎','fire'],
 ['ice','氷','氷よけ','氷結','ice'],['wind','風','風よけ','烈風','wind'],
 ['earth','土','土よけ','大地','earth'],['thunder','雷','雷よけ','雷鳴','thunder'],
 ['water','水','水よけ','激流','water'],['light','光','光よけ','閃光','light'],
 ['dark','闇','闇よけ','暗黒','dark'],['none','無','無属性よけ','魔力','spirit'],
];
const statuses = [
 ['dot','浄血の香','継続ダメージ','生命','life','毒・猛毒・火傷・出血'],
 ['lock','覚醒の香','行動を封じる','機巧','machine','睡眠・麻痺・凍結・スタン・石化・束縛'],
 ['limit','澄心の香','行動を制限','精霊','spirit','恐怖・沈黙・封印・暗闇・混乱・魅了・挑発'],
 ['weak','護りの香','弱体化','霊魂','soul','呪い・魔力漏出・死の宣告'],
];
const debuffs = [
 ['str','脱力の粉','STR','beast_dragon'],['mag','魔力減退の粉','MAG','spirit'],
 ['def','腐食液','DEF','life'],['res','魔力阻害液','RES','soul'],['spd','鈍化の粉','SPD','earth'],
];
const reward = [
 ['mana','魔素集めの香',50,3,'魔素獲得量+50%'],
 ['essence','精霊招きの香',20,3,'エッセンス獲得率+20pt'],
 ['gold','財宝の香',30,3,'戦闘獲得G+30%'],
 ['stone','鍛冶師の香',1,5,'対象★の戦闘3勝ごとに同★強化石1個'],
 ['powder','付与師の香',30,3,'エンチャント粉獲得量+30%'],
];
export const alchemyGrade = essenceGrade;
export function alchemyCatalog(maxStar=12) {
 if (!Number.isInteger(maxStar)||maxStar<1||maxStar>12) throw Error('調合★範囲が不正');
 const items=[],recipes=[];
 const add=(star,family,name,effect,target,value,description,options={})=>{
   const {essence=null,mana=3,qty=2,gold=ALCHEMY_GOLD[star-1],turns=null,battles=null,key=null,slot=null,valueText=null,fixedId=null}=options;
   const id=fixedId??family+'_'+star;
   const materials=['mana_star_'+star+':'+mana];
   if(essence)materials.push((essence==='any'?'essence_v2_any_':'essence_v2_'+essence+'_')+alchemyGrade(star)+':1');
   items.push({id,name:fixedId?name:name+' ★'+star,effect,target,value,valueText,description,turns,battles,source:'調合のみ',shopRank:Infinity,price:0,alchemyV2:{family,star,key,slot}});
   recipes.push({id:'rc_'+id,result:id,qty:String(qty),workshop_rank:1,materials:materials.join('|'),gold,alchemyV2:true});
 };
 for(let star=1;star<=maxStar;star++){
  const resist=10+star*5;
  for(const [key,name,label,essence] of stats){
   const rate=key==='acc'?3+star*2:['crt','eva'].includes(key)?1+star*2:5+star*5;
   add(star,'buff_'+key,name,'alchemy_buff','allies',rate,'味方全員の'+label+'+'+rate+(['crt','acc','eva'].includes(key)?'pt':'%')+'（4行動）',{essence,turns:4,key:key==='acc'?'hit':key});
  }
  for(const [el,label,guard,crystal,essence] of elements){
   add(star,'eres_'+el,guard+'の香','resist_elem_all','allies',resist,label+'耐性+'+resist+'pt（3戦）',{essence,battles:3,slot:'element',valueText:el+':'+resist});
   for(const [kind,suffix,target,power] of [['single','の結晶','enemy',ALCHEMY_POWER[star-1]],['aoe','の爆晶','enemies',ALCHEMY_AREA_POWER[star-1]]])
    add(star,'attack_'+kind+'_'+el,crystal+suffix,'alchemy_attack',target,power,'敵'+(kind==='single'?'単体':'全体')+'に'+label+'属性ダメージ（'+(kind==='single'?'基礎威力':'1体あたり基礎威力')+power+'）',{essence,qty:3,key:el});
  }
  for(const [key,name,group,,essence,label] of statuses)
   add(star,'sres_'+key,name,'resist_status_all','allies',resist,label+'への耐性+'+resist+'pt（3戦）',{essence,battles:3,slot:'status',valueText:group+':'+resist});
  for(const [key,name,label,essence] of debuffs)
   add(star,'debuff_'+key,name,'alchemy_debuff','enemy',7+star*3,'敵単体の'+label+'-'+(7+star*3)+'%（4行動）',{essence,turns:4,key});
  add(star,'search','探索香','alchemy_search','self',0,'出発時に装備カテゴリを選択',{mana:3,qty:1,gold:ALCHEMY_SUPPORT_GOLD[star-1],slot:'reward'});
  add(star,'search_precise','精密探索香','alchemy_search','self',0,'出発時に個別装備種を選択',{mana:5,essence:'any',qty:1,gold:ALCHEMY_SUPPORT_GOLD[star-1],slot:'reward'});
  for(const [key,name,value,mana,desc] of reward)
   add(star,'reward_'+key,name,'alchemy_reward','self',value,desc,{mana,qty:1,gold:ALCHEMY_SUPPORT_GOLD[star-1],key,slot:'reward'});
  add(star,'bounty_lure','賞金首のおびき寄せ香','alchemy_encounter','self',15,'対象地点の賞金首遭遇率+15pt',{essence:'humanoid_demon',mana:5,qty:1,gold:ALCHEMY_SUPPORT_GOLD[star-1],key:'bounty',slot:'encounter'});
  add(star,'monster_lure','魔物寄せの香','alchemy_encounter','self',5,'未討伐敵5倍・図鑑未完成敵3倍',{mana:2,qty:1,gold:ALCHEMY_SUPPORT_GOLD[star-1],key:'monster',slot:'encounter'});
 }
 add(1,'return_feather','帰還の羽','return_town','party',null,'戦利品を持ち帰って町に戻る',{mana:5,qty:1,gold:10000,fixedId:'return_feather'});
 return {items,recipes};
}
// ブラウザ試遊用設定と直接ビルドの明示 opt-in を分離。
// legacy IDは意図的に再利用。公開時は初期化または別途移行を必須とする。
export function installAlchemyV2(data){
 if(data.balance?.alchemy_v2?.enabled!==true)return data;
 if(data.balance?.loot_refresh?.active!==true||data.balance.loot_refresh.essenceRefresh?.enabled!==true)throw Error('新調合には新素材が必要');
 const {items,recipes}=alchemyCatalog(data.balance.alchemy_v2.maxStar??7);
 for(const r of recipes)for(const part of r.materials.split('|')){
  const id=part.split(':')[0];
  if(!id.startsWith('essence_v2_any_')&&!data.materials.has(id))throw Error('新調合素材が未登録：'+id);
 }
 for(const old of data.alchemyRecipes??[])if(old.result!=='return_feather')data.items.delete(old.result);
 data.items.delete('bounty_lure');
 for(const item of items){
   if(data.basicJobRules?.player_support?.version===1&&['alchemy_buff','alchemy_debuff'].includes(item.effect))
     item.description=item.description.replace('4行動',`付与巡＋${data.basicJobRules.player_support.alchemy_full_rounds}巡`);
   data.items.set(item.id,item);
 }
 data.alchemyRecipes=recipes;
 data.materialAlchemyRecipes={};
 return data;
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
export function rewardForAlchemyRun(run,star){
 const incense=run?.alchemyReward;
 return incense&&incense.star===star?incense.key:null;
}

// 出発画面からの選択を検証。選択済みの内容を遠征へ固定する。
export function selectAlchemyExpedition(data,game,{rewardId,encounterId,searchTarget}={}){
 const select=(id,slot)=>{
  if(!id)return null;
  const item=data.items.get(id),info=item?.alchemyV2;
  if(!info||info.slot!==slot||!(game.items[id]>0))throw Error('使用できる香がありません');
  return {id,star:info.star,key:info.key,family:info.family};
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
   if(category==='weapon'&&data.weaponTypes.has(kind)&&commonWeaponAvailable(reward.star,kind,data.dropRefreshRoleIdentityVersion))multiplier=10;
   else if(category==='armor'&&['heavy','medium','light'].includes(kind))multiplier=5;
   else if(category==='accessory'&&['ring','bracelet','necklace','charm'].includes(kind))multiplier=10;
   else throw Error('精密探索対象を選択してください');
  }
  search={id:reward.id,star:reward.star,category,kind,multiplier,name:data.items.get(reward.id).name};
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
  const role=data.monsterMaterialDrops?.drops.get(id)?.role;
  if(!m||role!=='normal'||(m.season&&m.season!=='all'))continue;
  const defeats=game.catalog?.defeats?.[id]??0;
  best=Math.max(best,defeats===0?5:defeats<5?3:1);
 }
 return best;
}

export const ALCHEMY_CATEGORIES=Object.freeze([['buff','能力強化'],['element','属性耐性'],['status','状態異常耐性'],['single','単体攻撃'],['area','全体攻撃'],['debuff','デバフ'],['search','探索'],['support','冒険補助']]);
export function alchemyCategory(item){
 const info=item?.alchemyV2;
 if(!info)return null;
 if(item.effect==='alchemy_buff')return 'buff';
 if(info.slot==='element'||info.slot==='status')return info.slot;
 if(item.effect==='alchemy_attack')return item.target==='enemies'?'area':'single';
 if(item.effect==='alchemy_debuff')return 'debuff';
 if(item.effect==='alchemy_search')return 'search';
 return 'support';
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
