import {bossRushCommon,validateBossRushCoverage} from '../js/drop-refresh.js';
import {bossPlacementFor} from '../js/enemy-redesign-bosses.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {strongEnemyDesigns} from '../js/strong-enemy-expansion-data.js';
import {currentMonsterRole} from '../js/enemy-placement-role.js';
import {makeEnemy,createBattle,nextTurn} from '../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {worldDataForRun} from '../js/world-journey.js';
import {pinEnemyStatPreview} from '../js/encounter-stat-preview.js';
import {pinEnemyActionCounts} from '../js/enemy-action-order.js';
import {makeEncounter} from '../js/encounter.js';
import {redesignChoices} from '../js/enemy-actions-v2.js';
import {strongExpansionOptions,strongExpansionPrepared,strongExpansionPerformed,strongExpansionRoundStart,strongExpansionEndRound,strongExpansionDamageFactor,strongExpansionOnHit} from '../js/strong-enemy-expansion-combat.js';

const data=await loadPublicGameData();
const run={};pinEnemyStatPreview(data,run);pinEnemyActionCounts(data,run);
const live=worldDataForRun(data,run);
const step5=worldDataForRun(data,{...run,star13RouteBalanceRevision:undefined,enemyStatRevisions:{...run.enemyStatRevisions,1:7,8:2,10:2,12:2}});
const nodeFor=d=>data.worldRoutes.nodes.find(n=>n.id===d.site);
const build=d=>makeEnemy(live,d.id,{dungeonId:d.site});
const design=key=>strongEnemyDesigns.find(d=>d.key===key);
const noop=()=>{};
test('97種を全123地点に共有なしで配置し、ヴォルクは1地点のみ、固有素材は未割当',()=>{
  assert.equal(strongEnemyDesigns.length,97);
  const all=new Set();
  for(const node of data.worldRoutes.nodes){
    const ids=node.habitat.map(x=>x.id).filter(id=>currentMonsterRole(data,id)==='strong');
    assert.ok(ids.length,node.id);
    for(const id of ids){assert.ok(!all.has(id),id);all.add(id);}
  }
  assert.equal(all.size,127);
  assert.deepEqual(data.worldRoutes.nodes.filter(n=>n.habitat.some(x=>x.id==='map4_melt_volk')).map(n=>n.key),['32']);
  for(const d of strongEnemyDesigns){
    const m=data.monsters.get(d.id);
    assert.equal(m.role,'strong');assert.equal(m.isBoss,false);
    assert.ok(m.baseExp>0&&m.baseAp>0);
    assert.equal(data.monsterMaterialDrops.drops.has(d.id),false);
    assert.deepEqual(m.dungeons,[d.site]);
    const e=makeEnemy(step5,d.id,{dungeonId:d.site});
    for(const [key,value] of Object.entries(d.stats))assert.equal(e[key==='level'?'lv':key],value,d.id+' '+key);
    assert.equal(e.actionCount,d.actions);assert.equal(e.evasion,d.evade);
    assert.deepEqual(e.statusAffinity,d.statusAffinity);
  }
});
test('全247変更階で強敵の同時確率を維持し、STEP10の単独化を含め実際の抽選に到達できる',()=>{
  let floors=0;let added=0;
  for(const d of strongEnemyDesigns)for(const f of d.floors){
    floors++;added+=(f.addedPatterns??[]).length;
    const row=data.dungeonFloors.find(r=>r.dungeonId===d.site&&r.floor===f.floor);
    const {counts,patterns}=row.worldEncounter.formation;
    const total=Object.values(counts).reduce((a,b)=>a+b,0);
    let solo=0,mix=0;
    for(const [count,w] of Object.entries(counts)){
      const pp=patterns.filter(p=>p.count===+count);
      assert.ok(pp.length);
      const sum=pp.reduce((a,p)=>a+p.weight,0);
      for(const p of pp.filter(p=>p.enemies.includes(d.id))){
        const chance=w/total*p.weight/sum*100;
        if(p.count===1)solo+=chance;else mix+=chance;
        assert.equal(p.enemies.filter(id=>id===d.id).length,1);
        if(d.special)assert.equal(p.count,1);
      }
    }
    const soloOnly=['020','062'].some(key=>d.id.endsWith('_'+key));
    assert.ok(Math.abs(solo-f.soloPct-(soloOnly?f.mixPct:0))<.05,d.key+' solo');
    assert.ok(Math.abs(mix-(soloOnly?0:f.mixPct))<.05,d.key+' mix');
    // Feed deterministic count/pattern draws to the actual encounter API.
    const target=patterns.find(p=>p.enemies.includes(d.id));
    const entries=Object.entries(counts), idx=entries.findIndex(([k])=>+k===target.count);
    const peers=patterns.filter(p=>p.count===target.count), j=peers.indexOf(target);
    const draws=[(entries.slice(0,idx).reduce((n,[,w])=>n+w,0)+entries[idx][1]/2)/total,
      (peers.slice(0,j).reduce((n,p)=>n+p.weight,0)+target.weight/2)/peers.reduce((n,p)=>n+p.weight,0)];
    assert.ok(makeEncounter(live,d.site,f.floor,()=>draws.shift()??.5,{rowOverride:row}).some(e=>e.monsterId===d.id));
  }
  assert.equal(floors,247);assert.equal(added,431);
});
test('固定戦のみの2地点は前に通常分類の強敵1戦を挿入し、既存ボス2戦を保持',()=>{
  for(const key of ['50','119']){
    const d=design(key),node=nodeFor(d);
    const rows=data.dungeonFloors.filter(r=>r.dungeonId===d.site);
    assert.deepEqual(rows.map(r=>r.floor),[1,2,3]);
    assert.equal(node.battles,3);assert.equal(data.dungeons.get(d.site).floors,3);
    assert.ok(bossRushCommon(data,node));assert.doesNotThrow(()=>validateBossRushCoverage(data));
    assert.equal(rows[0].lastBattleIsBoss,false);
    assert.equal(makeEncounter(live,d.site,1,()=>.5)[0].monsterId,d.id);
    assert.ok(rows[1].worldFixedEncounter);assert.ok(rows[2].worldFixedEncounter);
    for(const row of rows.slice(1)){
      const enemies=makeEncounter(live,d.site,row.floor,()=>.5);
      const fresh=bossPlacementFor({dungeonId:d.site,floor:row.floor},enemies);
      assert.ok(fresh);
      assert.equal(bossPlacementFor({dungeonId:d.site,floor:row.floor-1},enemies),fresh);
    }
  }
});
function setup(key){
  const d=design(key),e=build(d);
  const b={round:1,enemies:[e],allies:[{statuses:{}},{statuses:{}}]};
  const game={party:[{hp:100},{hp:100}]};
  const options=()=>strongExpansionOptions(data,b,0,redesignChoices(data,game,b,0,[0,1],()=>100));
  return {e,b,options};
}
test('予告は行動枠を消費し、同巡には放たず、次巡に専用技を実行',()=>{
  const {e,b,options}=setup('01');
  const prep=options().find(o=>o.skill.kind==='strongPrepare').skill;
  strongExpansionPrepared(e,prep,1,noop);
  assert.ok(options().every(o=>o.skill.basic));
  b.round=2;
  const release=options()[0].skill;assert.equal(release.releaseOf,prep.id);
  strongExpansionPerformed(e,release,2,noop);assert.equal(e.strongExpansionState.pending,undefined);
});
test('固有予告はR2またはSTEP10でR1、雷で弱版、魔法反応型は斬撃で弱版',()=>{
  for(const key of ['27','87']){
    const {e,b,options}=setup(key);
    const round=key==='87'?1:2;
    if(round===2)assert.ok(options().every(o=>o.skill.basic));
    b.round=round;const prep=options()[0].skill;assert.equal(prep.kind,'strongPrepare');
    strongExpansionPrepared(e,prep,round,noop);strongExpansionOnHit(e,round,{elements:['thunder'],magic:false,damage:1},noop);
    b.round=round+1;assert.equal(options()[0].skill.name,design(key).special.weakSkill);
  }
  const {e,b,options}=setup('78');
  strongExpansionOnHit(e,1,{elements:['fire'],magic:true,damage:1},noop);
  strongExpansionOnHit(e,1,{elements:['slash'],magic:false,damage:1},noop);
  b.round=2;assert.equal(options()[0].skill.name,design('78').special.weakSkill);
});
test('形態変化と3種の加護は敵ごとの保存状態で動き、属性で攻略できる',()=>{
  const a=setup('79');strongExpansionRoundStart(a.b,noop);a.e.hp=Math.floor(a.e.maxHp/2);
  a.b.round=2;strongExpansionRoundStart(a.b,noop);assert.ok(a.e.strongWeak.includes('fire'));
  assert.ok(!a.e.weak.includes('blunt'));assert.equal(a.options()[0].skill.name,'開膜光');
  const f=setup('89');strongExpansionRoundStart(f.b,noop);assert.ok(f.e.strongWeak.includes('light'));f.b.round=2;strongExpansionRoundStart(f.b,noop);
  assert.ok(f.e.strongWeak.includes('thunder'));assert.equal(f.options()[0].skill.name,'遠界波');
  for(const key of ['104','106','109']){
    const {e,b}=setup(key),p=design(key).special,magic=p.damageMode==='magic';
    assert.equal(strongExpansionDamageFactor(e,magic,['none']),1-p.reduction);
    assert.equal(strongExpansionDamageFactor(e,magic,[p.counterElement]),1);
    strongExpansionOnHit(e,1,{elements:[p.counterElement],magic,damage:1},noop);
    assert.equal(strongExpansionDamageFactor(e,magic,['none']),1);
    const other=setup(key);other.b.round=2;strongExpansionEndRound(other.b,noop);
    assert.equal(strongExpansionDamageFactor(other.e,magic,['none']),1);
  }
});
test('全97種を実際に戦闘生成し、少なくとも初巡の行動キューを進められる',()=>{
  for(const d of strongEnemyDesigns){
    const g=createNewGame(live,defaultPartySpecs(live));const e=build(d);
    e.spd=99999;const b=createBattle(live,g,{enemies:[e],seed:12345});
    assert.doesNotThrow(()=>nextTurn(live,g,b),d.id);
  }
});

test('新規魔法基本技は沈黙時の単体物理代替を維持する',()=>{
  for(const d of strongEnemyDesigns.filter(d=>d.skills[0].magic)){
    const {e,b,options}=setup(d.key);e.statuses.silence={turns:1};
    const candidate=options().find(o=>o.skill.basic);
    assert.ok(candidate,d.id);assert.equal(candidate.skill.magic,false,d.id);
    assert.equal(candidate.skill.mp,0,d.id);assert.equal(candidate.skill.targets,1,d.id);
  }
});
test('通常敵支援は強敵・希少種を除外し、単独時に自己強化できる個体は自身を対象に選べる',()=>{
  const {e,b,options}=setup('107');b.round=2;
  const self=options().find(o=>o.skill.kind==='buff');
  assert.equal(self?.friend,0);
  const a=setup('38');a.b.round=2;
  const friend=makeEnemy(live,'map5_strong_041',{dungeonId:'map5_alloy_vault'});
  friend.hp=1;friend.types=['machine'];a.b.enemies.push(friend);
  assert.ok(!a.options().some(o=>o.skill.kind==='heal'));
});
