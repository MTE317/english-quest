import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ENEMY_SKILL_HIT_POINTS, fixedEnemySkillHitPoints, enemySkillHitBonus, enemyAttackMissRates, enemyHitPointsLabel} from '../js/enemy-skill-accuracy.js';
import {enemyAccuracy, typicalEvasion} from '../js/enemy-accuracy-v6.js';
import {learnMonsterAction, observedMonsterActions} from '../js/monster-knowledge.js';
import {ordinaryEnemyDesign} from '../js/enemy-ordinary-v2-data.js';
import {bossPlacements, individualPlacements} from '../js/enemy-redesign-boss-data.js';

const actor = (id, extra={}) => ({monsterId:id,...extra});
const attack = (name, extra={}) => ({name,kind:'attack',magic:false,targets:1,...extra});
const approx = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-10,`${actual} != ${expected}`);

test('B案は承認済み35技だけ、対応する物理非通常技が各現行マスターに存在する',()=>{
  const approved = Object.entries(ENEMY_SKILL_HIT_POINTS);
  assert.equal(approved.length,35);
  const counts = {};
  for(const [,points] of approved) counts[points]=(counts[points]??0)+1;
  assert.deepEqual(counts,{'5':3,'10':18,'20':1,'-5':7,'-10':6});
  const data = name => JSON.parse(readFileSync(new URL('../../data/'+name,import.meta.url),'utf8'));
  const base = {...data('world_enemy_redesign.json').enemies};
  for(let i=6;i<=20;i++) Object.assign(base,data('world_map'+i+'.json').enemies);
  const early=data('world_star1_encounters.json');
  for(const e of [early.oldRoad.boss,...Object.values(early.strongEncounters).map(v=>v.enemy)]) base[e.id]=e;
  for(const [key,points] of approved){
    const [id,name]=key.split('|');
    const ordinary=ordinaryEnemyDesign[id];
    const skills=ordinary ? ordinary.skills : [
      ...(base[id]?.actions??[]).map((s,i)=>({...s,basic:i===0})),
      ...Object.values(bossPlacements).flatMap(p=>p.restore?.[id]??[]),
      ...Object.entries(individualPlacements).flatMap(([k,v])=>k.startsWith(id+'@')?v.restore??[]:[]),
    ];
    const found=skills.filter(s=>s.name===name&&!s.basic&&['attack','charge'].includes(s.kind)&&!s.magic&&s.type==='physical');
    assert.ok(found.length,key);
    for(const skill of found) assert.equal(fixedEnemySkillHitPoints(actor(id),skill),points,key);
  }
  assert.equal(fixedEnemySkillHitPoints(actor('map5_auto_trixel'),attack('自律精密射撃')),20);
  assert.equal(fixedEnemySkillHitPoints(actor('goblin'),attack('力まかせの一撃')),-10);
  assert.equal(fixedEnemySkillHitPoints(actor('map15_rivet'),attack('釘の乱射')),-5);
  assert.equal(fixedEnemySkillHitPoints(actor('map4_bounty_obsidurn'),attack('黒晶の重撃')),-5);
  assert.equal(fixedEnemySkillHitPoints(actor('unrelated'),attack('黒晶の重撃')),0);
});

test('通常攻撃・魔法・同名の別個体・派生体は補正を継承しない。旧敵固有補正は無視する',()=>{
  const e=actor('goblin',{physicalHit:.50});
  const skill=attack('力まかせの一撃');
  approx(enemySkillHitBonus(e,skill),-.10);
  assert.equal(enemySkillHitBonus(e,{...skill,basic:true}),0);
  assert.equal(enemySkillHitBonus(e,{...skill,magic:true}),0);
  assert.equal(enemySkillHitBonus(e,skill,true),0);
  assert.equal(enemySkillHitBonus(e,{...skill,kind:'buff'}),0);
  assert.equal(enemySkillHitBonus(actor('unrelated'),skill),0);
  assert.equal(enemySkillHitBonus(actor('goblin',{redesignDerived:true}),skill),0);
  assert.equal(enemySkillHitBonus(e,undefined),0);
  assert.equal(enemySkillHitBonus(e,attack('通常攻撃',{basic:true})),0);
});

test('ゼンラクの条件付き+10ptは従来どおり、固定補正との二重加算なし',()=>{
  const enemy=actor('map5_null_zenrak',{physicalHit:.03});
  const skill=attack('異光の穿孔');
  assert.equal(fixedEnemySkillHitPoints(enemy,skill),0);
  assert.equal(enemySkillHitBonus(enemy,skill),0);
  approx(enemySkillHitBonus(enemy,{...skill,physicalHitBonus:.10}),.10);
});

test('命中補正は既存回避上限を守り、固有の空振りと回避を分ける',()=>{
  const check=(eva,bonus,total,miss)=>{
    const rates=enemyAttackMissRates(eva,bonus,.60);
    approx(rates.total,total);approx(rates.miss,miss);
  };
  check(.10,.20,0,0);
  check(.10,.05,.05,0);
  check(.10,0,.10,0);
  check(.10,-.10,.20,.10);
  check(0,-.10,.10,.10);
  check(.75,.12,.48,0);
  check(.60,-.05,.60,.05);
});

test('773配置の回避用マスターは回避率のみ。草原特例と平均計算を保持する',()=>{
  assert.deepEqual(enemyAccuracy('wisp_dragonfly',2,'map2_sluice_ruins'),{evasion:.04});
  assert.deepEqual(enemyAccuracy('map1_bounty_oberon',1,'map1_grassland'),{evasion:0});
  assert.deepEqual(enemyAccuracy('map1_bounty_oberon',1,null),{evasion:.03});
  assert.deepEqual(enemyAccuracy('unknown',1,null),{evasion:0});
  assert.ok(typicalEvasion(1)>0 && typicalEvasion(12)>0);
});

test('図鑑は観測後に固定補正を表示し、旧観測・条件付き技も重複せず、通常技は補正表示なし',()=>{
  const g={catalog:{}},e=actor('goblin'),skill=attack('力まかせの一撃');
  assert.deepEqual(observedMonsterActions(g,e),[]);
  learnMonsterAction(g,e,skill);
  assert.equal(observedMonsterActions(g,e)[0].accuracyPoints,-10);
  assert.equal(g.catalog.observedActions.goblin[0].accuracyPoints,undefined);
  learnMonsterAction(g,e,skill);
  assert.equal(observedMonsterActions(g,e).length,1);
  learnMonsterAction(g,e,attack('通常攻撃',{basic:true}));
  assert.equal(observedMonsterActions(g,e)[1].accuracyPoints,undefined);
  const z=actor('map5_null_zenrak'),pierce=attack('異光の穿孔');
  learnMonsterAction(g,z,pierce);
  assert.equal(observedMonsterActions(g,z)[0].observedConditionalHitPoints,undefined);
  learnMonsterAction(g,z,{...pierce,physicalHitBonus:.10});
  learnMonsterAction(g,z,pierce);
  assert.equal(observedMonsterActions(g,z).length,1);
  assert.equal(observedMonsterActions(g,z)[0].observedConditionalHitPoints,10);
  assert.equal(enemyHitPointsLabel(-10),'−10pt');
  assert.equal(enemyHitPointsLabel(20),'＋20pt');
  assert.equal(enemyHitPointsLabel(0),'');
});
