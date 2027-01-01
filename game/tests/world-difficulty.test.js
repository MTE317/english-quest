import { expectedSiteBossRates } from './step8-placement-fixture.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {makeEnemy} from '../js/battle.js';
import {makeEncounter,fieldEnemyHpRate} from '../js/encounter.js';
import {currentMonsterRole} from '../js/enemy-placement-role.js';
import {levelBasedEnemyXp,recordExpeditionBossXpWins} from '../js/expedition-experience.js';
import {installWorldDifficulty} from '../js/world-difficulty.js';

const config=JSON.parse(readFileSync(new URL('../../data/world_difficulty.json',import.meta.url),'utf8'));
const data=await loadLiveData(), pin={};
pinEnemyStatPreview(data,pin);
const live=encounterStatsForRun(data,pin);
const old=encounterStatsForRun(data,{...pin,enemyStatRevisions:Object.fromEntries(config.stars.map(r=>[r.star,r.baseRevision]))});

test('全12★の旧配置・難易度改訂は完全、技・行動数・Lv・MP・装備差は変更しない',async()=>{
 // This comparison targets the revision published before the STEP5 roster addition.
 const data=await loadLiveData({legacyStrongEnemyFixtures:true}),pin={};
 pinEnemyStatPreview(data,pin);
 const live=encounterStatsForRun(data,pin);
 const old=encounterStatsForRun(data,{...pin,enemyStatRevisions:Object.fromEntries(config.stars.map(r=>[r.star,r.baseRevision]))});
 assert.equal(data.worldRoutes.nodes.length,123);
 for(const {star,baseRevision,revision,profiles} of config.stars){
  const adjustment=config.earlyAdjustments?.find(row=>row.star===star);
  assert.equal(pin.enemyStatRevisions[star],adjustment?.revision??revision);
  const previous=old.encounterStatsByStar.get(star),current=live.encounterStatsByStar.get(star);
  assert.equal(previous.size,current.size);
  assert.equal(current.size,Object.keys(profiles).length);
  assert.notEqual(previous,current);
  assert.equal(old.encounterCombatByStar.get(star),live.encounterCombatByStar.get(star));
  assert.equal(fieldEnemyHpRate(live,star),1);
  assert.equal(fieldEnemyHpRate(old,star),star>=5&&star<=7?.92:1);
  for(const [id,values] of current){
   assert.deepEqual(values,{...previous.get(id),...profiles[id],...adjustment?.profiles[id]});
   assert.deepEqual(data.encounterStatPreview.revisions.get(star+':'+revision).get(id),{...previous.get(id),...profiles[id]});
   assert.equal(values.level,previous.get(id).level);
   assert.equal(values.mp,previous.get(id).mp);
  }
  for(const node of data.worldRoutes.nodes.filter(n=>n.rank===star)){
   for(const {id} of node.habitat){
    const before=makeEnemy(old,id,{dungeonId:node.id}),after=makeEnemy(live,id,{dungeonId:node.id});
    for(const key of ['lv','mp','maxMp','skillProfile','actionCount','gearGapStar','rewardProfile','statusAffinity','weak','resist','immune'])
     assert.deepEqual(after[key],before[key],node.id+'/'+id+'/'+key);
    const [hp,atk]=expectedSiteBossRates(node.id,id);
    assert.equal(after.maxHp,Math.round(current.get(id).hp*hp));
    if(hp!==1) {
      assert.equal(after.str,Math.round(current.get(id).str*atk));
      assert.equal(after.mag,Math.round(current.get(id).mag*atk));
    }
   }
  }
 }
});

