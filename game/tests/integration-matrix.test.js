import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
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

test('単戦検証にも新規遠征の敵行動版と通常敵の技が反映される',t=>{
  const dir=mkdtempSync(join(tmpdir(),'eq-integration-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const out=join(dir,'battles.jsonl');
  const script=fileURLToPath(new URL('../verification/phase-bf/native-comparison.mjs',import.meta.url));
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>
    /^(PATH|SystemRoot|HOME|TEMP|TMP|TMPDIR|USERPROFILE|LANG|PATHEXT|ComSpec)$/i.test(k)));
  execFileSync(process.execPath,[script,'1'],{env:{...env,OUT:out,MODE:'matched',
    DRAWS:'1',REPRESENTATIVE:'1',ROLE_SITES:'1',ACCURACIES:rates.join(',')}});
  const rows=readFileSync(out,'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line));
  const report=summarizeBattles(rows,[1],['balanced']);
  assert.deepEqual(report.anomalies,[]);
  assert(rows.every(r=>r.enemyBehaviorRevision===1));
  const ordinary=rows.filter(r=>r.role==='normal');
  assert.equal(ordinary.length,rates.length);
  for(const row of ordinary){
    assert(row.ordinaryProfiles.length>0);
    assert(row.ordinaryProfiles.every(id=>row.enemies.includes(id)));
  }
});
