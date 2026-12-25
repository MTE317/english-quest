import test from 'node:test';
import assert from 'node:assert/strict';
import { attackReference, affinityAverage, defenseFactor, normalizeAttackElements, readCombatFormula, splitAffinityLabel, splitDamage, weaponSkillElements, weaponSkillShares } from '../js/combat-formula.js';
import { actionOptions, attackProfile, battleStats, collectBattleHits, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillAffinityTargets } from '../js/battle.js';
import { canEquip, commonWeaponSupport, makeGear, maxHp, maxMp } from '../js/character.js';
import { learnMonsterElements } from '../js/monster-knowledge.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { defaultPartySpecs } from '../js/game-state.js';
import { equippedGame } from './combat-fixtures.js';

const live = await loadLiveData({publishEquipment:false,legacySkillFixtures:true});
const mode = (equipmentElements = 'A', extra) => ({mode:'split', equipmentElements, ...extra});
function scene(job = 'warrior') {
  const data = {...live, balance: structuredClone(live.balance)};
  data.balance.battle_formulas.crit_cap = 0;
  data.balance.battle_formulas.ally_rand = [1, 1];
  data.balance.battle_formulas.enemy_rand = [1, 1];
  const specs = defaultPartySpecs(data); specs[0].job = job;
  const game = equippedGame({ ...data, skillRefresh: undefined }, specs);
  for(const m of game.party) { m.lv = 20; m.hp = maxHp(data,m); m.mp = maxMp(data,m); }
  const enemy = Object.assign(makeEnemy(data,'goblin',{lv:3}),{
    hp:99999,maxHp:99999,evasion:0,def:200,res:50,weak:[],strongWeak:['thunder'],resist:[],immune:['fire'],
    magicRate:0,skillProfile:null,sureHit:true,str:150,attackElement:'slash|thunder',
  });
  const b = createBattle(data,game,{enemies:[enemy],seed:5});
  return {data,game,b,member:game.party[0],enemy:b.enemies[0]};
}
function hit({data,game,b}, action) {
  b.round=1; b.turn={side:'ally',i:0,bleedProcessed:true}; b.queue=[];
  setPending(b,action,{wordId:'sample'});
  return collectBattleHits(b,()=>resolvePending(data,game,b,true));
}

test('均等配分・別々の防御・重複除去・無属性と境界値',()=>{
  assert.deepEqual(normalizeAttackElements(['none','slash','slash','thunder']),['slash','thunder']);
  assert.deepEqual(normalizeAttackElements(['none','none']),['none']);
  const rate = e => ({slash:1,thunder:2,fire:0})[e];
  const ids = ['slash','thunder','none','slash'];
  assert.equal(affinityAverage(ids,rate),1.5);
  assert.equal(affinityAverage(['slash','fire'],rate),0.5);
  assert.ok(Math.abs(splitDamage(300,ids,(e,p)=>rate(e)*defenseFactor(p?200:50))-250)<1e-9);
  assert.deepEqual([2,1.5,1.499,0.501,0.5,0.01,0].map(splitAffinityLabel),['strongWeak','weak','normal','normal','resist','resist','immune']);
  assert.deepEqual(['A','B','C'].map(m=>weaponSkillElements(m,['fire'],['thunder'],['slash'])),[['fire'],['fire','thunder'],['fire','thunder','slash']]);
});

test('能力依存は100%を検査し、防御系に武器補助を足さない',()=>{
  const s = {str:90,mag:50,def:110,weaponAbility:80};
  const extra = {weapon:60,common:40,spell:20};
  assert.equal(attackReference({weights:{str:1}},s,extra),120);
  assert.equal(attackReference({weights:{def:1}},s,extra),110);
  assert.equal(attackReference({weights:{weaponAbility:.5,mag:.5},equipment:['weapon',1]},s,extra),125);
  assert.throws(()=>attackReference({weights:{str:1,mag:.35}},s,extra));
  assert.throws(()=>attackReference({weights:{str:NaN}},s,extra));
  assert.equal(readCombatFormula({combatFormula:{mode:'split',equipmentElements:'unapproved'}}),null);
});

