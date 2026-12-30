import { magicStoneCatalog, magicStoneCapacity, MAGIC_STONE_SLOTS } from './magic-stone-catalog.js';

export const MAGIC_STONE_SCHEMA = 1;
export const MAGIC_STONE_CAPACITY_RULES = 'personal-level-v1';
// Only the dedicated command adapter uses this capability. Old gear/UI writes
// stay on ordinary transactTown and cannot silently change a dedicated loadout.
export const MAGIC_STONE_TOWN_TX = Symbol('magic-stone-town-transaction');
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const safe = n => Number.isSafeInteger(n);
const err = message => { throw new Error(message); };
const uidNumber = uid => {
  if (typeof uid !== 'string' || !/^ms:[1-9][0-9]*$/.test(uid)) return null;
  const n=Number(uid.slice(3)); return safe(n)&&n>0?n:null;
};
export const emptyMagicStoneState = () => ({schemaVersion:MAGIC_STONE_SCHEMA,nextUid:1,revision:0,instances:[],receipts:[]});
export const readMagicStoneState = game => game?.magicStoneV1 ?? emptyMagicStoneState();
export const equippedMagicStones = (game,memberId) =>
  readMagicStoneState(game).instances.filter(s=>s.ownerMemberId===memberId).sort((a,b)=>a.slotIndex-b.slotIndex);
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const weaponRef = member => {
  const w=member?.equip?.weapon;
  return w?{uid:w.uid,id:w.id}:null;
};

export function clearMagicStoneLock(game,memberId,uid) {
  const member=game.party?.find(m=>m.id===memberId);
  if(!member?.magicStoneLocks?.includes(uid))return;
  const left=member.magicStoneLocks.filter(id=>id!==uid);
  if(left.length)member.magicStoneLocks=left;else delete member.magicStoneLocks;
}

