import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {pinEnemyStatPreview,encounterStatsForRun,levelBand} from '../js/encounter-stat-preview.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeEnemy,expeditionBattleAp} from '../js/battle.js';
import {activeWorldEnemyCombatRules} from '../js/dungeon.js';
import {applyEnemyTacticsForRun} from '../js/enemy-tactics-rollout.js';
import {reassessEnemyProfile} from '../js/status-balance.js';
import {makeEncounter,planWorldBounty,makeWorldBountyOffer,planBounty} from '../js/encounter.js';
import {currentMonsterRole} from '../js/enemy-placement-role.js';
import {dropRefreshRole,validateBossRushCoverage} from '../js/drop-refresh.js';
import {dropRefreshSiteInfo} from '../js/ui/drop-refresh-catalog.js';
import {habitatRewardState} from '../js/guild-habitat-rewards.js';
import {rollBattleLoot} from '../js/loot.js';
import {levelBasedEnemyXp} from '../js/expedition-experience.js';
import {seededRng} from './helpers.js';

const base=await loadLiveData({legacyStrongEnemyFixtures:true}),pin={};pinEnemyStatPreview(base,pin);
const data=encounterStatsForRun(base,pin),rules=activeWorldEnemyCombatRules(data);
const nodes=data.worldRoutes.nodes;
const game=()=>createNewGame(data,defaultPartySpecs(data));
function canonical(v){
  if(Array.isArray(v))return v.map(canonical);
  if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).filter(([k])=>!['status','statusRate'].includes(k)).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)]));
  return v;
}
test('全123地点の現行配置Lv・役割と、MAP1〜5から再登場する26種の基本技設定が整合する',()=>{
  const all=new Map();
  let count=0;
  for(const n of nodes)for(const {id} of n.habitat){
    count++;
    const m=data.monsters.get(id),e=makeEnemy(data,id,{dungeonId:n.id});
    const role=currentMonsterRole(data,id);
    assert.equal(dropRefreshRole(data,e),role,n.id+' '+id);
    const [min,max]=levelBand(n.rank,role);
    assert(e.lv>=min&&e.lv<=max,n.id+' '+id+' '+e.lv);
    const floor=data.dungeonFloors.find(row=>row.dungeonId===n.id&&row.worldEncounter?.pool.includes(id))?.floor??1;
    applyEnemyTacticsForRun({...rules,dungeonId:n.id,floor},[e]);reassessEnemyProfile(e,m.rank);
    const list=all.get(id)??[];
    list.push({region:n.region??1,skills:canonical(e.skillProfile.skills)});all.set(id,list);
  }
  assert.equal(nodes.length,123);assert.equal(count,864);
  const shared=[...all].filter(([,v])=>v.some(x=>x.region<=5)&&v.some(x=>x.region>=6));
  assert.equal(shared.length,26);
  for(const [id,v] of shared)for(const row of v.filter(x=>x.region>=6)){
    assert(v.some(x=>x.region<=5&&JSON.stringify(x.skills)===JSON.stringify(row.skills)),id);
  }
  const volk=makeEnemy(data,'map4_melt_volk',{dungeonId:'map12_wind_gate'});
  assert.equal(volk.lv,58);assert.equal(expeditionBattleAp(data,[volk]),18);
  assert(levelBasedEnemyXp(data,volk,'map12_wind_gate')>levelBasedEnemyXp(data,{...volk,lv:55},'map12_wind_gate'));
});

test('MAP6とMAP19の固定連戦は中ボス+3、ボス+5の共通装備、既存報酬は不変',()=>{
  for(const n of nodes.filter(n=>!n.sections.length)){
    const rule=data.balance.loot_refresh.bossRushCommon[n.key];
    assert.deepEqual(dropRefreshSiteInfo(data,n.id).rush,rule);
    assert.equal(dropRefreshSiteInfo(data,n.id).ordinaryRange,undefined);
    const without={...data,balance:structuredClone(data.balance)};
    delete without.balance.loot_refresh.bossRushCommon[n.key];
    assert.throws(()=>validateBossRushCoverage(without),/連戦の共通装備設定/);
    assert.equal(dropRefreshSiteInfo(without,n.id).ordinaryRange,undefined);
    for(const floor of [1,2])for(let seed=1;seed<=8;seed++){
      const foes=makeEncounter(data,n.id,floor,()=>0);foes.forEach(e=>e.hp=0);
      const old=rollBattleLoot(without,game(),n.id,floor,foes,seededRng(seed));
      const now=rollBattleLoot(data,game(),n.id,floor,foes,seededRng(seed));
      const count=floor===1?3:5;
      assert.equal(now.gear.length,old.gear.length+count);
      assert.equal(now.gold,old.gold);assert.deepEqual(now.materials,old.materials);
      assert.deepEqual(now.gear.slice(0,-count),old.gear);
      for(const item of now.gear.slice(-count)){
        const def=data.equipment.get(item.id);
        assert(!def.unique);assert.equal(def.star,n.rank);
      }
    }
  }
  assert.equal(nodes.filter(n=>!n.sections.length).length,2);
});

