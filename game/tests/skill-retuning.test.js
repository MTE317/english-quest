import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { installCombatRulebook } from '../js/combat-rulebook.js';
import { installSkillRulebook } from '../js/skill-rulebook.js';
import { effectiveSkill, skillMaxLevel, skillWeaponBlock, memberMods } from '../js/growth.js';
import { makeGear, maxMp, maxHp } from '../js/character.js';
import { actionOptions, battleStats, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillMp } from '../js/battle.js';
import { describeSkillEffect } from '../js/skill-effects.js';
import { MemoryStorage, readJson } from './helpers.js';
import { GameSession } from '../js/save.js';
import { startRun } from '../js/dungeon.js';

const old = loadData({ rules:'legacy', worldLayout:'map5'});
const proposal = readJson('../docs/design/skill-balance-audit-20261206/retuning-proposal.json');
const cfg = readJson('legacy/skill_retuning.json');
const newData = () => {
  const d = structuredClone(old);
  installCombatRulebook(d, {...readJson('combat_rules.json'), activeGeneration:1});
  return d;
};
function setup({job='warrior', weapon='sword', generation=1, seed=7}={}) {
  const data = generation ? newData() : structuredClone(old);
  data.balance.battle_formulas.ally_rand = [1,1];
  data.balance.battle_formulas.crit_cap = 0;
  const specs = defaultPartySpecs(data);
  specs[0].job = job;
  const game = createNewGame(data, specs), m = game.party[0];
  for (const member of game.party) {
    member.lv=50; member.learned=[]; member.skillLevels={}; member.loadout={actions:[],passives:[],ultimate:null};
    member.hp=maxHp(data,member); member.mp=maxMp(data,member);
  }
  m.equip.weapon=makeGear(game,weapon+'_t1');
  m.ultimateGauge=100;
  const enemy = Object.assign(makeEnemy(data,'goblin',{lv:1}),{
    hp:99999,maxHp:99999,str:0,def:0,res:0,evasion:0,weak:[],strongWeak:[],resist:[],immune:[],skillProfile:null,
  });
  const b = createBattle(data,game,{enemies:[enemy],seed});
  b.round=1;
  return {data,game,m,enemy,b};
}
function teach(c,id,level=1) {
  const s=c.data.skills.get(id);
  c.m.learned.push(id); c.m.skillLevels[id]=level;
  if(s.isFinal)c.m.loadout.ultimate=id;
  else c.m.loadout[s.kind==='passive'?'passives':'actions'].push(id);
}
function act(c,id,correct=true,fields={}) {
  c.b.turn={side:'ally',i:0,bleedProcessed:true}; c.b.queue=[];
  setPending(c.b,id?{type:'skill',skillId:id,target:0,...fields}:{type:'attack',target:0},{wordId:'fixture'});
  const hp=c.enemy.hp;
  const result=resolvePending(c.data,c.game,c.b,correct);
  assert.equal(result.blocked,undefined);
  return hp-c.enemy.hp;
}
function assertPatch(actual, patch, id) {
  for (const [key, expected] of Object.entries(patch)) {
    if(expected && typeof expected==='object' && !Array.isArray(expected))assertPatch(actual[key],expected,id+'.'+key);
    else assert.deepEqual(actual[key],expected,id+'.'+key);
  }
}

