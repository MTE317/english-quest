import { definitionForInstance } from './individual-equipment.js?v=gear12-1';
import { gearRarity, gearRarityLabel } from './equipment-scaling.js?v=rarity-release-1';
// 表示専用の索引・絞り込み・ページ分割。所持品や保存データを変更しない。
export const STORAGE_PAGE_SIZE = 48;
export const STORAGE_SLOTS = [['weapon','武器'],['shield','盾'],['head','頭'],['body','体'],['arm','腕'],['cloak','マント'],['accessory','装飾品']];
const slotNames = new Map(STORAGE_SLOTS);
const collator = new Intl.Collator('ja', { numeric: true });
const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().trim();
export function storageEntries(data, game, mode) {
  if (mode === 'gear') {
    const rarityIds = data.rarityTable.map(r => r.id);
    return (game.storage.gear ?? []).map((gear,index) => {
      const def = definitionForInstance(data, gear);
      const rarity = gearRarity(gear);
      const slot = def?.slot ?? '', subtype = ['head','body','arm'].includes(slot) ? def?.armorWeight : def?.kind;
      const typeName = data.weaponTypes?.get(subtype)?.name ?? data.shieldTypes?.get(subtype)?.name
        ?? data.armorWeights?.get(subtype)?.name ?? ({ring:'指輪',necklace:'首飾り',bracelet:'腕輪',charm:'お守り'})[subtype] ?? subtype ?? '';
      const name = (def?.name ?? gear.id) + (gear.enh > 0 ? ' +' + gear.enh : '');
      return { id: String(gear.uid ?? 'legacy:'+index), name, search: normalize(name), owned: 1, rank: Number(def?.star ?? 0),
        rarity, rarityOrder: rarityIds.indexOf(rarity), def, gear, index, slot, subtype: subtype ?? '', typeName,
        enhanced: Number(gear.enh ?? 0), description: [gearRarityLabel(data, rarity), def ? '★'+def.star : '',
          slotNames.get(slot), typeName].filter(Boolean).join(' ／ ') };
    });
  }
  const stock = mode === 'materials' ? game.storage.materials : game.items;
  const catalog = mode === 'materials' ? data.materials : data.items;
  return Object.entries(stock ?? {}).filter(([,n])=>n>0).map(([id,owned],index) => {
    const def = catalog.get(id), name = def?.name ?? id;
    return { id, name, search: normalize(name), owned, index, rank: mode === 'materials' ? Number(def?.rank ?? 0) : 0,
      def, description: mode === 'materials' ? (def?.kind === 'rarity_crystal' ? (def.stoneType?def.description:def.id.startsWith('star_luck_crystal_')?'★'+def.minStar+'〜'+def.maxStar+'・踏破済み地点のレアリティ上昇に使用（売却不可）':'★共通・工房で使用する希少素材（売却不可）') : '★'+(def?.rank ?? 1)) : def?.description ?? '' };
  });
}
export function filterStorage(entries, filter = {}) {
  const query = normalize(filter.query);
  return entries.filter(e => (!query || e.search.includes(query))
    && (!filter.star || String(e.rank) === String(filter.star))
    && (!filter.rarity || e.rarity === filter.rarity)
    && (!filter.slot || e.slot === filter.slot)
    && (!filter.subtype || e.subtype === filter.subtype)
    && (!filter.protection || (Boolean(e.gear) && (filter.protection === 'locked' ? e.gear.locked === true : !e.gear.locked))));
}
export function sortStorage(entries, sort) {
  return [...entries].sort((a,b) => {
    const primary = sort === 'rarity_desc' ? b.rarityOrder-a.rarityOrder
      : sort === 'rarity_asc' ? a.rarityOrder-b.rarityOrder
      : sort === 'rank_desc' ? b.rank-a.rank : sort === 'rank_asc' ? a.rank-b.rank
      : sort === 'enh_desc' ? b.enhanced-a.enhanced : sort === 'enh_asc' ? a.enhanced-b.enhanced
      : sort === 'recent' ? b.index-a.index : sort === 'count' ? b.owned-a.owned : 0;
    return primary || (sort.startsWith('rarity') ? b.rank-a.rank : 0)
      || collator.compare(a.name,b.name) || collator.compare(a.id,b.id);
  });
}
export function storagePage(entries, requested = 0) {
  const pages = Math.max(1,Math.ceil(entries.length/STORAGE_PAGE_SIZE));
  const page = Math.max(0,Math.min(pages-1,Number.isFinite(requested) ? Math.floor(requested) : 0));
  const start = page*STORAGE_PAGE_SIZE;
  return { page, pages, start, end: Math.min(start+STORAGE_PAGE_SIZE,entries.length),
    entries: entries.slice(start,start+STORAGE_PAGE_SIZE) };
}

/** 装備個体を明示的に保護する。装備を移動・売却することはない。 */
export function setStoredGearProtection(game, uid, locked) {
  const matches = (game.storage?.gear ?? []).filter(gear => gear.uid === uid);
  if (matches.length !== 1 || typeof locked !== 'boolean') throw new Error('保護する装備を特定できません。');
  if (locked) matches[0].locked = true;
  else delete matches[0].locked;
}
