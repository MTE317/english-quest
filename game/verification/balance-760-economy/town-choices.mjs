import { canEquip, gearDef, SLOTS } from '../../js/character.js';
import { rarityFirstGear, RARITY_FIRST_IDS } from '../../js/rarity-first.js';
import { enchantCost } from '../../js/enchantment-roll.js';
import { availableAlchemyRecipes, canBrew, enchantDefinition, enhanceQuote } from '../legacy-adventure-v3/workshop.js';
import { availableStones, ENCHANT_POWDER_ID, enchantPowderCost } from '../../js/workshop-materials.js';

const n=k=>Number(k)||0;
export function captureTownChoices(data,g,at) {
  // Independent choices from the same wallet and store, not claims of simultaneous purchases.
  // A gear row is a legal equal-or-higher-star replacement, not a strength recommendation.
  const stock=g.storage.materials, equipped=g.party.flatMap(m=>Object.values(m.equip).filter(Boolean));
  const carry=g.storage.gear.filter(item=>g.party.some(m=>SLOTS.some(slot=>
    n(gearDef(data,item)?.star) >= (m.equip[slot]?n(gearDef(data,m.equip[slot]).star):0) && canEquip(data,m,slot,item).ok))).length;
  const upgrade={available:0,goldBlocked:0,stoneBlocked:0,quoteUnavailable:0};
  const rolls={available:0,goldBlocked:0,powderBlocked:0,notApplicable:0};
  for(const item of equipped){
    const q=enhanceQuote(data,g,item);
    if(!q?.unlocked||!q.stone)upgrade.quoteUnavailable++;
    else{
      const gold=g.gold>=q.price, stones=availableStones(g,q.stone)>=q.stone.count;
      upgrade.available+=Number(gold&&stones); upgrade.goldBlocked+=Number(!gold);upgrade.stoneBlocked+=Number(!stones);
    }
    const def=enchantDefinition(data,item);
    const slots=rarityFirstGear(item)?RARITY_FIRST_IDS.indexOf(item.rarity)
      : item.craftRating?Object.keys(item.affixes??{}).length:null;
    if(!def||(!item.dropRefresh&&def.affixV2Unavailable)||(slots!==null&&slots<=0))rolls.notApplicable++;
    else{
      const gold=g.gold>=enchantCost(data,def,'full');
      const powders=n(stock[ENCHANT_POWDER_ID])>=enchantPowderCost(data,'full');
      rolls.available+=Number(gold&&powders);rolls.goldBlocked+=Number(!gold);rolls.powderBlocked+=Number(!powders);
    }
  }
  const brew=availableAlchemyRecipes(data,g).filter(recipe=>canBrew(data,g,recipe)).length;
  return {...at,gold:g.gold,carry,upgrade,rolls,brew};
}
