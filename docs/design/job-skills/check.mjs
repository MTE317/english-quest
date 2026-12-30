// Run from the repository root with node docs/design/job-skills/check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalog } from '../../../game/js/f2-data.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/^\uFEFF/, '');
const caps = JSON.parse(read('../../../data/balance.json')).equipment_weight.caps;

// Each design table uses one physical row per record, without quoted fields.
function table(file, count, key = 'ID') {
  const [header, ...lines] = read(file + '.csv').trimEnd().split(/\r?\n/);
  const columns = header.split(',');
  assert.equal(lines.length, count, file);
  assert.equal(new Set(columns).size, columns.length, header);
  const rows = lines.map((line, i) => {
    const fields = line.split(',');
    assert.equal(fields.length, columns.length, file + ' row ' + (i + 2));
    assert(!line.includes('"'), line);
    return Object.fromEntries(columns.map((k, j) => [k, fields[j]]));
  });
  const keys = rows.map(row => typeof key === 'function' ? key(row) : row[key]);
  assert(keys.every(Boolean) && new Set(keys).size === count, file);
  return rows;
}

const jobs = table('jobs', 50, '職ID');
const skills = table('skills', 882);
const builds = table('builds', 150, b => b.職名 + b.案);
const decisions = table('decisions', 43, '仮ID');
const byId = new Map(skills.map(s => [s.ID, s]));
const byName = new Map(skills.map(s => [s.名称, s]));
assert.equal(byName.size, skills.length);
const sum = (rows, field) => rows.reduce((v, s) => v + Number(s[field]), 0);
const count = (rows, field, value) => rows.filter(row => row[field] === value).length;
const ap = rows => sum(rows, '新初回');
const capacity = rows => sum(rows, '容量')
  - Number(['解呪', '石化解除'].every(name => rows.includes(byName.get(name))));
const inc = { 1: [], 2: [100], 3: [80, 420], 5: [20, 60, 140, 280] };
assert.deepEqual(['行動','パッシブ','奥義'].map(k => count(skills, '種別', k)), [482,350,50]);
const live = Object.entries(catalog);
const byTitle = new Map(live.map(([id, v]) => [v.name, id]));
assert.deepEqual(skills.filter(s => s.由来 === '既存').map(s => s.ID).sort(),
  live.filter(([, v]) => !v.extra).map(([id]) => id).sort());
assert.deepEqual(live.filter(([id]) => id.endsWith('-A91')).map(([, v]) => v.name).sort(),
  ['天雷の針', '氷葬', '祓いの光輪'].sort());
assert.equal(live.length, 885);
for (const s of skills) {
  const id = s.由来 === '既存' ? s.ID : byTitle.get(s.名称);
  const current = catalog[id];
  assert.equal(current.name, s.名称, s.ID);
  assert.equal(current.ap, Number(s.新初回), s.ID);
  assert.equal(current.cost, Number(s.容量), s.ID);
  assert.deepEqual(current.up, inc[s.段階数], s.ID);
  if (s.由来 === '新規') assert(current.extra && !s.旧初回 && !s.旧最大累計, s.ID);
  const expected = s.主力順 ? (Number(s.主力順) <= 2 ? 10 : 20)
    : s.種別 === '奥義' ? 300 : s.名称.startsWith('二刀流') ? 120 : (1 + Number(s.容量)) * 20;
  assert.equal(Number(s.新初回), expected, s.ID);
  const steps = [2,3,4,5].map(i => s['Lv' + i + '追加']);
  assert.deepEqual(steps, [...inc[s.段階数].map(String), ...Array(5-Number(s.段階数)).fill('')], s.ID);
  assert.equal(expected + steps.reduce((a,v) => a+Number(v), 0), Number(s.新最大累計), s.ID);
  assert.equal(s.マスター判定, s.ID === 'V2-black_mage-P10' ? '任意' : '必須', s.ID);
}

