import test from 'node:test';
import assert from 'node:assert/strict';
import { jobSpecialties } from '../js/job-specialties.js';
const data = {
  weaponTypes:new Map(['sword','axe','bow','dagger','gun','staff'].map(id=>[id,{name:id}])),
  elements:new Map(['fire','ice','slash','none'].map(id=>[id,{name:id}])),
  skillRefresh:{jobs:new Map([['warrior',1]])},
};
const skill=(id,kind,effect,extra={})=>({id,job:'warrior',kind,effect,skillRefreshVersion:1,...extra});
test('刷新技能だけを数え、武器適性・汎用武器条件・他職技能・レベル違いを加算しない',()=>{
  const entries=[
    skill('general','attack',{base:'weapon',weapons:['sword','axe','bow','dagger','gun']}),
    skill('sword','attack',{base:'weapon',weapons:['sword'],levels:[{effect:{weapons:['axe']}}]}),
    skill('passive','passive',{rules:{condition_damage:[{weapons:['sword'],elements:['slash']}]}}),
    skill('legacy','attack',{weapons:['axe']},{skillRefreshVersion:0}),
    skill('other','attack',{weapons:['axe']},{job:'knight'}),
  ];
  const profile=jobSpecialties({...data,skills:new Map(entries.map(s=>[s.id,s]))},{id:'warrior',sWeapons:['staff']});
  assert.deepEqual(profile.weapons,['sword']);
  assert.deepEqual(profile.elements,['slash']);
  assert.equal(profile.weaponDependent,true);
});
test('属性選択は無属性の仮値を除き、実際の無属性攻撃は残す。回復属性は数えない',()=>{
  const entries=[
    skill('choose','attack',{base:'mag',element:'none',rules:{choose_element:['fire','ice']}}),
    skill('heal','heal',{element:'slash'}),
  ];
  const d={...data,skills:new Map(entries.map(s=>[s.id,s]))};
  assert.deepEqual(jobSpecialties(d,{id:'warrior'}).elements,['fire','ice']);
  d.skills.set('neutral',skill('neutral','attack',{base:'mag',element:'none'}));
  assert.deepEqual(jobSpecialties(d,{id:'warrior'}).elements,['fire','ice','none']);
  assert.deepEqual(jobSpecialties(d,{id:'warrior'}).weapons,[]);
});
