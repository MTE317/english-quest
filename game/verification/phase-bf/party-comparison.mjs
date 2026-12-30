// Synthetic full-party bundles, distinct from stone-only and one-job probes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {availableJobs,changeJob,jobWeightPlan,capacity,usedCapacity,skillWeaponBlock} from '../../js/growth.js';
import {gearDef,equipmentRequiredLevel,canEquip} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {isFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {magicStoneCatalog as catalog} from '../../js/magic-stone-catalog.js';
import {validateMagicStoneLoadout} from '../../js/magic-stone-state.js';
import {equippedUltimateIds} from '../../js/ultimate-slots.js';

const rows={
  physical:['warrior','monk','samurai','hunter','knight','white_mage'],
  magic:['black_mage','elementalist','sage','astrologer','knight','white_mage'],
  defense_support:['knight','paladin','warrior_monk','white_mage','bard','shrine_maiden'],
  status:['thief','ninja','assassin','hexer','witch','apothecary'],
};
const roleByJob={
  warrior:'physical',monk:'physical',samurai:'physical',hunter:'physical',
  black_mage:'magic',elementalist:'magic',sage:'magic',astrologer:'magic',witch:'status',hexer:'status',
  knight:'defense',paladin:'defense',warrior_monk:'defense',white_mage:'healing',bard:'support',shrine_maiden:'healing',apothecary:'healing',
  thief:'status',ninja:'status',assassin:'status',
};
const builds={
  physical:{pref:['attack','self_buff','passive'],stones:['atk_weapon_skill','atk_normal']},
  magic:{pref:['attack','debuff','passive'],stones:['atk_magic','support_mp']},
  defense:{pref:['ally_buff','party_buff','self_buff','attack','passive'],stones:['proc_taunt','support_shield']},
  healing:{pref:['heal','heal_all','cure','cure_all','revive','passive'],stones:['support_heal','support_mp']},
  support:{pref:['party_buff','ally_buff','cure','attack','passive'],stones:['support_buff','support_heal']},
  status:{pref:['status','debuff','attack','passive'],stones:['status_rate','proc_poison']},
};
export const partyModes=['balanced',...Object.keys(rows)];
export function partyRoster(data,defaults,mode,custom){
  const ids=mode==='balanced'?defaults.map(s=>s.job):mode==='custom'?custom:rows[mode];
  assert(Array.isArray(ids)&&ids.length===6,'Party needs six explicit job IDs');
  for(const id of ids)assert(data.jobsById.has(id)&&data.jobsById.get(id).skillsReady!==false,`Not a playable job: ${id}`);
  return [...ids];
}
export function partyBuildFor(job){return builds[roleByJob[job]]??null;}
export function assignPartyJobs(data,game,ids){
  // No pretend arena victories, no modification to the player save. This
  // fixture explicitly grants only the selected synthetic unlocks.
  game.unlockedJobs=[...new Set([...(game.unlockedJobs??[]),...ids.filter(id=>data.jobsById.get(id).tier!=='base')])];
  for(const [i,id] of ids.entries()){
    const member=game.party[i];
    if(member.job===id)continue;
    assert(availableJobs(data,game).some(j=>j.id===id));
    const plan=jobWeightPlan(data,member,id);
    changeJob(data,game,i,id,{removeUids:plan?.removed.map(g=>g.uid)??[]});
  }
  assert.deepEqual(game.party.map(m=>m.job),ids);
}
export function validatePartyFixture(data,game,star,ids){
  assert.deepEqual(game.party.map(m=>m.job),ids);
  const lv=10*star-5,apAllocated=250*star,quality=1,uids=[],stoneUids=[];
  const members=game.party.map(m=>{
    assert.equal(m.lv,lv);assert(Number.isInteger(m.ap)&&m.ap>=0&&m.ap<=apAllocated);
    assert(availableJobs(data,game).some(j=>j.id===m.job));
    assert(m.equip.weapon);assert(equipmentWeight(data,m).ok);
    for(const [slot,g] of Object.entries(m.equip))if(g){
      assert(isFixedEquipmentGear(g));const def=gearDef(data,g);
      assert.equal(def.star,star);assert.equal(g.quality,quality);
      assert(m.lv>=equipmentRequiredLevel(def,data)&&canEquip(data,m,slot,g).ok);
      uids.push(g.uid);
    }
    const max=capacity(data,m),used=usedCapacity(data,m);
    assert(used.actions<=max.actions&&used.passives<=max.passives);
    const skills=[...m.loadout.actions,...m.loadout.passives,...equippedUltimateIds(m)];
    // Training only visits/learns the designated current job, no free inheritance.
    assert(m.learned.every(id=>data.skills.get(id)?.job===m.job));
    assert(skills.every(id=>m.learned.includes(id)));
    const group=catalog.weaponGroup(gearDef(data,m.equip.weapon).kind);
    const stones=game.magicStoneV1.instances.filter(s=>s.ownerMemberId===m.id);
    const stoneCapacity=validateMagicStoneLoadout(stones,{level:lv,group});
    stones.forEach(s=>stoneUids.push(s.uid));
    return {id:m.id,job:m.job,lv,apRemaining:m.ap,apSpent:apAllocated-m.ap,
      skills,skillLevels:m.skillLevels??{},equippedBlocked:skills.filter(id=>skillWeaponBlock(data,m,data.skills.get(id))),
      gear:Object.entries(m.equip).filter(([,g])=>g).map(([slot,g])=>({slot,id:g.id,quality:g.quality})),
      stones:stones.map(s=>s.itemId),stoneCapacity};
  });
  assert.equal(new Set(uids).size,uids.length);
  assert.equal(new Set(stoneUids).size,stoneUids.length);
  assert.equal(stoneUids.length,game.magicStoneV1.instances.length);
  const syntheticUnlocks=ids.filter(id=>data.jobsById.get(id).tier!=='base');
  return {lv,apAllocated,gearStar:star,quality,syntheticUnlocks:[...new Set(syntheticUnlocks)],
    jobs:ids,memberIds:members.map(m=>m.id),kitKey:createHash('sha256').update(JSON.stringify(members)).digest('hex')};
}
