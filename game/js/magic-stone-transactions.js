import { magicStoneCatalog, MAGIC_STONE_SLOTS } from './magic-stone-catalog.js';
import { MAGIC_CORE_IDS, ownedMaterial, planMagicCorePayment } from './magic-stone-core-payment.js';
import { assertMagicStoneState, readMagicStoneState, emptyMagicStoneState, equippedMagicStones,
  validateMagicStoneLoadout, incompatibleMagicStoneUids, validRequestId, clearMagicStoneLock } from './magic-stone-state.js';
const fail = message => { throw new Error(message); };
const safe = n => Number.isSafeInteger(n);
const record = v => v!==null && typeof v==='object' && !Array.isArray(v);
const materialId = /^ms_[a-z0-9_]+$/;
const canonical = value => {
  if(Array.isArray(value)) return value.map(canonical);
  if(record(value)) return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
};
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const recipeCatalogs = new WeakSet();

/** Approved recipe source is separate from the effects master. In B-5.1 no
 * production recipe data is installed; partial catalogs are test fixtures only. */
export function createMagicStoneRecipeCatalog(rows,{complete=true}={}) {
  if(!Array.isArray(rows))fail('制作レシピが不正です。');
  const map=new Map();
  for(const row of rows) {
    if(!magicStoneCatalog.item(row?.itemId)||map.has(row.itemId)||!safe(row.gold)||row.gold<=0||
       !Array.isArray(row.options)||row.options.length===0)fail('制作レシピの品IDまたは料金が不正です。');
    const opts=row.options.map(option=>{
      if(!Array.isArray(option)||!option.length)fail('制作材料が不正です。');
      const ids=new Set();
      if(option.filter(m=>MAGIC_CORE_IDS.includes(m?.id)).length>1)fail('原石の等級を複数要求するレシピは不正です。');
      return Object.freeze(option.map(m=>{
        if(!materialId.test(m?.id??'')||ids.has(m.id)||!safe(m.qty)||m.qty<=0)fail('制作材料のIDまたは個数が不正です。');
        ids.add(m.id);return Object.freeze({id:m.id,qty:m.qty});
      }));
    });
    map.set(row.itemId,Object.freeze({itemId:row.itemId,gold:row.gold,options:Object.freeze(opts)}));
  }
  if(complete&&map.size!==magicStoneCatalog.listItems().length)fail('制作レシピ738品が揃っていません。');
  const catalog=Object.freeze({complete,get:id=>map.get(id)??null});
  recipeCatalogs.add(catalog);
  return catalog;
}

function multiply(a,b) {
  const result=a*b;if(!safe(result))fail('取引数量が大きすぎます。');return result;
}
export function quoteMagicStoneCraft(game,context,{itemId,recipeIndex,qty}) {
  // Crafting is based on the approved recipe, exact materials and gold only.
  // Public discovery / species-name masking belongs to the presentation layer.
  if(!magicStoneCatalog.item(itemId))fail('魔石の品IDが不明です。');
  if(!context.recipes||!recipeCatalogs.has(context.recipes))fail('魔石制作レシピはまだ解禁されていません。');
  const recipe=context.recipes.get(itemId);
  if(!recipe)fail('制作レシピがありません。');
  if(!safe(qty)||qty<1||qty>1000||!safe(recipeIndex)||recipeIndex<0||recipeIndex>=recipe.options.length)
    fail('制作個数またはレシピ選択が不正です。');
  if(!safe(game.gold)||game.gold<0)fail('所持金の記録が不正です。');
  const storage=game.storage?.materials;
  if(!record(storage))fail('素材の所持記録が不正です。');
  const gold=multiply(recipe.gold,qty),option=recipe.options[recipeIndex];
  const payments=[],holdings=[];
  let conversion=null,maxCraftable=Math.min(1000,Math.floor(game.gold/recipe.gold));
  const materials=option.map(m=>{
    const required=multiply(m.qty,qty);
    let owned,ownedActual;
    if(MAGIC_CORE_IDS.includes(m.id)){
      const core=planMagicCorePayment(storage,m.id,required);
      ({ownedActual}=core);owned=core.equivalentOwned;
      const {payments:debits,holdings:coreHoldings,...info}=core;
      conversion=info;payments.push(...debits);holdings.push(...coreHoldings);
    }else{
      owned=ownedActual=ownedMaterial(storage,m.id);
      payments.push({id:m.id,qty:required,owned,missing:Math.max(0,required-owned)});
      holdings.push({id:m.id,owned});
    }
    maxCraftable=Math.min(maxCraftable,Math.floor(owned/m.qty));
    return {id:m.id,qty:required,owned,ownedActual,missing:Math.max(0,required-owned)};
  });
  // Exact relevant state, including unused lower-tier remainders, so an
  // explicitly confirmed quote is never silently replaced with new debits.
  const quoteToken=JSON.stringify(canonical({itemId,recipeIndex,qty,gold,goldOwned:game.gold,
    revision:readMagicStoneState(game).revision,holdings,payments}));
  return {itemId,recipeIndex,qty,gold,goldOwned:game.gold,materials,payments,conversion,maxCraftable,
    affordable:game.gold>=gold&&payments.every(m=>m.missing===0),quoteToken};
}

