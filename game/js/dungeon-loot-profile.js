// Generation 1: site modifiers are composed with the expedition's exploration incense.
// Only common-pool minting consumes the optional first-slot theme draw.
export const DUNGEON_LOOT_GENERATION = 1;
export const DUNGEON_LOOT_CATEGORIES = Object.freeze({weapon:'武器',armor:'防具',shield:'盾',cloak:'マント',accessory:'装飾品'});
const ROLE_THEMES = Object.freeze({
  heal: ['回復', ['HEAL_POWER','HEAL_RECEIVED','OVERHEAL_SHIELD']],
  speed: ['速度', ['SPD','FIRST_SPD']],
  defPierce: ['防御貫通', ['DEF_PIERCE']],
  resPierce: ['魔防貫通', ['RES_PIERCE']],
  magicCut: ['魔法軽減', ['MAGIC_CUT']],
});
const FAMILIES = Object.freeze({
  element: ['ELEMENT','ELEM_DMG','ELEM_RES'],
  species: ['TYPE_BONUS','TYPE_RES'],
  status: ['STATUS_RATE','STATUS_RES','VS_STATUS','DOT_POWER','STATUS_ON_HIT'],
});
const configFor = data => data.balance?.loot_refresh?.dungeonProfiles;
export function activeDungeonLootGeneration(data) {
  return data.currentBattleOnly === true && data.balance?.loot_refresh?.active && data.balance.loot_refresh.rarityFirst?.enabled
    && configFor(data)?.generation === DUNGEON_LOOT_GENERATION ? DUNGEON_LOOT_GENERATION : 0;
}
export function dungeonLootProfile(data,dungeonId,generation=activeDungeonLootGeneration(data)) {
  const config=configFor(data);
  if (generation!==DUNGEON_LOOT_GENERATION || config?.generation!==generation) return null;
  const row=config.sites[dungeonId];
  if (!row) return null;
  const [category,primary,secondary]=row;
  return {category,primary,secondary,multiplier:category?config.categoryMultipliers[category]:1,
    affixChance:config.affixChance,primaryShare:config.primaryShare};
}
export function dungeonLootProfileForRun(data,dungeonId,run) {
  // Only an expedition that explicitly captured the generation may use it.
  // Callers without an expedition (including historical comparisons) retain the old draw.
  return dungeonLootProfile(data,dungeonId,run?.worldVersion ? (run.dungeonLootGeneration??0) : 0);
}
export const dungeonLootCategoryWeight = (profile,category) => profile?.category===category ? profile.multiplier : 1;
export function dungeonThemeMatches(theme,id) {
  const [kind,target]=theme.split(':');
  if (kind==='role') return ROLE_THEMES[target]?.[1].includes(id) ?? false;
  const [family,value]=id.split(':');
  if (family==='ELEMENT' && ['none','slash','pierce','blunt'].includes(value)) return false;
  return value===target && (FAMILIES[kind]?.includes(family) ?? false);
}
export function dungeonThemeLabel(data,theme) {
  const [kind,target]=theme.split(':');
  if (kind==='role') return ROLE_THEMES[target]?.[0];
  return (kind==='element'?data.elements:kind==='species'?data.monsterTypes:kind==='status'?data.statusEffects:null)?.get(target)?.name;
}
// Apply after normal slot/fixed-effect/generation filtering. If neither theme
// has a legal candidate there is no extra random draw or change to the pool.
export function dungeonThemePool(pool,profile,rng) {
  if (!profile) return null;
  const primary=pool.filter(row=>dungeonThemeMatches(profile.primary,row.id));
  const secondary=pool.filter(row=>dungeonThemeMatches(profile.secondary,row.id));
  if ((!primary.length&&!secondary.length) || rng()>=profile.affixChance) return null;
  if (!primary.length) return secondary;
  if (!secondary.length) return primary;
  return rng()<profile.primaryShare ? primary : secondary;
}
export function validateDungeonLootProfiles(data) {
  const config=configFor(data);
  if (!config) return;
  const probability = n => Number.isFinite(n)&&n>=0&&n<=1;
  if (config.generation!==DUNGEON_LOOT_GENERATION || !probability(config.affixChance) ||
      !probability(config.primaryShare) || !config.sites ||
      !Object.keys(DUNGEON_LOOT_CATEGORIES).every(k=>Number.isFinite(config.categoryMultipliers?.[k])&&config.categoryMultipliers[k]>=1))
    throw Error('地点別戦利品設定が不正です。');
  const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
  const ids=new Set(nodes.map(n=>n.id));
  for (const [id,row] of Object.entries(config.sites)) {
    if (!ids.has(id) || !Array.isArray(row) || row.length!==3 ||
        (row[0]!==null&&!Object.hasOwn(DUNGEON_LOOT_CATEGORIES,row[0])) || row[1]===row[2] ||
        row.slice(1).some(theme=>typeof theme!=='string'||!dungeonThemeLabel(data,theme)||
          ![...data.affixV2.registry.values()].some(r=>r.supported&&dungeonThemeMatches(theme,r.id))))
      throw Error('地点別戦利品のテーマが不正です：'+id);
  }
  for (const node of nodes) if (!Object.hasOwn(config.sites,node.id))
    throw Error('地点別戦利品設定がありません：'+node.id);
}