export function assertMagicStoneState(game) {
  if (!Object.hasOwn(game??{},'magicStoneV1')) {
    if(game?.party?.some(m=>m.magicStoneLocks!==undefined&&(!Array.isArray(m.magicStoneLocks)||m.magicStoneLocks.length)))
      err('魔石の固定情報が不正です。');
    return;
  }
  const s=game.magicStoneV1;
  if (!record(s)||s.schemaVersion!==MAGIC_STONE_SCHEMA||!safe(s.nextUid)||s.nextUid<1||
      !safe(s.revision)||s.revision<0||!Array.isArray(s.instances)||!Array.isArray(s.receipts))
    err('魔石の保存形式が不正または未対応です。');
  const members=new Set(), slots=new Set(), uids=new Set(), requestIds=new Set(), assigned=new Map();
  for(const m of game.party??[]) {
    if(typeof m.id!=='string'||members.has(m.id)) err('仲間の識別情報が不正です。');
    members.add(m.id);
  }
  for(const item of s.instances) {
    const n=uidNumber(item?.uid);
    if (!record(item)||n===null||n>=s.nextUid||uids.has(item.uid)||
      typeof item.itemId!=='string'||!item.itemId||item.itemId.length>150)
      err('魔石の識別情報が不正です。');
    uids.add(item.uid);
    if(item.ownerMemberId===null) {
      if(item.slotIndex!==null) err('未装着魔石の枠が不正です。');
    } else {
      if(typeof item.ownerMemberId!=='string'||!members.has(item.ownerMemberId)||
        !Number.isInteger(item.slotIndex)||item.slotIndex<0||item.slotIndex>=MAGIC_STONE_SLOTS)
        err('魔石の装着先が不正です。');
      const key=JSON.stringify([item.ownerMemberId,item.slotIndex]);
      if(slots.has(key))err('魔石の装着枠が重複しています。');
      slots.add(key);
      const def=magicStoneCatalog.item(item.itemId);
      if(def){
        const owner=assigned.get(item.ownerMemberId)??{effects:new Set(),exclusive:new Set(),group:null,cost:0};
        if(owner.effects.has(def.effectId)||(def.exclusive&&owner.exclusive.has(def.exclusive))||
          (def.group!=='all'&&owner.group&&owner.group!==def.group))
          err('魔石の保存された装着構成が不正です。');
        owner.effects.add(def.effectId);
        if(def.exclusive)owner.exclusive.add(def.exclusive);
        if(def.group!=='all')owner.group=def.group;
        owner.cost+=def.cost;
        if(owner.cost>MAGIC_STONE_SLOTS)err('魔石容量を超えた保存情報です。');
        assigned.set(item.ownerMemberId,owner);
      }
    }
  }
  // Locking is a recommendation preference, not a separate ownership table.
  // Only an actually fitted instance may be locked by this member.
  for(const member of game.party??[])if(member.magicStoneLocks!==undefined) {
    const locks=member.magicStoneLocks;
    if(!Array.isArray(locks)||new Set(locks).size!==locks.length||
      locks.some(uid=>!s.instances.some(i=>i.uid===uid&&i.ownerMemberId===member.id)))
      err('魔石の固定情報が不正です。');
  }
  if(s.receipts.length!==s.revision)err('魔石の取引記録が欠けています。');
  for(const [index,receipt] of s.receipts.entries()) {
    if(!record(receipt)||!validRequestId(receipt.requestId)||requestIds.has(receipt.requestId)||
      typeof receipt.fingerprint!=='string'||!record(receipt.result)||
      !safe(receipt.result.revision)||receipt.result.revision!==index+1)
      err('魔石の取引記録が不正です。');
    requestIds.add(receipt.requestId);
  }
  // Unknown item IDs are intentionally retained, never auto-deleted or applied.
}
export function validRequestId(value) {
  return typeof value==='string' && /^[A-Za-z0-9:_-]{1,128}$/.test(value);
}
export function magicStoneProgressStar(data,game) {
  // The public D-route distinguishes main / sub / hidden. Only main route nodes
  // reachable from legitimately unlocked region stones count. Do not use gear/Lv.
  const routes=data.worldRoutes, kinds=data.worldDiscovery?.kindByKey;
  const journey=game.worldJourney;
  if(!routes||!kinds||!journey)return 1;
  const open=new Set(journey.stones??[]), seen=new Set(journey.seen??[]);
  const stones=routes.stones.filter(s=>open.has(s.id));
  const regions=new Set(stones.map(s=>s.region??1));
  const entries=new Set(stones.flatMap(s=>s.entries??[]));
  return Math.max(1,...routes.nodes.filter(n=>!n.pending && kinds[n.key]==='main' &&
    regions.has(n.region??1) && (entries.has(n.key)||seen.has(n.key)) &&
    Number.isInteger(n.rank)&&n.rank>=1&&n.rank<=12).map(n=>n.rank));
}
export function magicStoneInventoryView(game) {
  assertMagicStoneState(game);
  const totals=new Map(), quarantined=[];
  for(const instance of readMagicStoneState(game).instances) {
    const def=magicStoneCatalog.item(instance.itemId);
    if(!def){quarantined.push({...instance});continue;}
    const row=totals.get(def.itemId)??{itemId:def.itemId,loose:0,equipped:[]};
    if(instance.ownerMemberId===null)row.loose++;
    else row.equipped.push({uid:instance.uid,memberId:instance.ownerMemberId,slotIndex:instance.slotIndex});
    totals.set(def.itemId,row);
  }
  return {rows:[...totals.values()],quarantined};
}
// Capacity is per-character for all new transactions. Legacy expedition
// snapshots alone retain the old maximum so an in-progress expedition can
// finish unchanged. Town over-capacity saves remain readable and repairable.
export function validateMagicStoneLoadout(instances,{level,group}) {
  return validateLoadoutAtCapacity(instances,group,magicStoneCapacity(level));
}
export function validateLegacyExpeditionMagicStoneLoadout(instances,{group}) {
  return validateLoadoutAtCapacity(instances,group,4);
}
function validateLoadoutAtCapacity(instances,group,capacity) {
  const effectIds=new Set(),exclusive=new Set(),slots=new Set(),uids=new Set();
  let used=0;
  for(const instance of instances) {
    if(uids.has(instance.uid)||!Number.isInteger(instance.slotIndex)||instance.slotIndex<0||instance.slotIndex>=MAGIC_STONE_SLOTS||slots.has(instance.slotIndex))
      err('魔石または枠が重複しています。');
    uids.add(instance.uid);slots.add(instance.slotIndex);
    const def=magicStoneCatalog.item(instance.itemId);
    if(!def)err('未対応の魔石が装着されています。');
    if(def.group!=='all'&&def.group!==group)err('主武器グループが一致しません。');
    if(effectIds.has(def.effectId))err('同じ魔石効果は重複装着できません。');
    effectIds.add(def.effectId);
    if(def.exclusive) {
      if(exclusive.has(def.exclusive))err('排他グループの魔石は1個までです。');
      exclusive.add(def.exclusive);
    }
    used+=def.cost;
    if(used>capacity)err('魔石容量を超えています。');
  }
  return {used,capacity};
}
export function incompatibleMagicStoneUids(game,memberId,newGroup) {
  return equippedMagicStones(game,memberId).filter(s=>{
    const def=magicStoneCatalog.item(s.itemId);
    return !def || (def.group!=='all'&&def.group!==newGroup);
  }).map(s=>s.uid).sort();
}

