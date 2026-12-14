import { el } from '../dom.js?v=skill-growth-2';
import { returnItems } from '../dungeon.js?v=catalog-detail-1';
import { gearRarity, gearRarityLabel } from '../equipment-scaling.js?v=rarity-release-1';
import { definitionForInstance } from '../individual-equipment.js?v=status-after-mnd-1';
import { createLootIcons } from './victory-view.js?v=expedition-carry-1';

const highRarities = new Set(['epic', 'legendary', 'artifact', 'origin']);

export function expeditionCarry(data, game, run, readOnly = false) {
  const gear = run.backpack?.gear ?? [];
  const materials = Object.values(run.backpack?.materials ?? {}).reduce((sum, count) => sum + count, 0);
  const gold = run.earned?.gold ?? 0;
  const highlights = gear.flatMap(item => {
    const def = definitionForInstance(data, item);
    const rarity = gearRarity(item);
    const unique = Boolean(def?.unique || rarity === 'unique');
    if (!unique && !highRarities.has(rarity)) return [];
    return [{ name: def?.name ?? item.id, rarity, unique }];
  });
  const feather = game.items?.return_feather ?? 0;
  const returnIds = !readOnly && !run.battle && (run.state === 'ready' || run.worldVersion && run.state === 'cleared') ? returnItems(data, game, run) : [];
  const usable = returnIds.includes('return_feather');
  const featherStatus = readOnly ? '閲覧専用'
    : !feather ? 'なし'
    : usable ? '使用できます'
    : ['cleared', 'return_point'].includes(run.state) ? '羽を使わず帰還できます' : 'ここでは使えません';
  return { gear, materials, gold, highlights, feather, returnIds, featherStatus };
}

export function createExpeditionCarry(data, game, run, { readOnly, gearName, onReturn, detailsOpen = false, onDetails } = {}) {
  const s = expeditionCarry(data, game, run, readOnly);
  const prominent = s.highlights.slice(0, 3).map(({name, rarity, unique}) =>
    `${name}（${unique ? '固有' : gearRarityLabel(data, rarity)}）`);
  const loss = s.gear.length || s.materials || s.gold ? el('details', { class:'carry-loss' },
    el('summary', {}, '全滅時に失うもの'),
    el('p', { class:'small muted' }, `未持ち帰りの装備 ${s.gear.length}個と遠征で獲得した ${s.gold} G は失います。素材は約半分を持ち帰れます。`),
    el('p', { class:'small muted' }, '遠征中に拾った道具も失います。町に預けた装備や出発前のゴールドは失いません。')) : null;
  // Gear comparison is built only when opened. Native details do not interrupt
  // combat/focus or change any settlement state.
  const details = s.gear.length ? el('details', { class:'carry-details', open:detailsOpen }, el('summary', {}, '遠征中に拾った装備を見る')) : null;
  if (details) {
    const fill = () => {
      if (details.open && details.childElementCount === 1)
        details.append(createLootIcons(data, {gear:s.gear}, gearName, game));
    };
    details.addEventListener('toggle', () => { fill(); onDetails?.(details.open); });
    fill();
  }
  return el('section', { class:'panel expedition-carry', 'aria-label':'未持ち帰りの戦利品' },
    el('strong', {}, `未持ち帰り：装備 ${s.gear.length}個`),
    s.highlights.length ? el('p', { class:'carry-highlights small' },
      prominent.join('・') + (s.highlights.length > 3 ? ` ほか ${s.highlights.length - 3}個` : '')) : null,
    el('div', { class:'carry-return' },
      el('span', { class:'small' }, `帰還の羽 ${s.feather}個（${s.featherStatus}）`),
      s.returnIds.map(id => el('button', {type:'button', onclick:() => onReturn?.(id)}, `${data.items.get(id).name}で帰る`))),
    details, loss);
}
