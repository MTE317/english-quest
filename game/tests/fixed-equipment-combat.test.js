import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildFixedEquipmentCatalog,FIXED_EQUIPMENT_SCHEMA,FIXED_EQUIPMENT_FILES} from '../js/fixed-equipment.js';
import {fixedLoadout,fixedResistance,fixedGearDefinition,buildFixedHpMpTable,fixedHpMpBonus,fixedPenalty,fixedWeaponAbility} from '../js/fixed-equipment-combat.js';
const root=new URL('../../data/',import.meta.url);
const load=async path=>JSON.parse(await readFile(new URL(path,root),'utf8'));
const data={fixedEquipmentCatalog:buildFixedEquipmentCatalog(await Promise.all(FIXED_EQUIPMENT_FILES.map(load)))};
const c=data.fixedEquipmentCatalog;
const gear=(m,q=0,uid=1)=>({id:m.id,quality:q,uid,equipmentSchema:FIXED_EQUIPMENT_SCHEMA,enh:99,affixes:{STR:999,EVA:999}});
const at=(predicate)=>c.models.find(predicate);
const main=at(m=>m.category==='weapon'&&m.fixed.hands===1&&m.fixed.dual_eligible&&m.star===12);
test('all 5828 fixed profiles resolve without old multipliers; exact primary traits',()=>{
  for(const m of c.models)for(let q=0;q<4;q++){
    const g=gear(m,q);const slot=m.slot==='accessory'?'accessory1':m.slot==='shield'?'offhand':m.slot;
    const equip=slot==='offhand'?{weapon:gear(main,0,2),offhand:g}:{[slot]:g};
    const st=fixedLoadout(data,{equip});
    assert.equal(st.rows[slot].quality,q);
    assert.equal(fixedGearDefinition(data,g).star,m.star);
    if(slot==='weapon')assert.equal(st.rows.weapon.base.weapon,m.qualityBase[q].weapon);
    assert.ok(st.weight>=m.fixed.weight);
    assert.equal(fixedResistance(st,'STR'),0);
  }
});
test('negative element resistance, caps and quality-invariant traits',()=>{
  const cloak=at(m=>m.star===12&&m.category==='cloak'&&m.fixed.element_resist_pp.fire>0&&m.fixed.element_resist_pp.ice<0);
  assert.ok(cloak);const a=fixedLoadout(data,{equip:{cloak:gear(cloak,0)}});
  const b=fixedLoadout(data,{equip:{cloak:gear(cloak,3)}});
  assert.equal(fixedResistance(a,'ELEM_RES:ice'),cloak.fixed.element_resist_pp.ice);
  assert.deepEqual(a.element,b.element);assert.equal(a.weight,b.weight);
  const elems=c.models.filter(m=>m.star===12&&m.fixed.element_resist_pp?.fire>0);
  const equip={};let uid=1;
  for(const s of ['head','arm','cloak']){const x=elems.filter(m=>m.slot===s).sort((a,b)=>b.fixed.element_resist_pp.fire-a.fixed.element_resist_pp.fire)[0];if(x)equip[s]=gear(x,3,uid++);}
  const acc=elems.filter(m=>m.slot==='accessory');
  equip.accessory1=gear(acc[0],0,uid++);
  assert.equal(fixedResistance(fixedLoadout(data,{equip}),'ELEM_RES:fire'),60);
});
test('same series, wrong slot, mixed gear and two-handed shield rejected; offhand stats not doubled',()=>{
  const two=at(m=>m.category==='weapon'&&m.fixed.hands===2);
  const shield=at(m=>m.category==='shield');
  const a=at(m=>m.category==='accessory');
  assert.throws(()=>fixedLoadout(data,{equip:{accessory1:gear(a,0,1),accessory2:gear(a,3,2)}}),/系列/);
  assert.throws(()=>fixedLoadout(data,{equip:{head:gear(a)}}),/装備枠/);
  assert.throws(()=>fixedLoadout(data,{equip:{weapon:{id:main.id}}}),/混在/);
  assert.throws(()=>fixedLoadout(data,{equip:{weapon:gear(two),offhand:gear(shield,0,2)}}),/持ち方/);
  const one=fixedLoadout(data,{equip:{weapon:gear(main)}});
  const dual=fixedLoadout(data,{equip:{weapon:gear(main),offhand:gear(main,3,2)}});
  assert.deepEqual(one.base,dual.base);assert.equal(one.spd,dual.spd);assert.equal(one.hit,dual.hit);
  assert.equal(dual.weight,2*one.weight);
});
test('all reviewed job HPMP anchors, interpolation and level-110 plateau',async()=>{
  const table=buildFixedHpMpTable(await load('fixed_equipment_hpmp_v1.json'));
  for(const [job,a] of Object.entries(table)){
    for(let i=0;i<12;i++)assert.deepEqual(fixedHpMpBonus(table,job,Math.max(1,10*i)),{hp:a[i][0],mp:a[i][1]});
    assert.deepEqual(fixedHpMpBonus(table,job,120),fixedHpMpBonus(table,job,110));
    for(let lv=2;lv<110;lv++){const before=fixedHpMpBonus(table,job,lv-1),now=fixedHpMpBonus(table,job,lv);assert.ok(now.hp>=before.hp&&now.mp>=before.mp);}
  }
});
test('negative ability penalty applies once and native weapon reference uses authored weights',()=>{
  assert.equal(fixedPenalty(100,-8),92);assert.equal(fixedPenalty(100,-50),70);assert.equal(fixedPenalty(0,-8,0),0);
  const gun=at(m=>m.category==='weapon'&&m.subtype==='gun');
  const p=fixedLoadout(data,{equip:{weapon:gear(gun)}}).rows.weapon;
  assert.equal(fixedWeaponAbility({str:100,dex:100,mag:100},p),80);
});