// Keep the exact identity in already-saved expeditions. A retired stone
// has no catalog entry, so it cannot grant effects, be made or equipped.
export function retiredLureRank(itemId) {
  return /^gem_all_taunt_(low|mid|high)$/.exec(itemId)?.[1]??null;
}

export function returnRetiredLures(game,weaponKind) {
  for(const s of game.magicStoneV1?.instances??[]) {
    const rank=retiredLureRank(s.itemId);
    if(!rank)continue;
    const owner=game.party.find(m=>m.id===s.ownerMemberId);
    const groupFor=m=>m?.equip?.weapon?magicStoneCatalog.weaponGroup(weaponKind(m.equip.weapon)):null;
    const group=groupFor(owner)??game.party.map(groupFor).find(Boolean)??'blade';
    s.itemId='gem_'+group+'_proc_taunt_'+rank;
    // Do not redirect attacks or conflict with another proc without player choice.
    clearMagicStoneLock(game,s.ownerMemberId,s.uid);
    s.ownerMemberId=null;
    s.slotIndex=null;
  }
}

/** Do not mutate migrated saves or revoke their equipped stones silently.
 * Block entering NEW expeditions until every over-capacity member is fixed.
 * Unknown/retired IDs are preserved but cannot grant a known item's effects. */
export function assertMagicStoneDeparture(game, weaponKind) {
  assertMagicStoneState(game);
  for(const member of game.party??[]) {
    const stones=equippedMagicStones(game,member.id).map(s=>magicStoneCatalog.item(s.itemId)).filter(Boolean);
    const used=stones.reduce((sum,s)=>sum+s.cost,0);
    if(!used)continue;
    const capacity=magicStoneCapacity(member.lv);
    if(used>capacity)err(member.name+'の魔石容量が超過しています（'+used+'/'+capacity+'）。町で魔石を外してください。');
    // 新規出発時だけ主武器をマスターで解決する。進行中の遠征は出発時の記録を維持する。
    if(weaponKind && stones.some(s=>s.group!=='all')) {
      const weapon=member.equip?.weapon;
      const group=weapon?magicStoneCatalog.weaponGroup(weaponKind(weapon)):null;
      if(stones.some(s=>s.group!=='all' && s.group!==group))
        err(member.name+'の主武器に合わない専用魔石があります。町で魔石を外すか、主武器を変更してください。');
    }
  }
}

/** Frozen expedition projection; mainWeaponRef is resolved with the same gear
 * definition when B-5.2 consumes the snapshot, not from the live weapon. */
