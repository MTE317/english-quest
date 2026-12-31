import test from 'node:test';
import assert from 'node:assert/strict';
import { learnMonsterAction } from '../js/monster-knowledge.js';
import { battleEnemyDetail } from '../js/ui/battle-enemy-detail.js';

const monster={id:'bug'};
const data={monsters:new Map([['bug',monster]]),elements:new Map([
  ['slash',{name:'斬撃'}],['pierce',{name:'刺突'}],['fire',{name:'炎'}],['wind',{name:'風'}],['none',{name:'無'}]
])};
const enemy={monsterId:'bug',weak:['slash'],strongWeak:['fire'],resist:['pierce'],immune:[],
  attackElement:'slash',skillProfile:{skills:[
    {name:'小角突き',basic:true,kind:'attack',element:'pierce'},
    {name:'風の刃',kind:'attack',element:'wind'},
    {name:'かばう',kind:'cover'}
  ]}};
const detail=(count,affinities={},subject=enemy)=>battleEnemyDetail(data,{catalog:{defeats:{bug:count},affinities:{bug:affinities}}},subject);

test('初遭遇・1体・2体・4体の開示境界は図鑑と同じ',()=>{
  const zero=detail(0);
  assert.equal(zero.hp,false);assert.equal(zero.mp,false);assert.equal(zero.types,false);assert.equal(zero.role,false);
  assert.deepEqual(zero.actions,[]);assert.ok(Object.values(zero.groups).every(g=>!g.length));
  const one=detail(1);
  assert.equal(one.hp,true);assert.equal(one.types,true);assert.equal(one.role,true);assert.equal(one.mp,false);
  assert.deepEqual(one.actions,[]);
  assert.equal(one.allAffinities,false);
  const two=detail(2);
  assert.equal(two.allAffinities,true);assert.equal(two.mp,false);
  assert.deepEqual(two.actions,[]);
  assert.deepEqual(two.groups.strongWeak,['炎']);
  assert.deepEqual(two.groups.weak,['斬撃']);assert.deepEqual(two.groups.resist,['刺突']);
  assert.deepEqual(two.groups.normal,['風']); // 無属性には相性がない
  assert.equal(detail(3).mp,false);assert.equal(detail(4).mp,true);
});
test('戦闘で判明した属性と調査HPは先行表示するが技は先行開示しない',()=>{
  const found=detail(0,{elements:['pierce'],hp:true,scanned:true});
  assert.equal(found.hp,true);assert.equal(found.role,false);
  assert.deepEqual(found.groups.resist,['刺突']);assert.deepEqual(found.groups.weak,['斬撃']);
  assert.deepEqual(found.groups.strongWeak,['炎']);assert.deepEqual(found.groups.normal,[]);
  assert.deepEqual(found.actions,[]);
  assert.equal(detail(0,{industryElements:true}).allAffinities,true);
  assert.deepEqual(detail(0,{industryElements:true}).actions,[]);
});
test('観測した技だけが討伐0体でも見える。複合属性・無属性・補助技に対応',()=>{
  const game={catalog:{monsters:['bug'],defeats:{bug:0}}};
  const read=()=>battleEnemyDetail(data,game,enemy).actions.map(a=>[a.name,a.attribute]);
  learnMonsterAction(game,enemy,enemy.skillProfile.skills[0]);
  assert.deepEqual(read(),[['小角突き','刺突']]);
  learnMonsterAction(game,enemy,enemy.skillProfile.skills[0]);
  learnMonsterAction(game,enemy,{name:'複合',kind:'attack',element:['fire','wind']});
  learnMonsterAction(game,enemy,{name:'無',kind:'attack',element:null});
  learnMonsterAction(game,enemy,enemy.skillProfile.skills[2]);
  assert.deepEqual(read(),[['小角突き','刺突'],['複合','炎・風'],['無','無属性'],['かばう','—']]);
});
test('無効と大弱点を区別し、調査済みの異常か3体討伐時だけ状態異常を開示する',()=>{
  const fixture={...data,balance:{battle_formulas:{boss_status_immune:['petrify']}},
    statusEffects:new Map([['sleep',{name:'睡眠'}],['poison',{name:'毒'}],['petrify',{name:'石化'}]])};
  const target={...enemy,boss:true,immune:['wind'],statusAffinity:{sleep:'★',poison:'△',petrify:'◎'}};
  const read=(count,discovery={})=>battleEnemyDetail(fixture,{catalog:{defeats:{bug:count},affinities:{bug:discovery}}},target);
  const found=read(0,{elements:['wind','fire']});
  assert.deepEqual(found.groups,{strongWeak:['炎'],weak:[],resist:[],immune:['風'],normal:[]});
  assert.equal(read(2).statuses,false);
  assert.ok(Object.values(read(2).statusGroups).every(names=>!names.length));
  const scanned=read(0,{statuses:true});
  assert.equal(scanned.allAffinities,false);
  assert.equal(scanned.statuses,true);
  assert.deepEqual(scanned.statusGroups,{strongWeak:['睡眠'],weak:[],resist:['毒'],immune:['石化'],normal:[]});
  assert.deepEqual(read(3).statusGroups,scanned.statusGroups);
  assert.equal(read(3).thresholds.statuses,3);
});