test('通常攻撃の2属性は判定を増やさず、既知属性だけの時は予告を出さない',()=>{
  const c=scene();
  c.b.combatFormula=mode();
  c.b.allies[0].imbue='thunder';
  assert.deepEqual(attackProfile(c.data,c.member,c.b.allies[0],c.enemy,null,false,undefined,mode()).elements,['slash','thunder']);
  learnMonsterElements(c.game,c.enemy,['thunder']);
  const action={type:'attack',target:0};
  assert.equal(skillAffinityTargets(c.data,c.game,c.b,0,action,[0]).size,0);
  learnMonsterElements(c.game,c.enemy,['slash']);
  assert.equal(skillAffinityTargets(c.data,c.game,c.b,0,action,[0]).get(0),'weak');
  const hits=hit(c,action);
  assert.equal(hits.length,1);
  assert.equal(hits[0].effectiveness,'weak');
  assert.equal(hits[0].damage,99999-c.enemy.hp);
  assert.match(c.b.log.join(' '),/弱点！/);
});

test('無効はダメージ発生なし、図鑑には実際に当てた属性を記録する',()=>{
  const c=scene('black_mage');
  c.b.combatFormula=mode();
  const id='black_mage_A01';
  c.member.learned.push(id);c.member.loadout.actions.push(id);
  const action={type:'skill',skillId:id,target:0};
  const hits=hit(c,action);
  assert.equal(c.enemy.hp,99999);
  assert.equal(hits.length,1);
  assert.equal(hits[0].effectiveness,'immune');
  assert.equal(hits[0].damage,0);
  assert.equal(skillAffinityTargets(c.data,c.game,c.b,0,action,[0]).get(0),'immune');
});

test('共通装備補助は素手/低適性を排除し、適格品では強化で伸びる',()=>{
  const {data,game,member}=scene('monk');
  const fist=makeGear(game,'fist_t1'), gun=makeGear(game,'gun_t1');
  assert.equal(commonWeaponSupport(data,member,null),0);
  assert.equal(commonWeaponSupport(data,member,gun),0);
  const base=commonWeaponSupport(data,member,fist);
  assert.ok(base>0);
  assert.ok(commonWeaponSupport(data,member,{...fist,enh:5})>base);
});

test('敵攻撃の別スイッチは実際の敵行動の防御計算だけを切り替える',()=>{
  const run = enabled=>{
    const c=scene('knight');
    c.enemy.str=35;
    for(const m of c.game.party.slice(1)) m.hp=0;
    c.b.combatFormula=mode('A',{enemySplit:enabled});
    c.b.round=1;c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
    const st=battleStats(c.data,c.game,c.b,0), hp=c.member.hp;
    const hits=collectBattleHits(c.b,()=>nextTurn(c.data,c.game,c.b));
    const actual=hp-c.member.hp;
    const calc=35*1.62*(enabled?(defenseFactor(st.def)+defenseFactor(st.res))/2:defenseFactor(st.def));
    assert.ok(Math.abs(actual-calc)<=1,`${actual} vs ${calc}`);
    assert.equal(hits.filter(d=>d.target.side==='ally'&&d.damage>0).length,1);
    return actual;
  };
  assert.notEqual(run(false),run(true));
});

test('合成B/Cは実際の固定技だけに武器属性を借りる。適応技は選択した属性を優先',()=>{
  const c=scene('spellblade');
  const m=c.member;
  m.equip.weapon=makeGear(c.game,'sword_t1',{affixes:{'ELEMENT:thunder':1}});
  const ally=c.b.allies[0];
  ally.weaponEnchant={remaining:3,element:'fire'};
  const skill=c.data.skills.get('spellblade_A04');
  const elements=(method,s)=>attackProfile(c.data,m,ally,c.enemy,s,false,undefined,mode(method)).elements;
  assert.deepEqual(['A','B','C'].map(method=>elements(method,skill)),[['fire'],['fire','thunder'],['fire','thunder','slash']]);
  assert.deepEqual(['A','B','C'].map(method=>elements(method,c.data.skills.get('black_mage_A02'))),[['ice'],['ice'],['ice']]);
});

