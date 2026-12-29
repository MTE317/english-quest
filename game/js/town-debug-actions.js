// Only the town debug page imports these actions. No clock, combat or learning overrides.
import { gainXp, levelCap, xpToNext } from './character.js?v=perf-step8-1';
import { gainAp } from './ap.js?v=step9-save-1';
import { recordStoredMaterials } from './temple.js?v=town-recovery-1';
import { starStoneActive } from './workshop-materials.js?v=step9-debug-cleanup-1';
import { essenceRefreshActive } from './essence-grades.js?v=essence-refresh-1';

export const DEBUG_ACTIONS = Object.freeze([
  { id:'level1', label:'全員 Lv +1', group:'growth', levels:1 },
  { id:'level10', label:'全員 Lv +10', group:'growth', levels:10 },
  { id:'ap100', label:'全員 AP +100', group:'growth', ap:100 },
  { id:'ap1000', label:'全員 AP +1,000', group:'growth', ap:1000 },
  { id:'materials', label:'全通常素材 各100個', group:'materials', materialGroup:'normal', count:100 },
  { id:'rare', label:'全希少素材 各10個', group:'materials', materialGroup:'rare', count:10 },
]);

// The master also retains comparison-only materials. Do not grant obsolete
// monster components, old essence grades, old workshop stones or enchant powder.
export function debugMaterialIds(data, group) {
  if (group !== 'normal' && group !== 'rare') throw Error('素材区分が不正です。');
  if (data.fixedEquipmentPublicRelease || data.magicStoneRecipesV1?.complete) {
    return [...data.materials.values()].filter(m => group === 'rare'
      ? m.kind === 'rarity_crystal' && ['exploration','jewel','luck'].includes(m.stoneType) || m.stoneType === 'magic_unique' || /^star_luck_(low|mid|high)$/.test(m.id)
      : m.kind === 'magic_stone_material' && m.stoneType !== 'magic_unique').map(m=>m.id);
  }
  return [...data.materials.values()].filter(m => group === 'rare'
    ? m.kind === 'rarity_crystal'
    : m.kind === 'mana'
      || (m.kind === 'workshop' && starStoneActive(data) && /^enhancement_stone_star_\d+$/.test(m.id))
      || (m.kind === 'essence' && (essenceRefreshActive(data) ? m.essenceGradeVersion === 2 : m.essenceGradeVersion !== 2))
  ).map(m => m.id);
}

export function applyTownDebugAction(data, session, id) {
  if (session.loadStatus !== 'ok' || !session.game?.party?.length || session.readOnly)
    throw Error('有効なセーブがありません。');
  if (session.inDungeon) throw Error('冒険中はデバッグ操作できません。町に戻ってください。');
  const action = DEBUG_ACTIONS.find(a => a.id === id);
  if (!action) throw Error('不明なデバッグ操作です。');
  return session.transactTown(game => {
    if (action.levels) {
      let changed = 0;
      for (const member of game.party) {
        const target = Math.min(levelCap(data), member.lv + action.levels);
        if (target <= member.lv) continue;
        // Award exactly the remaining XP to reach the target. Reuse normal
        // growth so HP/MP, the level cap, and incapacitation stay consistent.
        let xp = -member.xp;
        for (let lv = member.lv; lv < target; lv++) xp += xpToNext(data, lv);
        if (gainXp(data, member, Math.max(0, xp)) > 0) changed++;
      }
      return changed ? `${changed}人のレベルを上げました。` : '全員がレベル上限です。';
    }
    if (action.ap) {
      for (const member of game.party) gainAp(data, member, action.ap);
      return `全員にAPを${action.ap.toLocaleString('ja-JP')}追加しました。`;
    }
    const ids = debugMaterialIds(data, action.materialGroup);
    if (!ids.length) throw Error('入手できる素材がありません。');
    for (const materialId of ids) {
      const next = (game.storage.materials[materialId] ?? 0) + action.count;
      if (!Number.isSafeInteger(next)) throw Error('素材の所持数が上限を超えています。');
      game.storage.materials[materialId] = next;
    }
    recordStoredMaterials(game);
    return `${ids.length}種類の素材を各${action.count}個入手しました。`;
  });
}
