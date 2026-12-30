import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {maxHp,maxMp,gearDef} from '../js/character.js';
import {changeJob,jobWeightPlan,learnAndEquipSkill,effectiveSkill} from '../js/growth.js';
import {createBattle,makeEnemy,setPending,resolvePending,skillMp,battleStats} from '../js/battle.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot} from '../js/magic-stone-state.js';
import {magicStoneCatalog as stones} from '../js/magic-stone-catalog.js';
import {GUARD_ROWS,GUARD_EFFECTS} from '../js/magic-stone-skill-guard-data-v895.js';
import {GUARD_ROWS as PREVIOUS_GUARD_ROWS} from '../js/magic-stone-skill-guard-data-v885.js';
import {GUARD_ROWS as CACHED_GUARD_ROWS,GUARD_EFFECTS as CACHED_GUARD_EFFECTS} from '../js/magic-stone-skill-guard-data.js';
import {magicStoneGuard} from '../js/magic-stone-skill-guards.js';

const data=await loadPublicGameData();
const fixture=(id,{effects=[],seed=110,count=2}={})=>{
  const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true}),actor=5,m=game.party[actor],s=data.skills.get(id);
  if(m.job!==s.job){
    game.unlockedJobs=[s.job];
    const plan=jobWeightPlan(data,m,s.job);changeJob(data,game,actor,s.job,{removeUids:plan?.removed.map(g=>g.uid)??[]});
  }
  m.lv=40;m.ap=9999;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  learnAndEquipSkill(data,m,id);
  assert(m.equip.weapon);
  const group=stones.weaponGroup(gearDef(data,m.equip.weapon).kind);
  const instances=effects.map((effect,i)=>{
    const def=stones.effect(effect),itemId=`gem_${def.group_specific?group:'all'}_${effect}_high`;
    assert(stones.item(itemId));
    return {uid:'ms:'+(i+1),itemId,ownerMemberId:m.id,slotIndex:i};
  });
  game.magicStoneV1={...emptyMagicStoneState(),nextUid:instances.length+1,instances};
  const enemies=Array.from({length:count},()=>Object.assign(makeEnemy(data,'goblin',{lv:1}),{
    hp:100000,maxHp:100000,def:0,res:0,evasion:0,weak:[],strongWeak:[],resist:[],immune:[],statusAffinity:{}}));
  const b=createBattle(data,game,{enemies,seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(game)});
  assert.equal(Boolean(b.magicStoneLoadouts),effects.length>0);
  b.round=1;b.queue=[{side:'ally',i:0}];b.turn={side:'ally',i:actor,bleedProcessed:true};
  return {id,game,m,s,actor,b,enemies};
};
function act(f,action={}){
  const {id,b,game}=f;
  setPending(b,{type:'skill',skillId:id,target:0,...action},{});
  const r=resolvePending(data,game,b,true);
  assert.ok(!r.blocked,r.blocked);
  assert.equal(b.magicStoneRoot,undefined);
  return b.enemies.map(e=>100000-e.hp);
}
test('guard table covers all 895 actual current skills and NORMAL, 66 effect columns; new rows fail closed for indirect/passive effects',()=>{
  assert.equal(data.skills.size,895);
  assert.equal(GUARD_EFFECTS.length,66);
  assert.equal(Object.keys(GUARD_ROWS).length,896);
  assert.deepEqual(new Set(Object.keys(GUARD_ROWS)),new Set(['NORMAL',...data.skills.keys()]));
  for(const s of data.skills.values())if(s.kind==='passive')for(const ef of GUARD_EFFECTS)assert.equal(magicStoneGuard(s.id,ef),'P',s.id+':'+ef);
  const script=fileURLToPath(new URL('../../tools/generate_magic_stone_foundation_v1.py',import.meta.url));
  execFileSync('python3',[script,'--check']);
  for(const id of ['V2-puppeteer-A90','V2-machinist-A90','V2-apothecary-A90','V2-druid-A90','V2-saint-A90']){
    assert.equal(magicStoneGuard(id,'support_mp'),'MP');
    for(const ef of ['atk_magic','atk_weapon_skill','proc_poison','dot_power','support_heal','support_shield'])assert.equal(magicStoneGuard(id,ef),'N',id+':'+ef);
  }
});
test('A91 three real magic attacks receive corresponding damage/MP stones; physical-only and unrelated elements stay inert',()=>{
  for(const [id,element] of [['V2-black_mage-A91','thunder'],['V2-witch-A91','ice'],['V2-shrine_maiden-A91','light']]){
    const action=id.includes('shrine_maiden')?{targets:[0,1]}:{};
    let landed=0;
    for(const seed of [110,111,112]){
      const a=fixture(id,{seed}),f=fixture(id,{seed,effects:[`elem_${element}`]}),power=fixture(id,{seed,effects:['atk_magic']}),wrong=fixture(id,{seed,effects:['atk_weapon_skill']}),unrelated=fixture(id,{seed,effects:['elem_dark']});
      const base=act(a,action),match=act(f,action),boost=act(power,action),denied=act(wrong,action),other=act(unrelated,action);
      assert.deepEqual(denied,base,id);assert.deepEqual(other,base,id);
      for(const [i,damage] of base.entries())if(damage>0){landed++;assert(match[i]>damage,`${id}:${seed}:${damage}:${match[i]}`);assert(boost[i]>damage);}
      if(process.env.STONE_GUARD_AUDIT==='1')console.log(JSON.stringify({id,seed,base,matching:match,attackMagic:boost,denied,unrelated:other}));
      assert.equal(a.b.rng,f.b.rng);assert.equal(a.b.rng,power.b.rng);
    }
    assert(landed>0,id);
    const a=fixture(id),f=fixture(id,{effects:['support_mp']});
    const base=skillMp(data,a.m,a.s,{battle:a.b,actor:a.actor}),reduced=skillMp(data,f.m,f.s,{battle:f.b,actor:f.actor});
    assert(reduced<base,`${id}: ${reduced} >= ${base}`);
    const before=f.m.mp;act(f,action);assert.equal(before-f.m.mp,reduced);
  }
});
test('new skill direct support heals, creates barriers and stat buffs; consumed HoT/revival cannot re-amplify',()=>{
  const a=fixture('V2-white_mage-A90'),b=fixture(a.id,{effects:['support_heal']});
  for(const f of [a,b])for(const t of [0,1]){f.game.party[t].lv=40;f.game.party[t].hp=1;}
  for(const f of [a,b])act(f,{target:0,secondaryTarget:1});
  for(const i of [0,1])assert(b.game.party[i].hp>a.game.party[i].hp);
  const p=fixture('V2-paladin-A90'),q=fixture(p.id,{effects:['support_shield']});
  for(const f of [p,q]){f.game.party[0].lv=40;f.game.party[0].hp=maxHp(data,f.game.party[0]);act(f);}
  assert(q.b.allies[0].masterEffects.blessing.shield>p.b.allies[0].masterEffects.blessing.shield);
  const c=fixture('V2-dancer-A90'),d=fixture(c.id,{effects:['support_buff']});
  for(const f of [c,d])act(f,{target:0,secondaryTarget:1});
  assert(d.b.allies[0].masterEffects[c.id].values.def>c.b.allies[0].masterEffects[c.id].values.def);
  assert(d.b.allies[1].masterEffects[c.id].values.str>c.b.allies[1].masterEffects[c.id].values.str);
});
test('paired new magic proc is one actual primary target only; unrelated physical stone cannot create another roll',()=>{
  let successes=0;
  for(const seed of [100,101,102,103,104,105]){
    const f=fixture('V2-shrine_maiden-A91',{seed,effects:['proc_poison']});
    for(const enemy of f.enemies)enemy.statusAffinity.poison='◎';
    act(f,{target:0,targets:[0,1]});
    if(f.enemies[0].statuses.poison)successes++;
    assert.equal(f.enemies[1].statuses.poison,undefined);
    assert((f.enemies[0].statusHits.poison??0)<=1);
  }
  assert(successes>0);
});
test('paired intrinsic seal/silence use the authored status stone without a direct attack or proc',()=>{
  let improved=0;
  for(let seed=100;seed<120;seed++){
    const a=fixture('V2-onmyoji-A90',{seed}),b=fixture(a.id,{seed,effects:['status_rate']}),denied=fixture(a.id,{seed,effects:['proc_poison']});
    for(const f of [a,b,denied])act(f,{target:0,secondaryTarget:1});
    assert.deepEqual(denied.enemies.map(e=>e.statuses),a.enemies.map(e=>e.statuses));
    for(const [i,key] of [[0,'seal'],[1,'silence']]){
      assert(!a.enemies[i].statuses[key]||b.enemies[i].statuses[key]);
      if(!a.enemies[i].statuses[key]&&b.enemies[i].statuses[key])improved++;
      assert.equal(b.enemies[i].hp,100000);
    }
  }
  assert(improved>0);
});

