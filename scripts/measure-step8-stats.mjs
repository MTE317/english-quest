// Local microbenchmark, not a device/browser latency guarantee. The digest checks
// identical output for the same current master, starter gear, and modified members.
import { createHash } from 'node:crypto';
import { loadLiveData } from '../game/verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../game/js/game-state.js';
import { computeStats } from '../game/js/character.js';
const data = await loadLiveData();
const game = createNewGame(data, defaultPartySpecs(data));
const members = [1, 30, 60, 90, 120].flatMap(lv => game.party.map(member => {
  const m = structuredClone(member); m.lv = lv;
  if (lv > 1) for (const gear of Object.values(m.equip).filter(Boolean)) {
    gear.enh = 3;
    Object.assign(gear.affixes, {HP:12,MP:5,STR:7,MAG:5,DEX:4,RES:3,CRT:2,EVA:1,STATUS_RES:4});
  }
  return m;
}));
const results = members.map(m => computeStats(data,m));
const digest = createHash('sha256').update(JSON.stringify(results)).digest('hex');
for (let i=0;i<20;i++) for (const m of members) computeStats(data,m);
const times = [];
for(let i=0;i<5;i++) {
  const start=performance.now();
  for(let j=0;j<100;j++) for(const m of members) computeStats(data,m);
  times.push(performance.now()-start);
}
console.log(JSON.stringify({members:members.length,calculationsPerSample:members.length*100,digest,medianMs:Math.round(times.sort((a,b)=>a-b)[2]),samplesMs:times.map(Math.round)}));
