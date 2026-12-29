import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {createBattle,makeEnemy,nextTurn,setPending,resolvePending,attackProfile} from '../js/battle.js';
import {maxHp,maxMp} from '../js/character.js';
import {passiveRules,ruleNumber} from '../js/job-combat.js';

const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const hunter='V2-hunter-P05', merchant='V2-merchant-P06';
function weakNormal({thrift=false,correct=true,seed=1,forced=false,weak=true}={}) {
  const g=createNewGame(data,defaultPartySpecs(data)),m=g.party[0];
  m.lv=30;m.visitedJobs=[m.job,'hunter','merchant'];m.learned=[hunter,...(thrift?[merchant]:[])];
  m.loadout={actions:[],passives:[...m.learned],ultimate:[]};
  m.hp=maxHp(data,m);m.mp=0;
  const e=makeEnemy(data,'goblin',{lv:1});
  Object.assign(e,{hp:999999,maxHp:999999,evasion:0,def:0,res:0,weak:[],strongWeak:[],resist:[],immune:[]});
  const b=createBattle(data,g,{enemies:[e],seed});b.round=1;
  const profile=attackProfile(data,m,b.allies[0],e,null);
  if(weak)e.strongWeak=[...profile.elements];
  assert.ok(ruleNumber(data,m,'normal_weak_mp')>0);
  if(thrift)assert.ok(passiveRules(data,m).some(x=>x.horizon_thrift));
  const before=e.hp;
  if(forced){
    b.allies[0].statuses.confusion={turns:2,n:1};
    b.queue=[{side:'ally',i:0},{side:'ally',i:1}];
    nextTurn(data,g,b);
  }else{
    b.turn={side:'ally',i:0,bleedProcessed:true};
    setPending(b,{type:'attack',target:0},{});
    const result=resolvePending(data,g,b,correct);
    assert.equal(result.blocked,undefined);
  }
  return {mp:m.mp,maximum:maxMp(data,m),weakBonus:Math.ceil(maxMp(data,m)*ruleNumber(data,m,'normal_weak_mp')),damage:before-e.hp};
}

test('正答した弱点通常攻撃は徹底節約の威力低下では狩猟の呼吸を失わない',()=>{
  for(const thrift of [false,true]){
    let landed=0;
    for(let seed=1;seed<=10;seed++){
      const r=weakNormal({thrift,seed});
      if(!r.damage)continue;
      landed++;
      assert.equal(r.mp,Math.ceil(r.maximum*data.balance.mp_rules.normal_attack_regen_rate)+r.weakBonus);
    }
    assert.ok(landed>0);
  }
});
test('誤答の通常攻撃と、弱点でない攻撃は正解限定の追加MP回復を行わない',()=>{
  for(const thrift of [false,true]){
    for(const seed of [1,2,3]){
      const r=weakNormal({thrift,correct:false,seed});
      assert.equal(r.mp,0);
      const nonWeak=weakNormal({thrift,weak:false,seed});
      assert.equal(nonWeak.mp,Math.ceil(nonWeak.maximum*data.balance.mp_rules.normal_attack_regen_rate));
    }
  }
});
test('混乱の強制攻撃が偶然弱点に当たっても、通常正答時の狩猟の呼吸を発動しない',()=>{
  let landed=0;
  for(let seed=1;seed<=70;seed++){
    const r=weakNormal({seed,forced:true});
    if(!r.damage)continue;
    landed++;
    assert.equal(r.mp,0);
  }
  assert.ok(landed>0,'forced attacks hitting enemies executed');
});

