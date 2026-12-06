import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const [previewPath, ...baselinePaths] = process.argv.slice(2);
assert(previewPath && baselinePaths.length, 'Usage: compare-preview.mjs <preview.json> <one or more baseline.json>');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const preview = read(previewPath);
assert(preview.armorPreview, 'First file must be from EQ_ARMOR_PREVIEW=1.');
const matchingSettings = ['layout', 'partyPreset', 'ruleset', 'economyPolicy', 'trainingCount',
  'timing', 'equipShields', 'journalEvery', 'recoveryReserve', 'salvagePolicy', 'excludedSkills'];
const optional = new Set(['15', '18', '27', '36', '45']);
const key = run => [run.season, run.accuracy, run.seed].join(':');
const zip = d => new Map(d.legal.map((run, i) => [key(run), [run, d.legalTotals[i]]]));
const variants = zip(preview);
const already = new Set();
const records = [];
function metrics(pair) {
  const [run, totals] = pair;
  return {
    mandatory: run.clear.filter(id => !optional.has(id)).length,
    clear: run.clear.length,
    defeats: run.runs.filter(row => row.status === 'defeated').map(row => row.reason),
    questions: totals.battle?.questions ?? 0,
    timeMins: Math.round(totals.minutes),
    grossGold: totals.battle?.grossGold ?? 0,
    finalGold: run.final.gold,
    revivalGold: totals.expenses.revive ?? 0,
    craftGold: totals.expenses.craft ?? 0,
    craftedIds: run.town.flatMap(t => t.craft).map(c => c.id),
    rank: run.final.rank,
  };
}
for (const path of baselinePaths) {
  const baseline = read(path);
  assert.equal(baseline.armorPreview, false);
  for (const field of matchingSettings) assert.deepEqual(baseline[field], preview[field], field);
  for (const [id, before] of zip(baseline)) {
    if (!variants.has(id)) continue;
    assert(!already.has(id), 'Duplicate baseline sample: ' + id);
    already.add(id);
    records.push({ season: before[0].season, accuracy: before[0].accuracy, seed: before[0].seed,
      baseline: metrics(before), preview: metrics(variants.get(id)) });
  }
}
assert(records.length, 'No matched samples');
const drops = (records, get) => Object.fromEntries(['baseline', 'preview'].map(type => [type, get(records.map(row => row[type]))]));
const median = input => {
  const values = [...input].sort((a, b) => a - b);
  return (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
};
const summary = {
  mandatoryAll: drops(records, rows => rows.filter(row => row.mandatory === 40).length),
  fullClear: drops(records, rows => rows.filter(row => row.clear === 45).length),
  totalDefeats: drops(records, rows => rows.flatMap(row => row.defeats).length),
  medianQuestions: drops(records, rows => median(rows.map(row => row.questions))),
  medianFinalGold: drops(records, rows => median(rows.map(row => row.finalGold))),
};
console.log(JSON.stringify({ pairs: records.length, summary, records }, null, 2));
