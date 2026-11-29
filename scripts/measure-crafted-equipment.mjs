import fs from 'node:fs';
import {buildGameData,GAME_FILES} from '../game/js/gamedata.js';
import {parseCsv} from '../game/js/csv.js';
import {createNewGame,defaultPartySpecs} from '../game/js/game-state.js';
import {makeGear,weaponPower,spellPower,armorPieceValue} from '../game/js/character.js';
import {createBattle,makeEnemy,setPending,resolvePending} from '../game/js/battle.js';
const root=new URL('../',import.meta.url);
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,file])=>{const text=fs.readFileSync(new URL('data/'+file,root),'utf8').replace(/^\uFEFF/,'');return [key,file.endsWith('.json')?JSON.parse(text):parseCsv(text).rows];}));
const data=buildGameData(raw);
function setup(star){const g=createNewGame(data,defaultPartySpecs(data));const m=g.party[0];m.job='warrior';m.lv=[5,15,25][star-1];m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));return g;}
function attack(star,mul,rarity='common'){
 data.balance.crafting.base_multiplier=mul;
 let sum=0;
 for(let seed=1;seed<=100;seed++){
  const g=setup(star),m=g.party[0];m.equip.weapon=makeGear(g,`sword_t${star*2}`,{rarity});m.equip.weapon.crafted=mul!==1;
  const enemy=makeEnemy(data,'slime',{lv:m.lv});enemy.hp=enemy.maxHp=1e8;enemy.evasion=0;
  const b=createBattle(data,g,{enemies:[enemy],seed});b.turn={side:'ally',i:0};setPending(b,{type:'attack',target:0},{});resolvePending(data,g,b,true);
  sum+=enemy.maxHp-b.enemies[0].hp;
 }
 return sum/100;
}
const candidates=[1.05,1.08,1.10,1.12];
const combat=[1,2,3].map(star=>{const common=attack(star,1);return {star,level:[5,15,25][star-1],commonDamage:common,legendaryDamage:attack(star,1,'legendary'),candidates:candidates.map(mul=>{const damage=attack(star,mul);return {multiplier:mul,damage,increasePercent:Math.round((damage/common-1)*10000)/100};})};});
data.balance.crafting.base_multiplier=1.1;
const numeric=[1,2,3].map(star=>{
 const g=setup(star),m=g.party[0],normal=makeGear(g,`sword_t${star*2}`),crafted={...normal,crafted:true};
 const armor=makeGear(g,`heavy_body_t${star*2}`),staff=makeGear(g,`staff_t${star*2}`);m.job='white_mage';
 const spell={common:spellPower(data,m,staff),crafted:spellPower(data,m,{...staff,crafted:true})};m.job='warrior';
 return {star,weapon:{common:weaponPower(data,m,normal),crafted:weaponPower(data,m,crafted)},armor:{common:armorPieceValue(data,m,armor),crafted:armorPieceValue(data,m,{...armor,crafted:true})},spell};
});
const supply={},demand={};
for(const season of ['spring','summer','autumn','winter'])for(const n of data.worldRoutes.nodes){
 const pool=n.pool.map(id=>data.monsters.get(id)).filter(m=>m.season==='all'||m.season===season);
 const total=pool.reduce((v,m)=>v+(n.weights?.[m.id]??1),0);
 for(const m of pool){const e=data.essences.conversions[m.materialCommon];if(e)supply[e]=(supply[e]??0)+(n.weights?.[m.id]??1)/total;}
}
for(const r of data.recipes.filter(r=>Number(r.workshop_rank)<=3))for(const part of r.materials.split('|')){const [id,n]=part.split(':');if(id.startsWith('essence_'))demand[id]=(demand[id]??0)+Number(n);}
const total=Object.values(supply).reduce((a,b)=>a+b,0);
const essenceDistribution=Object.entries(supply).map(([id,v])=>({id,name:data.materials.get(id).name,referenceSupplyPercent:Math.round(v/total*1000)/10,recipeDemand:demand[id]??0})).sort((a,b)=>b.referenceSupplyPercent-a.referenceSupplyPercent);
const result={method:'同じ★・レベル・職・強化値で付与効果なしの正解通常攻撃を100seed比較。候補倍率は基礎値だけに適用。供給割合は各季節・各地点を等頻度で訪問し通常枠から1体抽選する参考値（季節優先枠・敵数・経路の頻度差は含めない）。',selectedMultiplier:1.10,combat,numeric,essenceDistribution};
fs.mkdirSync(new URL('docs/verification/',root),{recursive:true});
fs.writeFileSync(new URL('docs/verification/crafted-equipment.json',root),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