test('中断された予告技も敵の1巡分の継続被害・魔力漏出・異常持続を正しく処理する',()=>{
  for(const id of ['fear','silence','seal']){
    const magic=id==='silence';
    const model=[...data.monsters.values()].find(m=>m.skillProfile?.version===2
      && m.skillProfile.skills.some(s=>s.kind==='charge'&&s.magic===magic));
    assert.ok(model,id);
    const g=createNewGame(data,defaultPartySpecs(data));
    const e=makeEnemy(data,model.id,{lv:1});
    const skill=e.skillProfile.skills.find(s=>s.kind==='charge'&&s.magic===magic);
    const b=createBattle(data,g,{enemies:[e],seed:73});b.round=2;b.queue=[];
    Object.assign(e,{boss:true,actionCount:2,spd:0,maxHp:1000,hp:1000,maxMp:100,mp:80,mpRegen:0,regen:0});
    e.redesignCharge={round:2,skill,targets:[0]};
    e.statuses={[id]:{turns:1,n:1},poison:{turns:2,n:1},weaken:{turns:2,n:1}};
    e.buffs={str:[.2,2]};
    e.debuffs={str:[.2,2]};
    const announcements=[];
    // Charge survives JSON round-trip, then is cancelled without performing the attack.
    const restored=JSON.parse(JSON.stringify(b)), advance=()=>nextTurn(data,g,restored,{onEnemyAction:(_,name)=>announcements.push(name)});
    // During the release round even the distributed normal slots are skipped.
    restored.queue=[{side:'enemy',i:0},{side:'ally',i:0},{side:'enemy',i:0},{side:'ally',i:1}];
    const clock=restored.enemyActionClock??0;
    for(const actor of [0,1]) {
      assert.equal(advance()?.i,actor);
      assert.equal(restored.enemies[0].hp,1000);
      assert.equal(restored.enemies[0].mp,80);
      assert.equal(restored.enemyActionClock??0,clock);
      setPending(restored,{type:'redesignGuard'},{});
      assert.equal(resolvePending(data,g,restored,true).blocked,undefined);
    }
    assert.equal(advance()?.side,'ally');
    assert.equal(restored.enemyActionClock,clock+1);
    const r=restored.enemies[0];
    assert.equal(restored.round,3);
    assert.deepEqual(announcements,[]);
    assert.equal(r.redesignCharge,undefined);
    assert.equal(r.statuses[id],undefined);
    assert.equal(r.statuses.poison.turns,1);
    assert.equal(r.statuses.weaken.turns,1);
    assert.equal(r.hp,948);
    assert.equal(r.mp,68);
    assert.deepEqual(r.buffs.str,[.2,1]);
    assert.deepEqual(r.debuffs.str,[.2,1]);
  }
});

test('攻撃値の最も高い味方を優先する敵の支援はHP比率ではなく戦闘能力で対象を選ぶ',()=>{
  for(const id of ['map1_malgin','cursed_idol']) {
    const g=createNewGame(data,defaultPartySpecs(data));
    const caster=makeEnemy(data,id,{lv:1}),weak=makeEnemy(data,'slime',{lv:1}),strong=makeEnemy(data,'goblin',{lv:1});
    const skill=caster.skillProfile.skills.find(s=>s.kind==='buff'&&s.selector==='highestAttack');
    assert.ok(skill,id);
    // Test priority only; effect, eligibility, targeting and payment use the real profile.
    caster.skillProfile.skills=[{...skill,priority:1}];caster.mp=Math.max(caster.mp,skill.mp);
    Object.assign(weak,{hp:10,maxHp:100,str:110,mag:10,buffs:{},debuffs:{}});
    Object.assign(strong,{hp:100,maxHp:100,str:10,mag:80,buffs:{mag:[1,2]},debuffs:{}});
    const b=createBattle(data,g,{enemies:[caster,weak,strong],seed:12});b.round=1;
    b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
    const before=caster.mp;
    assert.equal(nextTurn(data,g,b)?.i,0);
    assert.equal(caster.mp,before-skill.mp);
    assert.equal(caster.lastSkillId,skill.id);
    assert.equal(weak.buffs[skill.stat],undefined);
    assert.deepEqual(strong.buffs[skill.stat],[skill.rate,skill.turns]);
  }
});
