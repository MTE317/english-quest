import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { maxHp } from '../../js/character.js';
import { allyStatusChance, collectBattleHits, makeEnemy, nextTurn, resolvePending, setPending } from '../../js/battle.js';
import { redesignChoices } from '../../js/enemy-actions-v2.js';
import { BOSS_ID,DUNGEON_ID,createSylvanLab } from './sylvan-authored-lab.mjs';

const data=await loadLiveData();
const vitals=[0,1,2,3,4,5];
const fx=(mode='authored',seed=1)=>{
  const game=createNewGame(data,defaultPartySpecs(data));
  for(const m of game.party){m.lv=60;m.hp=maxHp(data,m);}
  const b=createSylvanLab(data,game,{verification:true,mode,seed});
  b.round=1;
  const e=b.enemies[0];
  return {game,b,e};
};
function turn(c, round, seed) {
  c.b.round=round;c.b.rng=seed;c.b.turn=null;
  c.b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  const names=[];
  const hits=collectBattleHits(c.b,()=>nextTurn(data,c.game,c.b,{onEnemyAction:(i,name)=>names.push(name)}),{recoveries:true});
  return {names,hits};
}
const keys=(c,eligible=vitals)=>redesignChoices(data,c.game,c.b,0,eligible,maxHp).map(x=>x.skill.id);
const seeds=Array.from({length:4096},(_,i)=>Math.imul(i+1,0x9e3779b1)>>>0);

test('prototype is gated, preserving battle stats, rewards, affinity and live profile',()=>{
  const live=fx('live').e;
  assert.throws(()=>createSylvanLab(data,fx().game,{mode:'authored'}),/explicit verification/);
  const trial=fx().e;
  assert.notDeepEqual(trial.skillProfile,live.skillProfile);
  const {skillProfile:a,...liveRest}=live;
  const {skillProfile:b,...trialRest}=trial;
  assert.deepEqual(trialRest,liveRest);
  assert.deepEqual(a,makeEnemy(data,BOSS_ID,{boss:true,dungeonId:DUNGEON_ID}).skillProfile);
  assert.equal(b.skills[1].ailments[0].rate,.45);
});

test('eligible weights, minimum target count, DEF buff, 60% boundary, curse and silence gates',()=>{
  const c=fx();
  c.e.maxHp=1000;c.e.hp=601;
  assert.deepEqual(keys(c),['basic','roots','bark']);
  assert.deepEqual(keys(c,[0]),['basic','bark']);
  c.e.hp=600;
  assert.deepEqual(keys(c),['basic','roots','bark','regrowth']);
  assert.deepEqual(c.e.skillProfile.skills.map(s=>s.weight),[40,25,15,20]);
  c.e.buffs.def=[.25,2];
  assert.deepEqual(keys(c),['basic','roots','regrowth']);
  c.e.statuses.curse={turns:4};
  assert.deepEqual(keys(c),['basic','roots']);
  delete c.e.statuses.curse;
  c.e.statuses.silence={turns:3};
  assert.deepEqual(keys(c),['basic','roots']);
  delete c.e.statuses.silence;
  c.e.mp=5;
  assert.deepEqual(keys(c),['basic','roots']);
});

test('real turn heals 15% twice at most, spends MP, and cooldown is three skipped rounds',()=>{
  const probe=seed=>{
    const c=fx();c.e.hp=Math.floor(c.e.maxHp*.30);
    return turn(c,1,seed).names[0]==='生命の芽吹き';
  };
  const seed=seeds.find(probe);
  assert.notEqual(seed,undefined);
  const c=fx();c.e.hp=Math.floor(c.e.maxHp*.30);
  const initial=c.e.hp;
  const amt=Math.round(c.e.maxHp*.15),mp=c.e.mp;
  assert.equal(turn(c,1,seed).names[0],'生命の芽吹き');
  assert.equal(c.e.hp,initial+amt);
  assert.equal(c.e.mp,mp-6);
  assert.equal(c.e.skillReadyRound.regrowth,5);
  for(const r of [2,3,4]) {c.b.round=r;assert(!keys(c).includes('regrowth'));}
  assert.equal(turn(c,5,seed).names[0],'生命の芽吹き');
  assert.equal(c.e.hp,initial+2*amt);
  assert.equal(c.e.skillUses.regrowth,2);
  assert.equal(c.e.mp,mp-12);
  c.e.hp=initial;c.b.round=9;
  assert(!keys(c).includes('regrowth'));
  assert.notEqual(turn(c,9,seed).names[0],'生命の芽吹き');
  for (const status of ['curse','silence']) {
    const block=fx();block.e.hp=initial;block.e.statuses[status]={turns:4};
    assert.notEqual(turn(block,1,seed).names[0],'生命の芽吹き');
    assert.equal(block.e.hp,initial);
  }
});

test('actual root attack uses three distinct allies and applied Bind lasts two target actions',()=>{
  let roots=0,landed=0,bound=0,barks=0,expectedBind=0,verifiedDuration=false;
  const openingRates={};
  for(const seed of seeds.slice(0,512)) {
    const c=fx();
    c.e.hp=Math.floor(c.e.maxHp*.60);
    const {names,hits}=turn(c,1,seed);
    const name=names[0];
    openingRates[name]=(openingRates[name]??0)+1;
    if(name==='深緑の樹皮'){
      barks++;
      assert.deepEqual(c.e.buffs.def,[.25,3]);
      assert.equal(c.e.skillReadyRound.bark,5);
    }
    if(name!=='森王の根')continue;
    roots++;
    const targets=hits.filter(x=>x.target.side==='ally'&&x.damage>0).map(x=>x.target.i);
    assert.equal(new Set(targets).size,targets.length);
    assert(targets.length<=3);
    landed+=targets.length;
    expectedBind+=targets.reduce((sum,i)=>sum+allyStatusChance(data,c.game,c.b,i,'bind',.45),0);
    c.b.allies.forEach((a,i)=>{
      if(!a.statuses.bind)return;
      bound++;assert(targets.includes(i));assert.equal(a.statuses.bind.turns,2);
      if(verifiedDuration)return;
      for(const remaining of [1,0]){
        c.b.turn={side:'ally',i,bleedProcessed:true};
        c.b.queue=[{side:'ally',i:(i+1)%6}];
        setPending(c.b,{type:'redesignGuard'},{wordId:'bind-duration'});
        assert(!resolvePending(data,c.game,c.b,true)?.blocked);
        assert.equal(a.statuses.bind?.turns??0,remaining);
      }
      verifiedDuration=true;
    });
    assert.equal(c.e.skillReadyRound.roots,4);
  }
  assert(roots>100 && barks>50 && landed>300);
  assert(verifiedDuration);
  assert(Math.abs(bound-expectedBind)/landed<.075,JSON.stringify({bound,landed,expectedBind}));
  for (const [name,relative] of [['森王の拳',.4],['森王の根',.25],['深緑の樹皮',.15],['生命の芽吹き',.2]])
    assert(Math.abs(openingRates[name]/512-relative)<.06,{name,openingRates});
});
