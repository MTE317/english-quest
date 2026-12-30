import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildFixedEquipmentCatalog,FIXED_EQUIPMENT_SCHEMA,FIXED_EQUIPMENT_FILES} from '../js/fixed-equipment.js';
import {fixedBattleWeaponType,fixedCommonWeaponPower,fixedWeaponAbility,FIXED_SCYTHE_MAGIC_IDS,FIXED_INDIRECT_ATTACK_IDS,fixedScytheSpellEligible,isFixedPersonalDirect,fixedLoadout,fixedDirectDamageBonus,fixedIncomingDamageMultiplier,fixedRoundRestoration,spendFixedPhoenix} from '../js/fixed-equipment-combat.js';
const catalog=buildFixedEquipmentCatalog(await Promise.all(FIXED_EQUIPMENT_FILES.map(async p=>JSON.parse(await readFile(new URL('../../data/'+p,import.meta.url),'utf8')))));
const weapons=catalog.models.filter(m=>m.category==='weapon');
const weaponTypes=new Map(weapons.map(m=>[m.subtype,{id:m.subtype,name:m.subtype,traits:{normal_all_mul:1},elements:['fire'],hits:[.5,.5],defPierce:.5}]));
const data={fixedEquipmentCatalog:catalog,weaponTypes};
const gear=(m,q=0,uid=1)=>({id:m.id,quality:q,uid,equipmentSchema:FIXED_EQUIPMENT_SCHEMA});
test('all weapon models and qualities use native elements, authored reference, hands, clean traits and same-star common power',()=>{
  for(const m of weapons)for(let q=0;q<4;q++){
    const g=gear(m,q), type=fixedBattleWeaponType(data,g,weaponTypes.get(m.subtype));
    assert.deepEqual(type.elements,m.fixed.native_element.split('|'));
    assert.deepEqual(type.traits,{});assert.deepEqual(type.hits,[1]);assert.equal(type.defPierce,0);
    assert.equal(type.hands,m.fixed.hands);assert.equal(type.dualWield,m.fixed.dual_eligible);
    assert.deepEqual(type.fixedReference,{str:m.fixed.str_ref,dex:m.fixed.dex_ref,mag:m.fixed.mag_ref});
    assert.equal(fixedCommonWeaponPower(data,g),catalog.get('weapon_sword_1h_s'+m.star).qualityBase[q].weapon);
  }
  const legacy=weaponTypes.get('whip');assert.equal(fixedBattleWeaponType(data,{id:'legacy'},legacy),legacy);
});
test('scythe direct magic is explicit; indirect, healing and proc bonuses never qualify',()=>{
  const skill=(id,over={})=>({id,kind:'attack',effect:{base:'mag',...over}});
  for(const id of FIXED_SCYTHE_MAGIC_IDS)assert.equal(fixedScytheSpellEligible(skill(id)),true,id);
  for(const id of FIXED_INDIRECT_ATTACK_IDS){
    assert.equal(fixedScytheSpellEligible(skill(id)),false,id);
    assert.equal(isFixedPersonalDirect(skill(id),{voluntary:true}),false,id);
  }
  assert.equal(fixedScytheSpellEligible(skill('V2-witch-A01',{base:'weapon'})),false);
  assert.equal(fixedScytheSpellEligible(skill('other',{rules:{scythe_spell:true}})),false);
  assert.equal(isFixedPersonalDirect(null,{voluntary:true,selectedNormal:true}),true);
  assert.equal(isFixedPersonalDirect(null,{voluntary:true,selectedNormal:false}),false);
  assert.equal(isFixedPersonalDirect(skill('V2-witch-A01'),{voluntary:true,reaction:true}),false);
  assert.equal(isFixedPersonalDirect(skill('V2-witch-A01'),{voluntary:true}),true);
});
const special=(...series)=>fixedLoadout(data,{equip:Object.fromEntries(series.map((s,i)=>['accessory'+(i+1),gear(catalog.get('acc_special_'+s+'_s12'),3,i+1)]))}).specials;
test('accessory tradeoffs, HP threshold, per-battle recovery and expedition survival',()=>{
  const fury=special('fury','laststand');
  assert.equal(fixedDirectDamageBonus(fury,31,100),.14);
  assert.ok(Math.abs(fixedDirectDamageBonus(fury,30,100)-.29)<1e-9);
  assert.equal(fixedIncomingDamageMultiplier(fury,true),1.18);
  assert.equal(fixedIncomingDamageMultiplier(fury,false),1);
  const regen=special('regen','mpregen');
  for(const r of [1,2,3])assert.deepEqual(fixedRoundRestoration(regen,r,1000),{hp:40,mp:10});
  assert.deepEqual(fixedRoundRestoration(regen,4,1000),{hp:0,mp:0});
  assert.deepEqual(fixedRoundRestoration(regen,0,1000),{hp:0,mp:0});
  const p=special('phoenix'), ledger={};
  assert.equal(spendFixedPhoenix(p,ledger,'m1'),true);
  const resumed=JSON.parse(JSON.stringify(ledger));
  assert.equal(spendFixedPhoenix(p,resumed,'m1'),false);
  assert.equal(spendFixedPhoenix([],resumed,'m2'),false);
  assert.equal(spendFixedPhoenix(p,resumed,'m2'),true);
  assert.equal(spendFixedPhoenix(p,{},'m1'),true);
  assert.equal(spendFixedPhoenix(p,null,'m1'),false);
});
