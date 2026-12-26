import { backpackUsed } from '../legacy-town/backpack-capacity.mjs';
// 装備ドロップの変更前（1戦1回の抽選）と変更後（敵ごとの抽選）を、実際の敵の出現処理と報酬処理で比べる。
//   node game/verification/gear-drops/measure.mjs --battles=20000
import { readFileSync } from 'node:fs';
import { realGameData, seededRng, readCsv } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeEncounter } from '../../js/encounter.js';
import { rollBattleLoot, addToBackpack } from '../../js/loot.js';
import { ensureWorldJourney } from '../../js/world-journey.js';

const args = new Map(process.argv.slice(2).map(a => { const [k, v = 'true'] = a.replace(/^--/, '').split('='); return [k, v]; }));
const battles = Number(args.get('battles') ?? 20000);
const data = realGameData({ world: true });
const game = createNewGame(data, defaultPartySpecs(data));
ensureWorldJourney(data, game);
const oldSlots = Number(args.get('old-slots') ?? 12);
const newSlots = Number(readCsv('legacy/backpack.csv').rows[0].slots);

function measure(nodeId, mode) {
  const dt = data.dropTables.get(nodeId);
  const saved = dt.gearPerBattle;
  if (mode === 'old') dt.gearPerBattle = null;
  const rng = seededRng(nodeId.length * 977 + (mode === 'old' ? 1 : 2));
  const node = data.worldRoutes.nodes.find(n => n.id === nodeId);
  let gear = 0; let weapons = 0; let multi = 0; let max = 0;
  const histogram = [0, 0, 0, 0];
  let nodesToFill = 0; let runs = 0;
  // 1回の遠征（地点を続けて回る）でバックパックが埋まるまでの地点数も数える
  let pack = { gear: [], materials: {} }; let visited = 0;
  for (let i = 0; i < battles; i++) {
    const boss = node.bossId && i % node.battles === node.battles - 1;
    const enemies = makeEncounter(data, nodeId, 1, rng, { boss: Boolean(boss), elites: true });
    const loot = rollBattleLoot(data, game, nodeId, 1, enemies, rng);
    gear += loot.gear.length;
    weapons += loot.gear.filter(g => data.equipment.get(g.id)?.slot === 'weapon').length;
    histogram[Math.min(3, loot.gear.length)] += 1;
    if (loot.gear.length >= 2) multi += 1;
    max = Math.max(max, loot.gear.length);
    addToBackpack(data, { ...game, backpackTier: 1 }, pack, [
      ...loot.gear.map(g => ({ type: 'gear', gear: g })), ...loot.materials.map(m => ({ type: 'material', ...m }))]);
    if (i % node.battles === node.battles - 1) {
      visited += 1;
      const cap = mode === 'old' ? oldSlots : newSlots;
      if (backpackUsed(pack) >= cap) { nodesToFill += visited; runs += 1; visited = 0; pack = { gear: [], materials: {} }; }
    }
  }
  dt.gearPerBattle = saved;
  return { perBattle: gear / battles, weaponsPerBattle: weapons / battles, multiRate: multi / battles, max, histogram: histogram.map(n => n / battles),
    nodesUntilFull: runs ? nodesToFill / runs : Infinity };
}

const pct = x => `${(x * 100).toFixed(0)}%`;
console.log(`地点ごと ${battles}戦ずつ（バックパック 変更前${oldSlots}枚 → 変更後${newSlots}枚、最初の段階）`);
console.log('地点 | 装備/戦（前→後） | 武器/戦（前→後） | 2個以上の戦闘 | 1戦の最大 | 満杯までの地点数（前→後）');
for (const node of data.worldRoutes.nodes) {
  const before = measure(node.id, 'old');
  const after = measure(node.id, 'new');
  console.log(`${node.name}${node.bossId ? '（ボスあり）' : ''} | ${before.perBattle.toFixed(2)} → ${after.perBattle.toFixed(2)} | ${before.weaponsPerBattle.toFixed(2)} → ${after.weaponsPerBattle.toFixed(2)} | ${pct(after.multiRate)} | ${after.max} | ${before.nodesUntilFull.toFixed(1)} → ${after.nodesUntilFull.toFixed(1)}`);
}
void readFileSync;
