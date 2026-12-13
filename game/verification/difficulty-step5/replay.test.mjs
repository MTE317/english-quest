import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { formations } from '../star-winrate/measure.mjs';
import { defaultPartySpecs,createNewGame } from '../../js/game-state.js';
import { maxHp,maxMp } from '../../js/character.js';
import { pinEnemyStatPreview,encounterStatsForRun } from '../../js/encounter-stat-preview.js';
import { worldNode } from '../../js/world-journey.js';
import { expedition,legalRoute,readSnapshots,standalone,strongestRole } from './replay.mjs';
import { emptyCost,useInterBattleItems } from './replay-combat.mjs';

let raw,live,grass,well;
before(async()=>{
  raw=await loadLiveData();const pin={};pinEnemyStatPreview(raw,pin);live=encounterStatsForRun(raw,pin);
  grass=worldNode(raw,'map1_grassland');well=worldNode(raw,'map1_well');
});
const starter=()=>({star:1,stage:'S0',profile:'standard',partySeed:1,composition:'balanced',diary:false,
  game:createNewGame(raw,defaultPartySpecs(raw))});
test('gzip and plain snapshots preserve restorable six-person state; invalid records are rejected',()=>{
  const p=starter(),dir=mkdtempSync(join(tmpdir(),'eq-step5-replay-'));
  try {
    const path=join(dir,'fixture');writeFileSync(path,gzipSync(JSON.stringify(p)+'\n'));
    assert.deepEqual(readSnapshots(path),[JSON.parse(JSON.stringify(p))]);
    writeFileSync(path,JSON.stringify([{...p,star:8}]));
    assert.throws(()=>readSnapshots(path),/invalid or non-restorable/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('standalone uses actual encounters, full HP/MP, paired seeds and no state mutation',()=>{
  const p=starter(),seq=formations(live,grass,2).normal;
  assert.equal(seq.length,2);
  p.game.party[0].hp=1;p.game.party[0].mp=0;
  const before=structuredClone(p);
  const first=standalone(live,p,grass,seq[0],'normal',42,80);
  assert.equal(first.hpBefore,p.game.party.reduce((sum,m)=>sum+maxHp(live,m),0));
  assert.equal(first.mpBefore,p.game.party.reduce((sum,m)=>sum+maxMp(live,m),0));
  assert.deepEqual(first,standalone(live,p,grass,seq[0],'normal',42,80));
  const perfect=standalone(live,p,grass,seq[0],'normal',42,100);
  assert.equal(perfect.correct,perfect.questions);
  assert.equal(first.mode,'battle');assert.equal(first.enemyClass,'normal');
  assert.deepEqual(p,before);
});
test('native authored well is midboss-class, not boss-class',()=>{
  const {midboss,boss}=formations(live,well,2);
  assert(midboss.length>0);assert.equal(boss.length,0);
  assert.equal(strongestRole(live,midboss[0].foes),'midboss');
});
test('native route approaches the well through actual unlocked departure and preserves attrition',()=>{
  const p=starter(),path=legalRoute(raw,p.game,well);
  assert.deepEqual(path.path.map(x=>x.node.id),[grass.id,well.id]);
  const before=structuredClone(p);
  const result=expedition(raw,p,well,123,80,{route:path});
  assert.equal(result.mode,'expedition');
  assert.equal(result.siteReached,true);assert.equal(result.bossPresent,false);assert.equal(result.midbossPresent,true);
  assert.equal(result.midbossReached,true);assert.equal(result.bossReached,false);
  assert(result.battles>result.targetBattles);assert(result.hpSpent>0);assert(result.questions>0);
  assert.deepEqual(p,before);
});
test('route checks spendable gold (excluding pending rewards) and existing supplies are finite',()=>{
  const p=starter();
  assert.equal(expedition({...raw, worldRoutes:{...raw.worldRoutes,expeditionFee:2}},{...p,goldSpendable:1},grass,123,80).unobserved,true);
  p.game.items.potion=1;p.game.party[0].hp=1;
  const cost=emptyCost();
  useInterBattleItems(raw,p.game,'standard',cost,maxHp);
  assert.equal(cost.itemsUsed,1);
  assert.equal(p.game.items.potion??0,0);
  useInterBattleItems(raw,p.game,'standard',cost,maxHp);
  assert.equal(cost.itemsUsed,1);
});
test('route search merges histories with equivalent gate progress and respects closed seasons',()=>{
  const g=starter().game;
  const nodes=Array.from({length:10},(_,i)=>({id:'loop'+i,key:'loop'+i,rank:1,battles:1,exits:[]}));
  const target={id:'target',key:'target',rank:1,battles:1,exits:[]};
  for(const from of nodes)for(const to of nodes)if(from!==to)from.exits.push({direction:'east',to:to.key});
  nodes[0].exits.unshift({direction:'east',to:target.key,clears:['loop9']});
  const stone='start';
  g.worldJourney.stones=[stone];g.worldJourney.visited=[];
  const worldRoutes={...raw.worldRoutes,layout:'map2',startStone:stone,nodes:[...nodes,target],stones:[{id:stone,entries:[nodes[0].key]}]};
  const d={...raw,worldRoutes};
  const route=legalRoute(d,g,target);
  assert.deepEqual(route.path.map(p=>p.key),['loop0','loop9','loop0','target']);
  target.seasons=['not-a-real-season'];
  assert.equal(legalRoute(d,g,target),null);
});
