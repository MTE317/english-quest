import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,enemyActs} from './shield-skill-fixtures.js';
import {makeGear} from '../js/character.js';
import {describeEffect} from '../js/equipment-effects.js';
import {commonAffixV2Candidates,commonAffixV2Preview,affixV2Material,rollAffixV2} from '../js/affix-rulebook-v2.js';
import {rngFor} from '../../sim/balance.mjs';

const {data}=fixture();
const ids=[...data.monsterTypes.keys()].map(t=>'TYPE_RES:'+t);
const body=[...data.equipment.values()].find(d=>d.slot==='body'&&!d.unique&&!d.recipeId&&!d.fixedResistanceOnly);
test('全種族耐性は防具・盾・外套・装飾品の抽選に対応。固定耐性専用と武器は除外',()=>{
  assert.equal(ids.length,18);
  for(const id of ids){
    const {min,max,cap}=data.affixV2.registry.get(id);
    assert.deepEqual([min,max,cap],[5,10,20]);
  }
  for(const slot of ['weapon','body','head','arm','shield','cloak','accessory']){
    const pool=commonAffixV2Candidates(data,{slot}).filter(r=>r.family==='TYPE_RES');
    assert.deepEqual(pool.map(r=>r.id),slot==='weapon'?[]:ids);
  }
  assert(!commonAffixV2Candidates(data,{...body,fixedResistanceOnly:true}).some(r=>r.family==='TYPE_RES'));
  const rng=rngFor(803);
  const found=new Set();
  for(let i=0;i<2000&&found.size<ids.length;i++){
    const {affixes}=rollAffixV2(data,body,'rare',rng,{craftSlots:4});
    const matches=Object.keys(affixes).filter(id=>ids.includes(id));
    assert(matches.length<=1);
    for(const id of matches){
      const rule=data.affixV2.registry.get(id);
      assert(affixes[id]>=rule.min&&affixes[id]<=rule.max);
      found.add(id);
    }
  }
  assert.deepEqual(found,new Set(ids));
  assert.match(describeEffect(data,'TYPE_RES:dragon',10),/竜耐性 \+10%.*上限/);
});
test('対応する素材とエッセンスで該当種族の抽選確率が上がる',()=>{
  const preferences=Object.entries(data.affixV2.essencePreferences);
  for(const id of ids){
    const [essenceFamily]=preferences.find(([,keys])=>keys.includes(id));
    const material={kind:'essence',essenceFamily,essenceStage:4};
    const odds=m=>commonAffixV2Preview(data,body,m).find(r=>r.id===id).probability;
    assert(odds(material)>odds(null),id);
  }
  const mat=[...data.materials.values()].find(m=>m.kind==='boss'&&data.monsters.get(m.sourceMonster)?.types.length);
  for(const type of data.monsters.get(mat.sourceMonster).types)
    assert(affixV2Material(data,body,mat).preferred.includes('TYPE_RES:'+type));
});

function damage(magic,first={},second={},types=['dragon','beast']){
  const c=fixture(null,'warrior');
  c.enemy.types=types;
  for(const [slot,affixes] of [['body',first],['head',second]]){
    const def=[...c.data.equipment.values()].find(d=>d.slot===slot&&!d.unique&&!d.recipeId);
    c.m.equip[slot]=makeGear(c.game,def.id,{affixes,affixGeneration:2,effectSchema:2});
  }
  return enemyActs(c,{magic,power:1000})[0];
}
for(const magic of [true,false])test((magic?'魔法':'物理')+'の実被ダメージは種族別に合算・最大一致だけ採用・属性と乗算',()=>{
  const raw=damage(magic);
  assert(raw>100);
  const near=(actual,ratio)=>assert(Math.abs(actual-raw*ratio)<=1,JSON.stringify({raw,actual,ratio}));
  const attr=magic?'ELEM_RES:fire':'ELEM_RES:slash';
  near(damage(magic,{'TYPE_RES:bird':10}),1);
  near(damage(magic,{'TYPE_RES:beast':10},{'TYPE_RES:dragon':8}),.9);
  near(damage(magic,{'TYPE_RES:dragon':8},{'TYPE_RES:dragon':7}),.85);
  near(damage(magic,{'TYPE_RES:dragon':10,[attr]:30}),.9*.7);
  const cap=data.affixV2.registry.get('TYPE_RES:dragon').cap/100;
  near(damage(magic,{'TYPE_RES:dragon':10},{'TYPE_RES:dragon':10}),1-cap);
  near(damage(magic,{'TYPE_RES:dragon':60},{'TYPE_RES:dragon':60}),1-cap);
  near(damage(magic,{'TYPE_RES:dragon':60,[attr]:90}),Math.max(.08,(1-cap)*.2));
});
