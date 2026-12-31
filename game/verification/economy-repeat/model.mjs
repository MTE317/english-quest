import assert from 'node:assert/strict';
import {gearDef,canEquip,equipFromStorage,slotAcceptsGear} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill} from '../../js/growth.js';
import {magicStoneCatalog} from '../../js/magic-stone-catalog.js';
import {magicStoneContext} from '../../js/magic-stone-town.js';
import {magicStoneRecipeUnlocked} from '../../js/magic-stone-unlocks.js';
import {quoteMagicStoneCraft,planMagicStoneCommand} from '../../js/magic-stone-transactions.js';
import {itemShopStock} from '../../js/town.js';

export const mandatorySlots=['weapon','body','head','arm','cloak','accessory1','accessory2'];
export const sum=obj=>Object.values(obj??{}).reduce((a,b)=>a+b,0);
export const diff=(before,after)=>Object.fromEntries([...new Set([...Object.keys(before),...Object.keys(after)])].map(id=>[id,(after[id]??0)-(before[id]??0)]).filter(([,n])=>n));
export const add=(into,delta)=>{for(const [id,n] of Object.entries(delta))into[id]=(into[id]??0)+n;return into;};
export function gearDistribution(data,gear){
  const stars={},qualities={},bySlot={},byStarQuality={};
  for(const g of gear){const def=gearDef(data,g);add(stars,{[def.star]:1});add(qualities,{[g.quality]:1});add(bySlot,{[def.slot]:1});add(byStarQuality,{[`${def.star}:${g.quality}`]:1});}
  return {count:gear.length,stars,qualities,bySlot,byStarQuality};
}

// A deterministic, inventory-only heuristic. It is neither the live auto-loadout
// optimizer nor proof of combat quality. Keep the starter weapon family and obey
// current weight, hands, accessory-series and ownership constraints.
export function coverage(data,original,star,initialUids){
  const game=structuredClone(original);
  const slots=[...mandatorySlots,'offhand'];
  const score=g=>g?gearDef(data,g).star*4+(g.quality??0):-1;
  for(const slot of slots){
    // Prioritize weakest current slot; at most one item is owned/equipped at a time.
    for(const m of [...game.party].sort((a,b)=>score(a.equip[slot])-score(b.equip[slot])||String(a.id).localeCompare(String(b.id)))){
      const kind=gearDef(data,m.equip.weapon).kind;
      const options=game.storage.gear.filter(g=>{
        const def=gearDef(data,g);
        if(slot==='weapon'&&def.kind!==kind)return false;
        if(slot==='offhand'&&def.slot!=='shield')return false;
        return slotAcceptsGear(slot,def)&&score(g)>score(m.equip[slot]);
      }).sort((a,b)=>score(b)-score(a)||a.uid-b.uid);
      const chosen=options.find(g=>canEquip(data,m,slot,g).ok);
      if(chosen)equipFromStorage(data,game,m,slot,chosen.uid);
    }
  }
  const seen=new Set(),sameOrAbove={},acquiredSameOrAbove={},sameOrAboveQuality1={},slotFill={};
  for(const m of game.party){
    assert(equipmentWeight(data,m).ok,'illegal weight after coverage calculation');
    for(const [slot,g] of Object.entries(m.equip))if(g){
      assert(!seen.has(g.uid),'duplicate equipped gear');seen.add(g.uid);
      add(slotFill,{[slot]:1});
      if(gearDef(data,g).star>=star){
        add(sameOrAbove,{[slot]:1});
        if(!initialUids.has(g.uid))add(acquiredSameOrAbove,{[slot]:1});
        if(g.quality>=1)add(sameOrAboveQuality1,{[slot]:1});
      }
    }
  }
  for(const g of game.storage.gear){assert(!seen.has(g.uid),'duplicate stored gear');seen.add(g.uid);}
  const count=counts=>mandatorySlots.reduce((n,slot)=>n+(counts[slot]??0),0);
  const mandatoryCount=game.party.length*mandatorySlots.length;
  return {mandatoryCount,sameOrAbove,acquiredSameOrAbove,sameOrAboveQuality1,slotFill,
    rate:count(sameOrAbove)/mandatoryCount,acquiredRate:count(acquiredSameOrAbove)/mandatoryCount,
    quality1Rate:count(sameOrAboveQuality1)/mandatoryCount,
    weapons:sameOrAbove.weapon??0,body:sameOrAbove.body??0,shield:sameOrAbove.offhand??0};
}

