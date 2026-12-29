// 持ち方と付与方式の世代は別々に進める。旧遠征では確定した持ち方を使う。
export const activeHandsGeneration = data => data.equipmentRules?.activeHandsGeneration ?? 0;
export const activeAffixGeneration = data => data.equipmentRules?.activeAffixGeneration ?? 0;

export function installEquipmentRulebook(data, config) {
  if (!config) return data;
  const handsActive = config.activeHandsGeneration;
  const affixActive = config.activeAffixGeneration;
  if (![0, 1].includes(config.activeArmorGeneration ?? 0)) throw Error('防具の世代設定が不正です。');
  if (![handsActive, affixActive].every(n => Number.isInteger(n) && n >= 0)) {
    throw new Error('装備ルールの世代は非負整数で指定してください。');
  }
  const tables = config.handsGenerations ?? {};
  if (handsActive > 0 && !Object.hasOwn(tables, String(handsActive))) throw new Error('公開中の持ち方の表がありません。');
  for (const [generation, rows] of Object.entries(tables)) {
    if (!/^[1-9]\d*$/.test(generation) || !rows || typeof rows !== 'object' || Array.isArray(rows)) {
      throw new Error('個別装備の持ち方の表が不正です。');
    }
    for (const [id, hands] of Object.entries(rows)) {
      if (data.equipment.get(id)?.slot !== 'weapon' || (hands !== 1 && hands !== 2)) {
        throw new Error(`持ち方の定義が不正です：${id}`);
      }
    }
  }
  data.equipmentRules = config;
  return data;
}

export function weaponHandsForGeneration(data, def, generation = activeHandsGeneration(data)) {
  if (def?.slot !== 'weapon') return undefined;
  if(def.equipmentSchema==='fixed-equipment-v1')return def.fixedTraits.hands;
  return data.equipmentRules?.handsGenerations?.[generation]?.[def.id]
    ?? (generation>0 ? data.individualEquipment?.definitions.get(def.id)?.individualHands : undefined)
    ?? data.weaponTypes.get(def.kind)?.hands;
}

// 名称が逆転する旧fixedEffects（固有候補）と、新fixedEffects（確定相性）を取り違えない。
export function adaptEquipmentEffectDefinition(def, design, supported) {
  const fixed = design.fixedEffects ?? {}, unique = design.uniquePool ?? {};
  const excluded = new Set(design.excludedCommonIds ?? []);
  if (design.addedElement) excluded.add('ELEMENT:' + design.addedElement);
  for (const [id, value] of Object.entries(fixed)) {
    if (!supported.has(id) || !Number.isFinite(value)) throw new Error(`固定効果が未実装または不正です：${id}`);
    excluded.add(id);
  }
  for (const [id, value] of Object.entries(unique)) {
    if (!supported.has(id) || !Number.isFinite(value) || excluded.has(id)) throw new Error(`固有候補が未実装または固定と重複しています：${id}`);
  }
  const { fixedEffects: oldPool, ...rest } = def;
  return { ...rest, intrinsicEffects: { ...fixed }, uniquePool: { ...unique }, excludedCommonIds: [...excluded],
    addedElement: design.addedElement ?? null };
}

/** 町でのみ移行。見つからないIDは原個体を隔離し、UIDを再利用しない。 */
export function prepareTownEquipmentMigration(data, game) {
  const next = activeHandsGeneration(data);
  if (!next || (game.equipmentRulesGeneration ?? 0) >= next) return false;
  const worn = (game.party ?? []).flatMap(member => Object.entries(member.equip ?? {}).filter(([, gear]) => gear)
    .map(([slot, gear]) => ({ gear, member, slot })));
  const storage = game.storage?.gear ?? [];
  const prior = game.equipmentQuarantine ?? [];
  const uids = new Set();
  let nextUid = Number.isSafeInteger(game.nextUid) ? game.nextUid : 1;
  const all = [...storage, ...worn.map(x => x.gear), ...prior.map(x => x.gear)];
  for (const item of all) {
    if (!Number.isSafeInteger(item?.uid) || item.uid < 1 || uids.has(item.uid) || item.uid >= Number.MAX_SAFE_INTEGER) {
      throw new Error('装備UIDの重複または不正を検出したため、旧セーブを上書きせず移行を中止しました。');
    }
    uids.add(item.uid);
    nextUid = Math.max(nextUid, item.uid + 1);
  }
  const unknownStock = storage.filter(gear => !data.equipment.has(gear.id));
  const unknownWorn = worn.filter(({ gear }) => !data.equipment.has(gear.id));
  if (unknownStock.length || unknownWorn.length) {
    game.equipmentQuarantine = [...prior, ...unknownStock.map(gear => ({ gear, slot: 'storage' })),
      ...unknownWorn.map(({ gear, member, slot }) => ({ gear, slot, memberId: member.id }))];
    if (unknownStock.length) game.storage.gear = storage.filter(gear => data.equipment.has(gear.id));
    for (const { member, slot } of unknownWorn) member.equip[slot] = null;
    (game.notices ??= []).push('現在のマスターにない装備は、元のデータのまま復旧用に保管しました。');
  }
  if (nextUid > 1) game.nextUid = nextUid;
  game.equipmentRulesGeneration = next;
  return true;
}

/** 旧遠征は0で固定。途中に世代を切り替えず、退避対象の装備・HP・行動順も触らない。 */
export function syncEquipmentGeneration(data, game, run, { town = false } = {}) {
  if (!activeHandsGeneration(data) || (!town && !run)) return false;
  const changed = town ? prepareTownEquipmentMigration(data, game) : false;
  const generation = run ? (run.equipmentRulesGeneration ?? run.snapshot?.equipmentRulesGeneration ?? 0)
    : (game.equipmentRulesGeneration ?? 0);
  for (const member of game.party ?? []) member.equipmentRulesGeneration = generation;
  return changed;
}
