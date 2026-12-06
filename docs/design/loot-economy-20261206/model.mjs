// Design-only adapter. Nothing here is imported by the game.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { loadData, rngFor } from '../../../sim/balance.mjs';
import { rollBattleLoot, rollGearDrop } from '../../../game/js/loot.js';
import { makeEncounter, planWorldBounty, makeWorldBountyOffer } from '../../../game/js/encounter.js';
import { sellPrice } from '../../../game/js/town.js';
import { stackSellPrice } from '../../../game/js/shop-selling.js';
import { dismantlePowder, facilityUnlocks } from '../../../game/js/workshop.js';
import { dismantleFragment, STONE_STAGES } from '../../../game/js/workshop-materials.js';
import { roundGold, goldScale } from '../../../game/js/gold.js';
import { equipmentTier } from '../../../game/js/equipment-scaling.js';
export { rngFor };
export const data = loadData({ worldLayout: 'map5' });
export const nodes = data.worldRoutes.nodes.filter(n => !n.pending);
export const OUT = process.env.EQ_OUTPUT ? pathToFileURL(resolve(process.env.EQ_OUTPUT)+'/') : new URL('./results/', import.meta.url);
mkdirSync(OUT, {recursive:true});
export const proposal = JSON.parse(readFileSync(new URL(process.env.EQ_PROPOSAL??'./proposal.json', import.meta.url)));
export const rarities = [...data.rarityTable.map(r=>r.id), 'unique'];
export const sum = a => a.reduce((x,y)=>x+y,0);
export const mean = a => a.length ? sum(a)/a.length : 0;
export const q = (a,p) => a.length ? [...a].sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor((a.length-1)*p))] : null;
export const stats = a => ({n:a.length,mean:mean(a),p05:q(a,.05),p50:q(a,.5),p95:q(a,.95),se:a.length>1?Math.sqrt(sum(a.map(x=>(x-mean(a))**2))/(a.length-1)/a.length):0});
export const round5 = x => Math.max(5,Math.round(x/5)*5);
export const put = (name,obj) => writeFileSync(new URL(name,OUT),JSON.stringify(obj,null,2)+'\n');
export function csv(name,rows) {
  if(!rows.length) throw new Error(`Empty output ${name}`);
  const keys=[...new Set(rows.flatMap(Object.keys))];
  const field=x=>{const s=x==null?'':typeof x==='object'?JSON.stringify(x):String(x);return /[\n",]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
  writeFileSync(new URL(name,OUT),[keys.join(','),...rows.map(r=>keys.map(k=>field(r[k])).join(','))].join('\n')+'\n');
}
export function sale(star,ri,scheme='recommended',old=0) {
  if(scheme==='current')return old;
  if(scheme.startsWith('percent'))return Math.max(1,Math.floor(old*Number(scheme.slice(7))/100));
  const base=proposal.sale.baseGoldByStar[star-1];
  if(scheme==='fixed')return base;
  return round5(base*proposal.sale.rarityMultipliers[ri]);
}
export function shards(item,scheme='C') {
  const {ri,star}=item;
  const stage=ri===7?(star<=3?1:star<=5?2:star<=7?3:star<=9?4:5):Math.min(5,ri+1);
  let count=1;
  if(scheme==='B')count=[.5,.75,1,1,1,1,1,1][ri];
  if(['C','D','D2'].includes(scheme))count=proposal.dismantle.fragmentCounts[ri];
  if(scheme==='D2')return {stage:Math.min(stage,proposal.dismantle.maxFragmentStageByStar?.[star-1]??Math.min(5,star+1)),count};
  if(scheme==='D')return {stage:Math.min(stage,Math.ceil(star/2)),count:count*(1+.1*(star-1))};
  if(scheme==='E')count=.25;
  return {stage,count};
}
export function enhanceCost(star,from,weapon=true,version='recommended') {
  if(version==='current')return roundGold(data,goldScale(data)*equipmentTier(data,star).enhanceBase*Number(data.balance.enhance_cost_growth)**from*(weapon?1:.5),'ceil');
  return round5(data.economy.get(star).run_income*proposal.enhance.goldIncomeRatios[from]*(weapon?1:.5));
}
export function enchantCost(star,type='full',version='recommended') {
  return version==='current'?data.economy.get(star).craft_gold*2:round5(data.economy.get(star).run_income*proposal.enchant[type].goldIncomeRatio);
}
export function attemptExpectation(p,pity=.05) {
  let survival=1,total=0;
  for(let k=0; k<100 && survival>0;k++){total+=survival;survival*=1-Math.min(1,p+pity*k);}
  return total;
}
export function enhancement(star,target,weapon=true,version='recommended') {
  let gold=0;const stones=[0,0,0,0,0];
  for(let from=0;from<target;from++){
    const row=data.enhanceRates[from], count=version==='current'?Number(row.stone_count):proposal.enhance.stoneCounts[from];
    const tries=attemptExpectation(version==='current'?Number(row.success_rate):proposal.enhance.successRates[from]);
    gold+=tries*enhanceCost(star,from,weapon,version);stones[Number(row.stone_id.at(-1))-1]+=tries*count;
  }
  return {gold,stones};
}
const saleCache=new Map();
function compact(g) {
  const def=data.equipment.get(g.id),ri=rarities.indexOf(g.rarity),star=def.star;
  const key=star+':'+ri;
  if(!saleCache.has(key))saleCache.set(key,sellPrice(data,g));
  return {id:g.id,ri,star,slot:def.slot,kind:def.kind,effects:Object.keys(g.affixes??{}).length,powder:dismantlePowder(g),old:saleCache.get(key)};
}
// Cancel precisely the current rarity rank/floor multiplier in an isolated data view.
// rollGearDrop still uses the real slot, shield, category, affix and unique rules.
const views=new Map();
export function newDropView(star,floor,strong) {
  const key=[star,floor,strong].join(':');
  if(!views.has(key)){
    const bonus=1+.08*(floor-1)+.15*(star-1);
    views.set(key,{...data,rarityTable:data.rarityTable.map((r,i)=>({...r,weight:proposal.drop[strong?'strongRarity':'normalRarity'][i]/(i>=2?bonus:1)}))});
  }
  return views.get(key);
}
export function sample(node,season,seed,{lure=false,combat=null}={}) {
  const rng=rngFor(seed), lootRng=rngFor(seed^0x65789432), newRng=rngFor(seed^0x7f42ab91);
  const game={party:[],storage:{gear:[],materials:{}},nextGearUid:1};
  const route=data.dungeonFloors.filter(r=>r.dungeonId===node.id);
  const bounty=planWorldBounty(data,game,node,rng,{lure});
  const out={key:node.key,map:node.region??1,star:data.dungeons.get(node.id).rank,season,seed,battles:0,enemies:0,strong:0,elites:0,bounties:0,bountyFame:0,battleGold:0,bountyGold:0,materials:{},current:[],mass:[]};
  let elites=0;
  for(const row of route) for(let bi=0;bi<row.battles;bi++){
    const isBounty=bounty?.floor===row.floor&&bounty.battle===bi;
    const enemies=isBounty?makeWorldBountyOffer(data,node.id,row,bounty,season,rng).enemies:
      makeEncounter(data,node.id,row.floor,rng,{boss:row.lastBattleIsBoss&&bi===row.battles-1,season,elites:true,maxElites:Math.max(0,data.monsterElites.maxPerExpedition-elites),rowOverride:row});
    elites+=enemies.filter(e=>e.eliteId).length;
    out.battles++;out.enemies+=enemies.length;out.elites=elites;
    if(combat)combat(enemies,row,out.battles);
    const old=rollBattleLoot(data,game,node.id,row.floor,enemies,lootRng,{route});
    out.battleGold+=roundGold(data,old.gold);
    if(isBounty){out.bounties++;out.bountyGold+=enemies.find(e=>e.bounty).rewardProfile?.gold??bounty.rewardGold;out.bountyFame+=enemies.find(e=>e.bounty).rewardProfile?.fame??0;}
    for(const m of old.materials)out.materials[m.id]=(out.materials[m.id]??0)+m.count;
    out.current.push(...old.gear.map(compact));
    out.mass.push(...old.gear.filter(g=>data.equipment.get(g.id).unique).map(compact));
    for(const enemy of enemies){
      const strong=!!(enemy.boss||enemy.bounty||enemy.eliteId);out.strong+=Number(strong);
      const [lo,hi]=proposal.drop[strong?'strongCount':'normalCount'];
      const count=lo+Math.floor(newRng()*(hi-lo+1));
      const view=newDropView(out.star,row.floor,strong);
      for(let i=0;i<count;i++){
        const gear=rollGearDrop(view,game,node.id,row.floor,newRng);
        if(!gear)throw new Error(`Empty drop pool ${node.id}`);
        out.mass.push(compact(gear));
      }
    }
  }
  out.fee=roundGold(data,data.economy.get(out.star).run_income*data.dungeons.get(node.id).incomeMul*data.balance.dungeon.expedition_fee_rate);
  out.materialSale=sum(Object.entries(out.materials).map(([id,c])=>stackSellPrice(data,'material',id)*c));
  return out;
}
export function resources(items,version='recommended') {
  const f=[0,0,0,0,0];let powder=0,sell=0;
  for(const item of items){const s=shards(item,version==='current'?'A':proposal.dismantle.scheme);f[s.stage-1]+=s.count;powder+=item.powder;sell+=sale(item.star,item.ri,version==='current'?'current':'recommended',item.old);}
  return {fragments:f,powder,sell};
}
export function directMaterials(materials){return {stones:Array.from({length:5},(_,i)=>materials['enhancement_stone_'+(i+1)]??0),powder:materials.enchant_powder??0};}
export function workshopStages(){return data.facilityRanks.map(r=>({...r,unlocks:facilityUnlocks(data,'workshop',Number(r.rank)).length}));}
