import test from 'node:test';
import assert from 'node:assert/strict';
import { enchantCost } from '../../js/enchantment-roll.js';
import { ENCHANT_POWDER_ID, enchantPowderCost } from '../../js/workshop-materials.js';
import { affordableWorkshopRoll } from './workshop-budget.mjs';

test('a native enchantment quote overrides the old fixed 650 G simulation threshold', () => {
  const data={balance:{equipment_economy:{workshopIncomeByStar:[1100],
    enchant:{full:{goldIncomeRatio:0.8,powder:10},value:{goldIncomeRatio:0.4,powder:5}}}},economy:new Map()};
  const def={star:1};
  for (const mode of ['full','value']) {
    const gold=enchantCost(data,def,mode), powder=enchantPowderCost(data,mode);
    assert(gold>0&&powder>0);
    const has=(g,p)=>affordableWorkshopRoll(data,{gold:g,storage:{materials:{[ENCHANT_POWDER_ID]:p}}},def,mode);
    assert(!has(gold-1,powder));
    assert(!has(gold,powder-1));
    assert(has(gold,powder));
  }
  assert.equal(enchantCost(data,def,'full'),880);
});