for (const [kind, rows] of [['攻撃',table('attacks',217)], ['支援等',table('support',244)], ['パッシブ',table('passives',339)]]) {
  for (const r of rows) {
    const s = byId.get(r.ID);
    assert(s && s.参照先 === kind && s.由来 === '既存', r.ID);
    assert.equal(s.習得職, r.ジョブ ?? r.職 ?? r.習得職, r.ID);
    assert.equal(s.名称, r.技 ?? r.技名 ?? r.提案名, r.ID);
    if (kind === 'パッシブ') {
      assert.equal(s.容量, r.新容量, r.ID);
      assert.equal(Number(r.新容量), catalog[r.ID].cost, r.ID);
    } else {
      assert.equal(s.基本MP案, r.新基本MP ?? r.試案基本MP, r.ID);
      if (kind === '攻撃') assert.equal(s.命中補正案pt, r.新命中pt, r.ID);
    }
  }
}
assert.deepEqual(['採用','修正採用','統合','見送り'].map(k => count(decisions,'判定',k)), [26,6,4,7]);
for (const d of decisions) {
  if (d.判定.endsWith('採用')) {
    const s = byId.get(d.仮ID);
    assert(s && s.由来 === '新規' && s.名称 === d.独立採用名 && s.容量 === d.追加容量, d.仮ID);
    const pair = s.併用技例 === '本人の追加技なし' ? [] : s.併用技例.split('・').map(n => byName.get(n));
    assert(pair.every(t => t?.習得職 === s.習得職), s.ID);
    assert.equal(ap([...pair,s]), Number(s.本人の一式初回AP), s.ID);
  } else {
    assert(!byId.has(d.仮ID), d.仮ID);
    if (d.判定 === '統合') assert.equal(byId.get(d.統合先ID)?.習得職, d.習得職, d.仮ID);
  }
}

assert.deepEqual(jobs.map(j => j.職ID).sort(), Object.keys(caps).sort());
for (const j of jobs) {
  const rows = skills.filter(s => s.習得職 === j.職名);
  const main = rows.filter(s => s.主力順).sort((a,b) => a.主力順-b.主力順);
  assert.equal(Number(j.重量上限), caps[j.職ID], j.職名);
  assert.deepEqual(main.map(s => s.名称), [j['行動①10'], j['行動②10'], j['パッシブ①20'], j['行動③20'], j['パッシブ②20']], j.職名);
  assert.deepEqual([ap(main), sum(main,'新最大累計'), ap(rows), sum(rows,'新最大累計'),
    ap(rows.filter(s => s.マスター判定 === '必須'))], [80, +j.主力最大, +j.新全件初回計, +j.新全件最大計, +j.称号AP案], j.職名);
  const group = builds.filter(b => b.職名 === j.職名);
  assert.deepEqual(group.map(b => b.案).sort(), ['A','B','C'], j.職名);
  for (const b of group) {
    const tag = b.職名 + b.案;
    const actions = b.行動ID.split('|').map(id => byId.get(id));
    const passives = b.パッシブID.split('|').map(id => byId.get(id));
    const ult = byId.get(b.奥義ID);
    const set = [...actions, ...passives, ult];
    assert(actions.every(s => s?.種別 === '行動') && passives.every(s => s?.種別 === 'パッシブ'), tag);
    assert(ult?.種別 === '奥義' && ult.習得職 === j.職名 && set.length === new Set(set).size, tag);
    assert(capacity(actions) <= 15 && capacity(passives) <= 15, tag);
    assert.deepEqual([capacity(actions),capacity(passives)], [+b.行動容量,+b.パッシブ容量], tag);
    const own = set.filter(s => s.習得職 === j.職名 && s !== ult);
    assert(own.length >= 3 && new Set(own.map(s => s.種別)).size === 2 && ap(own) >= 80, tag);
    assert.deepEqual([ap(set), sum(set,'新最大累計'), ap(own), ap(set.filter(s => s.習得職 !== j.職名)),
      ap(set.filter(s => !main.includes(s)))], [+b.初回AP, +b.最大AP, +b.自職通常分, +b.継承初回, +b.主力から追加], tag);
  }
}
console.log('OK  50 jobs / 882 planned skills + 3 additional attacks / 43 decisions / 150 builds');
