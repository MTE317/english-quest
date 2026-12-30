import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { createBattle,makeEnemy,nextTurn,setPending,resolvePending,expandedChoices,actionOptions } from '../js/battle.js';
import { effectiveSkill,skillMaxLevel,usedCapacity,equipBlock } from '../js/growth.js';
import { catalog,jobGrades } from '../js/f2-data.js';

const data=await loadLiveData();
const additions=[...data.skills.values()].filter(s=>catalog[s.id].extra);
test('50職と既存850件を維持して32件・属性補完3件・STEP4の10件を追加',()=>{
  assert.equal(Object.keys(jobGrades).length,50);
  assert.equal(data.skills.size,895);
  assert.equal(additions.filter(s=>s.id.endsWith('90')).length,32);
  assert.equal(additions.filter(s=>catalog[s.id].authored).length,10);
  assert.deepEqual(additions.filter(s=>s.id.endsWith('91')).map(s=>s.name).sort(),['天雷の針','氷葬','祓いの光輪'].sort());
  for(const s of data.skills.values()){
    const p=catalog[s.id];
    assert.equal(s.apToLearn,p.ap,s.id);
    assert.deepEqual(s.effect.levels.map(v=>v.ap),p.up,s.id);
  }
});

function scenario(base){
  const g=createNewGame(data,defaultPartySpecs(data)),m=g.party[0],id=base.id;
  Object.assign(m,{job:base.job,visitedJobs:[base.job],lv:10,learned:[id],skillLevels:{[id]:skillMaxLevel(base)},
    loadout:{actions:[id],passives:[],ultimate:[]}});
  const enemies=Array.from({length:3},()=>({...makeEnemy(data,'slime'),hp:10000,maxHp:10000,evasion:0}));
  const b=createBattle(data,g,{enemies,seed:1});
  b.queue=g.party.map((_,i)=>({side:'ally',i}));nextTurn(data,g,b);
  const s=effectiveSkill(data,m,base),a=b.allies[0];
  const job=base.job;
  m.mp=500;
  if(job==='berserker'){m.learned.push('V2-berserker-P01');m.loadout.passives.push('V2-berserker-P01');a.anger=3;}
  if(job==='samurai')a.stance={mode:'attack',values:{}};
  if(job==='gladiator'){a.tacticsTarget={target:0,remaining:3};a.hurtBy={1:b.round-1};}
  if(job==='spellblade')a.weaponEnchant={remaining:3,element:'fire'};
  if(job==='puppeteer')a.puppet={stance:'attack',hp:100,maxHp:100,remaining:3,stagecraft:true};
  if(job==='machinist')a.machine={industry:true,hp:100,maxHp:100,remaining:3,mode:'attack',modeBonus:0,base:100};
  if(job==='sword_saint')a.legendChain={id:'V2-sword_saint-A01',count:3};
  if(job==='demon_lord')a.echoMp=30;
  if(job==='sage')a.bridgeElement='fire';
  if(job==='shrine_maiden')b.allies[1].statuses.sleep={turns:2};
  if(job==='apothecary')b.enemies[0].statuses.poison={turns:3,potency:1,n:1,actor:0};
  if(job==='druid')b.allies[1].masterEffects.seed={source:0,remaining:3,regen:{amount:5,trigger:'end'}};
  if(job==='saint')g.party[2].hp=0;
  if(job==='white_mage')m.hp=g.party[1].hp=1;
  const choices=expandedChoices(data,g,b,0,s);
  const act={type:'skill',skillId:id,target:0,...choices?.[0]?.fields};
  if(s.effect.select_targets)act.targets=[0,1];
  function cast(){
    setPending(b,act,null);
    return resolvePending(data,g,b,true);
  }
  return {g,b,a,m,s,act,cast};
}
for(const skill of additions.filter(s=>s.kind!=='passive'&&!catalog[s.id].authored))test(skill.name+'を選択して発動',()=>{
  const {g,b,a,m,s,cast}=scenario(skill);
  const option=actionOptions(data,g,b,0).skills.find(x=>(x.skill??x).id===s.id)??actionOptions(data,g,b,0).skills[0];
  assert.ok(option&&!option.reason,s.id+' '+option?.reason);
  const result=cast();
  assert.ok(!result?.blocked,s.id+' '+result?.blocked);
  assert.ok(m.mp<500,s.id);
  if(s.kind==='attack')assert.ok(b.enemies[0].hp<10000,s.id);
  if(s.id==='V2-shrine_maiden-A91'){
    assert.ok(b.enemies[1].hp<10000);
    assert.equal(b.enemies[2].hp,10000);
  }
  if(s.id==='V2-shrine_maiden-A90')assert.equal(b.allies[1].statuses.sleep,undefined);
  if(s.job==='druid')assert.equal(b.allies[1].masterEffects.seed.remaining,1);
  if(s.job==='white_mage')assert.ok(m.hp>g.party[1].hp&&g.party[1].hp>1);
  if(s.job==='saint')assert.equal(b.dawn[0].target,2);
  if(s.job==='strategist')assert.equal(b.queue[0].i,2);
  if(s.job==='apothecary')assert.equal(b.enemies[0].statuses.poison.turns,2);
  if(s.job==='berserker')assert.equal(a.anger,1);
  if(s.job==='machinist')assert.equal(a.machine.hp,75);
  if(s.job==='puppeteer')assert.equal(a.puppet.hp,75);
});
test('同じ仲間を二度選んだ双葉の癒しはMPを使わず拒否',()=>{
  const {m,act,cast}=scenario(data.skills.get('V2-white_mage-A90'));
  act.secondaryTarget=act.target;
  assert.ok(cast()?.blocked);
  assert.equal(m.mp,500);
});

