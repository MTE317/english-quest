import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { createBattle,makeEnemy,nextTurn,setPending,resolvePending,expandedChoices,actionOptions,skillMp,battleSkillMp } from '../js/battle.js';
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
test('旧分岐を持った技能は最大強化・条件成立時も効果選択を返さない',()=>{
  for(const id of ['warrior-A01','warrior-A07','dark_knight-A02','dragoon-A02','black_mage-A04','hexer-A01','beastmaster-A05','merchant-A02','cook-A01','cook-A03','cook-A04','archaeologist-A09','astrologer-A02','astrologer-A04','gambler-A02','gambler-A04','gambler-A06']){
    const {g,b,a,s}=scenario(data.skills.get('V2-'+id));
    a.hpPaidLast=true;a.lossId='V2-gambler-A04';b.enemies[0].hp=0;
    assert.equal(expandedChoices(data,g,b,0,s),null,id);
  }
});
test('剛断ちは最大強化でも通常性能に固定、廃止された予約行動は消費前に拒否',()=>{
  const normal=scenario(data.skills.get('V2-warrior-A01'));
  const old=scenario(data.skills.get('V2-warrior-A01'));
  assert.deepEqual([normal.s.effect.m,normal.s.effect.hitPoints[0]],[1.8,0]);
  const cost=skillMp(data,normal.m,normal.s,{battle:normal.b,actor:0});
  assert.ok(!normal.cast()?.blocked);
  assert.equal(500-normal.m.mp,cost);
  assert.ok(normal.b.enemies[0].hp<10000);
  old.act.variant='heavy';
  assert.match(old.cast().blocked,/廃止/);
  assert.equal(old.m.mp,500);
  assert.equal(old.b.enemies[0].hp,10000);
  assert.equal(old.b.pending,null);
});
function passive(c,id){c.m.learned.push(id);c.m.loadout.passives=[id];}
test('予約の付け替えは装着時に自動適用、追加MP2を一度だけ支払う',()=>{
  const c=scenario(data.skills.get('V2-astrologer-A02'));
  const {g,b,m,s,act,cast}=c;
  passive(c,'V2-astrologer-P90');
  const normal=skillMp(data,m,s,{battle:b,actor:0}), switched=battleSkillMp(data,m,s,{battle:b,actor:0});
  assert.equal(switched,normal+2);
  assert.equal(expandedChoices(data,g,b,0,s),null);
  act.target=1;cast();
  assert.equal(500-m.mp,switched);
  assert.equal(b.horizonForecasts.length,1);
  assert.ok(b.horizonForecasts[0].alternative);
  g.party[1].hp=1;
  nextTurn(data,g,b);
  assert.equal(b.horizonForecasts.length,0);
  assert.ok(g.party[1].hp>1);
  assert.equal(500-m.mp,switched);
  const low=scenario(data.skills.get('V2-astrologer-A02'));
  passive(low,'V2-astrologer-P90');
  low.m.mp=skillMp(data,low.m,low.s,{battle:low.b,actor:0});
  assert.equal(battleSkillMp(data,low.m,low.s,{battle:low.b,actor:0}),low.m.mp);
  low.act.target=1;low.cast();
  assert.equal(low.m.mp,0);
  assert.equal(low.b.horizonForecasts[0].alternative,undefined);
});
test('魔力集中は装着・MP充足で自動発動し、追加分不足では通常威力で発動',()=>{
  const normal=scenario(data.skills.get('V2-black_mage-A01'));
  const high=scenario(data.skills.get('V2-black_mage-A01'));
  const low=scenario(data.skills.get('V2-black_mage-A01'));
  for(const c of [high,low])passive(c,'V2-black_mage-P01');
  const base=skillMp(data,high.m,high.s,{battle:high.b,actor:0});
  const extra=battleSkillMp(data,high.m,high.s,{battle:high.b,actor:0});
  assert.equal(extra,base+Math.ceil(base*.2));
  low.m.mp=base;
  assert.equal(battleSkillMp(data,low.m,low.s,{battle:low.b,actor:0}),base);
  for(const c of [normal,high,low])assert.ok(!c.cast()?.blocked);
  assert.equal(500-high.m.mp,extra);
  assert.equal(low.m.mp,0);
  assert.ok(high.b.enemies[0].hp<normal.b.enemies[0].hp);
  assert.equal(low.b.enemies[0].hp,normal.b.enemies[0].hp);
});
test('影刃は分身があれば自動消費して追撃し、分身なしでも使える',()=>{
  const plain=scenario(data.skills.get('V2-ninja-A08'));
  const cloned=scenario(data.skills.get('V2-ninja-A08'));
  cloned.a.clones=[{remaining:3,evasion:.5,explicitDefense:true}];
  assert.ok(!plain.cast()?.blocked);
  assert.ok(!cloned.cast()?.blocked);
  assert.equal(cloned.a.clones.length,0);
  assert.ok(cloned.b.enemies[0].hp<plain.b.enemies[0].hp);
});
test('追い賭けは条件を満たす場合に選択なしで自動発動し、追加MP不足なら通常賭け',()=>{
  const normal=scenario(data.skills.get('V2-gambler-A02'));
  const auto=scenario(data.skills.get('V2-gambler-A02'));
  const low=scenario(data.skills.get('V2-gambler-A02'));
  for(const c of [auto,low]){passive(c,'V2-gambler-P90');c.a.lossId='V2-gambler-A04';}
  const base=skillMp(data,low.m,low.s,{battle:low.b,actor:0});
  low.m.mp=base;
  for(const c of [normal,auto,low]){
    assert.equal(expandedChoices(data,c.g,c.b,0,c.s),null);
    assert.ok(!c.cast()?.blocked);
  }
  assert.equal(low.m.mp,0);
  assert.equal(low.b.enemies[0].hp,normal.b.enemies[0].hp);
  // 同じ乱数列：成功時は威力増、失敗時は追加6MP、いずれも自動。
  assert.ok(auto.b.enemies[0].hp<normal.b.enemies[0].hp || normal.m.mp-auto.m.mp===6);
  assert.equal(auto.a.lossId,null);
});
test('手番の交換は対象が行動済みになれば消費前に拒否',()=>{
  const {m,b,act,cast}=scenario(data.skills.get('V2-strategist-A90'));
  b.queue=b.queue.filter(x=>x.i!==act.secondaryTarget);
  assert.ok(cast()?.blocked);
  assert.equal(m.mp,500);
});
