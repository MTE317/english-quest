import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {changeJobAndRecommend,jobChangeFee} from '../js/growth.js';
import {jobMaterials} from '../js/job-materials.js';
import {grantArenaJobs,JOB_ARENA_TIERS} from '../js/arena-jobs.js';
import {materialCleanupActive,currentMaterialId} from '../js/material-cleanup.js';
import {quoteAdventureEffectsV4,adventureContextV4,payAdventureEffectsV4} from '../js/adventure-effects-v4.js';
import {studyMaterialKinds,drawStudyReward,studyGradeWeights,recordStudy} from '../js/study-journal.js';
import {STONE_V3,stoneEquipmentKind} from '../js/adventure-stones-v3.js';
import {dropRefreshNamed,dropRefreshPool} from '../js/drop-refresh.js';
import {affixV4Candidates} from '../js/affix-design-v4.js';
import {craftAccess} from '../js/craft-access.js';
import {exchangeMixedEssences,exchangeEssences} from '../verification/legacy-town/essence-exchange.js';
const d=await loadLiveData({materialCleanup:true,materialEconomyA:false}),nodes=d.worldRoutes.nodes, fresh=()=>createNewGame(d,defaultPartySpecs(d));
const config=JSON.parse(readFileSync(new URL('../../data/study_rewards.json',import.meta.url)));
test('公開素材156種のみ、未知旧在庫・旧セーブ・廃止済み交換・製作を拒否',()=>{
 assert(materialCleanupActive(d));assert.equal(d.materials.size,156);assert.equal(d.essenceDefs.size,0);assert(!d.essences);
 assert([...d.materials.keys()].every(id=>currentMaterialId(id,1)));
 const g=fresh();normalizeGame(d,g);
 const old=structuredClone(g);delete old.materialCleanupVersion;assert.throws(()=>normalizeGame(d,old),/初期化/);
 const polluted=structuredClone(g);polluted.storage.materials.essence_v2_fire_1=1;assert.throws(()=>normalizeGame(d,polluted),/初期化/);
 assert.throws(()=>exchangeMixedEssences(d,g,{sources:[],targetId:'essence_v2_fire_1'}));
 assert.throws(()=>exchangeEssences(d,g,{sourceId:'essence_v2_fire_1',targetId:'essence_v2_fire_2',count:1}));
 assert([...d.equipment.values()].every(x=>!craftAccess(d,x)));
});
test('未解放職を維持し全6人・全50職の初回と再転職で素材・G消費ゼロ',()=>{
 const g=fresh();g.gold=0;g.storage.materials={};assert.throws(()=>changeJobAndRecommend(d,g,0,JOB_ARENA_TIERS[0].jobs[0]));
 for(const t of JOB_ARENA_TIERS){g.cleared[t.gateSiteId]=1;grantArenaJobs(d,g,t.id);}
 for(let i=0;i<6;i++)for(const j of d.jobs){
  if(g.party[i].job===j.id)continue;
  assert.equal(jobChangeFee(d,g.party[i],j.id),0);
  assert.equal(jobMaterials(d,g,g.party[i],j.id),null);
  assert.equal(changeJobAndRecommend(d,g,i,j.id),0);
 }
 assert.equal(g.gold,0);assert.deepEqual(g.storage.materials,{});normalizeGame(d,g);
});
test('全123地点の支援5種は魔素1個とGのみ、廃止効果・素材は決済できない',()=>{
 for(const n of nodes){
  const g=fresh();g.gold=1e9;g.storage.materials={['mana_star_'+n.rank]:9};
  const ctx=adventureContextV4(d,g,n.id),support=[{key:'offense',target:'physical'},{key:'element_guard',target:'fire'},{key:'status_guard',target:'dot'},{key:'monster'},...(ctx.hasBounty?[{key:'bounty'}]:[])];
  for(const s of support){const q=quoteAdventureEffectsV4(g,ctx,[s]);assert(q.gold>0);assert.deepEqual(q.materials,{['mana_star_'+n.rank]:1});assert(!q.slots[0].essenceId);}
  const triple=support.slice(0,3),q=quoteAdventureEffectsV4(g,ctx,triple),p=payAdventureEffectsV4(g,ctx,triple,q);
  assert.equal(p.game.storage.materials['mana_star_'+n.rank],6);assert.equal(g.storage.materials['mana_star_'+n.rank],9);assert.equal(p.game.gold,g.gold-q.gold);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key:'essence_gain'}]),/廃止/);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{...support[0],essence:'fire'}]),/廃止/);
 }
});
test('学習ガチャ4種類、全12★・等級と個数上限・旧素材のチケット消費なし',()=>{
 assert.deepEqual(studyMaterialKinds(d).map(([k])=>k),['stone','equipment','imprint','luck']);
 for(let star=1;star<=12;star++)for(const kind of ['stone','equipment','imprint','luck'])for(const r of [0,.5,.99999]){
  const g=fresh();g.cleared[nodes.find(n=>n.rank===star).id]=1;
  recordStudy(g,config,{date:'2026-12-28',minutes:60,category:config.categories[0]},'2026-12-28',d);
  assert.throws(()=>drawStudyReward(g,d,config,'essence',()=>r));assert.throws(()=>drawStudyReward(g,d,config,'powder',()=>r));assert.equal(g.studyJournal.draws.length,0);
  const out=drawStudyReward(g,d,config,kind,()=>r);assert(d.materials.has(out.id));assert(out.count>=1);assert.equal(g.storage.materials[out.id],out.count);
  if(kind==='equipment'){assert(STONE_V3.kindsByStar[star].includes(out.id.replace('equipment_stone_','')));assert(out.count<=3);}
  if(kind==='imprint'||kind==='luck'){assert.equal(studyGradeWeights('star'+star,kind).reduce((a,b)=>a+b,0),100);assert(out.count<=(kind==='luck'?1:3));assert.match(out.id,r===0?/_low$/:r>.99?/_high$/:/_(low|mid|high)$/);}
 }
});
test('実際の公開共通・指名装備には旧DROP固定効果がない',()=>{
 const seen=new Map();
 for(const n of nodes){
  for(const row of dropRefreshPool(d,n.rank))for(const def of row.defs)seen.set(def.id,def);
  for(const h of n.habitat)for(const {def} of dropRefreshNamed(d,h.id,n.rank))seen.set(def.id,def);
 }
 for(const def of seen.values()){
  assert(!affixV4Candidates(def).some(x=>x.id==='DROP'),def.id);
  assert(!JSON.stringify([def.fixedEffects,def.uniquePool]).includes('"DROP"'),def.id);
 }
});