function member(game,id) {
  const m=game.party?.find(m=>m.id===id);
  if(!m)fail('仲間がいません。');
  return m;
}
function instance(state,uid) {
  const row=state.instances.find(s=>s.uid===uid);
  if(!row)fail('その魔石の現物がありません。');
  return row;
}
function validateMember(game,m,context) {
  return validateMagicStoneLoadout(equippedMagicStones(game,m.id),
    {level:m.lv,group:context.weaponGroup(m)});
}
function release(game,s) {clearMagicStoneLock(game,s.ownerMemberId,s.uid);s.ownerMemberId=null;s.slotIndex=null;}
function checkConfirmation(uids,confirmed) {
  if(!Array.isArray(confirmed)||confirmed.some(uid=>typeof uid!=='string')||
     new Set(confirmed).size!==confirmed.length||!same([...confirmed].sort(),uids))
    fail('魔石の返却内容が変わっています。内容を確認し直してください。');
}
const FIELDS={
  craft:['itemId','recipeIndex','qty','quoteToken'],equip:['memberId','uid','slotIndex'],
  unequip:['uid'],transfer:['uid','from','to','slotIndex'],
  swapWeapon:['memberId','weaponUid','confirmedReturnUids'],
  changeJob:['memberId','jobId','materials','confirmedReturnUids'],
  replaceLoadout:['memberId','stoneUids'],
};
function payload(cmd) {
  if(!record(cmd)||!Object.hasOwn(FIELDS,cmd.type)||!validRequestId(cmd.requestId)||
      !safe(cmd.expectedRevision)||cmd.expectedRevision<0)fail('魔石の取引情報が不正です。');
  const fields=FIELDS[cmd.type];
  if(Object.keys(cmd).some(k=>!['type','requestId','expectedRevision',...fields].includes(k)))
    fail('魔石の取引項目が不正です。');
  // Keep receipts from pre-conversion saves replayable without a quote token.
  if(cmd.type==='craft'&&cmd.quoteToken!==undefined&&typeof cmd.quoteToken!=='string')fail('制作見積が不正です。');
  return JSON.stringify(canonical({type:cmd.type,...Object.fromEntries(fields.filter(k=>k!=='quoteToken'||cmd[k]!==undefined).map(k=>[k,cmd[k]??null]))}));
}

/** Preview actual gear/job changes on a work copy. No inventory/fee changes on cancel. */
export function previewMagicStoneChange(game,context,command) {
  assertMagicStoneState(game);
  const draft=structuredClone(game),m=member(draft,command.memberId);
  if(command.type==='swapWeapon') {
    if(command.weaponUid!==null&&(!safe(command.weaponUid)||command.weaponUid<1))fail('武器IDが不正です。');
    if(typeof context.swapWeapon!=='function')fail('武器変更はまだ利用できません。');
    context.swapWeapon(draft,m,command.weaponUid);
  } else if(command.type==='changeJob') {
    if(typeof command.jobId!=='string'||typeof context.changeJob!=='function')fail('転職内容が不正です。');
    context.changeJob(draft,m,command.jobId,command.materials);
  } else fail('変更内容が不正です。');
  const changed=member(draft,command.memberId),group=context.weaponGroup(changed);
  const returnUids=incompatibleMagicStoneUids(game,m.id,group);
  return {draft,memberId:m.id,group,returnUids,revision:readMagicStoneState(game).revision};
}

/** Atomic pure domain transaction. Called only within GameSession.transactTown.
 * No game reference is modified; caller commits nextGame only after the save succeeds. */
