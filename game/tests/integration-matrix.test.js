import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {createBattle,makeEnemy,actionOptions,setPending,resolvePending} from '../js/battle.js';
import {maxHp,maxMp} from '../js/character.js';
import {pinEnemyBehaviorRelease} from '../js/enemy-redesign-runtime.js';
import {bossPlacements as placementData} from '../js/enemy-redesign-boss-data.js';
import {ensureAction} from '../verification/step2-simulation/replay-combat.mjs';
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
  enemyBehaviorRevision:1,enemyBossRevision:1,enemyBossReleaseIds:['E001'],enemyIndividualReleaseIds:['S01'],
  ordinaryProfiles:['x'],bossPlacements:[],individualPlacements:[],questions:5,correct:4,mpSpent:2,incoming:8,knockouts:0,blocked:0,rounds:1,outcome:'loss'}));
const summarize = xs=>summarizeBattles(xs,[1],['balanced'],['A']);

test('未観測と全敗を区別し、打切と行動拒否を残す',()=>{
  const {cells,anomalies}=summarize([rows[0],{...rows[1],outcome:'timeout'},{...rows[2],blocked:1}]);
  assert.equal(cells.find(c=>c.role==='normal').winRate,0);
  assert.equal(cells.find(c=>c.role==='strong').winRate,null);
  assert.equal(anomalies.length,2);
});

test('欠落、二重集計、乱数・編成・敵仕様のずれを拒否する',()=>{
  for(const xs of [rows.slice(1),rows.concat(rows[0]),
    ...[{seed:4},{enemies:['y']},{enemyProfileRevision:0},{enemyBossRevision:undefined},{enemyBossReleaseIds:['E002']},{bossPlacements:[{monsterId:'x',id:'E002'}]}].map(p=>[{...rows[0],...p},...rows.slice(1)])])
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
  assert(rows.every(r=>r.enemyBehaviorRevision===1&&r.enemyBossRevision===1));
  assert(rows.every(r=>r.enemyBossReleaseIds.length&&r.enemyIndividualReleaseIds.length));
  const pinned={};pinEnemyBehaviorRelease(pinned);
  assert(report.observedBossPlacements.length>0,'公開済みボス配置が単戦の実行経路で発動する');
  for(const row of rows){
    assert.deepEqual(row.enemyBossReleaseIds,pinned.enemyBossReleaseIds);
    assert.deepEqual(row.enemyIndividualReleaseIds,pinned.enemyIndividualReleaseIds);
    const wanted=Object.entries(placementData).find(([,p])=>p.site===row.site&&p.floors.includes(row.floor)
      &&Boolean(p.bounty)===(row.role==='bounty')&&p.actors.every(id=>row.enemies.includes(id)));
    const expected=wanted&&pinned.enemyBossReleaseIds.includes(wanted[0])?wanted[1].actors.map(monsterId=>({monsterId,id:wanted[0]})):[];
    assert.deepEqual(row.bossPlacements,expected);
  }
  const ordinary=rows.filter(r=>r.role==='normal');
  assert.equal(ordinary.length,rates.length);
  for(const row of ordinary){
    assert(row.ordinaryProfiles.length>0);
    assert(row.ordinaryProfiles.every(id=>row.enemies.includes(id)));
  }
});

test('単戦の対象選択は石化敵を避け、石化治療は有効な対象を維持する',async()=>{
  const d=await loadPublicGameData(),g=createNewGame(d,defaultPartySpecs(d));
  const id=d.worldRoutes.nodes.find(n=>n.rank===1&&n.habitat.length).habitat[0].id;
  const enemies=[makeEnemy(d,id),makeEnemy(d,id)];
  const b=createBattle(d,g,{enemies,seed:123,firstBattle:true});
  b.turn={side:'ally',i:0};
  b.enemies[0].statuses.petrify={turns:99};
  const raw=actionOptions(d,g,b,0);
  assert.deepEqual(ensureAction(d,g,b,raw,{type:'attack',target:0}),{type:'attack',target:1});
  // Complete petrification isn't KO; the browser still permits selecting the
  // living recipient of a cure item, including the panacea.
  b.allies[1].statuses.petrify={turns:99};
  g.items.panacea=1;
  const opts=actionOptions(d,g,b,0);
  assert.equal(opts.items.find(x=>x.item.id==='panacea').reason,'');
  assert.equal(ensureAction(d,g,b,opts,{type:'item',itemId:'panacea',target:1}).target,1);
});

test('追加選択型技能はブラウザの選択肢から有効な二対象を指定して実行する',async()=>{
  const d=await loadPublicGameData(),g=createNewGame(d,defaultPartySpecs(d));
  const id='V2-white_mage-A90',i=g.party.findIndex(m=>m.job==='white_mage'),m=g.party[i];
  m.lv=30;m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  m.learned=[id];m.skillLevels={[id]:1};m.loadout={actions:[id],passives:[],ultimate:[]};
  const enemyId=d.worldRoutes.nodes.find(n=>n.rank===1&&n.habitat.length).habitat[0].id;
  const b=createBattle(d,g,{enemies:[makeEnemy(d,enemyId)],seed:123,firstBattle:true});
  b.turn={side:'ally',i,bleedProcessed:true};
  g.party[0].hp=1;g.party[1].hp=1;
  const opts=actionOptions(d,g,b,i);
  const entry=opts.skills.find(o=>o.skill.id===id);
  assert.equal(entry.reason,'');
  const action=ensureAction(d,g,b,opts,{type:'skill',skillId:id,target:0});
  assert.equal(action.target,0);
  assert.notEqual(action.target,action.secondaryTarget);
  assert(Number.isInteger(action.secondaryTarget));
  setPending(b,action,{answerIndex:0});
  const result=resolvePending(d,g,b,true);
  assert(!result?.blocked,result?.blocked);
  assert(g.party[0].hp>1);
});