test('MND参照定義を実戦エンジンへ流しても、同じ術を持つ回復職の参照が優位',()=>{
  const run = job=>{
    const c=scene(job), skillId='black_mage_A01';
    c.member.equip.weapon=makeGear(c.game,'staff_t1');
    c.member.learned.push(skillId);c.member.loadout.actions.push(skillId);
    c.enemy.immune=[];
    c.b.combatFormula=mode('A',{referenceProfiles:{[skillId]:{weights:{mnd:1}}}});
    return hit(c,{type:'skill',skillId,target:0})[0].damage;
  };
  assert.ok(run('white_mage')>run('black_mage'));
});

test('両方の切替をlegacyにすると通常戦と同じ命中・ダメージ・乱数になる',()=>{
  const base=scene(), control=scene();
  const action={type:'attack',target:0};
  control.b.combatFormula=mode('B',{referenceMode:'legacy',affinityMode:'legacy',enemySplit:true});
  assert.deepEqual(hit(base,action),hit(control,action));
  assert.equal(base.b.rng,control.b.rng);
});

test('混合属性に初回の全体ガードを1回だけ消費し、両部分へ適用',()=>{
  const incoming = guard=>{
    const c=scene('knight');
    c.enemy.str=35;c.b.combatFormula=mode('A',{enemySplit:true});
    for(const m of c.game.party.slice(1))m.hp=0;
    if(guard)c.b.allies[0].swordGuard=.3;
    c.b.round=1;c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
    const hp=c.member.hp;
    nextTurn(c.data,c.game,c.b);
    assert.equal(c.b.allies[0].swordGuard,undefined);
    return hp-c.member.hp;
  };
  assert.ok(Math.abs(incoming(true)-incoming(false)*.7)<1.5);
});

test('単属性から2属性にしても同一行動の乱数消費と状態異常追撃回数は増えない',()=>{
  const run = mixed=>{
    const c=scene();c.b.combatFormula=mode('B');
    c.enemy.weak=[];c.enemy.strongWeak=[];c.enemy.res=c.enemy.def;
    c.member.equip.weapon=makeGear(c.game,'sword_t1',{affixes:{
      'STATUS_ON_HIT:poison':30, ...(mixed?{'ELEMENT:thunder':1}:{}),
    }});
    const events=hit(c,{type:'attack',target:0});
    return {rng:c.b.rng, statuses:c.enemy.statuses, hits:events.length};
  };
  assert.deepEqual(run(false),run(true));
});

test('属性ダメージ装備は別属性の持分を増やさない',()=>{
  const run = bonus=>{
    const c=scene();c.b.combatFormula=mode('B');
    c.enemy.weak=[];c.enemy.strongWeak=[];c.enemy.res=c.enemy.def=0;
    c.member.equip.weapon=makeGear(c.game,'sword_t1',{affixes:{'ELEMENT:thunder':1, 'ELEM_DMG:thunder':bonus}});
    return hit(c,{type:'attack',target:0})[0].damage;
  };
  const plain=run(0), boosted=run(30);
  assert.ok(Math.abs(boosted-plain*1.15)<1.5,`${boosted} vs ${plain}`);
});

test('C改は武器・技能の各50%を配分し、重複属性は合算する',()=>{
  for (const [weapon, skill, expected] of [
    [['slash'],['fire'],{slash:.5,fire:.5}],
    [['slash','fire','fire'],['fire'],{slash:.25,fire:.75}],
    [['slash','thunder'],['fire'],{slash:.25,thunder:.25,fire:.5}],
    [['slash','pierce','thunder'],['fire'],{slash:1/6,pierce:1/6,thunder:1/6,fire:.5}],
    [['slash','fire'],['fire','thunder'],{slash:.25,fire:.5,thunder:.25}],
    [['none'],['fire'],{fire:1}],
    [['slash'],['none'],{slash:1}],
    [['none'],['none'],{none:1}],
  ]) {
    const shares=weaponSkillShares(weapon,skill);
    assert.deepEqual(Object.fromEntries(shares),expected);
    assert.ok(Math.abs([...shares.values()].reduce((a,b)=>a+b,0) - 1) < 1e-12);
  }
  const weights=weaponSkillShares(['slash','thunder'],['fire']);
  const rate=id=>({slash:1,thunder:2,fire:0})[id];
  const ids=[...weights.keys()];
  assert.equal(affinityAverage(ids,rate,weights),.75);
  assert.ok(Math.abs(splitDamage(300,ids,(id,phys)=>rate(id)*defenseFactor(phys?200:50),weights)-125)<1e-9);
});

