import test from 'node:test';
import assert from 'node:assert/strict';
import {profiles,spec,fixture,formations,prepareBenchmarkEnemies,routeEliteAllowance,run} from '../verification/star-winrate/measure.mjs';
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
    if (p.stage === 0) {
      for (const {job, gear} of f.snapshot) {
        const ids = Object.fromEntries(Object.entries(gear).map(([slot, item]) => [slot, item.id]));
        assert.deepEqual(ids, live.startingEquipment.get(job));
        assert(Object.values(gear).every(g => g.star === 1 && g.rarity === 'common' && g.enh === 0));
      }
    }
  }
  const node=d.worldRoutes.nodes.find(n=>n.rank===1&&!n.pending&&d.dungeonFloors.some(r=>r.dungeonId===n.id&&r.worldEncounter?.formation));
  assert(node);
  assert(Object.values(formations(d,node,2)).some(a=>a.length>0));
});


test('公開遠征と同じ敵戦術・通常攻撃対象を検証用の敵に設定する',async()=>{
  const {activeWorldEnemyCombatRules}=await import('../js/dungeon.js');
  const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);
  const d=encounterStatsForRun(live,pin), rules=activeWorldEnemyCombatRules(d);
  let compared=0;
  for(const node of d.worldRoutes.nodes){
    const pools=formations(d,node,1);
    for(const {foes,floor} of [...pools.boss,...pools.midboss,...pools.bounty]){
      const original=structuredClone(foes);
      const out=prepareBenchmarkEnemies(foes,{...rules,dungeonId:node.id,floor});
      assert.deepEqual(foes,original);
      for(const [i,e] of out.entries()){
        assert.equal(e.lv,original[i].lv);
        assert.equal(e.hp,original[i].hp);
        assert.equal(e.monsterId,original[i].monsterId);
        if(JSON.stringify(e.skillProfile)!==JSON.stringify(original[i].skillProfile))compared++;
      }
    }
  }
  assert(compared>0,'published battle-specific actions must actually change the fixture');
});

test('★1 S0の補給感度は編成を固定し、初期資金から道具代を差し引く',async()=>{
  const live=await loadLiveData(), p=profiles.find(x=>x.star===1&&x.stage===0);
  const stock=fixture(live,p), fresh=fixture(live,p,{supplies:'starter'}), paid=fixture(live,p,{supplies:'starter-budget'});
  assert.deepEqual(fresh.snapshot,stock.snapshot);
  assert.deepEqual(paid.snapshot,stock.snapshot);
  assert.deepEqual(fresh.items,{return_feather:1});
  assert.equal(paid.items.return_feather,1);
  assert(paid.items.potion>0&&paid.items.ether>0&&paid.items.revive_salts>0);
  assert(paid.goldSpent>0&&paid.game.gold>=0);
  assert.equal(paid.game.gold+paid.goldSpent,fresh.game.gold);
});

test('踏破ベンチマークは遠征のエリート上限と中ボスの到達を別集計する',async()=>{
  assert.equal(routeEliteAllowance({monsterElites:{maxPerExpedition:1}},0),1);
  assert.equal(routeEliteAllowance({monsterElites:{maxPerExpedition:1}},1),0);
  assert.equal(routeEliteAllowance({balance:{dungeon:{elite_max_per_run:2}}},1),1);
  const result=await run({stars:[1],stages:[2],roles:[],n:1,routes:1,salt:2718,supplies:'starter-budget'});
  assert.equal(result.summary.length,0);
  assert(result.sites.length>0&&result.sites.every(row=>row.role==='route'&&row.maxElitesSeen<=1));
  const well=result.sites.find(row=>row.site==='map1_well');
  assert.equal(well.midbossReached,1);
  assert.equal(well.bossReached,0);
});
