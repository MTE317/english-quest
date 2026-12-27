import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {pinEnemyStatPreview,encounterStatsForRun,levelBand} from '../js/encounter-stat-preview.js';
import {makeRare,addRareEncounter,rareSpecies,RARE_RATE} from '../js/rare-species.js';
import {rareRewards} from '../js/rare-rewards.js';
import {currentMonsterRole} from '../js/enemy-placement-role.js';
import {dropRefreshRole} from '../js/drop-refresh.js';
import {makeEncounter} from '../js/encounter.js';
import {expeditionBattleAp} from '../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {rollBattleLoot} from '../js/loot.js';
import {seededRng} from './helpers.js';
const plan=JSON.parse(readFileSync(new URL('../verification/step4-world-consistency/expansion-plan.json',import.meta.url),'utf8'));
const calibration=JSON.parse(readFileSync(new URL('../verification/step4-expansion/calibration.json',import.meta.url),'utf8'));
const raw=await loadLiveData(),pin={};pinEnemyStatPreview(raw,pin);
const data=encounterStatsForRun(raw,pin),nodes=data.worldRoutes.nodes;
const rowsFor=id=>data.dungeonFloors.filter(r=>r.dungeonId===id);
test('追加34地点の希少種・★別報酬・専用HPは承認済みデータと実戦調整記録に一致する',()=>{
  assert.equal(plan.rare.length,34);
  assert.equal(RARE_RATE,.08);
  assert.equal(nodes.filter(n=>makeRare(n.id)).length,56);
  const counts={ap:0,equipment:0,crystal:0};
  for(const t of plan.rare){
    const node=nodes.find(n=>n.id===t.site),e=makeRare(t.site),c=calibration.candidates.find(x=>x.site===t.site);
    assert.equal(e.monsterId,t.species);assert.equal(node.rank,t.star);assert.equal(e.star,t.star);
    assert.equal(e.rare.reward,t.reward);assert.equal(e.maxHp,c.finalHp);
    for(const key of ['lv','str','mag','def','res','spd'])assert.equal(e[key],t.stats[key]);
    assert.equal(e.actionCount,1);assert.equal(e.mp,25);assert(rareRewards(e.star).ap>0);
    counts[e.rare.reward]++;
    const es=rowsFor(t.site).filter(r=>r.worldEncounter?.formation);
    assert(es.length>=3);
    assert(es.some(r=>r.worldEncounter.formation.patterns.some(p=>p.enemies.every(id=>currentMonsterRole(data,id)==='normal'))));
    assert(rareSpecies.find(x=>x.id===t.species).dungeons.includes(t.site));
    for(const role of ['strong','midboss','boss','bounty']){
      const foes=[{monsterId:'x'}];addRareEncounter({rareVersion:1,dungeonId:t.site},foes,()=>role,()=>assert.fail());
      assert.equal(foes.length,1);
    }
  }
  assert.deepEqual(counts,{ap:11,equipment:10,crystal:13});
  for(const star of [11,12])assert.equal(new Set(plan.rare.filter(x=>x.star===star).map(x=>x.reward)).size,3);
  for(const node of nodes.filter(n=>!n.sections.length))assert.equal(makeRare(node.id),null);
});
test('強敵12種は各地域の専用編成に1体のみ、抽選重み・Lv・戦闘報酬を共通規則で扱う',()=>{
  assert.equal(plan.strong.length,12);
  assert.equal(new Set(plan.strong.map(t=>t.region)).size,12);
  for(const t of plan.strong){
    const node=nodes.find(n=>n.id===t.site),rows=rowsFor(t.site).filter(r=>r.worldEncounter?.formation);
    assert.equal(currentMonsterRole(data,t.source),'strong');
    assert.equal(nodes.filter(n=>n.habitat.some(h=>h.id===t.source)).length,1);
    assert(!makeRare(t.site));
    let chance=0;
    for(const row of rows){
      const f=row.worldEncounter.formation,matching=f.patterns.filter(p=>p.enemies.includes(t.source));
      assert.equal(f.strong.includes(t.source),matching.length>0);
      assert(matching.every(p=>p.enemies.filter(id=>currentMonsterRole(data,id)==='strong').length===1));
      chance+=matching.reduce((a,p)=>a+p.weight/100,0);
    }
    assert(Math.abs(chance/rows.length-t.expectedStrongRatePerOrdinaryFight)<.001,t.site);
    const row=rows.find(r=>r.worldEncounter.formation.strong.includes(t.source)),rng=seededRng(193);
    let foes;
    for(let n=0;n<200;n++){foes=makeEncounter(data,t.site,row.floor,rng,{rowOverride:row});if(foes.some(e=>e.monsterId===t.source))break;}
    const e=foes.find(e=>e.monsterId===t.source);
    assert(e,t.source);assert.equal(dropRefreshRole(data,e),'strong');assert.equal(e.lv,levelBand(t.star,'strong')[1]-2);
    assert.equal(e.actionCount,t.actionCount);
    assert.equal(expeditionBattleAp(data,foes),18);
    foes.forEach(x=>x.hp=0);
    const g=createNewGame(data,defaultPartySpecs(data)),loot=rollBattleLoot(data,g,node.id,row.floor,foes,()=>.5);
    assert.equal(loot.materials.find(x=>x.id==='enchant_powder'),undefined);
  }
});