test('C改の加重相性が実戦の判定と判明済みの敵選択表示に使われる',()=>{
  const run=variant=>{
    const c=scene('spellblade');
    c.b.combatFormula=mode(variant);
    const id='spellblade_A04';
    const source=c.data.skills.get(id);
    c.data.skills=new Map(c.data.skills).set(id,{...source,elements:['fire'],effect:{...source.effect,element:'fire'}});
    c.data.skillRetuning=null;
    c.member.equip.weapon=makeGear(c.game,'sword_t1',{affixes:{'ELEMENT:thunder':1}});
    c.member.learned.push(id);c.member.loadout.actions.push(id);
    c.enemy.strongWeak=['thunder','slash'];
    c.enemy.immune=[]; c.enemy.resist=['fire']; c.enemy.tactics='ward';
    const action={type:'skill',skillId:id,target:0};
    learnMonsterElements(c.game,c.enemy,['slash','thunder']);
    assert.equal(skillAffinityTargets(c.data,c.game,c.b,0,action,[0]).size,0);
    learnMonsterElements(c.game,c.enemy,['fire']);
    const preview=skillAffinityTargets(c.data,c.game,c.b,0,action,[0]);
    const [event]=hit(c,action);
    assert.ok(event);
    return {tag:event.effectiveness, preview:preview.get(0), damage:event.damage, rng:c.b.rng, ward:c.enemy.lastWeakElement};
  };
  const [a,b,c,rev]=['A','B','C','C50'].map(run);
  assert.deepEqual([a.tag,b.tag,c.tag,rev.tag],['resist','normal','weak','normal']);
  assert.deepEqual([a.preview,b.preview,c.preview,rev.preview],['resist',undefined,'weak',undefined]);
  assert.ok(a.damage>0 && a.damage<rev.damage);
  assert.ok(c.damage>rev.damage);
  assert.equal(c.rng,rev.rng);
  assert.equal(c.ward,'thunder');
  assert.equal(rev.ward,undefined);
});

test('C改の二刀流は武器技に副手を混ぜず、魔法剣の専用付与と攻撃魔法は既存の属性を使う',()=>{
  const c=scene('spellblade');
  const {data,member:m,enemy}=c, ally=c.b.allies[0], f=mode('C50');
  m.equip.weapon=makeGear(c.game,'sword_t1',{affixes:{'ELEMENT:thunder':1}});
  m.equip.offhand=makeGear(c.game,'dagger_t1',{affixes:{'ELEMENT:ice':1}});
  const base=data.skills.get('spellblade_A04');
  const fixed={...base,effect:{...base.effect,element:'fire'}};
  const profile=(skill,offhand=false)=>attackProfile(data,m,ally,enemy,skill,offhand,undefined,f);
  assert.deepEqual(Object.fromEntries(profile(fixed).elementShares),{slash:.25,thunder:.25,fire:.5});
  assert.deepEqual(profile(null,true).elements,['slash','pierce','ice']);
  assert.deepEqual(profile(data.skills.get('black_mage_A02')).elements,['ice']);
  ally.weaponEnchant={remaining:3,element:'water'};
  assert.deepEqual(profile(null).elements,['water']);
  assert.deepEqual(profile(base).elements,['water']);
  assert.equal(profile(base).elementShares,undefined);
});

test('混合能力の参照には補助を明示し、定義キーの順序で威力を変えない',()=>{
  const stats={str:100,mag:100}, support={common:100,spell:60};
  for(const weights of [{str:.5,mag:.5},{mag:.5,str:.5}]) {
    assert.throws(()=>attackReference({weights},stats,support),/explicit equipment support/);
    assert.equal(attackReference({weights,equipment:['common',.75]},stats,support),175);
    assert.equal(attackReference({weights,equipment:['spell',0]},stats,support),100);
  }
  assert.equal(attackReference({weights:{mag:0,str:1}},stats,support),175);
});

