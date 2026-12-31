import { materialCleanupActive } from "./material-cleanup.js?v=loot-search-1";
import { worldEconomyActive } from './world-economy.js?v=loot-search-1';
import { manaPlan } from './mana.js?v=loot-search-1';
import { samePayment } from './material-payment.js?v=step9-debug-cleanup-1';
import { JOB_ARENA_TIERS, arenaJobsActive } from './arena-jobs.js?v=inheritance-gates-2';
import { hasVisitedJob } from './ap.js?v=step9-save-1';
import { manaMaterialId, DROP_REFRESH_MAX_STAR } from './drop-refresh-materials.js?v=loot-search-1';
import { essenceGrade, essenceGradeId, essenceGradeNames } from './essence-grades.js?v=essence-refresh-1';

// 消費数と等級は解放した階級で固定。職ごとにどちらか一方を選べる。
const costsByRank = {
  1: { manaCount: 2, essenceCount: 1 },
  2: { manaCount: 3, essenceCount: 1 },
  3: { manaCount: 4, essenceCount: 2 },
  4: { manaCount: 4, essenceCount: 2 },
  5: { manaCount: 5, essenceCount: 2 },
};
const families = {
  paladin: ['light', 'life'], berserker: ['fire', 'beast_dragon'], samurai: ['thunder', 'humanoid_demon'],
  gladiator: ['earth', 'humanoid_demon'], warrior_monk: ['life', 'earth'], elementalist: ['spirit', 'ice'],
  shrine_maiden: ['light', 'spirit'], dancer: ['wind', 'wing_bug'], apothecary: ['life', 'water'],

  dark_knight: ['dark', 'soul'], ninja: ['wind', 'dark'], assassin: ['dark', 'humanoid_demon'],
  dragoon: ['beast_dragon', 'wind'], gunner: ['machine', 'thunder'], spellblade: ['thunder', 'spirit'],
  witch: ['dark', 'spirit'], strategist: ['humanoid_demon', 'wind'], cook: ['fire', 'life'],

  executioner: ['dark', 'beast_dragon'], bounty_hunter: ['humanoid_demon', 'machine'], pirate: ['water', 'wind'],
  ascetic: ['earth', 'life'], hexer: ['soul', 'wing_bug'], onmyoji: ['light', 'spirit'],
  summoner: ['spirit', 'wing_bug'], beastmaster: ['beast_dragon', 'life'], merchant: ['humanoid_demon', 'water'],

  necromancer: ['soul', 'dark'], druid: ['life', 'spirit'], astrologer: ['light', 'wind'],
  puppeteer: ['machine', 'soul'], jester: ['wing_bug', 'wind'], gambler: ['humanoid_demon', 'dark'],
  alchemist: ['fire', 'water'], machinist: ['machine', 'thunder'], archaeologist: ['earth', 'spirit'],

  hero: ['light', 'thunder'], demon_lord: ['dark', 'humanoid_demon'], sword_saint: ['wind', 'fire'],
  sage: ['spirit', 'ice'], saint: ['life', 'light'], overlord: ['humanoid_demon', 'earth'],
};

/** 表示と確定で同じ在庫規則を使う。選択値から個数や系統を受け取らない。 */
export function jobMaterials(data, game, member, jobId, choice = {}) {
  if (materialCleanupActive(data) || !arenaJobsActive(data) || hasVisitedJob(member, jobId)) return null;
  const tier = JOB_ARENA_TIERS.find(t => t.jobs.includes(jobId));
  if (!tier) return null;
  const rank = tier.rank, grade = essenceGrade(rank);
  const { manaCount, essenceCount } = worldEconomyActive(data) ? data.balance.world_economy.jobMaterialsByRank[rank-1] : costsByRank[rank];
  const row = (id, need) => {
    const owned = game.storage.materials[id] ?? 0;
    if (!Number.isSafeInteger(owned) || owned < 0) throw Error('転職素材の所持数が不正です。');
    return { id, name: data.materials.get(id).name, need, owned, enough: owned >= need };
  };
  const plan = manaPlan(game.storage.materials, rank, manaCount);
  const mana = [{ ...row(plan.id, manaCount), available: plan.available, enough: !plan.missing }];
  for (let s = rank + 1; s <= DROP_REFRESH_MAX_STAR; s++) {
    const id = manaMaterialId(s);
    if (game.storage.materials[id]) mana.push(row(id, manaCount));
  }
  const essences = [];
  for (let g = grade; g <= essenceGradeNames.length; g++) {
    for (const family of families[jobId]) {
      const id = essenceGradeId(family, g);
      if (g === grade || game.storage.materials[id]) essences.push(row(id, essenceCount));
    }
  }
  const preferred = essences[1].owned > essences[0].owned ? essences[1] : essences[0];
  const selected = [
    mana.find(m => m.id === (choice.manaId ?? mana[0].id)),
    essences.find(e => e.id === (choice.essenceId ?? preferred.id)),
  ];
  if (selected.some(m => !m)) throw Error('転職に使う素材を選び直してください。');
  // 上位代用は従来どおり明示した1種類だけ。自動選択は要求★を上限にする。
  const [source, essence] = selected;
  const manaPayment = source === mana[0] ? plan.payment : { [source.id]: manaCount };
  if (choice.expectedManaPayment && !samePayment(manaPayment, choice.expectedManaPayment))
    throw Error('魔素の消費内容が変わりました。もう一度確認してください。');
  const costs = [...Object.entries(manaPayment).map(([id, need]) => row(id, need)), essence];
  return { mana, essences, selected, manaPayment, costs, ready: selected.every(m => m.enough) };
}
