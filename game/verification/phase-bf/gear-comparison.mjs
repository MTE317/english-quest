// Synthetic paired gear probes. Do not grant these inventories in natural play.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {maxHp,maxMp,gearDef,equipRecommended,equipmentRequiredLevel,canEquip} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {mintFixedEquipmentBatch,isFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {skillWeaponBlock} from '../../js/growth.js';
import {equippedUltimateIds} from '../../js/ultimate-slots.js';
import {magicStoneCatalog as catalog} from '../../js/magic-stone-catalog.js';
import {validateMagicStoneLoadout} from '../../js/magic-stone-state.js';

export const gearModes=['standard','under','rich'];
export function gearCondition(star,mode){
  assert(gearModes.includes(mode));
  return {gearStar:mode==='under'?Math.max(1,star-1):star,quality:mode==='under'?0:mode==='rich'?3:1};
}
const group=(d,m)=>catalog.weaponGroup(gearDef(d,m.equip.weapon).kind);
const skillIds=m=>[...new Set([...(m.loadout.actions??[]),...(m.loadout.passives??[]),...equippedUltimateIds(m)])];
const unavailable=(d,m)=>skillIds(m).filter(id=>skillWeaponBlock(d,m,d.skills.get(id)));
const training=m=>({id:m.id,job:m.job,lv:m.lv,ap:m.ap,learned:m.learned,loadout:m.loadout,skillLevels:m.skillLevels??{}});
const assigned=(g,m)=>g.magicStoneV1.instances.filter(s=>s.ownerMemberId===m.id);
function stoneIdentity(s){const def=catalog.item(s.itemId);assert(def);return {uid:s.uid,slot:s.slotIndex,owner:s.ownerMemberId,effect:def.effectId,rank:def.rank,value:def.value,cost:def.cost};}

export function validateGearTeam(d,g,star,mode,base=g){
  const {gearStar,quality}=gearCondition(star,mode),uids=[];
  assert.equal(g.party.length,6);
  const comparison=[];
  for(const [i,m] of g.party.entries()){
    const control=base.party[i];
    assert.deepEqual(training(m),training(control),`training differs in ${mode}:${m.id}`);
    assert(m.equip.weapon,`missing main weapon ${mode}:${m.id}`);
    for(const [slot,x] of Object.entries(m.equip))if(x){
      assert(isFixedEquipmentGear(x));
      const def=gearDef(d,x);
      assert.equal(def.star,gearStar,`${mode}/${slot} wrong star`);
      assert.equal(x.quality,quality,`${mode}/${slot} wrong quality`);
      assert(m.lv>=equipmentRequiredLevel(def,d));
      assert(canEquip(d,m,slot,x).ok,`${mode}:${m.job}:${slot}`);
      uids.push(x.uid);
    }
    assert(equipmentWeight(d,m).ok);
    const stones=assigned(g,m),controlStones=assigned(base,control);
    validateMagicStoneLoadout(stones,{level:m.lv,group:group(d,m)});
    // Same effect/rank/value/cost/owner/slot exactly. Dedicated group may change;
    // never silently remove or downgrade a stone for a gear comparison.
    assert.deepEqual(stones.map(stoneIdentity),controlStones.map(stoneIdentity));
    const beforeBlocked=unavailable(d,control),afterBlocked=unavailable(d,m);
    comparison.push({memberId:m.id,job:m.job,weaponGroupBefore:group(d,control),weaponGroupAfter:group(d,m),
      stonesChanged:stones.flatMap((s,k)=>s.itemId===controlStones[k].itemId?[]:[{from:controlStones[k].itemId,to:s.itemId}]),
      newlyEquipmentBlocked:afterBlocked.filter(id=>!beforeBlocked.includes(id)),
      newlyEquipmentAvailable:beforeBlocked.filter(id=>!afterBlocked.includes(id))});
  }
  assert.equal(new Set(uids).size,uids.length);
  const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
  return {gearStar,quality,comparison,
    trainingKey:digest(g.party.map(m=>({training:training(m),stones:assigned(g,m).map(stoneIdentity)}))),
    equipmentKey:digest(g.party.map(m=>Object.entries(m.equip).sort().map(([slot,x])=>[slot,x?.id??null,x?.quality??null])))};
}

export function buildGearVariant(d,standard,star,mode){
  if(mode==='standard')return structuredClone(standard);
  const g=structuredClone(standard),{gearStar,quality}=gearCondition(star,mode);
  const models=d.fixedEquipmentCatalog.atStar(gearStar);
  for(const m of g.party){
    // Offer exactly the requested star/quality. Retaining standard gear in the
    // candidate pool would silently turn the lower-quality arm into a mixed kit.
    m.equip={};m.equipmentLocks={};
    const stones=assigned(g,m);
    // Same dedicated stone group preferred by the official recommender.
    const candidates=()=>mintFixedEquipmentBatch(d.fixedEquipmentCatalog,g,
      models.flatMap(x=>Array.from({length:x.category==='accessory'?2:1},()=>({id:x.id,quality}))));
    g.storage.gear=candidates();
    equipRecommended(d,g,m,{targetStar:gearStar});
    if(!m.equip.weapon){
      // If the same group has no legal gear at this level/star, try with the
      // group-specific stones temporarily removed, then remap the same effects.
      g.magicStoneV1.instances=g.magicStoneV1.instances.filter(s=>s.ownerMemberId!==m.id);
      m.equip={};g.storage.gear=candidates();
      equipRecommended(d,g,m,{targetStar:gearStar});
      assert(m.equip.weapon,`No legal weapon for ${mode}:${m.job}`);
      for(const s of stones){
        const old=catalog.item(s.itemId);
        if(old.group!=='all'){
          const replacement=catalog.item(`gem_${group(d,m)}_${old.effectId}_${old.rank}`);
          assert(replacement,`No equivalent stone ${s.itemId}`);
          s.itemId=replacement.itemId;
        }
      }
      g.magicStoneV1.instances.push(...stones);
      // Preserve original storage order, UID, and slots for comparison.
      const order=new Map(standard.magicStoneV1.instances.map((s,i)=>[s.uid,i]));
      g.magicStoneV1.instances.sort((a,b)=>order.get(a.uid)-order.get(b.uid));
    }
    m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  }
  g.storage.gear=[];
  validateGearTeam(d,g,star,mode,standard);
  return g;
}