test('攻撃240件に命中補正があり、属性補完3件と個別調整を戦闘値に反映',()=>{
  assert.equal(Object.values(catalog).filter(p=>p.hit).length,240);
  for(const [id,power,hit,mp]of [
    ['black_mage-A91',2.55,12,24],['witch-A91',2.7,-10,13],['shrine_maiden-A91',1.35,0,13],
    ['gunner-A09',1.845,-4,6],['berserker-A01',2.85,-15,12],['overlord-A09',3.45,-5,26],
    ['black_mage-A04',1.65,0,18],['summoner-A02',3.663,-10,21],
  ]){
    const {s}=scenario(data.skills.get('V2-'+id));
    assert.deepEqual([s.effect.m,s.effect.hitPoints[0],s.mp],[power,hit,mp],s.name);
    if(id==='gunner-A09')assert.equal(s.effect.rules.skill_multiplier_when.m,1.6);
  }
});
test('特殊治療のセットは順不同で容量1、安定反応と安定配合は排他',()=>{
  const {m}=scenario(data.skills.get('V2-white_mage-A10'));
  m.loadout.actions=['V2-white_mage-A10','V2-white_mage-A13'];
  assert.equal(usedCapacity(data,m).actions,1);
  m.loadout.actions.reverse();
  assert.equal(usedCapacity(data,m).actions,1);
  const pair=['V2-alchemist-P01','V2-alchemist-P90'];
  m.job='alchemist';m.visitedJobs=[m.job];m.learned=pair;
  for(const id of pair){
    m.loadout.passives=pair.filter(x=>x!==id);
    assert.match(equipBlock(data,m,data.skills.get(id)),/併用|同時/);
  }
});
test('最大強化した剛断ちの強振は選択時のMPを支払い、威力が上がる',()=>{
  const normal=scenario(data.skills.get('V2-warrior-A01'));
  const heavy=scenario(data.skills.get('V2-warrior-A01'));
  const choices=expandedChoices(data,heavy.g,heavy.b,0,heavy.s);
  assert.equal(choices.length,2);
  heavy.act.variant='heavy';
  normal.cast();heavy.cast();
  assert.equal(500-normal.m.mp,choices[0].cost);
  assert.equal(500-heavy.m.mp,choices[1].cost);
  assert.ok(choices[1].cost>choices[0].cost);
  assert.ok(heavy.b.enemies[0].hp<normal.b.enemies[0].hp);
});
test('予約の付け替えは発動時の残HPを参照し、追加MPを一度だけ支払う',()=>{
  const {g,b,m,s,act,cast}=scenario(data.skills.get('V2-astrologer-A02'));
  const passive='V2-astrologer-P90';
  m.learned.push(passive);m.loadout.passives=[passive];
  const [normal,switched]=expandedChoices(data,g,b,0,s);
  assert.equal(switched.cost,normal.cost+2);
  act.target=1;act.variant='switch';cast();
  assert.equal(500-m.mp,switched.cost);
  assert.equal(b.horizonForecasts.length,1);
  g.party[1].hp=1;
  nextTurn(data,g,b);
  assert.equal(b.horizonForecasts.length,0);
  assert.ok(g.party[1].hp>1);
  assert.equal(500-m.mp,switched.cost);
});
test('手番の交換は対象が行動済みになれば消費前に拒否',()=>{
  const {m,b,act,cast}=scenario(data.skills.get('V2-strategist-A90'));
  b.queue=b.queue.filter(x=>x.i!==act.secondaryTarget);
  assert.ok(cast()?.blocked);
  assert.equal(m.mp,500);
});