export function expeditionMagicStoneSnapshot(game,{legacy=false}={}) {
  assertMagicStoneState(game);
  return {
    schemaVersion: MAGIC_STONE_SCHEMA,
    ...(legacy?{}:{capacityRules:MAGIC_STONE_CAPACITY_RULES}),
    members:(game.party??[]).map(m=>({memberId:m.id,mainWeaponRef:weaponRef(m),
      stones:equippedMagicStones(game,m.id).flatMap(s=>{
        const rank=retiredLureRank(s.itemId);
        const def=rank?{effectId:'taunt',rank,group:'all'}:magicStoneCatalog.item(s.itemId);
        return def?[{uid:s.uid,itemId:s.itemId,effectId:def.effectId,rank:def.rank,group:def.group,slotIndex:s.slotIndex}]:[];
      })})),
  };
}
export function hasMagicStoneInstances(game) {
  return !!game?.magicStoneV1?.instances?.length;
}
export function assertOrdinaryMagicStoneMutation(before,after,{weaponGroup}={}) {
  if(!same(before?.magicStoneV1,after?.magicStoneV1))err('魔石の変更は専用の町取引で行ってください。');
  if(!hasMagicStoneInstances(before))return;
  for(const member of before.party??[]) {
    const dedicated=equippedMagicStones(before,member.id).map(s=>magicStoneCatalog.item(s.itemId))
      .filter(def=>!def||def.group!=='all');
    const next=after.party?.find(m=>m.id===member.id);
    if(!dedicated.length||same(weaponRef(member),weaponRef(next)))continue;
    // A caller may resolve the actual gear catalog. Without that context,
    // remain conservative: never infer a weapon group from a saved UID or ID.
    if(typeof weaponGroup==='function'&&next) {
      const oldGroup=weaponGroup(member),newGroup=weaponGroup(next);
      if(oldGroup&&oldGroup===newGroup&&dedicated.every(def=>def?.group===newGroup))continue;
    }
    err('専用魔石の返却内容を確認してから主武器を変更してください。');
  }
}
export function assertMagicStoneSave(data) {
  assertMagicStoneState(data.game);
  if(!data.run)return;
  if(data.run.snapshot)assertMagicStoneState(data.run.snapshot);
  const stored=data.run.expeditionStoneSnapshot;
  const battle=data.run.battle;
  if(battle?.magicStoneRoot)err('処理中の魔石行動は保存できません。');
  if(battle?.magicStoneLoadouts){
    if(!stored||!Array.isArray(battle.magicStoneLoadouts))err('戦闘の魔石情報が不正です。');
    const expected=stored.members.filter(row=>row.stones.length);
    const rows=battle.magicStoneLoadouts;
    if(rows.length!==expected.length||rows.some(({memberId,mainWeaponRef,stones},i)=>
      !same({memberId,mainWeaponRef,stones},expected[i])))
      err('戦闘の魔石が遠征時の装着情報と一致しません。');
    const targets=battle.enemies?.map(e=>e.magicStoneTargetId)??[];
    if(targets.some(id=>typeof id!=='string'||!id)||new Set(targets).size!==targets.length)
      err('戦闘の魔石対象IDが不正です。');
    for(const [index,ally] of (battle.allies??[]).entries()){
      const jump=ally.jump??ally.landingReady,root=jump?.magicStoneRoot;
      if(!root)continue;
      const member=data.game.party[index],row=rows.find(r=>r.memberId===member?.id);
      if(!row||root.actorId!==member.id||root.actor!==index||root.originSkillId!==jump.skill.id||
        !same(root.stonesSnapshot,row.stones))err('着地の魔石行動が不正です。');
    }
  }
  if(!stored) {
    if(hasMagicStoneInstances(data.game)||hasMagicStoneInstances(data.run.snapshot))
      err('遠征中の魔石スナップショットがありません。');
    return;
  }
  const legacy=stored.capacityRules===undefined;
  if(!legacy&&stored.capacityRules!==MAGIC_STONE_CAPACITY_RULES)err('遠征の魔石容量仕様が不正です。');
  if(!data.run.snapshot||!same(readMagicStoneState(data.run.snapshot),readMagicStoneState(data.game))||
    !same(stored,expeditionMagicStoneSnapshot(data.run.snapshot,{legacy})))
    err('遠征中の魔石保存情報が一致しません。');
  if(!legacy)assertMagicStoneDeparture(data.run.snapshot);
  // Do not permit equipped weapon swaps or ownership changes mid-expedition.
  if(hasMagicStoneInstances(data.game)) {
    for(const row of stored.members) {
      const member=data.game.party?.find(m=>m.id===row.memberId);
      if(!member||!same(row.mainWeaponRef,weaponRef(member))) err('遠征中の主武器が変わっています。');
    }
  }
}