test('previous cached guard URL retains the exact 851-row table; current URL extends it',()=>{
  assert.equal(Object.keys(CACHED_GUARD_ROWS).length,851);
  assert.deepEqual(CACHED_GUARD_EFFECTS,GUARD_EFFECTS);
  for(const [id,row] of Object.entries(CACHED_GUARD_ROWS))assert.equal(PREVIOUS_GUARD_ROWS[id],row,id);
  for(const [id,row] of Object.entries(PREVIOUS_GUARD_ROWS))if(!['V2-pirate-A04','V2-druid-A09'].includes(id))assert.equal(GUARD_ROWS[id],row,id);
});

test('STEP4の追加10技は各Lvで習得・MP・威力・命中・属性が合意値になる',()=>{
  const expected=[
    ['elementalist-A92','wind',2.65,-5,16],['summoner-A92','water',2.55,0,16],
    ['onmyoji-A92','light',2.70,-10,14],['black_mage-A92','thunder',2.70,-10,14],
    ['warrior-A92','slash',1.80,12,7],['druid-A92','water',1.65,10,10],
    ['monk-A92','blunt',2.10,0,12],['alchemist-A92','water,ice',1.80,0,11],
    ['alchemist-A93','wind,thunder',1.80,10,10],['strategist-A92','',undefined,undefined,9],
  ];
  const m=createNewGame(data,defaultPartySpecs(data)).party[0];
  for(const [suffix,els,power,hit,mp] of expected){
    const s=data.skills.get('V2-'+suffix);
    assert.equal(s.apToLearn,50,s.id);assert.equal(s.cost,2,s.id);
    assert.deepEqual(s.effect.levels.map(x=>x.ap),[20,30,40,60],s.id);
    assert.equal(s.effect.optional_mastery,true,s.id);
    const lv=effectiveSkill(data,m,s,{level:5});
    assert.equal(lv.mp,mp,s.id);assert.equal(lv.elements.join(','),els,s.id);
    if(power!==undefined){assert.equal(lv.effect.m,power,s.id);assert.deepEqual(lv.effect.hitPoints,[hit],s.id);}
  }
  const r=(id,level=5)=>effectiveSkill(data,m,data.skills.get('V2-'+id),{level}).effect;
  assert.deepEqual(r('druid-A92').st,['weaken',.5]);
  assert.deepEqual(r('druid-A92',1).st,['weaken',.3]);
  assert.equal(r('druid-A92').status_turns,3);
  assert.deepEqual(r('necromancer-A06').st,['weaken',.75]);
  assert.deepEqual(r('hunter-A07').st,['stun',.30]);
  assert.equal(r('hunter-P03').rules.bow_skill_mp_save,.15);
  assert.equal(r('hunter-P03').rules.condition_damage,undefined);
  assert.equal(r('bounty_hunter-P05').rules.condition_damage,undefined);
  assert.equal(r('bounty_hunter-A08').rules.skill_multiplier_when.when,'bounty_mark');
  assert.deepEqual(r('alchemist-A92').rules.attack_after.debuff,{mag:.15});
  assert.equal(r('strategist-A92').rules.tactics_order.rate,.45);
  assert.equal(magicStoneGuard('V2-druid-A92','proc_weaken'),'T0');
  assert.equal(magicStoneGuard('V2-alchemist-A92','elem_water'),'M');
  assert.equal(magicStoneGuard('V2-alchemist-A92','elem_ice'),'M');
});

