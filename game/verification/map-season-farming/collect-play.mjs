import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

assert.ok(process.argv[2], 'Pass the JSON output of world-progression-v2/measure.mjs');
const raw=JSON.parse(readFileSync(process.argv[2],'utf8'));
const fmt=n=>Number(n.toFixed(2));
const sum=a=>a.reduce((n,x)=>n+x,0);
const csv=v=>'"'+String(v??'').replaceAll('"','""')+'"';
const rows=raw.legal.flatMap(run=>run.fameFarms.map(({key,laps})=>{
  const fights=laps.flatMap(x=>x.battles);
  const questions=sum(fights.map(f=>f.questions));
  const seconds=sum(laps.map(x=>x.seconds??0));
  const gold=sum(laps.map(x=>x.netGold??0));
  const gear=sum(laps.map(x=>x.retainedGear??0));
  const materials=sum(laps.map(x=>sum(Object.values(x.retainedMaterials??{}))));
  const cleared=laps.filter(x=>x.status==='clear').length;
  const stoneI=sum(laps.map(x=>x.retainedMaterials?.enhancement_stone_1??0));
  return {node:key,startSeason:run.season,lapSeasons:[...new Set(laps.map(x=>x.season))].sort().join('|'),
    accuracy:run.accuracy,seed:run.seed,rankAfterFirstRoute:run.final.rank,clearedFirstRoute:run.clear.length,
    laps:laps.length,cleared,fights:fights.length,questions,questionsPerLap:fmt(questions/laps.length),
    assumedMinutesPerLap:fmt(seconds/60/laps.length),netTownPrepExcludedGPerLap:fmt(gold/laps.length),
    netTownPrepExcludedGPerMinute:seconds?fmt(60*gold/seconds):null,retainedGearPerLap:fmt(gear/laps.length),
    retainedGearPerMinute:seconds?fmt(60*gear/seconds):null,retainedMaterialUnits:materials,retainedStoneI:stoneI,
    retainedPowder:sum(laps.map(x=>x.retainedMaterials?.enchant_powder??0))};
}));
assert.ok(rows.length,'No farming results');
const fields=Object.keys(rows[0]);
writeFileSync(new URL('play-tested-routes.csv',import.meta.url),[fields.join(','),...rows.map(r=>fields.map(f=>csv(r[f])).join(','))].join('\n')+'\n');
