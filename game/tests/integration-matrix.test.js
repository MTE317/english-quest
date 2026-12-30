import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {substitutes,substitute} from '../verification/integration/jobs.mjs';
import {summarizeBattles,summarizeTrips,rates} from '../verification/integration/summary.mjs';

test('公開版の全職を既定6人と1名交代の比較で網羅する', async ()=>{
  const d=await loadPublicGameData(), specs=defaultPartySpecs(d);
  const ids=substitutes(d,specs);
  assert.equal(ids.length,44);
  for(const id of ids){
    const g=createNewGame(d,specs);
    const before=structuredClone(g.party);
    const index=substitute(d,g,id);
    assert.equal(g.party[index].job,id);
    for(const [i,m] of g.party.entries()) if(i!==index)assert.deepEqual(m,before[i]);
  }
});

const rows = rates.map(accuracy=>({star:1, role:'normal',mode:'balanced',site:'A',
  floor:1,trial:0,seed:3,formation:'a',enemies:['x'],accuracy,enemyProfileRevision:1,
  questions:5,correct:4,mpSpent:2,incoming:8,knockouts:0,blocked:0,rounds:1,outcome:'loss'}));
const summarize = xs=>summarizeBattles(xs,[1],['balanced'],['A']);

test('未観測と全敗を区別し、打切と行動拒否を残す',()=>{
  const {cells,anomalies}=summarize([rows[0],{...rows[1],outcome:'timeout'},{...rows[2],blocked:1}]);
  assert.equal(cells.find(c=>c.role==='normal').winRate,0);
  assert.equal(cells.find(c=>c.role==='strong').winRate,null);
  assert.equal(anomalies.length,2);
});

test('欠落、二重集計、乱数・編成・敵仕様のずれを拒否する',()=>{
  for(const xs of [rows.slice(1),rows.concat(rows[0]),
    ...[{seed:4},{enemies:['y']},{enemyProfileRevision:0}].map(p=>[{...rows[0],...p},...rows.slice(1)])])
    assert.throws(()=>summarize(xs));
  assert.throws(()=>summarizeBattles(rows,[1],['balanced','paladin'],['A']));
  assert.throws(()=>summarizeBattles(rows,[1],['balanced'],['A','B']));
});

test('遠征の打切を保持し、欠落・出題数の不一致・別版の混入を拒否する',()=>{
  const common={baselineSHA:'A',runnerSHA:'B',accuracy:.9};
  const trip={...common,type:'trip',trip:1,q:5,correct:4,battles:1,startGold:2,goldDelta:1,gold:3,
    awardedAp:1,awardedXp:3,drawnGear:1};
  const end={...common,type:'summary',config:{publicCampaign:true,words:1600},
    totals:{questions:5,correct:4,battles:1},complete:false,cutoff:'trip_limit'};
  const report=xs=>summarizeTrips(xs,'A',.9);
  assert.equal(report([trip,end]).complete,false);
  for(const xs of [[trip],[{...trip,q:4},end],[{...trip,baselineSHA:'X'},end]])assert.throws(()=>report(xs));
});
