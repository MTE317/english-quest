import test from 'node:test';
import assert from 'node:assert/strict';
import {profiles,spec,fixture,formations} from '../verification/star-winrate/measure.mjs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../js/encounter-stat-preview.js';

test('勝率設計は8★×5段階と2帯の5役割を網羅する',()=>{
  assert.equal(profiles.length,40);
  assert.equal(new Set(profiles.map(p=>p.star+':'+p.stage)).size,40);
  assert.equal(spec.targets.early.normal[0],90);
  assert.equal(spec.targets.late.normal[0],70);
  assert.deepEqual(spec.targets.late.boss.slice(1,4),[10,30,70]);
});
test('公開データで★1の5段階を作成し、既存編成を取得できる',async()=>{
  const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);
  const d=encounterStatsForRun(live,pin);
  for(const p of profiles.filter(x=>x.star===1)){
    const f=fixture(d,p);
    assert.equal(f.game.party.length,6);
    assert(f.snapshot.every(m=>m.lv===p.lv&&m.apSpent<=p.ap));
    if(p.stage===0)assert(f.snapshot.every(m=>Object.values(m.gear).length===2&&Object.values(m.gear).every(g=>g.star===1&&g.rarity==='common'&&g.enh===0)));
  }
  const node=d.worldRoutes.nodes.find(n=>n.rank===1&&!n.pending&&d.dungeonFloors.some(r=>r.dungeonId===n.id&&r.worldEncounter?.formation));
  assert(node);
  assert(Object.values(formations(d,node,2)).some(a=>a.length>0));
});
