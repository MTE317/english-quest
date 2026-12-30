import { armorDefinitionActive, gearArmorOptions, individualDefinition } from './individual-equipment.js?v=gear12-1';
import { introTrialRow, INTRO_EQUIPMENT_V1 } from './intro-equipment-trial.js?v=gear12-1';
import { RARITY_FIRST, rarityFirstActive } from './rarity-first.js?v=ultimate-rarity-2';
import { activeHandsGeneration } from './equipment-rulebook.js?v=equipment-generation-1';
import { weaponHands } from './dual-wield.js?v=dual-wield-1';
// 初期装備の配布と、武器・防具屋の廃止に伴う一度限りの引継ぎ。
import { aptitudeGrade, canEquip, makeGear, maxHp, maxMp } from './character.js?v=enemy-redesign-runtime-2';

const VERSION = 1;
const SLOTS = ['weapon', 'head', 'body', 'arm'];
const rule = data => data.balance?.equipment_transition;

export function installStartingEquipment(data) {
  const newGame = data.balance?.new_game;
  // v2 was read by cached clients as both ★0 and ★1. Publish v3 separately,
  // and accept either old v2 balance document while it expires from caches.
  const config = newGame?.starting_equipment_v3;
  const legacy = newGame?.starting_equipment_v2;
  if (!(config ?? legacy) || !armorDefinitionActive(data)) return;
  const issueShield = data.introEquipmentTrial?.publicRelease;
  const shield = issueShield && individualDefinition(data, config?.shield ?? 'shield_t1');
  if (issueShield && (shield?.individualStatus !== 'public' || shield.slot !== 'shield' || shield.star !== 1)) {
    throw new Error('★1初期盾の設定が不正です。');
  }
  const startingEquipment = new Map();
  for (const job of data.jobs.filter(job => job.tier === 'base')) {
    const weaponId = config ? config.weapons[job.id] : legacy.weapons[job.id]?.replace(/_t1$/, '_t2');
    const weapon = individualDefinition(data, weaponId);
    const body = data.armorEquipment.definitions.get(`${job.startArmorWeight}_body_t2`);
    if (weapon?.individualStatus !== 'public' || weapon.slot !== 'weapon' || weapon.star !== 1 ||
        body?.armorStatus !== 'public' || body.star !== 1) {
      throw new Error(`${job.id} の★1初期装備の設定が不正です。`);
    }
    const gear = { weapon: weapon.id, body: body.id };
    if (shield && weaponHands(data, weapon) === 1) gear.offhand = shield.id;
    startingEquipment.set(job.id, gear);
  }
  data.startingEquipment = startingEquipment;
}

// 職業マスターの種類と重量から基本品IDを直接指定。★同値品や固有品の並び順に依存しない。
function preferredGear(data, member, slot) {
  const job = data.jobsById.get(member.job);
  const id = slot === 'weapon' ? `${job?.startWeapon}_t1` : `${job?.startArmorWeight}_${slot}_t1`;
  const def = data.equipment.get(id);
  return def && def.slot === slot && def.star === rule(data).starter_star && !def.unique && !def.recipeId &&
    (slot === 'weapon' ? def.kind === job.startWeapon : def.armorWeight === job.startArmorWeight) ? def : null;
}

function gearOptions(data) {
  return { rarity: rule(data).starter_rarity, enh: rule(data).starter_enhance };
}

export function issueStartingEquipment(data, game) {
  if (!rule(data)) return;
  const options = gearOptions(data);
  // 片手槍と盾の組み合わせは個別の持ち方ルールで使う。
  const startingEquipment = activeHandsGeneration(data) > 0 ? data.balance.new_game?.starting_equipment : null;
  for (const member of game.party) {
    if (data.jobsById.get(member.job)?.tier !== 'base') continue;
    // 作成画面が確定し、新しいキャラになった時だけ付ける。
    const starter = data.startingEquipment?.get(member.job);
    const overrides = starter ?? startingEquipment?.[member.job];
    const slots = starter ? Object.keys(starter) : overrides?.offhand ? [...SLOTS, 'offhand'] : SLOTS;
    const star = rule(data).starter_star;
    for (const slot of slots) {
      const def = overrides?.[slot] ? data.equipment.get(overrides[slot]) : preferredGear(data, member, slot);
      if (!def || def.star !== star || def.unique || def.recipeId || !canEquip(data, member, slot, def).ok) {
        throw new Error(`${member.job} の初期装備（${slot}）がデータにありません`);
      }
      const gear = makeGear(game, def.id, { ...options, ...gearArmorOptions(data, def.id, game.armorRulesGeneration) });
      // 現行★1の個体と同じ性能世代。エンチャントは抽選せず0枠で配布する。
      if (starter && game.introEquipmentTrial === INTRO_EQUIPMENT_V1 && introTrialRow(data, def.id)) {
        gear.introEquipmentTrial = INTRO_EQUIPMENT_V1;
        if (rarityFirstActive(data)) {
          gear.dropRarityGeneration = RARITY_FIRST;
          gear.affixPositions = {};
        }
      }
      if (starter || data.introCrafting) gear.starterIssued = true;
      member.equip[slot] = gear;
    }
    member.hp = maxHp(data, member);
    member.mp = maxMp(data, member);
  }
  if (!data.currentEquipmentOnly) game.equipmentTransition = { version: VERSION, shopLevel: 1, restoredGold: 0 };
}

