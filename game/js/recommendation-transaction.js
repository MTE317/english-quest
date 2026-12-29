// The recommendation solver is pure. Only these APIs may commit its proposed
// equipment / magic-stone allocation, through a single rollback-safe town save.
import {SLOTS,canEquip,gearDef,equipmentRequiredLevel,maxHp,maxMp} from './character.js?v=perf-step8-1';
import {equipmentWeight} from './equipment-weight.js?v=gear12-1';
import {fixedEquipmentRun} from './fixed-equipment-acquisition.js';
import {isFixedEquipmentGear} from './fixed-equipment.js?v=fixed-equipment-v1';
import {readMagicStoneState,assertMagicStoneState,equippedMagicStones,validateMagicStoneLoadout,MAGIC_STONE_TOWN_TX} from './magic-stone-state.js';
import { MAGIC_STONE_SLOTS } from './magic-stone-catalog.js';
import {magicStoneContext} from './magic-stone-town.js';
import {planMagicStoneCommand} from './magic-stone-transactions.js';
import {recoverTownParty} from './town-recovery.js?v=perf-step8-1';

const fail=message=>{throw new Error(message);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const confirmedPreviews=new WeakMap();
const validMode=mode=>['equipment','stones','both'].includes(mode);
const memberById=(game,id)=>game.party?.find(m=>m.id===id)??fail('仲間がいません。');
const gearUids=member=>Object.fromEntries(SLOTS.map(s=>[s,member.equip?.[s]?.uid??null]));
const stoneUids=(game,memberId)=>{
  const ids=Array(MAGIC_STONE_SLOTS).fill(null);
  for(const row of equippedMagicStones(game,memberId))ids[row.slotIndex]=row.uid;
  return ids;
};
// Intentionally exclude unrelated learning history, gold and materials. These
// are not overwritten when confirming the proposed loadout.
const fingerprint=game=>JSON.stringify({
  schema:game.fixedEquipmentSchema,party:game.party,gear:game.storage?.gear,
  magicStoneV1:game.magicStoneV1??null,journey:game.worldJourney??null,
  monsters:game.catalog?.monsters??null,habitats:game.habitatPurchases??null,
});

function applyGear(data,game,member,ids) {
  if(!ids||Object.keys(ids).length!==SLOTS.length||SLOTS.some(s=>!Object.hasOwn(ids,s)))fail('装備枠が不正です。');
  const old=member.equip??{},used=new Set();
  const allGear=new Map();
  // Current member and its stored inventory only. A UID belonging to another
  // member cannot be drawn even if present in a forged recommendation.
  for(const gear of [...Object.values(old).filter(Boolean),...game.storage.gear]) {
    if(!Number.isSafeInteger(gear.uid)||gear.uid<1||allGear.has(gear.uid))fail('装備の識別情報が不正です。');
    allGear.set(gear.uid,gear);
  }
  const otherGear=new Set(game.party.filter(m=>m!==member).flatMap(m=>Object.values(m.equip??{}).filter(Boolean).map(g=>g.uid)));
  const next={};
  for(const slot of SLOTS) {
    const uid=ids[slot];
    if(member.equipmentLocks?.[slot]&&uid!==(old[slot]?.uid??null))fail('固定された装備枠は変更できません。');
    if(uid===null){next[slot]=null;continue;}
    if(!Number.isSafeInteger(uid)||uid<1||used.has(uid)||otherGear.has(uid)||!allGear.has(uid))fail('所持品にその装備がないか、装備が重複しています。');
    const gear=allGear.get(uid);
    if(!isFixedEquipmentGear(gear))fail('新旧装備は混在できません。');
    // canEquip checks final weapon pair and final weight. The "current slot"
    // grandfather in that routine must refer to the actual original slot.
    if(old[slot]?.uid!==uid&&member.lv<equipmentRequiredLevel(gearDef(data,gear),data))
      fail('必要Lvを満たしていません。');
    used.add(uid);next[slot]=gear;
  }
  const probe={...member,equip:next};
  for(const slot of SLOTS) if(next[slot]) {
    const check=canEquip(data,probe,slot,next[slot]);
    if(!check.ok||check.returned)fail(check.reason||'主武器とサブ装備の組み合わせが不正です。');
  }
  const weight=equipmentWeight(data,probe);
  if(weight?.ok===false)fail(weight.reason||'装備重量を超えています。');
  // Never clobber unrelated inventory (or its sale protection). Return only
  // the replaced equipment, and retain all unchanged instance fields.
  game.storage.gear=game.storage.gear.filter(g=>!used.has(g.uid));
  for(const gear of Object.values(old))if(gear&&!used.has(gear.uid))game.storage.gear.push(gear);
  member.equip=next;
  member.hp=Math.min(member.hp,maxHp(data,member));
  member.mp=Math.min(member.mp,maxMp(data,member));
}

export function previewRecommendedLoadout(data,game,{memberId,equipment,stoneUids:requestedStones,lockedStoneUids,mode}={}) {
  if(!fixedEquipmentRun(game)||!validMode(mode))fail('おまかせ装備の方式が不正です。');
  assertMagicStoneState(game);
  const original=memberById(game,memberId);
  const oldGear=gearUids(original),oldStones=stoneUids(game,memberId);
  const locked=original.magicStoneLocks??[];
  if(lockedStoneUids!==undefined&&(!Array.isArray(lockedStoneUids)||!same([...lockedStoneUids].sort(),[...locked].sort())))fail('魔石の固定内容が変わりました。');
  const desiredGear=equipment??oldGear,desiredStones=requestedStones??oldStones;
  if(mode==='stones'&&!same(SLOTS.map(s=>desiredGear[s]),SLOTS.map(s=>oldGear[s])))fail('魔石のみの推薦で装備を変更できません。');
  if(mode==='equipment'&&!same(desiredStones,oldStones))fail('装備のみの推薦で魔石を変更できません。');
  if(!Array.isArray(desiredStones)||desiredStones.length!==MAGIC_STONE_SLOTS)fail('魔石の枠が不正です。');
  let draft=structuredClone(game);
  const proposed=memberById(draft,memberId);
  applyGear(data,draft,proposed,desiredGear);
  // Validate against final weapon group. Equipment-only can therefore swap
  // weapons of the same group while retaining each currently fitted stone.
  const context=magicStoneContext(data,draft);
  if(!same(desiredStones,oldStones)){
    const revision=readMagicStoneState(draft).revision;
    draft=planMagicStoneCommand(draft,context,{
      type:'replaceLoadout',memberId,stoneUids:desiredStones,
      expectedRevision:revision,requestId:'recommend:'+String(revision+1),
    }).nextGame;
  }else{
    validateMagicStoneLoadout(equippedMagicStones(draft,memberId),{
      level:proposed.lv,group:context.weaponGroup(proposed),
    });
  }
  // Match the existing town equipment-change recovery, within the same atomic save.
  recoverTownParty(data,draft);
  const plan=structuredClone({memberId,equipment:desiredGear,stoneUids:desiredStones,mode});
  const preview={draft,memberId,plan,beforeFingerprint:fingerprint(game)};
  confirmedPreviews.set(preview,{plan:structuredClone(plan),beforeFingerprint:preview.beforeFingerprint});
  return preview;
}

export function commitRecommendedLoadout(session,data,preview) {
  const confirmed=confirmedPreviews.get(preview);
  if(!confirmed||!same(preview.plan,confirmed.plan)||preview.beforeFingerprint!==confirmed.beforeFingerprint)
    fail('装備候補を確認し直してください。');
  session.transactTown(game=>{
    if(fingerprint(game)!==confirmed.beforeFingerprint)fail('装備・魔石の状態が変わりました。候補を確認し直してください。');
    const {draft}=previewRecommendedLoadout(data,game,confirmed.plan);
    // draft was rebuilt inside the transaction from the current game; do not
    // trust a caller's snapshot or overwrite unrelated progress or learning.
    Object.assign(game,draft);
  },MAGIC_STONE_TOWN_TX);
  return memberById(session.game,confirmed.plan.memberId);
}

export function setMagicStoneLock(session,memberId,uid,locked) {
  if(typeof locked!=='boolean')fail('魔石の固定情報が不正です。');
  return session.transactTown(game=>{
    assertMagicStoneState(game);
    const member=memberById(game,memberId);
    if(!equippedMagicStones(game,memberId).some(s=>s.uid===uid))fail('装着中の魔石を指定してください。');
    const ids=new Set(member.magicStoneLocks??[]);
    if(locked)ids.add(uid);else ids.delete(uid);
    if(ids.size)member.magicStoneLocks=[...ids].sort();else delete member.magicStoneLocks;
    assertMagicStoneState(game);
    return locked;
  });
}
