// 既存技能を置換せず7技能だけ追加・更新する。再実行可能。
import { readFileSync, writeFileSync } from 'node:fs';
import { parseCsv } from '../game/js/csv.js';

const entries = [
  ['gladiator', '剣', 'sword'], ['samurai', '刀', 'katana'], ['thief', '短剣', 'dagger'],
  ['berserker', '斧', 'axe'], ['monk', '鎚', 'hammer'], ['gunner', '銃', 'gun'],
  ['sword_saint', null, null],
];
const allTypes = entries.map(row => row[2]).filter(Boolean);
const file = new URL('../data/legacy/skills.csv', import.meta.url);
const { header, rows } = parseCsv(readFileSync(file, 'utf8'));
for (const [job, name, kind] of entries) {
  const description = kind
    ? `セット中、片手の${name}を二刀流に使える。異なる武器種と組み合わせるには、その武器種の二刀流もセットする。習得だけでは使えない。`
    : 'セット中、片手の剣・刀・短剣・斧・鎚・銃を自由に組み合わせて二刀流に使える。両手武器・非対応武器は不可。習得だけでは使えない。';
  const row = { id: `${job}_P06`, job, path: 'パッシブ', stage: 6,
    name: kind ? `二刀流（${name}）` : '二刀流マスター', kind: 'passive', cost: 2, mp: 0,
    ap_to_learn: kind ? 15 : 50, is_final: 0, element: '',
    effect_json: JSON.stringify({ master: true, description, source_description: description,
      prerequisites: [], weapons: [], tags: ['passive'], target: '自分', growth_mode: 'none', levels: [],
      dual_wield_types: kind ? [kind] : allTypes }) };
  const index = rows.findIndex(current => current.id === row.id);
  if (index < 0) rows.push(row); else rows[index] = row;
}
const cell = value => /[",\r\n]/.test(String(value ?? '')) ? '"' + String(value).replaceAll('"', '""') + '"' : String(value ?? '');
writeFileSync(file, '\uFEFF' + [header.join(','), ...rows.map(row => header.map(key => cell(row[key])).join(','))].join('\n') + '\n');