function canFill(data, member, slot, gear) {
  const def = data.equipment.get(gear?.id);
  if (!def || !canEquip(data, member, slot, gear).ok) return false;
  // 不完全な旧装備でも、既存のサブ武器を勝手に外さない。
  return slot !== 'weapon' || !member.equip.offhand || canEquip(data,
    { ...member, equip: { ...member.equip, weapon: gear } }, 'offhand', member.equip.offhand).ok;
}

function restoreMissingEquipment(data, game) {
  const members = game.party ?? [];
  const stored = game.storage.gear ?? [];
  const equipped = members.flatMap(member => Object.values(member.equip ?? {}).filter(Boolean));
  const occupiedUids = new Set(equipped.map(gear => gear.uid));
  const seen = new Set();
  const pool = stored.filter(gear => gear && !occupiedUids.has(gear.uid) && !seen.has(gear.uid) && seen.add(gear.uid));
  game.nextUid = Math.max(1, Number.isSafeInteger(Number(game.nextUid)) ? Number(game.nextUid) : 1);
  for (const gear of [...equipped, ...stored]) {
    const uid = Number(gear?.uid);
    if (Number.isSafeInteger(uid) && uid >= game.nextUid) game.nextUid = uid + 1;
  }
  const slots = [];
  const gradeRank = ['S', 'A'];
  for (const member of members) {
    if (!data.jobsById.has(member.job)) continue;
    member.equip ??= {};
    for (const slot of SLOTS) {
      // 不明な装備を隔離した枠は、旧店の初期装備補填で自動置換しない。
      if (member.equip[slot] || game.equipmentQuarantine?.some(entry => entry.memberId === member.id && entry.slot === slot)) continue;
      const preferred = preferredGear(data, member, slot);
      const grade = gear => gradeRank.indexOf(aptitudeGrade(data, member.job, data.equipment.get(gear.id)));
      // 全職で装備可能なD適性武器などは代用品と見なさず、技能に合う初期品を優先する。
      const candidates = pool.filter(gear => canFill(data, member, slot, gear) && grade(gear) >= 0).sort((a, b) =>
        Number(b.id === preferred?.id) - Number(a.id === preferred?.id) || grade(a) - grade(b));
      slots.push({ member, slot, preferred, candidates });
    }
  }

  // 既存装備を先に割り当てる。先頭の仲間が、他の仲間に唯一適合する防具を独占しない。
  const owner = new Map();
  function assign(target, checked) {
    for (const gear of target.candidates) {
      if (checked.has(gear)) continue;
      checked.add(gear);
      if (!owner.has(gear) || assign(owner.get(gear), checked)) {
        owner.set(gear, target);
        return true;
      }
    }
    return false;
  }
  for (const target of slots.sort((a, b) => a.candidates.length - b.candidates.length)) assign(target, new Set());
  const updated = new Set();
  for (const [gear, { member, slot }] of owner) {
    member.equip[slot] = gear;
    updated.add(member);
  }
  if (owner.size) game.storage.gear = stored.filter(gear => !owner.has(gear));
  const options = gearOptions(data);
  for (const { member, slot, preferred } of slots) {
    if (member.equip[slot] || !preferred || !canFill(data, member, slot, preferred)) continue;
    member.equip[slot] = makeGear(game, preferred.id, options);
    updated.add(member);
  }
  for (const member of updated) {
    // 補填は治療ではない。残HP/MPを増やさず、戦闘不能・状態異常はそのまま。
    if (Number.isFinite(member.hp)) member.hp = Math.min(member.hp, maxHp(data, member));
    if (Number.isFinite(member.mp)) member.mp = Math.min(member.mp, maxMp(data, member));
  }
  return updated.size;
}

export function migrateRetiredGearShop(data, game) {
  const policy = rule(data);
  if (!policy) return;
  if (game.equipmentTransition?.version >= VERSION) {
    if (game.facilities) delete game.facilities.equipment_shop;
    return;
  }
  const costs = policy.retired_shop_investment_gold;
  const oldLevel = Number(game.facilities?.equipment_shop);
  const shopLevel = Number.isInteger(oldLevel) ? Math.max(1, Math.min(oldLevel, costs.length)) : 1;
  const restoredGold = costs.slice(0, shopLevel).reduce((sum, gold) => sum + gold, 0);
  const equippedMembers = restoreMissingEquipment(data, game);
  if (game.facilities) delete game.facilities.equipment_shop;
  game.gold = (game.gold ?? 0) + restoredGold;
  game.equipmentTransition = { version: VERSION, shopLevel, restoredGold };
  if (restoredGold) game.notices.push(`武器・防具屋の廃止補償を現行の投資表で換算し、${restoredGold} G を一度だけ支給しました。`);
  if (equippedMembers) game.notices.push('旧セーブの空いていた武器・頭・体・腕を、既存の所持品または初期装備で補いました。');
}