test('C改の無属性側除外は装備可能な魔導書と連携突破でも相性の違いを作る',()=>{
  function resolveWith(enemyId, enchanted) {
    const data=live;
    const specs=defaultPartySpecs(data);
    specs[0].job='strategist'; specs[1].job='black_mage';
    const game=equippedGame({...data,skillRefresh:undefined},specs);
    for (const m of game.party) { m.lv=20; m.hp=maxHp(data,m); m.mp=maxMp(data,m); }
    const [strategist,mage]=game.party;
    const id='strategist_A05';
    strategist.learned.push(id); strategist.loadout.actions.push(id);
    const tome=makeGear(game,'tome_t2',{rarity:'uncommon',affixes:enchanted?{'ELEMENT:thunder':1}:{}});
    assert.ok(canEquip(data,mage,'weapon',tome).ok);
    mage.equip.weapon=tome;
    const b=createBattle(data,game,{enemies:[makeEnemy(data,enemyId,{lv:10})],seed:5});
    b.combatFormula=mode('C50');
    const command=actionOptions(data,game,b,0).skills.find(({skill})=>skill.id===id);
    assert.ok(command && !command.reason);
    const hits=hit({data,game,b},{type:'skill',skillId:id,target:0,sourceTarget:1,secondaryTarget:0});
    assert.equal(hits.length,1);
    return hits[0];
  }
  const [slime,slimeThunder,statue,statueThunder]=['slime','stone_statue'].flatMap(id=>[resolveWith(id,false),resolveWith(id,true)]);
  assert.deepEqual([slime,slimeThunder,statue,statueThunder].map(hit=>hit.effectiveness),['weak','normal','resist','normal']);
  assert.ok(slime.damage>slimeThunder.damage);
  assert.ok(statue.damage<statueThunder.damage);
});

function elementTrial({trial=true, thunder=0, slash=0, direct=0, dual=false, tradeoff=false, legacy=false, loss=0}={}) {
  const c=scene(tradeoff?'dark_knight':dual?'sword_saint':'warrior');
  const {data,game,member:m,b}=c;
  b.affixRulesGeneration=legacy?0:2;
  b.combatFormula=mode('C50',trial?{outgoingElementGroup:'equipment-v1'}:{});
  c.enemy.strongWeak=[];
  c.enemy.weak=[];
  const affixes={'ELEM_DMG:thunder':thunder,'ELEM_DMG:slash':slash,'NORMAL_DMG':direct};
  if (tradeoff) {
    m.equip.weapon=makeGear(game,'greatsword_t1',{affixes:{...affixes,'ELEMENT:thunder':1}});
    assert.ok(canEquip(data,m,'weapon',m.equip.weapon).ok);
    m.learned.push('dark_knight_A01');
    m.loadout.actions.push('dark_knight_A01');
  } else {
    m.equip.weapon=makeGear(game,'sword_t1',{affixes:{...affixes,'ELEMENT:thunder':1}});
    if(dual) {
      m.learned.push('sword_saint_P06');
      m.loadout.passives.push('sword_saint_P06');
      m.equip.offhand=makeGear(game,'sword_t1',{affixes:{'ELEMENT:ice':1}});
      assert.ok(canEquip(data,m,'offhand',m.equip.offhand).ok);
    }else m.equip.offhand=null;
  }
  if(loss)b.partyBuffs.dmg=[-loss,2];
  const profile=attackProfile(data,m,b.allies[0],c.enemy,null,false,undefined,b.combatFormula);
  assert.deepEqual(profile.elements,['slash','thunder']);
  const before=m.hp;
  const a=tradeoff?{type:'skill',skillId:'dark_knight_A01',target:0}:{type:'attack',target:0};
  assert(!tradeoff||!actionOptions(data,game,b,0).skills.find(o=>o.skill.id===a.skillId)?.reason);
  const damage=hit(c,a).filter(x=>x.target.side==='enemy').map(x=>x.damage);
  return {damage,rng:b.rng,paidHp:before-m.hp};
}

