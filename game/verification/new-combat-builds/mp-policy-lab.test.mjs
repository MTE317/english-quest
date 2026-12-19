import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { maxHp,maxMp } from '../../js/character.js';
import { createBattle,makeEnemy,skillMp,setPending,resolvePending } from '../../js/battle.js';
import { resolveClassifiedSurcharge,expeditionMpLedger } from './mp-policy-lab.mjs';

const data=await loadLiveData({legacySkillFixtures:true});
const id='black_mage_A01',passive='black_mage_P01',slot=0;
const initial=createNewGame(data,defaultPartySpecs(data).map((s,i)=>i===slot?{...s,job:'black_mage'}:s));
const m=initial.party[slot];
m.lv=10;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
m.learned=[id,passive];m.loadout.actions=[id];m.loadout.passives=[passive];
const baseEnemy=makeEnemy(data,'goblin',{lv:1});
// Constant, neutral non-lethal practice target, not a new enemy master value.
Object.assign(baseEnemy,{hp:100000,maxHp:100000,def:40,res:40,weak:[],strongWeak:[],resist:[],immune:[],evasion:0});
import { AFFIX_V2 } from '../../js/affix-rulebook-v2.js';

function fixture(actor=slot){
  const game=structuredClone(initial);
  game.affixRulesGeneration=AFFIX_V2;
  const battle=createBattle(data,game,{enemies:[structuredClone(baseEnemy)],seed:51});
  battle.round=1;battle.turn={side:'ally',i:actor,bleedProcessed:true};
  return {game,battle};
}

test('classified cap sees the live equipment reader, not a precomputed used rate',()=>{
  const run=(used,review,pickedBoost=true)=>{
    const {game,battle}=fixture();
    const actor=game.party[slot];
    actor.equip.weapon.affixes={MAGIC_DMG:used,ELEM_DMG:15};
    const before=actor.mp;
    const result=resolveClassifiedSurcharge(data,game,battle,{type:'skill',skillId:id,target:0},
      {review,pickedBoost});
    return {result,paid:before-actor.mp,damage:baseEnemy.hp-battle.enemies[0].hp};
  };
  assert.equal(run(40,null).result.executed,false);
  const review={skillId:id,target:0,otherMagicSpecific:'none'};
  const capped=run(40,review), baseline=run(40,review,false), partial=run(30,review);
  assert.equal(capped.result.classification.used,.4);
  assert.equal(capped.result.classification.sources.length,1);
  assert.equal(capped.result.classification.sources[0].slot,'weapon');
  assert.equal(capped.paid,baseline.paid);
  assert.equal(capped.damage,baseline.damage);
  assert.equal(partial.paid,run(30,review,false).paid+6);
  assert(Math.abs(partial.result.use.bonus-.1)<1e-10);
  assert(partial.damage>run(30,review,false).damage);
});

test('across battles, only delivered generated MP draws from the same ledger',()=>{
  const l=expeditionMpLedger([24,56],{ratio:.25});
  assert.equal(l.initial,20);
  const apply=(eventId,kind,request,room,donorMp)=>l.apply({eventId,kind,request,room,donorMp});
  assert.deepEqual(apply('1:cast','generation',40,12),{delivered:12,debit:0,charged:12,remaining:8});
  assert.deepEqual(apply('1:transfer','transfer',30,21,9),{delivered:9,debit:9,charged:0,remaining:8});
  assert.deepEqual(apply('2:normal','normal-exempt',6,1),{delivered:1,debit:0,charged:0,remaining:8});
  assert.deepEqual(apply('2:cast','generation',35,20),{delivered:8,debit:0,charged:8,remaining:0});
  assert.deepEqual(apply('3:cast','generation',1,1),{delivered:0,debit:0,charged:0,remaining:0});
  assert.throws(()=>apply('2:cast','generation',1,1),/duplicate/);
  assert.throws(()=>apply('4:unknown','item',1,1),/unknown/);
});

test('engine Bard transfer is debit-conserving; normal correct recovery is a separate source',()=>{
  const {game,battle}=fixture();
  const caster=game.party[0],recipient=game.party[1], id='bard_A05', skill=data.skills.get(id);
  caster.learned.push(id);caster.loadout.actions.push(id);
  recipient.mp=1;
  const fee=skillMp(data,caster,skill,{battle,actor:0}),totalBefore=caster.mp+recipient.mp;
  setPending(battle,{type:'skill',skillId:id,target:1},{wordId:'mp-transfer-lab'});
  assert(!resolvePending(data,game,battle,true)?.blocked);
  assert(recipient.mp>1);
  assert.equal(caster.mp+recipient.mp,totalBefore-fee);
  const mpBefore=caster.mp;
  battle.turn={side:'ally',i:0,bleedProcessed:true};
  setPending(battle,{type:'attack',target:0},{wordId:'mp-normal-lab'});
  resolvePending(data,game,battle,true);
  assert.equal(caster.mp-mpBefore,Math.min(maxMp(data,caster)-mpBefore,
    Math.ceil(maxMp(data,caster)*data.balance.mp_rules.normal_attack_regen_rate)));
});

test('known conditional magic refuses an equipment-only classification',()=>{
  const {game,battle}=fixture();
  const mage=game.party[0];
  mage.learned.push('witch_P03');mage.loadout.passives.push('witch_P03');
  const result=resolveClassifiedSurcharge(data,game,battle,{type:'skill',skillId:id,target:0},
    {review:{skillId:id,target:0,otherMagicSpecific:'none'}});
  assert.equal(result.executed,false);
  assert.match(result.classification.reason,/outside the audited subset/);
  assert.equal(battle.pending,null);
});