test('#283 adopts exactly 27 defined changes, keeps source/prerequisites AP/slots/gauge unchanged', ()=>{
  const d=newData(), member=createNewGame(d,defaultPartySpecs(d)).party[0];
  const groups=['ultimate_changes','passive_changes','dex_passive_changes','resource_changes'];
  assert.equal(groups.reduce((n,key)=>n+Object.keys(cfg[key]).length,0),27);
  let tested=0;
  for(const key of groups)for(const [id, change] of Object.entries(proposal[key])){
    assert.deepEqual(cfg[key][id],change);
    const base=d.skills.get(id), copy=structuredClone(base);
    for(let level=1;level<=skillMaxLevel(base);level++){
      const current=effectiveSkill(d,member,base,{level});
      assert.equal(current.id,id); assert.equal(current.cost,base.cost); assert.equal(current.apToLearn,base.apToLearn);
      const raw=effectiveSkill(old,member,base,{level});
      if(change.effect_merge)assertPatch(current.effect,change.effect_merge,id);
      if(change.effect_merge?.m)assert.ok(describeSkillEffect(d,current).includes(change.effect_merge.m.toFixed(2)+'倍'),id);
      if(change.mods_by_level)assertPatch(current.effect.mod,change.mods_by_level[level-1],id);
      if(change.weapons)assert.deepEqual(current.effect.weapons,change.weapons);
      if(change.recovery_max_mp_rates){ assert.equal(current.mp,0);assert.equal(current.effect.rules.correct_mp_recovery,change.recovery_max_mp_rates[level-1]); }
      assert.deepEqual(current.effect.prerequisites,raw.effect.prerequisites);
      assert.deepEqual(current.effect.levels?.map(x=>x.ap),raw.effect.levels?.map(x=>x.ap));
      assert.equal(raw.effect.retuned,undefined);
      tested++;
    }
    assert.deepEqual(d.skills.get(id),copy);
  }
  assert.equal(tested,47);
  assert.throws(()=>installSkillRulebook(d,{...cfg, passive_changes:{wrong:{}}}),/存在/);
});

test('warrior new ultimate uses adjusted power, DEF disregard and applies debuff after the hit', ()=>{
  const c=setup();
  teach(c,'warrior_U01');
  c.enemy.def=100; c.enemy.statusAffinity={statdown:"★"}; c.data.balance.battle_formulas.status_rate_cap=1;
  const damage=act(c,'warrior_U01');
  assert.ok(damage>0);assert.equal(c.m.ultimateGauge,0);
  assert.deepEqual(c.enemy.masterDebuffs['warrior_U01:def'],{stat:'def',value:.2,turns:2});
  const withoutDebuff=setup();
  teach(withoutDebuff,'warrior_U01');
  withoutDebuff.enemy.def=100;
  withoutDebuff.data.skillRulebook.delete('warrior_U01');
  const oldResult=act(withoutDebuff,'warrior_U01');
  assert.ok(damage < oldResult*.7);
});

test('new training passives apply only to valid main categories irrespective of current job', ()=>{
  const c=setup({weapon:'spear'});
  teach(c,'dragoon_P02',5);
  assert.equal(memberMods(c.data,c.m).str,.12);
  assert.equal(memberMods(c.data,c.m).dex,.12);
  const p=c.data.skills.get('dragoon_P02');
  c.m.equip.weapon=makeGear(c.game,'sword_t1');
  c.m.equip.offhand=makeGear(c.game,'spear_t1');
  assert.match(skillWeaponBlock(c.data,c.m,p),/槍/);
  assert.equal(memberMods(c.data,c.m).dex,undefined);
  assert.equal(c.m.skillLevels.dragoon_P02,5);
  assert.ok(c.m.loadout.passives.includes('dragoon_P02'));
  c.m.loadout.passives=[];
  teach(c,'gunner_P02',3);
  assert.equal(memberMods(c.data,c.m).str,undefined);
  assert.equal(memberMods(c.data,c.m).dex,.08);
});

test('Sage and Sword Saint 0MP rest recover ceiling/remaining capacity on correct only; special state unchanged as designed', ()=>{
  for(const [job,weapon,rate] of [['sage','tome',.10],['sword_saint','sword',.08]])for(const correct of [false,true]) {
    const c=setup({job,weapon});
    const id=job+'_A06';teach(c,id,3);
    c.m.mp=0;
    c.b.allies[0].sageMemory={element:'fire',level:2};
    c.b.allies[0].swordChainStage=3;c.b.allies[0].swordChainId='sword_saint_A01';
    assert.equal(skillMp(c.data,c.m,c.data.skills.get(id),{battle:c.b,actor:0}),0);
    assert.equal(act(c,id,correct),0);
    assert.equal(c.m.mp,correct? Math.ceil(maxMp(c.data,c.m)*rate):0);
    if(job==='sage')assert.deepEqual(c.b.allies[0].sageMemory,{element:'fire',level:2});
    else {
      assert.equal(c.b.allies[0].swordFocus.rate,.05);
      assert.equal(c.b.allies[0].swordChainStage,0);
    }
    c.m.mp=maxMp(c.data,c.m)-1;act(c,id,true);assert.equal(c.m.mp,maxMp(c.data,c.m));
  }
});

