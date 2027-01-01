// Preview and revalidate an equipment-only change in one ordinary town save.
import {SLOTS,canEquip,gearDef,equipmentRequiredLevel,maxHp,maxMp} from './character.js?v=collection-xp-d-1';
import {equipmentWeight} from './equipment-weight.js?v=gear12-1';
import {fixedEquipmentRun} from './fixed-equipment-acquisition.js?v=loot-search-1';
import {isFixedEquipmentGear} from './fixed-equipment.js?v=fixed-equipment-v1';
import {assertOrdinaryMagicStoneMutation} from './magic-stone-state.js';
import {magicStoneCatalog} from './magic-stone-catalog.js';
import {recoverTownParty} from './town-recovery.js?v=collection-xp-d-1';

const fail=message=>{throw new Error(message);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const confirmedPreviews=new WeakMap();
const validationContext=data=>({
  weaponGroup:member=>member.equip.weapon?magicStoneCatalog.weaponGroup(gearDef(data,member.equip.weapon).kind):null,
});
const memberById=(game,id)=>game.party?.find(m=>m.id===id)??fail('仲間がいません。');
const gearUids=member=>Object.fromEntries(SLOTS.map(s=>[s,member.equip?.[s]?.uid??null]));
// Intentionally exclude unrelated learning history, gold and materials. These
// are not overwritten when confirming the proposed loadout.
const fingerprint=game=>JSON.stringify({
  schema:game.fixedEquipmentSchema,party:game.party,gear:game.storage?.gear,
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

export function previewRecommendedLoadout(data,game,{memberId,equipment,mode='equipment',stoneUids,lockedStoneUids}={}) {
  if(!fixedEquipmentRun(game)||mode!=='equipment'||stoneUids!==undefined||lockedStoneUids!==undefined)
    fail('おまかせは装備のみ対応しています。');
  const desiredGear=equipment??gearUids(memberById(game,memberId));
  const draft=structuredClone(game);
  applyGear(data,draft,memberById(draft,memberId),desiredGear);
  assertOrdinaryMagicStoneMutation(game,draft,validationContext(data));
  recoverTownParty(data,draft);
  const plan=structuredClone({memberId,equipment:desiredGear});
  const preview={draft,memberId,plan,beforeFingerprint:fingerprint(game)};
  confirmedPreviews.set(preview,{plan:structuredClone(plan),beforeFingerprint:preview.beforeFingerprint});
  return preview;
}

export function commitRecommendedLoadout(session,data,preview) {
  const confirmed=confirmedPreviews.get(preview);
  if(!confirmed||!same(preview.plan,confirmed.plan)||preview.beforeFingerprint!==confirmed.beforeFingerprint)
    fail('装備候補を確認し直してください。');
  session.transactTown(game=>{
    if(fingerprint(game)!==confirmed.beforeFingerprint)fail('装備の状態が変わりました。候補を確認し直してください。');
    const {draft}=previewRecommendedLoadout(data,game,confirmed.plan);
    // draft was rebuilt inside the transaction from the current game; do not
    // trust a caller's snapshot or overwrite unrelated progress or learning.
    Object.assign(game,draft);
  },undefined,validationContext(data));
  return memberById(session.game,confirmed.plan.memberId);
}
