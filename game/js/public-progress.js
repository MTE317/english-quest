import { assertItemCarry } from './item-carry.js?v=item-carry-2';
// 公開版の読込・保存で共用。戦利品を引き直したり、異常な在庫を空にしたりしない。
import { assertFixedParty, assertFixedRewardRng, hasIndividualDropRevision, fixedDropOptionsForRun, legacyFixedSiteForNode } from './fixed-equipment-acquisition.js?v=loot-search-1';
import { validateFocus } from './fixed-equipment-drops.js?v=loot-search-1';
import { assertItemCounts, assertShopBalances } from './gold.js?v=skill-growth-2';
import { computeStats, offhandWeapon } from './character.js?v=collection-xp-d-1';
import { fixedLoadout } from './fixed-equipment-combat.js?v=fixed-equipment-combat-v1';
import { gardenMaxHp } from './garden-skill-refresh.js?v=player-support-1-skill-fixed-1';
import { assertMagicStoneRecipeProgress } from './magic-stone-unlocks.js';

const validCount = n => Number.isSafeInteger(n) && n >= 0;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function assertStock(data, stock) {
  if (!record(stock) || !Array.isArray(stock.gear)) throw Error('所持装備の保存形式が不正です。');
  if (!record(stock.materials) || Object.entries(stock.materials).some(([id, n]) =>
    !data.materials.has(id) || !validCount(n)))
    throw Error('現行マスターにない素材、または不正な所持数です。セーブ管理から初期化してください（学習記録は保持されます）。');
}

function assertHoldings(data, game, run = null) {
  assertShopBalances(game);
  assertMagicStoneRecipeProgress(game);
  assertStock(data, game.storage);
  if (run && !run.challenge) assertStock(data, run.backpack);
  const gear = assertFixedParty(data, game, run);
  if (!game.magicStoneV1 || !Number.isSafeInteger(game.nextUid) || game.nextUid < 1)
    throw Error('新装備・魔石の保存形式が不正です。');
  const seen = new Set();
  for (const g of gear) {
    if (!Number.isSafeInteger(g.uid) || g.uid < 1 || g.uid >= game.nextUid || seen.has(g.uid)
        || ['enh', 'rarity', 'affixes', 'innateAffixes'].some(key => Object.hasOwn(g, key)))
      throw Error('新装備の識別子または旧装備の保存項目が不正です。');
    seen.add(g.uid);
  }
}

function assertDropState(data, run) {
  // Missing staged flags used to fail only when victory tried to pay loot.
  // Block the invalid save before resume/write, without changing public saves.
  if(data.craftingNoQualityV1===true&&(run.craftingLootV1!==true||run.bossCraftingV1!==true||!hasIndividualDropRevision(run.fixedEquipmentDropSite?.revision)))
    throw Error('装備制作の遠征スナップショットが不正です。');
  if(Object.hasOwn(run,"bossCraftingV1")&&(run.bossCraftingV1!==true||data.bossCraftingV1!==true||run.craftingLootV1!==true))throw Error("固有装備の遠征スナップショットが不正です。");
  if(Object.hasOwn(run,'craftingLootV1')&&(run.craftingLootV1!==true||data.craftingLootV1!==true||!hasIndividualDropRevision(run.fixedEquipmentDropSite?.revision)))
    throw Error('制作素材の遠征スナップショットが不正です。');
  assertFixedRewardRng(run);
  const star = data.dungeons.get(run.dungeonId)?.rank;
  if (!star) throw Error('固定装備の遠征地点が不正です。');
  const { siteCategory, focus } = fixedDropOptionsForRun(run, run.dungeonId, star);
  const revision = run.fixedEquipmentDropSite.revision;
  // 進行中の旧遠征は出発当時の抽選を維持。現在の地点補正で上書きしない。絞り込みは廃止前に開始した遠征のみ復元する。
  if (revision !== 3) return;
  const catalog = data.fixedEquipmentCatalog;
  const departureStar = data.dungeons.get(run.adventureSiteV4)?.rank ?? star;
  const selected = validateFocus(catalog, departureStar, run.equipmentFocus);
  const expected = legacyFixedSiteForNode(catalog, star, run.dungeonId, selected);
  if (siteCategory !== expected.category) throw Error('固定装備の地点補正が一致しません。');
  const actual = validateFocus(catalog, star, focus);
  if (['mode', 'category', 'subtype', 'slot'].some(key => expected.focus?.[key] !== actual?.[key]))
    throw Error('固定装備の絞り込みが一致しません。');
}

function assertResources(data, game, battle) {
  for (const [index, member] of game.party.entries()) {
    // 固定装備のHP・MPは同じ計算で得られる。戦闘中の一時補正は復元用の写しには適用しない。
    const base = computeStats(data, member);
    const hp = gardenMaxHp(base.hp, battle?.allies?.[index]);
    if (!validCount(member.hp) || !validCount(hp) || member.hp > hp) throw Error('遠征中のHPが不正です。');
    if (!validCount(member.mp) || !validCount(base.mp) || member.mp > base.mp) throw Error('遠征中のMPが不正です。');
  }
}

export function assertPublicProgress(data, game, run) {
  assertHoldings(data, game, run);
  if (!run) return; // 町のHP・MPは装備変更後も既存の全回復処理が管理する。
  if (!run.snapshot) throw Error('遠征前の復元データがありません。');
  assertHoldings(data, run.snapshot);
  assertItemCounts(run.acquiredItems);
  assertItemCarry(data,game,run);
  if (!run.challenge) assertDropState(data, run);
  assertResources(data, game, run.battle);
  assertResources(data, run.snapshot, null);
}

// 読込時は従来どおり、不適合なサブ装備を町で返却できるようにする。
// 書込時は返却処理後の構成を検査し、復元できない取引で正本を上書きしない。
export function assertPublicSave(data, game, run) {
  assertPublicProgress(data, game, run);
  if (run) return; // 遠征中は assertResources の能力計算が装備構成も検証する。
  for (const member of game.party) {
    if (!record(member.equip)) throw Error('装備枠の保存形式が不正です。');
    const {rows} = fixedLoadout(data,member);
    if (rows.offhand?.category === 'weapon' && !offhandWeapon(data,member))
      throw Error('二刀流の装備条件を満たしていません。');
  }
}
