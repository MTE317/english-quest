import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { buildGameData } from '../../js/gamedata.js';
import { makeEnemy } from '../../js/battle.js';
import { dropRefreshNamed, dropRefreshRole } from '../../js/drop-refresh.js';
import { loadRaw, measureSupply } from '../monster-materials-v2/supply.mjs';

const raw = loadRaw();
raw.balance.loot_refresh.active = true;
const data = buildGameData(raw);
const bySite = new Map(data.worldRoutes.nodes.filter(node => !node.pending).map(node => [node.id, new Map()]));
assert.equal(bySite.size, 45);
for (const {id, season, foes, bountyFoes} of measureSupply(data)) {
  if (!bySite.has(id)) continue;
  const members = bySite.get(id);
  for (const [counts, source] of [[foes, 'formation'], [bountyFoes, 'bounty']]) {
    for (const [monster, weight] of Object.entries(counts)) {
      if (weight <= 0) continue;
      if (!members.has(monster)) members.set(monster, {formation:new Set(), bounty:new Set()});
      members.get(monster)[source].add(season);
    }
  }
}
const detail = [], named = [], siteInfo = [];
const unique = xs => [...new Set(xs)];
for(const [dungeon, members] of bySite) {
  const node = data.worldRoutes.nodes.find(n => n.id === dungeon);
  const star = data.dungeons.get(dungeon).rank;
  const low = (star - 1) * 10 + 1, high = star * 10;
  const rows = [...members].map(([id, seasons]) => {
    const monster = data.monsters.get(id);
    assert.ok(monster.fixedStats, id);
    const instance = makeEnemy(data, id, {dungeonId:dungeon, boss:monster.isBoss});
    assert.equal(instance.lv, monster.fixedStats.level);
    assert.ok(Number.isInteger(instance.lv));
    const role = dropRefreshRole(data,{monsterId:id,boss:monster.isBoss,bounty:monster.role==='bounty'});
    const candidates = ['midboss','boss','bounty'].includes(role) ? dropRefreshNamed(data,id,star) : null;
    if (candidates) named.push({dungeon,id,star,role,gear:candidates.map(({def})=>def.id).join('|'),
      gearStars:unique(candidates.map(({def})=>def.star)).join('|'),valid:candidates.length>0&&candidates.every(({def})=>def.star===star)});
    return {map:node.region??1,dungeon,star,id,name:monster.name,role,lvl:instance.lv,
      low,high,delta:instance.lv<low?instance.lv-low:instance.lv>high?instance.lv-high:0,
      formationSeasons:[...seasons.formation].join('|'),bountySeasons:[...seasons.bounty].join('|')};
  });
  detail.push(...rows);
  const off=rows.filter(row=>row.delta);
  siteInfo.push({map:node.region??1,dungeon,star,low,high,min:Math.min(...rows.map(row=>row.lvl)),
    max:Math.max(...rows.map(row=>row.lvl)),enemies:rows.length,below:off.filter(row=>row.delta<0).length,
    above:off.filter(row=>row.delta>0).length});
}
const starIndex = new Map();
for(const row of detail) {
  if(!starIndex.has(row.id))starIndex.set(row.id,new Map());
  const index=starIndex.get(row.id);
  if(!index.has(row.star))index.set(row.star,[]);
  index.get(row.star).push(row.dungeon);
}
const crossStar = [...starIndex].filter(([,groups])=>groups.size>1).map(([id,groups])=>({
  id,name:data.monsters.get(id).name,level:data.monsters.get(id).fixedStats.level,
  stars:[...groups.keys()].sort((a,b)=>a-b).join('|'),
  locations:[...groups].sort(([a],[b])=>a-b).map(([star,sites])=>star+':'+sites.join('|')).join(';'),
}));
const mismatches = detail.filter(row=>row.delta);
const dataSets = {sites:siteInfo, 'level-mismatches':mismatches, 'cross-star-enemies':crossStar, 'named-rewards':named};
const esc = s => /["\n,]/.test(String(s)) ? '"' + String(s).replaceAll('"','""') + '"' : String(s);
for (const [file, rows] of Object.entries(dataSets)) {
  if (!rows.length) continue;
  const keys = Object.keys(rows[0]);
  if (process.argv.includes('--write-audit')) writeFileSync(new URL(file+'.csv',import.meta.url),
    keys.join(',') + '\n' + rows.map(row=>keys.map(key=>esc(row[key])).join(',')).join('\n')+'\n');
}
console.log(JSON.stringify({sites:siteInfo.length,placements:detail.length,
  distinct:starIndex.size, nonmatchingSites:siteInfo.filter(x=>x.below||x.above).length,
  mismatches:mismatches.length, mismatchEnemies:unique(mismatches.map(x=>x.id)).length,
  below:mismatches.filter(x=>x.delta<0).length,above:mismatches.filter(x=>x.delta>0).length,
  crossStar:crossStar.length,named:named.length,invalidNamed:named.filter(row=>!row.valid).length},null,2));