export function planMagicStoneCommand(game,context,cmd) {
  assertMagicStoneState(game);
  const fingerprint=payload(cmd),state=readMagicStoneState(game);
  const previous=state.receipts.find(r=>r.requestId===cmd.requestId);
  if(previous) {
    if(previous.fingerprint!==fingerprint)fail('取引IDが別の操作に使われています。');
    return {nextGame:game,result:structuredClone(previous.result),replayed:true};
  }
  if(cmd.expectedRevision!==state.revision)fail('魔石の在庫が変わっています。確認し直してください。');
  if(!safe(state.revision+1))fail('取引記録の上限です。');
  let draft=structuredClone(game);
  draft.magicStoneV1??=emptyMagicStoneState();
  let s=draft.magicStoneV1;
  let result={type:cmd.type,revision:s.revision+1};
  if(cmd.type==='craft') {
    const quote=quoteMagicStoneCraft(draft,context,cmd);
    if(cmd.quoteToken!==undefined&&cmd.quoteToken!==quote.quoteToken)fail('制作見積が古くなりました。確認し直してください。');
    if(!quote.affordable)fail('制作に必要な素材またはゴールドが足りません。');
    if(!safe(s.nextUid+quote.qty))fail('魔石の識別番号の上限です。');
    draft.gold-=quote.gold;
    for(const m of quote.payments) {
      const left=m.owned-m.qty;
      if(left===0)delete draft.storage.materials[m.id];else draft.storage.materials[m.id]=left;
    }
    const uids=[];
    for(let i=0;i<quote.qty;i++){
      const uid='ms:'+s.nextUid++;
      s.instances.push({uid,itemId:quote.itemId,ownerMemberId:null,slotIndex:null});
      uids.push(uid);
    }
    result={...result,itemId:quote.itemId,uids,gold:quote.gold,payments:quote.payments.map(({id,qty})=>({id,qty}))};
  } else if(cmd.type==='equip'||cmd.type==='transfer') {
    const item=instance(s,cmd.uid),target=member(draft,cmd.type==='equip'?cmd.memberId:cmd.to);
    if(!Number.isInteger(cmd.slotIndex)||cmd.slotIndex<0||cmd.slotIndex>=MAGIC_STONE_SLOTS)fail('魔石の枠が不正です。');
    if(cmd.type==='equip'&&item.ownerMemberId!==null)fail('魔石はすでに装着されています。');
    if(cmd.type==='transfer'&&(typeof cmd.from!=='string'||item.ownerMemberId!==cmd.from||cmd.from===cmd.to))
      fail('魔石の移動元が不正です。');
    if(cmd.type==='transfer')clearMagicStoneLock(draft,item.ownerMemberId,item.uid);
    item.ownerMemberId=target.id;item.slotIndex=cmd.slotIndex;
    validateMember(draft,target,context);
    result={...result,uid:item.uid,memberId:target.id,slotIndex:cmd.slotIndex};
  } else if(cmd.type==='unequip') {
    const item=instance(s,cmd.uid);
    if(item.ownerMemberId===null)fail('魔石は装着されていません。');
    // Quarantined or no-longer-eligible stones can always be returned safely.
    release(draft,item);result={...result,uid:item.uid};
  } else if(cmd.type==='replaceLoadout') {
    const m=member(draft,cmd.memberId),ids=cmd.stoneUids;
    if(!Array.isArray(ids)||ids.length!==MAGIC_STONE_SLOTS||ids.some(uid=>uid!==null&&typeof uid!=='string'))
      fail('魔石の枠が不正です。');
    const selected=ids.filter(uid=>uid!==null);
    if(new Set(selected).size!==selected.length)fail('魔石が重複しています。');
    // A fixed UID must stay in its original slot. In-use stones belonging to
    // other party members are never part of the automatic allocation pool.
    for(const row of equippedMagicStones(draft,m.id)) {
      if(m.magicStoneLocks?.includes(row.uid)&&ids[row.slotIndex]!==row.uid)
        fail('固定した魔石は変更できません。');
    }
    for(const uid of selected) {
      const row=instance(s,uid);
      if(row.ownerMemberId!==null&&row.ownerMemberId!==m.id)
        fail('他の仲間の装着魔石は変更できません。');
    }
    const released=[];
    for(const row of equippedMagicStones(draft,m.id))if(!selected.includes(row.uid)) {
      release(draft,row);released.push(row.uid);
    }
    for(const [slotIndex,uid] of ids.entries())if(uid!==null) {
      const row=instance(s,uid);
      row.ownerMemberId=m.id;row.slotIndex=slotIndex;
    }
    validateMember(draft,m,context);
    result={...result,memberId:m.id,stoneUids:[...ids],returned:released.sort()};
  } else {
    const change=previewMagicStoneChange(game,context,cmd);
    checkConfirmation(change.returnUids,cmd.confirmedReturnUids);
    draft=change.draft;draft.magicStoneV1??=emptyMagicStoneState();s=draft.magicStoneV1;
    for(const uid of change.returnUids)release(draft,instance(s,uid));
    validateMember(draft,member(draft,cmd.memberId),context);
    result={...result,memberId:cmd.memberId,returned:change.returnUids,group:change.group};
  }
  s.revision=result.revision;
  s.receipts.push({requestId:cmd.requestId,fingerprint,result:structuredClone(result)});
  assertMagicStoneState(draft);
  return {nextGame:draft,result,replayed:false};
}
