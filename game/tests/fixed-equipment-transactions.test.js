import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {gearDef,canEquip,equipFromStorage} from '../js/character.js';
import {replaceSkills} from '../js/skill-loadout.js';
import {changeJobAndRecommend} from '../js/growth.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {emptyMagicStoneState,assertOrdinaryMagicStoneMutation} from '../js/magic-stone-state.js';
const d=await loadLiveData({includeFixedEquipmentCatalog:true});
const c=d.fixedEquipmentCatalog;
const fresh=()=>createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
test('fixed secondary weapon is returned without legacy name lookup after final dual skill is removed',()=>{
 const g=fresh(),m=g.party[0];m.lv=20;
 const weapon=c.atStar(1).find(r=>r.subtype==='dagger'&&r.fixed.dual_eligible);
 const dual=[...d.skills.values()].find(s=>s.effect?.dual_wield_types?.includes('dagger'));
 assert.ok(dual);
 m.visitedJobs.push(dual.job);m.learned.push(dual.id);m.loadout.passives=[dual.id];
 for(const slot of ['weapon','offhand','body','head','arm'])if(m.equip[slot]){g.storage.gear.push(m.equip[slot]);m.equip[slot]=null;}
 const a=makeFixedEquipmentGear(c,g,weapon.id,0),b=makeFixedEquipmentGear(c,g,weapon.id,1);g.storage.gear.push(a,b);
 equipFromStorage(d,g,m,'weapon',a.uid);
 assert.ok(canEquip(d,m,'offhand',b).ok);
 equipFromStorage(d,g,m,'offhand',b.uid);
 assert.match(replaceSkills(d,g,m,'passives',[dual.id]),new RegExp(gearDef(d,b).name));
 assert.equal(m.equip.offhand,null);assert.equal(g.storage.gear.filter(x=>x.uid===b.uid).length,1);
});
test('ordinary job change preserves equipped dedicated magic stone and its main weapon',()=>{
 const g=fresh(),m=g.party[0],old=m.equip.weapon;
 const group=magicStoneCatalog.weaponGroup(gearDef(d,old).kind);
 const item=magicStoneCatalog.listItems().find(x=>x.group===group);
 g.magicStoneV1={...emptyMagicStoneState(),nextUid:2,instances:[{uid:'ms:1',itemId:item.itemId,ownerMemberId:m.id,slotIndex:0}]};
 const before=structuredClone(g);
 const target=d.jobs.find(j=>j.tier==='base'&&j.id!==m.job&&j.id==='knight')?.id??'warrior';
 assert.doesNotThrow(()=>changeJobAndRecommend(d,g,0,target));
 assert.equal(g.party[0].job,target);
 assert.equal(g.party[0].equip.weapon.uid,old.uid);
 assert.doesNotThrow(()=>assertOrdinaryMagicStoneMutation(before,g));
});