test('opt-in ELEM_DMG is counted once and only on its matching mixed portion, capped at 150%',()=>{
  const control=elementTrial({trial:false,direct:70});
  const base=elementTrial({direct:70});
  assert.deepEqual(base,control);
  const old=elementTrial({trial:false,thunder:150,direct:70});
  const opted=elementTrial({thunder:150,direct:70});
  assert.ok(opted.damage[0]>old.damage[0]);
  const capped=elementTrial({thunder:300,direct:70});
  assert.deepEqual(capped,opted);
  assert.equal(base.rng,opted.rng);
  // A separate native portion may receive its own allowance.
  const slashBoth=elementTrial({thunder:150,slash:150,direct:70});
  assert.ok(slashBoth.damage[0]>opted.damage[0]);
  assert.ok(Math.abs(slashBoth.damage[0]-2.5*base.damage[0])<=2);
  assert.deepEqual(elementTrial({legacy:true,trial:false,thunder:90}),elementTrial({legacy:true,thunder:90}));
});

test('main-hand thunder never bonuses the ice off-hand and does not increase RNG draws',()=>{
  const base=elementTrial({dual:true});
  const t=elementTrial({dual:true,thunder:150});
  assert.equal(base.damage.length,2);
  assert.ok(t.damage[0]>base.damage[0]);
  assert.equal(t.damage[1],base.damage[1]);
  assert.equal(t.rng,base.rng);
});

test('attribute group preserves actual Dark Knight HP payment and signed damage penalty',()=>{
  const control=elementTrial({trial:false,tradeoff:true,slash:150});
  const enhanced=elementTrial({tradeoff:true,slash:150});
  const debuffed=elementTrial({tradeoff:true,slash:150,loss:.25});
  assert.ok(control.paidHp>0);
  assert.equal(enhanced.paidHp,control.paidHp);
  assert.equal(debuffed.paidHp,control.paidHp);
  assert.ok(Math.abs(debuffed.damage[0]-.75*enhanced.damage[0])<=1);
  assert.equal(enhanced.rng,debuffed.rng);
});

test('攻勢の香：実戦の物理・魔法・弱点部分だけを増幅、耐性・無効は維持',()=>{
  function damage(modeKey, job='warrior', affinity='neutral', mixed=false){
    const c=scene(job);
    c.b.combatFormula=mode();
    c.enemy.immune=[];c.enemy.weak=[];c.enemy.strongWeak=[];c.enemy.resist=[];
    const element=job==='black_mage'?'fire':'slash';
    if(affinity==='weak')c.enemy.weak=[element];
    if(affinity==='strongWeak')c.enemy.strongWeak=[element];
    if(affinity==='resist')c.enemy.resist=[element];
    if(affinity==='immune')c.enemy.immune=[element];
    if(mixed)c.b.allies[0].imbue='thunder';
    if(modeKey)c.b.incenseBuffs={['odmg:'+modeKey]:[modeKey==='weak'?.2:.15,9999]};
    let action={type:'attack',target:0};
    if(job==='black_mage'){
      const id='black_mage_A01';c.member.learned.push(id);c.member.loadout.actions.push(id);
      action={type:'skill',skillId:id,target:0};
    }
    return hit(c,action)[0].damage;
  }
  const ratio=(base,boost,rate)=>assert.ok(Math.abs(boost-base*rate)<=2,base+' -> '+boost+' expected '+rate);
  ratio(damage(),damage('physical'),1.15);
  assert.equal(damage(),damage('magic'));assert.equal(damage(),damage('weak'));
  const mag=damage(null,'black_mage');
  ratio(mag,damage('magic','black_mage'),1.15);
  assert.equal(mag,damage('physical','black_mage'));
  for(const affinity of ['weak','strongWeak'])ratio(damage(null,'warrior',affinity),damage('weak','warrior',affinity),1.2);
  assert.equal(damage(null,'warrior','resist'),damage('weak','warrior','resist'));
  assert.equal(damage('magic','black_mage','immune'),0);
  const mixed=damage(null,'warrior','weak',true),boost=damage('weak','warrior','weak',true);
  assert.ok(boost>mixed&&boost<mixed*1.2);
});
