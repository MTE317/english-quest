import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {computeStats,equipFromStorage,canEquip} from '../js/character.js';
import {fixedLoadout} from '../js/fixed-equipment-combat.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {createUi9Fixture} from '../../docs/design/equipment-ui-20261229/ui9/fixture.mjs';
import {fixedGearView,fixedInventoryForSlot,compareFixedEquipment,fixedSpecialLines} from '../../docs/design/equipment-ui-20261229/ui9/fixed-equipment-bridge.mjs';
import {qualityEquipmentPage} from '../../docs/design/equipment-ui-20261229/ui2/equipment-quality-view.mjs';
const data=await loadLiveData({includeFixedEquipmentCatalog:true});
const fixture=()=>createUi9Fixture(data);
const find=(game,predicate)=>game.storage.gear.find(g=>predicate(data.fixedEquipmentCatalog.get(g.id),g));
test('all 1401 models ×4 qualities use actual fixed catalog, unique physical IDs and exact base/fixed values',()=>{
  const game=fixture();assert.equal(game.storage.gear.length,5604);const ids=new Set();
  for(const gear of game.storage.gear){
    const row=fixedGearView(data,gear),model=data.fixedEquipmentCatalog.get(gear.id);
    assert.equal(row.id,gear.uid);assert.equal(row.modelId,model.id);assert.equal(row.quality,gear.quality);
    assert.equal(row.requiredLevel,1);assert.equal(row.fixed.weight,model.fixed.weight);
    assert.deepEqual(row.base,Object.fromEntries(Object.entries(model.qualityBase[gear.quality]).map(([k,v])=>[k==='scythe_spell'?'scytheSpell':k,v])));
    assert.deepEqual(row.fixed,model.fixed);assert.equal(row.locked,gear.locked===true);ids.add(row.uid);
  }
  assert.equal(ids.size,5604);
});
test('candidate filtering is real canEquip, distinguishes protected copies, uses real level and UID',()=>{
  const game=fixture(),m=game.party[0];m.lv=1;
  const entries=fixedInventoryForSlot(data,game,m.id,'weapon').entries;
  assert.equal(entries.length,3268);
  for(const row of entries){
    const check=canEquip(data,m,'weapon',game.storage.gear.find(g=>g.uid===row.uid));
    assert.equal(row.available,check.ok);assert.equal(row.reason,check.reason);
  }
  assert.ok(entries.some(r=>r.star===12&&r.available));
  const page=qualityEquipmentPage(entries,{star:1,quality:3,protection:'locked'});
  assert.ok(page.total>0);assert.ok(page.entries.every(r=>r.quality===3&&r.locked));
});
test('main weapon comparison reports exact two-handed shield and incompatible magic-stone returns without modifying state',()=>{
  const game=fixture(),m=game.party[0],before=JSON.stringify(game);
  const g=find(game,(r,x)=>r.star===1&&r.subtype==='bow'&&r.fixed.hands===2&&x.quality===3);
  assert.ok(g);
  const p=compareFixedEquipment(data,game,m.id,'weapon',g.uid);assert.equal(p.reason,'');
  assert.deepEqual(p.gearReturns.map(x=>x.uid),[m.equip.weapon.uid,m.equip.offhand.uid]);
  assert.deepEqual(p.stoneReturns.map(x=>x.uid),['ms:1']);
  const copy=structuredClone(game),next=copy.party[0];equipFromStorage(data,copy,next,'weapon',g.uid);
  assert.equal(next.equip.offhand,null);
  const stats=computeStats(data,next);
  assert.equal(p.rows.find(r=>r.label==='STR').to,String(stats.str));
  assert.equal(p.rows.find(r=>r.label==='重量').to,String(fixedLoadout(data,next).weight));
  assert.equal(JSON.stringify(game),before);
});
test('same group keeps dedicated stones; offhand swap is not a main-weapon stone return',()=>{
  const game=fixture(),m=game.party[0];
  const sword=find(game,(r,x)=>r.star===1&&r.subtype==='sword'&&r.fixed.hands===1&&x.quality===1);
  assert.equal(compareFixedEquipment(data,game,m.id,'weapon',sword.uid).stoneReturns.length,0);
  const shield=find(game,(r,x)=>r.star===1&&r.subtype==='small_shield'&&x.quality===2);
  const p=compareFixedEquipment(data,game,m.id,'offhand',shield.uid);
  assert.equal(p.reason,'');assert.equal(p.stoneReturns.length,0);assert.deepEqual(p.gearReturns.map(g=>g.uid),[m.equip.offhand.uid]);
});
test('signed resistances, exact capped loadout, and accessory effects are presented without inventing damage',()=>{
  const game=fixture(),m=game.party[0];
  const cloak=find(game,(r,x)=>r.star===12&&r.category==='cloak'&&r.fixed.element_resist_pp.fire>0&&r.fixed.element_resist_pp.ice<0&&x.quality===3);
  assert.ok(cloak);
  const p=compareFixedEquipment(data,game,m.id,'cloak',cloak.uid);assert.equal(p.reason,'');
  const copy=structuredClone(game);equipFromStorage(data,copy,copy.party[0],'cloak',cloak.uid);
  const load=fixedLoadout(data,copy.party[0]);
  assert.equal(p.rows.find(r=>r.label==='属性耐性：'+data.elements.get('ice').name).to,load.element.ice+'pt');
  assert.equal(p.rows.find(r=>r.label==='属性耐性：'+data.elements.get('fire').name).to,load.element.fire+'pt');
  const phoenix=find(game,(r,x)=>r.star===12&&r.fixed.special?.lethal_survival_hp===1&&x.quality===0);
  assert.ok(phoenix);const sp=compareFixedEquipment(data,game,m.id,'accessory1',phoenix.uid);
  assert.ok(sp.candidateSpecials.some(s=>s.includes('即死を除く')&&s.includes('遠征')));
  assert.deepEqual(fixedSpecialLines({end_round_hp_pct:3,end_round_mp_flat:2,max_round_pulses_per_battle:5}),['ラウンド終了時 最大HPの3%・MP 2 回復（戦闘中最大5回）']);
});
test('old or unknown inventory is isolated; invalid generation and duplicate UID fail closed',()=>{
  const game=fixture(),m=game.party[0],sample=game.storage.gear[0];
  game.storage.gear.push({id:sample.id,uid:game.nextUid++,enh:3,rarity:'legendary'});
  const oldUid=game.storage.gear.at(-1).uid;
  game.storage.gear.push({...sample,uid:game.nextUid++,id:'unknown_new_id'});
  const inv=fixedInventoryForSlot(data,game,m.id,'weapon');
  assert.deepEqual(inv.quarantine.map(q=>q.reason),['旧装備','未対応装備']);
  assert.throws(()=>compareFixedEquipment(data,game,m.id,'weapon',oldUid),/新装備の所持品/);
  assert.throws(()=>fixedInventoryForSlot({},game,m.id,'weapon'),/マスター/);
  game.storage.gear.push({...sample});
  assert.throws(()=>fixedInventoryForSlot(data,game,m.id,'weapon'),/重複/);
});
test('high-star gear is usable at Lv1 while duplicate accessory and overweight restrictions remain',()=>{
  const game=fixture(),m=game.party[0];
  const accessory=find(game,(r,x)=>r.category==='accessory'&&r.star===1&&x.quality===0);
  const c=data.fixedEquipmentCatalog.get(accessory.id);
  m.equip.accessory1=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,c.id,1);
  const blocked=compareFixedEquipment(data,game,m.id,'accessory2',accessory.uid);
  assert.match(blocked.reason,/重複/);assert.equal(blocked.rows.length,0);
  m.lv=1;const high=find(game,(r,x)=>r.subtype==='sword'&&r.star===12&&x.quality===0);
  assert.ok(canEquip(data,m,'weapon',high).ok);
  assert.ok(compareFixedEquipment(data,game,m.id,'weapon',high.uid).rows.length>0);
  const mage=game.party.find(r=>r.job==='black_mage');
  for(const slot of ['body','head','arm']){
    const heaviest=game.storage.gear.filter(g=>data.fixedEquipmentCatalog.get(g.id)?.slot===slot&&canEquip(data,mage,slot,g).ok)
      .sort((a,b)=>data.fixedEquipmentCatalog.get(b.id).fixed.weight-data.fixedEquipmentCatalog.get(a.id).fixed.weight)[0];
    if(heaviest)equipFromStorage(data,game,mage,slot,heaviest.uid);
  }
  const tooHeavy=game.storage.gear.find(g=>data.fixedEquipmentCatalog.get(g.id)?.category==='weapon'&&canEquip(data,mage,'weapon',g).reason.includes('超過'));
  assert.ok(tooHeavy,'actual black mage weight limit must be exercised');
  const overweight=compareFixedEquipment(data,game,mage.id,'weapon',tooHeavy.uid);
  assert.match(overweight.reason,/超過/);assert.equal(overweight.rows.length,0);
});