export function craftPotential(data,original){
  let game=structuredClone(original);
  const context=magicStoneContext(data,game);
  const candidates=magicStoneCatalog.listItems().flatMap(item=>{
    const recipe=context.recipes?.get(item.itemId);
    return magicStoneRecipeUnlocked(context,recipe)?recipe.options.map((_,recipeIndex)=>({itemId:item.itemId,recipeIndex,rank:item.rank})):[];
  });
  const initiallyAffordable=candidates.filter(x=>quoteMagicStoneCraft(game,context,{...x,qty:1}).affordable).length;
  let minted=0,spent=0;const ranked={};
  // Repeat one-unit real transactions on a disposable copy. Greedy row order,
  // not an optimum and not a sum of mutually exclusive recipe limits.
  for(;;){
    const candidate=candidates.find(x=>quoteMagicStoneCraft(game,context,{...x,qty:1}).affordable);
    if(!candidate)break;
    const q=quoteMagicStoneCraft(game,context,{...candidate,qty:1});
    const rev=game.magicStoneV1.revision;
    const tx=planMagicStoneCommand(game,context,{type:'craft',itemId:candidate.itemId,recipeIndex:candidate.recipeIndex,qty:1,requestId:'econ-repeat-craft-'+rev,expectedRevision:rev});
    assert.equal(tx.result.uids.length,1);game=tx.nextGame;spent+=q.gold;minted++;add(ranked,{[candidate.rank]:1});
    assert(minted<=10000,'craft watchdog');
  }
  return {initiallyAffordableRecipeOptions:initiallyAffordable,unlockedStar:context.star,minted,ranked,spent,materialsSpent:diff(game.storage.materials,original.storage.materials),endingGold:game.gold};
}

export function skillPotential(data,original){
  const game=structuredClone(original),members=[];
  for(const m of game.party){
    const ap=m.ap;const initialKeys=new Set(Object.keys(m.skillLevels??{}));
    const skills=jobSkills(data,m.job,m).sort((a,b)=>a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
    let learned=0,upgrades=0;
    for(let i=0;i<1000;i++){
      const skill=skills.find(s=>!learnBlock(data,m,s));
      if(skill){learnAndEquipSkill(data,m,skill.id);learned++;continue;}
      const upgrade=skills.find(s=>!upgradeSkillBlock(data,m,s));
      if(upgrade){upgradeSkill(data,m,upgrade.id);upgrades++;continue;}
      break;
    }
    members.push({job:m.job,spent:ap-m.ap,remaining:m.ap,learned,upgrades,initialLevels:initialKeys.size,
      active:m.loadout?.actions?.length??0,passive:m.loadout?.passives?.length??0});
  }
  return members;
}

// Comparison of a full 5/7/3 restock only; no actual potion use in forced-win arms.
export function restockQuote(data,g,star){
  const stock=itemShopStock(data,g);
  const counts={heal_hp:5,heal_mp:7,revive_pct:3};
  const rows=[];
  for(const [effect,qty] of Object.entries(counts)){
    const candidates=stock.filter(r=>r.item.effect===effect&&(r.item.shop_rank??r.item.shopRank??1)<=star)
      .sort((a,b)=>Number(b.item.value)-Number(a.item.value)||a.price-b.price);
    if(candidates.length){const {item,price}=candidates[0];rows.push({id:item.id,qty,price,total:price*qty});}
  }
  return {rows,price:rows.reduce((n,r)=>n+r.total,0)};
}