test('caltrops use DEX but do not gain weapon Power or copy STR; same amount after replacing only STR', ()=>{
  const hit=(type)=>{const c=setup({job:'ninja',weapon:'dagger'});teach(c,'ninja_A06');
    if(type)c.m.equip.weapon.affixes={ [type]:30 };
    return act(c,'ninja_A06',true,{targets:[0]});
  };
  assert.ok(hit(null)>0);
  assert.equal(hit(null),hit('STR'));
  assert.ok(hit('DEX')>hit(null));
});

test('hunter traps record DEX reference at setup and use it on enemy action without another answering turn', ()=>{
  function trap(key) {
    const c=setup({job:'hunter',weapon:'bow'});teach(c,'hunter_A07');
    c.enemy.hp=c.enemy.maxHp=99999;
    if(key)c.m.equip.weapon.affixes={[key]:30};
    assert.equal(act(c,'hunter_A07',true,{targets:[0]}),0);
    assert.equal(c.b.masterTraps[0].skill.effect.base,'dex');
    const hp=c.enemy.hp;
    c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];nextTurn(c.data,c.game,c.b);
    assert.equal(c.b.masterTraps.length,0);
    return hp-c.enemy.hp;
  }
  assert.ok(trap(null)>0);
  assert.equal(trap(null),trap('STR'));
  assert.ok(trap('DEX')>trap(null));
});

test('buffs support STR and DEX together while stance guard reduces both and leaves original defence effects', ()=>{
  const c=setup({job:'bard',weapon:'instrument'});teach(c,'bard_A02',5);
  const base=battleStats(c.data,c.game,c.b,1);
  act(c,'bard_A02');
  const newStats=battleStats(c.data,c.game,c.b,1);
  assert.equal(newStats.dex/base.dex,newStats.str/base.str);
  assert.ok(newStats.dex>base.dex);
  const samurai=setup({job:'samurai',weapon:'katana'});
  teach(samurai,'samurai_A01');teach(samurai,'samurai_A02');
  const initial=battleStats(samurai.data,samurai.game,samurai.b,0);
  act(samurai,'samurai_A01');
  assert.ok(battleStats(samurai.data,samurai.game,samurai.b,0).dex>initial.dex);
  act(samurai,'samurai_A02');
  assert.ok(battleStats(samurai.data,samurai.game,samurai.b,0).dex<initial.dex);
});

test('resuming an old pending Rest keeps old MP and recorded skill level, even if staged rules are available', ()=>{
  const c=setup({job:'sage',weapon:'tome',generation:0});
  teach(c,'sage_A06',3);
  const session=new GameSession({storage:new MemoryStorage(),now:()=>4});session.startNew(c.game);
  startRun(c.data,session,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:919});
  c.b.turn={side:'ally',i:0,bleedProcessed:true};c.b.queue=[];
  c.game.party[0].mp=session.game.party[0].mp=0;
  setPending(c.b,{type:'skill',skillId:'sage_A06',target:0},{wordId:'old'});
  session.setBattle(c.b);
  const reloaded=new GameSession({storage:session.store.storage,now:()=>4});
  const staged=newData();normalizeGame(staged,reloaded.game,reloaded.run);
  const m=reloaded.game.party[0];
  const legacyCost=skillMp(staged,m,staged.skills.get('sage_A06'),{battle:reloaded.run.battle,actor:0});
  assert.ok(legacyCost>0);assert.equal(m.skillLevels.sage_A06,3);
  m.mp=legacyCost;
  resolvePending(staged,reloaded.game,reloaded.run.battle,true);
  assert.equal(m.mp,Math.min(legacyCost,5));
  assert.equal(reloaded.run.battle.combatRulesGeneration,undefined);
});

