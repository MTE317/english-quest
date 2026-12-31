import { gearDef, equipFromStorage, unequip } from './character.js?v=enemy-redesign-runtime-3';
import { changeJobAndRecommend } from './growth.js?v=enemy-redesign-runtime-3';
import { magicStoneCatalog } from './magic-stone-catalog.js';
import { magicStoneProgressStar, MAGIC_STONE_TOWN_TX } from './magic-stone-state.js';
import { magicStoneRecipeProgressActive, magicStoneReturnedStar } from './magic-stone-unlocks.js';
import { planMagicStoneCommand, previewMagicStoneChange, quoteMagicStoneCraft } from './magic-stone-transactions.js';

export function knownMagicStoneRaces(data,game) {
  // 生息地情報の encounteredId もこの遭遇履歴の部分集合。購入情報からは追加しない。
  const ids=new Set(game.catalog?.monsters??[]);
  return new Set([...ids].flatMap(id=>data.monsters?.get(id)?.types??[]));
}
export function magicStoneContext(data,game) {
  const enforceRecipeProgress=magicStoneRecipeProgressActive(data);
  return {
    star:enforceRecipeProgress?magicStoneReturnedStar(data,game):magicStoneProgressStar(data,game),
    enforceRecipeProgress,knownRaces:knownMagicStoneRaces(data,game),
    // A complete catalog installed by the fixed equipment loader activates craft.
    recipes:data.magicStoneRecipesV1?.complete===true?data.magicStoneRecipesV1:null,
    weaponGroup:m=>m?.equip?.weapon?magicStoneCatalog.weaponGroup(gearDef(data,m.equip.weapon).kind):null,
    swapWeapon:(draft,m,uid)=>uid===null?unequip(data,draft,m,'weapon'):equipFromStorage(data,draft,m,'weapon',uid),
    changeJob:(draft,m,jobId,materials)=>changeJobAndRecommend(data,draft,draft.party.indexOf(m),jobId,materials),
  };
}
export function quoteTownMagicStoneCraft(session,data,cmd) {
  if(!session.game||session.inDungeon||session.readOnly) throw new Error('町で利用してください。');
  return quoteMagicStoneCraft(session.game,magicStoneContext(data,session.game),cmd);
}
export function previewTownMagicStoneChange(session,data,cmd) {
  if(!session.game||session.inDungeon||session.readOnly) throw new Error('町で利用してください。');
  const {draft,...preview}=previewMagicStoneChange(session.game,magicStoneContext(data,session.game),cmd);
  return preview;
}
export function executeTownMagicStoneCommand(session,data,cmd) {
  return session.transactTown(game=>{
    const {nextGame,result}=planMagicStoneCommand(game,magicStoneContext(data,game),cmd);
    if(nextGame!==game)Object.assign(game,nextGame);
    return result;
  },MAGIC_STONE_TOWN_TX);
}
