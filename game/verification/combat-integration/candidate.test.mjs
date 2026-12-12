import test from 'node:test';
import assert from 'node:assert/strict';
import {affinityShares,grouped,ability,componentDamage,incoming,heal,statusChance,actionGate,resourceBudget} from './candidate.mjs';
test('split 50/50 within side, merge duplicates, drop neutral, resolve each hand separately',()=>{
  assert.deepEqual(affinityShares({kind:'fixedWeapon',weapon:['slash','fire','fire'],skill:['fire']}),{slash:.25,fire:.75});
  assert.deepEqual(affinityShares({kind:'fixedWeapon',weapon:['none'],skill:['fire']}),{fire:1});
  assert.deepEqual(affinityShares({kind:'normal',weapon:['pierce']}),{pierce:1});
});
test('partial DEF/RES and pure neutral inherit damage kind',()=>{
  const target={def:200,res:50,affinity:{slash:1,thunder:2}};
  assert.equal(componentDamage({power:300,shares:{slash:.5,thunder:.5},target}).damage,250);
  assert.equal(componentDamage({power:300,shares:{none:1},target}).damage,100);
  assert.equal(componentDamage({power:300,kind:'magical',shares:{none:1},target}).damage,200);
});
test('negative fixed effect survives positive caps and repeated contribution is ignored',()=>{
  const rows=[{key:'generic',rate:1,source:'weapon:1'},{key:'generic',rate:1,source:'weapon:1'},
    {key:'normal',rate:1},{key:'generic',rate:-.3}];
  assert.equal(grouped('offensive',rows),1.7);
  assert.equal(grouped('offensive',[{key:'generic',rate:.2,source:'a'},{key:'generic',rate:.2,source:'a'}]),1.2);
  assert.deepEqual(ability({base:80,flat:20,permanent:2,buff:2,debuff:1,boss:true}),{permanent:200,battle:340});
});
test('opposed defense never makes landed direct damage below floor before barrier; immunity stays zero',()=>{
  assert.deepEqual(incoming({amount:1000,resistance:.95,genericCut:.9,guard:.5,barrier:100,floorBeforeGuard:false}),{beforeBarrier:80,hp:0,absorbed:80});
  assert.equal(incoming({amount:1000,resistance:.95,genericCut:.9,guard:.5,floorBeforeGuard:true}).hp,40);
  assert.equal(incoming({amount:1000,direct:false,barrier:500}).hp,1000);
  assert.equal(incoming({amount:1000,immune:true}).hp,0);
});
test('boss safeguards, bounded additive status and unique trigger keys',()=>{
  assert.equal(statusChance({id:'stun',equipment:[.2,.2],passive:[.3],boss:true,control:true,hits:2}),.028125);
  assert.equal(statusChance({id:'stun',equipment:[.2],boss:true,control:true,guarded:true}),0);
  assert.equal(statusChance({id:'doom',equipment:[1],passive:[1]}),0);
  const gate=actionGate();
  assert(gate({type:'counter',actor:1,round:1,depth:0}));
  assert(!gate({type:'evasionCounter',actor:1,round:1,depth:0}));
  assert(!gate({type:'follow',actor:1,rootAction:9,depth:1}));
  assert(gate({type:'follow',actor:1,rootAction:9,depth:0}));
  assert(!gate({type:'follow',actor:1,rootAction:9,depth:0}));
});
test('recovery budgets, overflow barrier room and no EX from ultimate',()=>{
  const pool=resourceBudget(600,.5);
  for(let i=0;i<100;i++)pool.generate(30,30);
  assert.equal(pool.remaining,0);assert.equal(pool.normal(100,100),10);
  assert.equal(pool.auto(100,100,100,{actor:1,action:18}),5);assert.equal(pool.auto(4,100,100,{actor:1,action:18}),0); assert.equal(pool.transfer(3,100),3);
  assert.equal(pool.ex(8,{source:1,root:1,fromUltimate:true}),0);
  assert.equal(pool.ex(8,{source:1,root:1}),8);
  assert.equal(pool.ex(8,{source:1,root:1}),0);
  assert.deepEqual(heal({mnd:100,spell:100,power:1,current:95,maxHP:100,barrier:42,overhealBarrier:17,overflow:1}),
    {H:135,healed:5,barrier:3});
});
