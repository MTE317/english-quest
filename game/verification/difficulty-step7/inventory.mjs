// Usage from repo: node game/verification/difficulty-step7/inventory.mjs [output-directory]
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const root=pathToFileURL(resolve(process.env.EQ7_REPO??'.')+'/');
const load=rel=>import(new URL(rel,root));
const {loadLiveData}=await load('game/verification/difficulty-design/live-data.mjs');
const {formations}=await load('game/verification/star-winrate/measure.mjs');
const {createNewGame,defaultPartySpecs}=await load('game/js/game-state.js');
const {itemShopStock}=await load('game/js/town.js');
const {alchemyCategory,alchemyGrade}=await load('game/js/alchemy-v2.js');
const {rollBattleLoot}=await load('game/js/loot.js');
const {rngFor}=await load('sim/balance.mjs');
const data=await loadLiveData();
const shopGame=createNewGame(data,defaultPartySpecs(data));
assert.equal(data.balance.alchemy_v2.enabled,true,'Must use as-published web data.');
const recipes=data.alchemyRecipes;
assert(recipes.every(x=>x.alchemyV2));
const csv=(name,rows)=>{
 const cols=Object.keys(rows[0]);
 const q=x=>x==null?'':'"'+String(x).replaceAll('"','""')+'"';
 writeFileSync(join(process.argv[2]??'.',name),cols.join(',')+'\n'+rows.map(r=>cols.map(c=>q(r[c])).join(',')).join('\n')+'\n');
};
const statusDetails={
 alchemy_buff:'同能力の薬は最大値、同値残り4行動へ延長、下位で延長しない。技能の補正と加算後に上限。',
 alchemy_debuff:'同能力の粉・液は最大値、同値延長。能力弱体耐性とボス補正を適用後に抽選。技能と加算後に上限。',
 resist_elem_all:'属性枠1つ、後から焚いた香が上書き。状態異常枠とは併用可。技能・装備と加算後に上限。',
 resist_status_all:'状態異常枠1つ、後から焚いた香が上書き。属性枠とは併用可。技能・装備と加算後に上限。',
 alchemy_search:'探索と報酬は共有1枠。対象★のみ。通常:武器×2・防具×2・盾×5・マント×5・装飾×3、精密:武器種×10・防具種×5・装飾種×10。',
 alchemy_reward:'探索と報酬は共有1枠。対象★のみ。',
 alchemy_encounter:'遭遇枠1つ。対象★のみ。魔物寄せは通常敵の未討伐5倍、図鑑未完成3倍、編成中最大。賞金首は対象地点で単発。',
};
const usage={
 alchemy_buff:'戦闘中、発動者が1行動を消費',
 alchemy_attack:'戦闘中、発動者が1行動を消費',
 alchemy_debuff:'戦闘中、生存中かつ石化していない敵単体、発動者が1行動を消費',
 resist_elem_all:'遠征中・戦闘外',
 resist_status_all:'遠征中・戦闘外',
 alchemy_search:'出発時に選択',
 alchemy_reward:'出発時に選択',
 alchemy_encounter:'出発時に選択。賞金首香は対応する★・賞金首のいる地点のみ',
 return_town:'遠征中、戦闘外の帰還可能時点',
};
const defineUnit=x=>x.effect==='alchemy_attack'?'基礎ダメージ値':
x.effect==='alchemy_buff'&&['crt','hit','eva'].includes(x.alchemyV2?.key)?'pt':
x.effect==='alchemy_buff'||x.effect==='alchemy_debuff'?'%':
x.effect==='resist_elem_all'||x.effect==='resist_status_all'?'pt':
x.effect==='heal_hp'||x.effect==='heal_mp'||x.effect==='heal_hp_all'?'回復値':
x.effect==='heal_hp_pct'||x.effect==='heal_mp_pct'||x.effect==='heal_hp_all_pct'||x.effect==='revive_pct'?'最大値に対する%':
x.effect==='alchemy_reward'?({essence:'pt',stone:'個/3勝',mana:'%',gold:'%',powder:'%'}[x.alchemyV2?.key]??''):
x.effect==='alchemy_encounter'?(x.alchemyV2.key==='bounty'?'pt':'未討伐編成の倍率'):'';
const row=(x,r,price)=>({
 id:x.id,name:x.name,source:r?'調合':'店',category:r?alchemyCategory(x):x.effect,star:x.alchemyV2?.star,effect:x.effect,
 key:x.alchemyV2?.key,value:x.value,units:defineUnit(x),detail:x.valueText,element:x.effect==='alchemy_attack'?x.alchemyV2.key:x.effect==='resist_elem_all'?String(x.valueText).split(':')[0]:null,
 target:x.target,turns:x.turns,battles:x.battles,statReference:x.effect==='alchemy_attack'?'使用者能力参照なし; 物理はDEF、その他RES':null,
 consumptionAndDuration:usage[x.effect]??'説明文と戦闘・遠征のUIに従う',
 stackRule:statusDetails[x.effect],slot:x.alchemyV2?.slot,cap:x.id==='return_feather'&&x.alchemyV2?'個別上限なし':10,
 recipe:r?.id,materials:r?.materials,mana:r?Number(r.materials.split('|')[0].split(':')[1]):null,
 grade:r&&r.materials.includes('essence')?alchemyGrade(x.alchemyV2.star):null,qty:r?Number(r.qty):1,gold:r?r.gold:price,
 goldPerUnit:r?r.gold/Number(r.qty):price,description:x.description,
});
const inventory=[...recipes.map(r=>row(data.items.get(r.result),r)),...itemShopStock(data,shopGame).map(s=>row(s.item,null,s.price))];
assert.equal(inventory.filter(r=>r.source==='調合').length,456);
assert.equal(new Set(inventory.map(r=>r.id)).size,inventory.length);
csv('alchemy-inventory.csv',inventory);

const roles=['normal','strong','midboss','boss','bounty'];
const supply=[];
for(let star=1;star<=7;star++){
 const sites=data.worldRoutes.nodes.filter(n=>n.rank===star).map(n=>({node:n,pools:formations(data,n,24,1729+star)}));
 for(const role of roles){
  const eligible=sites.filter(x=>x.pools[role].length);
  if(!eligible.length)continue;
  const rng=rngFor(star*9017+roles.indexOf(role)),counts=new Map(),hits=new Map(),n=800;
  for(let k=0;k<n;k++){
   const s=eligible[Math.floor(rng()*eligible.length)],p=s.pools[role];
   const f=p[Math.floor(rng()*p.length)];
   const loot=rollBattleLoot(data,shopGame,s.node.id,f.floor,f.foes,rng);
   const materials=new Map();
   for(const {id,count} of loot.materials)if(/^mana_star_|^essence_v2_/.test(id))materials.set(id,(materials.get(id)??0)+count);
   for(const [id,c] of materials){
    counts.set(id,(counts.get(id)??0)+c);
    if(c>0)hits.set(id,(hits.get(id)??0)+1);
   }
  }
  for(const [id,mat] of data.materials)if(id==='mana_star_'+star||id.startsWith('essence_v2_')&&mat.essenceStage===alchemyGrade(star)){
   const c=counts.get(id)??0,h=hits.get(id)??0;
   supply.push({star,role,sites:eligible.length,victoryRolls:n,material:id,name:mat.name,total:c,rollsWithMaterial:h,meanPerWin:c/n,chanceAtLeastOne:h/n});
  }
 }
}
csv('alchemy-material-supply.csv',supply);
console.log({recipeCount:recipes.length,shopCount:inventory.length-recipes.length,supplyRows:supply.length});
