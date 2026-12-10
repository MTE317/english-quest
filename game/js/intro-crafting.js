// 草原・井戸だけで使う序盤の試験配分。旧遠征は開始時の世代を維持する。
export function installIntroCrafting(data, config) {
  if (!config || data.worldRoutes?.layout !== 'map1') return;
  const fail = id => { throw Error('序盤の制作・採取設定が不正：' + id); };
  if (config.version !== 1) fail('version');
  const ids = new Set();
  for (const [id, name] of config.materials) {
    if (!id || !name || data.materials.has(id)) fail(id);
    ids.add(id);
    data.materials.set(id, {id, name, rank:1, kind:'gathering'});
  }
  const sites = new Map();
  for (const [site, slots] of Object.entries(config.sites)) {
    if (!data.worldRoutes.nodes.some(n=>n.id===site && n.rank===1 && !n.pending)) fail(site);
    const pairs = Object.entries(slots);
    if (pairs.length !== 4 || pairs.some(([id,p])=>!ids.has(id)||!(p>0 && p<1))) fail(site);
    sites.set(site,pairs);
  }
  const solidDrops = new Map(Object.entries(config.solidDrops));
  for (const [role, rates] of solidDrops) {
    if (!data.monsterMaterialDrops.grades[role] || rates.length!==2 || rates.some(p=>!(p>0 && p<1))) fail(role);
  }
  for (const [id, weaponBase] of Object.entries(config.weaponBases)) {
    if (data.equipment.get(id)?.slot!=='weapon' || !Object.hasOwn(config.recipes,id) || !(weaponBase>0 && Number.isFinite(weaponBase))) fail(id);
  }
  data.introCrafting = {version:config.version, sites, solidDrops, ids, recipes:config.recipes, weaponBases:config.weaponBases};
}

export function usesIntroCrafting(data, run, dungeonId) {
  return Boolean(data.introCrafting && run?.introCraftingVersion===data.introCrafting.version
    && data.introCrafting.sites.has(dungeonId));
}

export function rollIntroGathering(data, run, dungeonId, rng) {
  return usesIntroCrafting(data, run, dungeonId)
    ? data.introCrafting.sites.get(dungeonId).flatMap(([id,p])=>rng()<p ? [{id,count:1}] : [])
    : [];
}
