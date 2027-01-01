// ダンジョンと闘技場で共通の持ち込み上限。町の在庫は制限しない。
// 遠征中は game.items を持ち込み残数だけに限定し、町の在庫は snapshot に残す。
export const CARRY_TOTAL = 20;
export const CARRY_CATEGORIES = Object.freeze([
  Object.freeze({id:'hp', label:'HP回復', icon:'potion', max:6, suggested:5}),
  Object.freeze({id:'mp', label:'MP回復', icon:'ether', max:8, suggested:7}),
  Object.freeze({id:'cure', label:'状態異常回復', icon:'panacea', max:5, suggested:3}),
  Object.freeze({id:'revive', label:'蘇生', icon:'revive_salts', max:3, suggested:3}),
  Object.freeze({id:'other', label:'その他の道具', icon:'return_feather', max:3, suggested:2}),
]);
const categories = new Map(CARRY_CATEGORIES.map(category=>[category.id, category]));
const effectCategory = new Map([
  ...['heal_hp','heal_hp_pct','heal_hp_all','heal_hp_all_pct'].map(effect=>[effect,'hp']),
  ...['heal_mp','heal_mp_pct'].map(effect=>[effect,'mp']),
  ['cure_status','cure'], ['revive_pct','revive'],
  ['escape','other'], ['inspect_weakness','other'], ['return_town','other'],
]);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validCount = n => Number.isSafeInteger(n) && n >= 0;
const count = (items,id) => Object.hasOwn(items??{},id) ? items[id] : 0;

export function carryCategory(item, mode='dungeon') {
  if (!item || (mode==='arena' && item.effect==='return_town')) return null;
  return effectCategory.get(item.effect) ?? null;
}

export function carrySummary(data, selection, mode='dungeon') {
  const counts = Object.fromEntries(CARRY_CATEGORIES.map(({id})=>[id,0]));
  let total=0;
  for(const [id,n] of Object.entries(selection??{})){
    const category=carryCategory(data.items.get(id),mode);
    if(category){counts[category]+=n;total+=n;}
  }
  return {counts,total};
}

// UIを経由しない出発も同じ制約。超過・町の在庫不足・廃止道具はエラーにする。
export function validateCarrySelection(data, stock, selection, mode='dungeon') {
  if (!isRecord(selection)) throw Error('持ち込み道具の設定が不正です。');
  const result={};
  for (const [id,n] of Object.entries(selection)) {
    if(!validCount(n))throw Error('持ち込み道具の個数が不正です。');
    if(!n)continue;
    const item=data.items.get(id);
    if(!carryCategory(item,mode))throw Error('この道具は持ち込めません。');
    if(n>count(stock,id))throw Error(item.name+'の所持数が不足しています。');
    result[id]=n;
  }
  const {counts,total}=carrySummary(data,result,mode);
  if(total>CARRY_TOTAL)throw Error('持ち込み道具は合計'+CARRY_TOTAL+'個までです。');
  for(const {id,label,max} of CARRY_CATEGORIES)
    if(counts[id]>max)throw Error(label+'は'+max+'個まで持ち込めます。');
  return result;
}

// 既存の設定は在庫の範囲でのみ復元。別の道具への置換や自動購入はしない。
// 初回は標準攻略の目安で、所持している道具を仮選択する。
export function prepareCarrySelection(data, stock, preferred, mode='dungeon') {
  const first=!isRecord(preferred);
  const chosen={}, missing={};
  const counts=Object.fromEntries(CARRY_CATEGORIES.map(({id})=>[id,0]));
  let total=0;
  const entries=first
    ? [...data.items.values()].filter(item=>count(stock,item.id)>0).map(item=>[item.id,count(stock,item.id)])
    : Object.entries(preferred);
  // 初回は帰還の羽を1個確保してから、その他の道具を選ぶ。
  if(first)entries.sort(([a],[b])=>Number(b==='return_feather')-Number(a==='return_feather'));
  for(const [id,wanted] of entries){
    const category=carryCategory(data.items.get(id),mode);
    if(!category||!validCount(wanted)||!wanted)continue;
    const available=count(stock,id);
    const cap=categories.get(category);
    const target=first?(id==='return_feather'?1:cap.suggested):cap.max;
    const n=Math.min(wanted,available,Math.max(0,target-counts[category]),CARRY_TOTAL-total);
    if(n>0){chosen[id]=n;counts[category]+=n;total+=n;}
    if(!first&&wanted>available)missing[id]=wanted-available;
  }
  return {selection:chosen,missing,first};
}

export function initializeItemCarry(data, game, run, selection, mode='dungeon') {
  const initial=validateCarrySelection(data,game.items,selection??prepareCarrySelection(data,game.items,null,mode).selection,mode);
  run.itemCarry={version:1,initial:{...initial}};
  game.items={...initial};
}

// 現行の進行中セーブを検証。導入前に出発済みの遠征は従来の精算で完了できる。
export function assertItemCarry(data, game, run) {
  if(!Object.hasOwn(run,'itemCarry'))return;
  const carry=run.itemCarry;
  if(!isRecord(carry)||carry.version!==1)throw Error('持ち込み道具の保存形式が不正です。');
  const initial=validateCarrySelection(data,run.snapshot.items,carry.initial,run.challenge?'arena':'dungeon');
  for(const [id,n] of Object.entries(game.items??{}))
    if(!validCount(n)||n>count(initial,id))throw Error('持ち込み道具の残数が不正です。');
}

// 通常帰還・闘技場勝利では未使用分と町の在庫、遠征中の拾得道具を精算する。
// 全滅では町の在庫と未使用分だけを維持する。闘技場の敗退は snapshot 全体へ復元する。
export function restoreCarryStock(game, run) {
  if(!run.itemCarry)return;
  const merged={...game.items};
  for(const [id,n] of Object.entries(run.snapshot.items??{})){
    const reserve=n-count(run.itemCarry.initial,id);
    if(reserve>0)merged[id]=(merged[id]??0)+reserve;
  }
  for(const [id,n] of Object.entries(run.acquiredItems??{}))
    if(n>0)merged[id]=(merged[id]??0)+n;
  game.items=merged;
}

export function carryStockAfterWipe(run, game, id, before) {
  return run.itemCarry
    ? before-count(run.itemCarry.initial,id)+count(game.items,id)
    : count(game.items,id)-count(run.acquiredItems,id);
}
