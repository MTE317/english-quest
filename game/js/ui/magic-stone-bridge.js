// 工房とパーティー画面の見積もり・確定には同じ町取引の判定を使う。
import { magicStoneCatalog, magicStoneCapacity, nextMagicStoneCapacityLevel } from '../magic-stone-catalog.js';
import { assertMagicStoneState, readMagicStoneState } from '../magic-stone-state.js';
import { magicStoneContext } from '../magic-stone-town.js?v=magic-stone-economy-2';
import { stoneOwnershipRows } from './stone-inventory-model.js';
import { planMagicStoneCommand } from '../magic-stone-transactions.js';

const fieldsByType = Object.freeze({
  craft: ['itemId','recipeIndex','qty'],
  equip: ['memberId','uid','slotIndex'],
  unequip: ['uid'],
  transfer: ['uid','from','to','slotIndex'],
  replace: ['uid','from','memberId','slotIndex','replaceUid'],
  swapWeapon: ['memberId','weaponUid'],
  changeJob: ['memberId','jobId','materials'],
});
const ensureTown = session => {
  if (!session.game || session.inDungeon || session.readOnly) throw new Error('町で利用してください。');
};
const sameUids = (a,b) => Array.isArray(a) && a.length===b.length &&
  new Set(a).size===a.length && a.every(uid=>b.includes(uid));

/** Actual UID-based display; unknown items are quarantined, not guessed. */
export function readTownStoneView(session,data) {
  if (!session.game) return null;
  const game=session.game;
  assertMagicStoneState(game);
  const state=readMagicStoneState(game), context=magicStoneContext(data,game);
  const instances=state.instances.map(row=>({
    uid:row.uid,itemId:row.itemId,ownerMemberId:row.ownerMemberId,slotIndex:row.slotIndex,
    definition:magicStoneCatalog.item(row.itemId),
  }));

  return {
    editable: !session.inDungeon && !session.readOnly,
    revision:state.revision,star:context.star,
    recipesInstalled:context.recipes!==null,
    members:game.party.map(member=>{
      const slots=instances.filter(s=>s.ownerMemberId===member.id).sort((a,b)=>a.slotIndex-b.slotIndex);
      return {memberId:member.id,weaponGroup:context.weaponGroup(member),capacity:magicStoneCapacity(member.lv),nextCapacityLevel:nextMagicStoneCapacityLevel(member.lv),
        usedKnownCapacity:slots.reduce((n,s)=>n+(s.definition?.cost??0),0),
        hasUnknown:slots.some(s=>!s.definition),slots};
    }),
    ownership:stoneOwnershipRows(game),
    inventory:instances.filter(s=>s.ownerMemberId===null && s.definition!==null),
    quarantined:instances.filter(s=>s.definition===null),
  };
}

/** One active preview per screen; explicit confirm; one write through GameSession.
 * The snapshot comparison also catches ordinary town edits that do not advance
 * the stone revision. It runs only at user-initiated prepare/confirm, never render.
 * A failed or canceled preview must be prepared again, not silently retried.
 */
export function createTownStoneBridge(session,data,{newRequestId=()=>globalThis.crypto.randomUUID()}={}) {
  let generation=0, pending=null, committing=false;
  const capture=()=>({game:session.game,json:JSON.stringify(session.game)});
  const unchanged=stamp=>session.game===stamp.game && JSON.stringify(session.game)===stamp.json &&
    !session.inDungeon && !session.readOnly;
  const requireIdle=()=>{if(committing)throw new Error('魔石の操作を処理中です。');};
  const read=()=>readTownStoneView(session,data);

  async function prepare(type,fields) {
    requireIdle();
    const token=++generation;pending=null;ensureTown(session);
    if (!Object.hasOwn(fieldsByType,type) || !fields || typeof fields!=='object' || Array.isArray(fields) ||
        Object.keys(fields).some(key=>!fieldsByType[type].includes(key))) throw new Error('魔石の操作内容が不正です。');
    const stamp=capture(),revision=readMagicStoneState(session.game).revision;
    const command={...structuredClone(fields),type,requestId:newRequestId(),expectedRevision:revision};
    if (typeof command.requestId!=='string' || !/^[A-Za-z0-9:_-]{1,128}$/.test(command.requestId) ||
        readMagicStoneState(session.game).receipts.some(r=>r.requestId===command.requestId))
      throw new Error('新規の取引IDを発行できません。');

    let quote=null, change=null, result=null;
    if(type==='craft') {
      quote=await session.quoteMagicStoneCraft(data,command);
      command.quoteToken=quote.quoteToken;
    } else if(type==='swapWeapon'||type==='changeJob') {
      change=await session.previewMagicStoneChange(data,command);
      if(change.revision!==revision)throw new Error('魔石の在庫が変わっています。確認し直してください。');
      command.confirmedReturnUids=[...change.returnUids];
    }
    if (token!==generation || !unchanged(stamp)) throw new Error('確認内容が古くなりました。確認し直してください。');

    // The domain planner operates on a copy. It provides the same validation
    // for equip/transfer/job change as the eventual persisted command.
    if(!quote || quote.affordable) {
      result=planMagicStoneCommand(session.game,magicStoneContext(data,session.game),command).result;
    }
    const view={type,revision,canConfirm:quote?.affordable??true,
      quote:quote?structuredClone(quote):null,
      change:change?structuredClone(change):null,
      previewResult:result?structuredClone(result):null};
    pending={view,command,stamp,returnUids:command.confirmedReturnUids??[],canConfirm:view.canConfirm};
    return view;
  }

  function cancel() {
    requireIdle();++generation;pending=null;
  }

  async function confirm(view,acceptedReturnUids=[]) {
    requireIdle();
    if(!pending || pending.view!==view) throw new Error('確認内容が古くなりました。確認し直してください。');
    if(!unchanged(pending.stamp)) {
      pending=null;++generation;ensureTown(session);
      throw new Error('確認内容が古くなりました。確認し直してください。');
    }
    if(!pending.canConfirm)throw new Error('制作に必要な素材またはゴールドが足りません。');
    if(!sameUids(acceptedReturnUids,pending.returnUids))throw new Error('返却する魔石を確認してください。');
    const {command}=pending;
    pending=null;++generation;committing=true;
    try {
      // The authoritative transaction revalidates the revision, confirmation,
      // inventory, town status and current persisted save, then atomically saves.
      return await session.executeMagicStoneCommand(data,command);
    } finally {
      committing=false;
    }
  }
  return {read,prepare,cancel,confirm};
}
