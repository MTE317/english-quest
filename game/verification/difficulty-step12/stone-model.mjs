import assert from 'node:assert/strict';
import { gearDef } from '../../js/character.js';
import { gearRarity } from '../../js/equipment-scaling.js';
import { starStoneId } from '../../js/workshop-materials.js';

const baseline = { common:1, uncommon:1, rare:2, epic:2, legendary:3, artifact:3, origin:5, unique:2 };
const startingCosts = [2,3,4,4,5,5,6,7,8,10];
export const variants = {
  A: {},
  B: { carryHalf: true },
  C: { multiplier: 2 },
  D: { multiplier: 3 },
  E: { costs:[1,2,3,4,5,5,6,7,8,10] },
  F: { salvage:{ common:1, uncommon:2, rare:2, epic:3, legendary:4, artifact:5, origin:6, unique:2 } },
  G: { lowerRatio: 2 },
};
export function withStones(data, variant) {
  const v = variants[variant], economy = data.balance.equipment_economy, s = economy.starStones;
  assert(v && data.balance.loot_refresh.active && s.enabled);
  assert.deepEqual(s.costs, startingCosts);
  assert.deepEqual(s.salvage, baseline);
  assert.equal(s.lowerRatio, 3);
  if (variant === 'A') return data;
  const salvage = v.salvage ?? Object.fromEntries(Object.entries(s.salvage).map(([k,n]) => [k,n * (v.multiplier ?? 1)]));
  return { ...data, balance:{...data.balance,equipment_economy:{...economy,
    starStones:{...s,salvage, costs:v.costs ?? s.costs, lowerRatio:v.lowerRatio ?? s.lowerRatio}}} };
}

const add = (record, key, n=1) => { record[key]=(record[key]??0)+n; };
export function enhancementAudit(data, variant, profile, seed) {
  const table={}, entries={}, firstHigher={}, remainders={};
  const row = star => table[star]??={battles:0,wins:0,drops:{},banked:{},sales:{},salvages:{},stones:0,
    enhancementAttempts:0,enhancementSuccesses:0,gold:0,spent:{},enhancementTargets:{},stoneBlocks:0,goldBlocks:0};
  const gearRow = g => ({uid:g.uid,id:g.id,star:gearDef(data,g).star,rarity:gearRarity(g),enh:g.enh});
  function entry(star, at, game) {
    const snapshot = () => ({...at,gold:game.gold,weapons:game.party.map(m=>m.equip.weapon?gearRow(m.equip.weapon):null),
      equipped:game.party.flatMap(m=>Object.values(m.equip).filter(Boolean).map(gearRow)),
      stones:Object.fromEntries(Object.entries(game.storage.materials).filter(([id])=>id.startsWith('enhancement_stone_star_')))});
    entries[star]??=snapshot();
    for (const earlier of Object.keys(entries).map(Number)) if (star>earlier && !firstHigher[earlier]) firstHigher[earlier]=snapshot();
  }
  function battle(star, result) {
    const r=row(star); r.battles++;
    if(result.result==='win')r.wins++;
    for(const g of result.loot?.gear??[])add(r.drops,gearRarity(g));
  }
  function bank(gears) {
    for (const g of gears) add(row(gearDef(data,g).star).banked,gearRarity(g));
  }
  function dispose(kind, game, item, run) {
    const {star,rarity,enh}=gearRow(item),r=row(star),id=starStoneId(star);
    if(kind==='sellGear'){const out=run();add(r.sales,rarity);return out;}
    const before=game.storage.materials[id]??0;
    const out=run();
    const native=(game.storage.materials[id]??0)-before;
    if(variants[variant].carryHalf && star>0 && enh===0){
      const half=(remainders[star]??0)+native;
      game.storage.materials[id]=(game.storage.materials[id]??0)+Math.floor(half/2);
      remainders[star]=half%2;
    }
    add(r.salvages,rarity); r.stones+=(game.storage.materials[id]??0)-before;
    return out;
  }
  function quote(dataQuote, item, game, available, floor, canChoose){
    if(!dataQuote?.unlocked||!canChoose)return;
    const r=row(gearDef(data,item).star);
    if(available<dataQuote.stone.count)r.stoneBlocks++;
    if(game.gold-dataQuote.price<floor)r.goldBlocks++;
  }
  function enhance(game,item,run){
    const before={gold:game.gold,stones:{...game.storage.materials},enh:item.enh}, r=row(gearDef(data,item).star);
    const out=run();
    r.enhancementAttempts++; r.gold+=before.gold-game.gold;
    if(item.enh>before.enh){r.enhancementSuccesses++;add(r.enhancementTargets,item.enh);}
    for (const [id,n] of Object.entries(before.stones))
      if(id.startsWith('enhancement_stone_star_')&&n>(game.storage.materials[id]??0))add(r.spent,id,n-(game.storage.materials[id]??0));
    return out;
  }
  return {entry,battle,bank,dispose,quote,enhance,finish:()=>({variant,profile,seed,table,entries,firstHigher,remainders})};
}