test('STEP5は既存の難易度配置値をすべて保持し、現行版だけに新規97種を追加する',async()=>{
 const prior=await loadLiveData({legacyStrongEnemyFixtures:true}),priorPin={};
 pinEnemyStatPreview(prior,priorPin);
 const historical=encounterStatsForRun(prior,priorPin);
 const added=new Set();
 const step5=encounterStatsForRun(data,{...pin,enemyStatRevisions:{...pin.enemyStatRevisions,1:7,8:2,10:2,12:2}});
 for(const {star} of config.stars){
  const previous=historical.encounterStatsByStar.get(star),current=step5.encounterStatsByStar.get(star);
  for(const [id,stats] of previous)assert.deepEqual(current.get(id),stats,star+'/'+id);
  for(const [id,stats] of current)if(!previous.has(id)){
   assert.ok(data.monsters.get(id).skillProfile?.strongExpansion,id);
   assert.deepEqual(stats,data.strongEnemyStep10Prior?.get(id)?.stats??data.monsters.get(id).fixedStats,id);
   assert.ok(!old.encounterStatsByStar.get(star).has(id),id);
   assert.ok(!added.has(id),id);added.add(id);
  }
 }
 assert.equal(added.size,97);
});

test('同一個体の配置★が上がると基礎HPも上がる',()=>{
 const last=new Map();
 for(const [star,rows] of [...live.encounterStatsByStar].sort(([a],[b])=>a-b))for(const [id,stats] of rows){
  const previous=last.get(id);
  if(previous)assert.ok(stats.hp>previous.hp, [id,previous.star,star].join('/'));
  last.set(id,{star,hp:stats.hp});
 }
});

test('★5〜7の道中HPは公開配置値そのもの、旧保存版には補正を一度だけ適用',()=>{
 for(const star of [5,6,7]){
  const row=data.dungeonFloors.find(r=>data.dungeons.get(r.dungeonId).rank===star&&r.worldEncounter?.formation&&!r.worldFixedEncounter);
  const pattern=row.worldEncounter.formation.patterns[0];
  const rowOverride={...row,worldEncounter:{...row.worldEncounter,formation:{counts:{[pattern.count]:1},patterns:[pattern]}}};
  for(const [d,rate] of [[live,1],[old,.92]]){
   const foes=makeEncounter(d,row.dungeonId,row.floor,()=>0,{rowOverride});
   for(const e of foes)assert.equal(e.maxHp,Math.round(makeEnemy(d,e.monsterId,{dungeonId:row.dungeonId}).maxHp*rate));
  }
 }
});

test('再戦XPは★2〜12のボス別に計算。初回・通常敵・賞金首は変えない',()=>{
 const seen=new Set();
 for(const node of data.worldRoutes.nodes){
  if(node.rank===1)continue;
  for(const {id} of node.habitat){
   const role=currentMonsterRole(live,id);
   if(!['midboss','boss','normal','bounty'].includes(role))continue;
   const enemy=makeEnemy(live,id,{dungeonId:node.id});
   const game={catalog:{}};
   const opts={game,campaignBalance:true};
   const base=levelBasedEnemyXp(live,enemy,node.id,opts);
   recordExpeditionBossXpWins(live,game,node.id,[{...enemy,boss:['midboss','boss'].includes(role),bounty:role==='bounty'}]);
   const replay=levelBasedEnemyXp(live,enemy,node.id,opts);
   assert.equal(replay,base*(role==='midboss'?.75:role==='boss'?.65:1),[node.rank,role,id].join('/'));
   seen.add(node.rank);
  }
 }
 assert.deepEqual([...seen].sort((a,b)=>a-b),Array.from({length:11},(_,i)=>i+2));
});

test('設定の欠損や重複版は黙って旧値を使わずエラー',()=>{
 assert.throws(()=>installWorldDifficulty({...data},null),/公開難易度設定/);
 const malformed=structuredClone(config);malformed.levelCurve.values[55]=1;
 assert.throws(()=>installWorldDifficulty({...data},malformed),/公開難易度設定/);
 for(const invalid of [undefined,[],[...config.collectionXpRates.slice(1)],config.collectionXpRates.map((rate,i)=>i===3?0:rate),config.collectionXpRates.map((rate,i)=>i===3?'1.27':rate)]){
  assert.throws(()=>installWorldDifficulty({...data},{...config,collectionXpRates:invalid}),/公開難易度設定/);
 }
 assert.throws(()=>installWorldDifficulty({...data},config),/公開難易度の配置版/);
});