test('STEP4新規攻撃は戦闘で単体に届き、術力号令は対象の魔力を上げる',()=>{
  for(const id of ['elementalist-A92','summoner-A92','onmyoji-A92','black_mage-A92','warrior-A92',
    'druid-A92','monk-A92','alchemist-A92','alchemist-A93']){
    let landed=0;
    for(const seed of [110,111,112]){
      const f=fixture('V2-'+id,{seed});
      const d=act(f);
      if(d[0]>0)landed++;
      assert.equal(d[1],0,id);
    }
    assert(landed>0,id);
  }
  const f=fixture('V2-strategist-A92');
  act(f);
  assert(f.b.allies[0].masterEffects[f.id].values.mag>=.30);
  assert.equal(f.b.allies[1].masterEffects[f.id],undefined);
});
test('氷砕撃は凍結中の敵に追加威力を得て凍結を解除する',()=>{
  let landed=0;
  for(const seed of [110,111,112]){
    const a=fixture('V2-monk-A92',{seed}),b=fixture(a.id,{seed});
    b.b.enemies[0].statuses.freeze={turns:2};
    const normal=act(a)[0],frozen=act(b)[0];
    if(normal>0&&frozen>0){
      assert(frozen>normal);
      assert.equal(b.b.enemies[0].statuses.freeze,undefined);
      landed++;
    }
  }
  assert(landed>0);
});

test('再配置した魔力漏出と防御低下は選択対象だけに作用する',()=>{
  let leaks=0,down=0;
  for(const seed of [110,111,112,113,114,115]){
    const ghost=fixture('V2-necromancer-A06',{seed});
    ghost.b.allies[ghost.actor].soul=1;
    act(ghost);
    if(ghost.b.enemies[0].statuses.weaken){leaks++;assert.equal(ghost.b.enemies[0].statuses.weaken.turns,3);}
    assert.equal(ghost.b.enemies[0].statuses.bind,undefined);
    const shot=fixture('V2-pirate-A04',{seed,count:5});
    act(shot,{targets:[0,1,2,3]});
    for(const enemy of shot.b.enemies.slice(0,4)){
      const debuff=enemy.masterDebuffs?.[shot.id+':def'];
      if(debuff)down++;
      assert.equal(enemy.statuses.fear,undefined);
    }
    assert.equal(shot.b.enemies[4].masterDebuffs?.[shot.id+':def'],undefined);
  }
  assert(leaks>0);assert(down>0);
});
test('幸運の札の運上昇を実際の会心率と異常耐性にも反映する',()=>{
  const f=fixture('V2-gambler-A09');
  const before=battleStats(data,f.game,f.b,f.actor);
  act(f,{target:f.actor});
  const after=battleStats(data,f.game,f.b,f.actor);
  assert(after.luk>before.luk);
  assert(after.crit>before.crit);
  assert(after.statusResist>before.statusResist);
});