test('all 18 adjusted attack ultimates use their new damage multiplier in an otherwise equal real action', ()=>{
  for(const [id,change] of Object.entries(proposal.ultimate_changes)){
    if(change.effect_merge.m==null)continue;
    const job=id.replace(/_U01$/,'');
    const weapon=old.jobsById.get(job).startWeapon;
    const previous=setup({job,weapon}), after=setup({job,weapon});
    previous.data.skillRulebook.delete(id);
    for(const c of [previous,after])teach(c,id);
    const rule=after.data.skills.get(id).effect.rules;
    const action={ element:rule.choose_element?.[0] ?? after.data.skills.get(id).effect.choose_element?.[0] };
    const oldHit=act(previous,id,true,action), newHit=act(after,id,true,action);
    assert.ok(newHit>0 && newHit<oldHit,`${id}: ${oldHit} → ${newHit}; ${after.b.log.at(-1)}`);
  }
});

test('shield attack still uses DEF (not DEX or weapon power); qigong remains STR with no weapon dependency', ()=>{
  function shieldHit(key){
    const c=setup({job:'knight'});
    c.m.equip.offhand=makeGear(c.game,'shield_t1',{affixes:key?{[key]:30}:{}});
    teach(c,'knight_A03');
    return act(c,'knight_A03');
  }
  assert.ok(shieldHit(null)>0);
  assert.equal(shieldHit(null),shieldHit('DEX'));
  assert.ok(shieldHit('DEF')>shieldHit(null));
  function qiHit(weapon,key){
    const c=setup({job:'monk',weapon});
    if(key)c.m.equip.weapon.affixes={[key]:30};
    teach(c,'monk_A03');
    return act(c,'monk_A03');
  }
  assert.ok(qiHit('gun',null)>0);
  assert.equal(qiHit('gun',null),qiHit('fist',null));
  assert.equal(qiHit('gun',null),qiHit('gun','DEX'));
  assert.ok(qiHit('gun','STR')>qiHit('gun',null));
});

test('ready-to-use in battle uses the same zero MP as the visible skill and never adds damage', ()=>{
  const c=setup({job:'sage',weapon:'tome'});teach(c,'sage_A06',2);
  c.m.mp=0;
  const options=actionOptions(c.data,c.game,c.b,0);
  const rest=options.skills.find(row=>row.skill.id==='sage_A06');
  assert.equal(rest.skill.mp,0);
  assert.ok(!rest.reason);
  assert.equal(act(c,'sage_A06'),0);
});

test('meat and command extend STR to DEX at the same rate, without buffing vegetables or the commander', ()=>{
  const cook=setup({job:'cook',weapon:'dagger'});
  teach(cook,'cook_A03');teach(cook,'cook_A08');
  cook.b.allies[0].dish={taste:'meat',portions:3,preparing:false,remaining:3};
  const plain=battleStats(cook.data,cook.game,cook.b,1);
  act(cook,'cook_A03',true,{target:1});
  const meat=battleStats(cook.data,cook.game,cook.b,1);
  assert.equal(meat.str/plain.str,meat.dex/plain.dex);
  assert.ok(meat.dex>plain.dex);
  const veggie=setup({job:'cook',weapon:'dagger'});
  teach(veggie,'cook_A08');
  veggie.b.allies[0].dish={taste:'vegetable',portions:3,preparing:false,remaining:3};
  const before=battleStats(veggie.data,veggie.game,veggie.b,1);
  act(veggie,'cook_A08',true,{target:null});
  const after=battleStats(veggie.data,veggie.game,veggie.b,1);
  assert.equal(after.dex,before.dex);assert.ok(after.def>before.def);
  const command=setup({job:'overlord',weapon:'sword'});teach(command,'overlord_A05',3);
  command.b.allies[0].overlordHaki=1;
  act(command,'overlord_A05',true,{target:null});
  assert.equal(command.b.allies[0].buffs.dex,undefined);
  assert.deepEqual(command.b.allies[1].buffs.dex,[.09,2]);
  assert.deepEqual(command.b.allies[1].buffs.str,[.09,2]);
});
