// Usage: node collect.mjs /path/to/early-XX.json /path/to/full-XX.json ...
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const stone = 'enhancement_stone_1';
console.log('scenario,rate,season,accuracy,seed,reached,cleared,defeats,questions,stone1Gross,enhancementAttempts,stone1Refusals,finalGold');
for (const file of process.argv.slice(2)) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  for (let i = 0; i < data.legal.length; i++) {
    const run = data.legal[i];
    const totals = data.legalTotals[i];
    const sum = values => values.reduce((a, b) => a + b, 0);
    const battles = run.runs.flatMap(r => r.battles);
    console.log([
      basename(file).split('-')[0], data.earlyStoneRates.map1_carabus,
      run.season, run.accuracy, run.seed, run.reached.length, run.clear.length,
      run.runs.filter(r => r.status === 'defeated').length, sum(battles.map(b => b.questions)),
      sum(battles.map(b => b.materials[stone] ?? 0)), totals.spendCounts.enhance ?? 0,
      sum(run.town.map(t => t.build?.stoneRefusals[stone] ?? 0)), run.final.gold,
    ].join(','));
  }
}
