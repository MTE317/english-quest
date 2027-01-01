// お気に入りは遠征先ではなく端末の設定に3枠だけ保存する。
import { loadSettings, saveSettings } from './storage.js?v=learning-variety-1';
import { carryCategory, prepareCarrySelection, validateCarrySelection } from './item-carry.js?v=item-carry-2';

export const CARRY_FAVORITE_COUNT=3;

function readFavorites(data,settings){
  const slots=Array.isArray(settings?.itemCarryFavorites)?settings.itemCarryFavorites:[];
  return Array.from({length:CARRY_FAVORITE_COUNT},(_,index)=>{
    const selection=slots[index];
    if(selection==null)return null;
    try{
      // 在庫が減っても登録内容は維持する。合計上限と道具IDだけ確認。
      return validateCarrySelection(data,selection,selection,'dungeon');
    }catch{return null;}
  });
}

export function loadCarryFavorites(data,storage){
  return readFavorites(data,loadSettings(storage));
}

export function saveCarryFavorite(data,stock,index,selection,mode='dungeon',storage){
  if(!Number.isInteger(index)||index<0||index>=CARRY_FAVORITE_COUNT)
    throw Error('お気に入りの番号が不正です。');
  const chosen=validateCarrySelection(data,stock,selection,mode);
  const settings=loadSettings(storage);
  const slots=readFavorites(data,settings);
  slots[index]=chosen;
  // 前回の設定・他のスロット・学習等の設定を残して保存する。
  saveSettings({...settings,itemCarryFavorites:slots},storage);
  // saveSettingsは保存失敗時に例外を投げないため、実際に保存された内容を確認。
  const saved=loadCarryFavorites(data,storage)[index];
  return saved!==null&&JSON.stringify(saved)===JSON.stringify(chosen);
}

export function restoreCarryFavorite(data,stock,selection,mode='dungeon'){
  // 未登録を初回のおすすめ配分に置き換えない。
  const favorite=validateCarrySelection(data,selection,selection,'dungeon');
  const {selection:restored,missing}=prepareCarrySelection(data,stock,favorite,mode);
  const excluded=Object.fromEntries(Object.entries(favorite).filter(([id])=>!carryCategory(data.items.get(id),mode)));
  return {selection:restored,missing,excluded};
}
