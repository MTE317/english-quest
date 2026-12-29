import { gearDef, equipFromStorage, unequip } from './character.js?v=perf-step8-1';
import { changeJobAndRecommend } from './growth.js?v=perf-step8-1';
import { guildHabitatInfos } from './guild-habitat.js?v=town-step5-1';
import { magicStoneCatalog } from './magic-stone-catalog.js';
import { magicStoneProgressStar, MAGIC_STONE_TOWN_TX } from './magic-stone-state.js';
import { planMagicStoneCommand, previewMagicStoneChange, quoteMagicStoneCraft } from './magic-stone-transactions.js';

export function knownMagicStoneRaces(data,game) {
  const ids=new Set(game.catalog?.monsters??[]);
  // Use the existing purchased-info public projection only. Current habitat UI
  // masks unencountered IDs; never peek at hidden monster/race data to unlock.
  if(data.worldRoutes&&data.monsters&&game.worldJourney) {
    for(const info of guildHabitatInfos(data,game).values())
      for(const slot of info.slots??[])if(slot.encounteredId)ids.add(slot.encounteredId);
  }
  return new Set([...ids].flatMap(id=>data.monsters?.get(id)?.types??[]));
}
export function magicStoneContext(data,game) {
  return {
    star:magicStoneProgressStar(data,game),knownRaces:knownMagicStoneRaces(data,game),
    // #959 is not merged. Only an installed, complete catalog may activate
    // production craft; there is no fallback from design or fixture data.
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