test('中ボスのみの2地点はギルドの最終ボス報酬の対象外',()=>{
  const g=game();g.worldJourney.seen=nodes.map(n=>n.key);g.habitatPurchases=nodes.map(n=>n.id);
  g.cleared=Object.fromEntries(nodes.map(n=>[n.id,1]));
  const state=habitatRewardState(data,g);
  for(const id of ['map1_well','map5_sealed_corridor']){
    const rows=state.sites.get(id);
    assert(rows.some(r=>r.key.endsWith(':observe')));
    assert(rows.some(r=>r.key.endsWith(':complete')));
    assert(!rows.some(r=>r.key.endsWith(':boss')));
  }
});

test('現行602戦闘枠は旧季節やCSVを参照せず固定・通常の配置だけを使用する',()=>{
  let count=0,patterns=0,escorts=0;
  for(const row of data.dungeonFloors.filter(r=>nodes.some(n=>n.id===r.dungeonId))){
    count++;
    const foes=makeEncounter(data,row.dungeonId,row.floor,seededRng(71),{season:'winter'});
    const summer=makeEncounter(data,row.dungeonId,row.floor,seededRng(71),{season:'summer'});
    assert.deepEqual(foes,summer);
    assert(foes.length>0);
    if(row.worldFixedEncounter)assert.deepEqual(foes.map(e=>e.monsterId),row.worldFixedEncounter.enemies);
    else {
      const f=row.worldEncounter.formation;
      const counts=Object.entries(f.counts),total=counts.reduce((a,[,w])=>a+w,0);
      let c=0;
      for(const [size,w] of counts){
        const first=(c+w/2)/total;c+=w;
        const ps=f.patterns.filter(p=>p.count===+size&&p.weight>0),sum=ps.reduce((a,p)=>a+p.weight,0);
        let q=0;
        for(const p of ps){
          const draws=[first,(q+p.weight/2)/sum];q+=p.weight;
          const actual=makeEncounter(data,row.dungeonId,row.floor,()=>draws.shift()??0);
          assert.equal(actual[0].formationId,p.id);
          assert.deepEqual(actual.map(e=>e.monsterId),p.enemies);
          patterns++;
        }
      }
    }
  }
  assert.equal(count,602);assert.equal(patterns,4687);
  for(const n of nodes)for(const b of n.bounties)for(const floor of b.floors){
    const row=data.dungeonFloors.find(r=>r.dungeonId===n.id&&r.floor===floor);
    const counts=Object.entries(b.escortCounts),total=counts.reduce((a,[,w])=>a+w,0);
    let c=0;
    for(const [size,w] of counts){
      const first=(c+w/2)/total;c+=w;
      const ps=data.worldEnemyRedesign.bountyEscorts[[n.key,b.id,floor,'all',size].join('|')];
      const sum=ps.reduce((a,[,w])=>a+w,0);let q=0;
      for(const [ids,weight] of ps){
        const draws=[first,(q+weight/2)/sum];q+=weight;
        const offer=makeWorldBountyOffer(data,n.id,row,b,'winter',()=>draws.shift()??0);
        assert.deepEqual(offer.escortMonsterIds,ids);
        assert.deepEqual(offer.enemies.map(e=>e.monsterId),[b.id,...ids]);
        escorts++;
      }
    }
  }
  assert.equal(escorts,990);
  const row=data.dungeonFloors.find(r=>r.worldEncounter?.formation);
  assert.throws(()=>makeEncounter(data,row.dungeonId,row.floor,()=>0,{rowOverride:{...row,worldEncounter:null}}),/現行の戦闘編成/);
  const node=nodes.find(n=>n.bounties.length);
  assert.throws(()=>planBounty(data,game(),node.id,()=>0),/ワールド地点/);
  assert.throws(()=>planWorldBounty(data,game(),{...node,bounties:undefined},()=>0),/配置が不正/);
  const option=node.bounties[0],r=data.dungeonFloors.find(x=>x.dungeonId===node.id&&x.floor===option.floors[0]);
  assert.throws(()=>makeWorldBountyOffer({...data,worldEnemyRedesign:{...data.worldEnemyRedesign,bountyEscorts:{}}},node.id,r,option,'summer',()=>0),/御供編成/);
});
