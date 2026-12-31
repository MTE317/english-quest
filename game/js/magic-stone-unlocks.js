// Public recipe disclosure is independent of enemy knowledge, inventory and equipped stones.
import { MAGIC_STONE_UNIQUE_MATERIALS } from './magic-stone-unique-data.js';
import { MAGIC_STONE_IMPRINTS } from './magic-stone-imprint-data.js';
import { magicStoneCatalog } from './magic-stone-catalog.js';

const firstStars = new Map([
  ...MAGIC_STONE_UNIQUE_MATERIALS.map(row=>[row.id,row.minStar]),
  ...MAGIC_STONE_IMPRINTS.map(row=>[row.id,row.firstStar]),
  ...magicStoneCatalog.master.ranks.map(row=>['ms_core_'+row.id,row.min_star]),
  ...Object.keys(magicStoneCatalog.master.group_map).map(group=>['ms_catalyst_'+group,1]),
]);
const validStar = n => Number.isInteger(n) && n>=1 && n<=12;

export function magicStoneRecipeUnlockStar(recipe) {
  // Each recipe has one option in the live master. If alternatives are added,
  // the earliest complete material path makes its recipe discoverable.
  return Math.min(...recipe.options.map(option=>Math.max(...option.map(({id})=>{
    const star=firstStars.get(id);
    if(!validStar(star))throw Error('魔石制作素材の入手★が不明です。');
    return star;
  }))));
}
export function magicStoneRecipeUnlocked(context,recipe) {
  return !!recipe && (!context.enforceRecipeProgress||magicStoneRecipeUnlockStar(recipe)<=context.star);
}
export const magicStoneRecipeProgressActive = data => data.fixedEquipmentPublicRelease===true
  && !!data.worldDiscovery && data.magicStoneRecipesV1?.complete===true;

// A valid, successfully returned main-route expedition is the new progress
// boundary. Discovery, Lv, gear, species knowledge and pending locations do not count.
function mainNode(data,node) {
  return node&&!node.pending&&data.worldDiscovery?.kindByKey?.[node.key]==='main'&&validStar(node.rank);
}

export function assertMagicStoneRecipeProgress(game) {
  const progress=game?.magicStoneRecipeProgress;
  if(progress===undefined)return; // Earlier v5 saves did not store partial returns.
  if(!progress||!validStar(progress.star)||!(progress.pendingFrom===null||
      (validStar(progress.pendingFrom)&&progress.pendingFrom<progress.star)))
    throw Error('魔石レシピの解放記録が不正です。');
}
export function magicStoneReturnedStar(data,game) {
  assertMagicStoneRecipeProgress(game);
  if(game?.magicStoneRecipeProgress)return game.magicStoneRecipeProgress.star;
  // Older saves have only reliable clear records. Do not infer a return
  // from seen/visited/lastDeparture, which also include unfinished runs.
  return Math.max(1,...(data.worldRoutes?.nodes??[]).filter(n=>mainNode(data,n)&&game?.cleared?.[n.id]>0).map(n=>n.rank));
}

export function recordMagicStoneRecipeReturn(data,game,run) {
  if(!magicStoneRecipeProgressActive(data)||run.worldVersion!==2||run.challenge||run.training)return;
  const node=data.worldRoutes.nodes.find(n=>n.id===run.dungeonId);
  // Compare against the departure snapshot for old saves: the final battle
  // may already have added this dungeon to game.cleared before town settlement.
  const previous=magicStoneReturnedStar(data,game.magicStoneRecipeProgress?game:run.snapshot??game);
  const star=mainNode(data,node)?Math.max(previous,node.rank):previous;
  const pendingFrom=game.magicStoneRecipeProgress?.pendingFrom??null;
  game.magicStoneRecipeProgress={star,pendingFrom:star>previous?(pendingFrom??previous):pendingFrom};
}

export function pendingMagicStoneRecipeNotice(data,game) {
  if(!magicStoneRecipeProgressActive(data))return null;
  assertMagicStoneRecipeProgress(game);
  const progress=game?.magicStoneRecipeProgress;
  if(!progress||progress.pendingFrom===null)return null;
  const {star,pendingFrom}=progress;
  const count=magicStoneCatalog.listItems().filter(item=>{
    const recipe=data.magicStoneRecipesV1.get(item.itemId);
    const unlock=magicStoneRecipeUnlockStar(recipe);
    return unlock>pendingFrom&&unlock<=star;
  }).length;
  return count?{fromStar:pendingFrom+1,toStar:star,count}:null;
}
