import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { maxHp,maxMp } from '../js/character.js';
import { createBattle, makeEnemy, setPending, resolvePending, nextTurn, collectBattleHits,
  enemyStatusChance, allyStatusChance, STATUS_TIERS } from '../js/battle.js';
import { emptyMagicStoneState, expeditionMagicStoneSnapshot, validateMagicStoneLoadout,
  magicStoneProgressStar } from '../js/magic-stone-state.js';
import { magicStoneCatalog } from '../js/magic-stone-catalog.js';
import { makeRare } from '../js/rare-species.js';

const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const bleedSkill='V2-warrior-A05',dotPassive='V2-hexer-P03';

function build(star,items,{passive=false,boss=false,seed=7}={}) {
  const g=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
  if(star>1){
    const n=data.worldRoutes.nodes.find(n=>n.rank===star&&data.worldDiscovery.kindByKey[n.key]==='main');
    assert.ok(n,'missing main at ★'+star);
    g.worldJourney.seen.push(n.key);
    const stone=data.worldRoutes.stones.find(x=>(x.region??1)===(n.region??1));
    if(!g.worldJourney.stones.includes(stone.id))g.worldJourney.stones.push(stone.id);
  }
  assert.equal(magicStoneProgressStar(data,g),star);
  const m=g.party[0];
  m.lv=star*10;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  m.learned=[bleedSkill,...(passive?[dotPassive]:[])];
  m.visitedJobs=[...new Set([...m.visitedJobs,'hexer'])];g.unlockedJobs=[...new Set([...g.unlockedJobs,'hexer'])];
  m.loadout={actions:[bleedSkill],passives:passive?[dotPassive]:[],ultimate:[]};
  g.magicStoneV1={...emptyMagicStoneState(),nextUid:items.length+1,
    instances:items.map((itemId,i)=>({uid:'ms:'+(i+1),itemId,ownerMemberId:m.id,slotIndex:i}))};
  const e=Object.assign(makeEnemy(data,'goblin',{lv:1}),{hp:1e8,maxHp:1e8,def:0,res:0,evasion:0,statusAffinity:{},boss,
    strongWeak:[],weak:[],resist:[],immune:[]});
  const b=createBattle(data,g,{enemies:[e],seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(g)});
  assert.equal(Boolean(b.magicStoneLoadouts),Boolean(items.length));
  return {g,m,b,e};
}

function attack(f,skill=null,correct=true){
  f.b.round=1;f.b.turn={side:'ally',i:0,bleedProcessed:true};
  setPending(f.b,skill?{type:'skill',skillId:skill,target:0}:{type:'attack',target:0},{});
  assert.equal(resolvePending(data,f.g,f.b,correct).blocked,undefined);
}

test('phase B/C: 285 status stones × 12 levels validate personal capacity; all affinity, immunity and boss control boundaries',()=>{
  const proc=magicStoneCatalog.listItems().filter(s=>s.exclusive==='proc');
  assert.equal(proc.length,285);
  const control=new Set(['sleep','freeze','stun','paralysis','petrify','confusion','charm']);
  let checks=0;
  for(const item of proc){
    const inst={uid:'ms:1',itemId:item.itemId,slotIndex:0};
    for(let star=1;star<=12;star++){
      const level=star*10;
      if(level < (item.cost===1?1:item.cost===2?20:40))
        assert.throws(()=>validateMagicStoneLoadout([inst],{level,group:item.group}),/容量/);
      else assert.equal(validateMagicStoneLoadout([inst],{level,group:item.group}).used,item.cost);
      for(const [tier,mul] of Object.entries(STATUS_TIERS))for(const boss of [false,true])for(const blocked of [false,true]){
        const id=item.target,isControl=control.has(id),enemy={boss,statusAffinity:{[id]:tier},
          statusHits:{[id]:blocked?1:0},controlGuardUntil:blocked?2:0};
        let rate=item.value/100*mul;
        if(boss&&id==='taunt')rate=item.value/100*Math.max(1,mul)*.9;
        else if(boss&&id==='doom')rate=0;
        else if(boss&&isControl)rate=blocked?0:rate*.45;
        else if(boss)rate*=.75;
        const cap=boss&&id==='taunt'?1:id==='fear'?(boss?.35:.60):id==='stun'?(boss?.40:.75):.95;
        assert.ok(Math.abs(enemyStatusChance(data,enemy,2,id,item.value/100,isControl)-Math.min(cap,rate))<1e-9,
          [star,item.itemId,tier,boss,blocked].join(' '));
        checks++;
      }
    }
  }
  assert.equal(checks,68400);
});

test('phase B/C: 19 proc families, 3 grades through the real selected-normal action gives no wrong-answer or immune proc',()=>{
  for(const item of magicStoneCatalog.listItems().filter(s=>s.exclusive==='proc'&&s.group==='blade')){
    const {target:id,itemId,unlockStar}=item;
    let seen=false;
    for(let seed=1;seed<=32;seed++){
      const f=build(unlockStar,[itemId],{seed});
      f.e.statusAffinity[id]='★';
      attack(f);
      if(f.e.statuses[id]){
        assert.equal(f.e.statuses[id].actor,0,itemId);
        assert.equal(f.e.statusHits[id],1,itemId);
        seen=true;
        break;
      }
    }
    assert.ok(seen,itemId);
    for(const [wrong,immune] of [[true,false],[false,true]]){
      const f=build(unlockStar,[itemId],{seed:7});
      f.e.statusAffinity[id]=immune?'×':'★';
      attack(f,null,!wrong);
      assert.equal(f.e.statuses[id],undefined,itemId);
    }
  }
});

test('all fixed starter actors at Lv1 and ★ anchor Lv10–120: status susceptibility remains finite and 100% resistance is zero',()=>{
  for(const lv of [1,...Array.from({length:12},(_,i)=>(i+1)*10)]){
    const f=build(Math.ceil(lv/10),[]);
    for(const [i,m] of f.g.party.entries()){
      m.lv=lv;
      for(const id of data.statusEffects.keys()){
        const input=.5;
        const rate=allyStatusChance(data,f.g,f.b,i,id,input);
        assert.ok(rate>=0&&rate<=1&&Number.isFinite(rate));
        f.b.partyBuffs['sres:すべて']=[1,3];
        assert.equal(allyStatusChance(data,f.g,f.b,i,id,input),0);
        delete f.b.partyBuffs['sres:すべて'];
      }
    }
  }
});

test('継続ダメージ強化は出血にも適用し侵蝕は一度だけ、所有者を計測して巡上限を守る',()=>{
  function measure({passive=false,stone=false,boss=false,poison=false}){
    for(let seed=1;seed<=60;seed++){
      const f=build(3,stone?['gem_all_dot_power_low']:[],{seed,passive,boss});
      f.e.statusAffinity.bleed='★';
      attack(f,bleedSkill);
      if(!f.e.statuses.bleed)continue;
      f.e.maxHp=1000;f.e.hp=1000;
      if(poison)f.e.statuses.poison={turns:3,n:1,actor:0,potency:1};
      // Keep the actual enemy turn path and deterministic damage telemetry.
      f.b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];
      const hits=collectBattleHits(f.b,()=>nextTurn(data,f.g,f.b));
      const damage=hits.filter(h=>h.target.side==='enemy').reduce((n,h)=>n+h.damage,0);
      for(const hit of hits.filter(h=>h.target.side==='enemy'))assert.deepEqual(hit.source,{side:'ally',i:0});
      if(stone){
        assert.equal(f.e.statuses.bleed.stoneDot.bonus,.07);
        assert.ok(Math.abs(f.e.statuses.bleed.potency-(passive?1.37:1.07))<1e-9);
      }
      return damage;
    }
    assert.fail('出血技能が発動しない');
  }
  assert.equal(measure({}),80);
  assert.equal(measure({passive:true}),104);
  assert.equal(measure({stone:true}),86);
  assert.equal(measure({passive:true,stone:true}),110);
  assert.equal(measure({passive:true,stone:true,boss:true}),71);
  assert.equal(measure({passive:true,stone:true,poison:true}),120);
});


test('希少種も行動時に出血し、行動不能では受けず、致死出血なら逃走しない',()=>{
  for(const [hp,sleep,expected] of [[1000,false,80],[1000,true,0],[1,false,1]]){
    const f=build(1,[]);
    const rare=makeRare('map1_hill');
    assert.notEqual(rare.statusAffinity.bleed,'×');
    rare.maxHp=1000;rare.hp=hp;
    rare.statuses={bleed:{turns:3,n:1,actor:0,potency:1},bind:{turns:2}};
    if(sleep)rare.statuses.sleep={turns:2};
    f.b.enemies=[rare];
    if(hp===1)delete rare.statuses.bind;
    f.b.round=1;
    f.b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];
    const actions=[];
    const hits=collectBattleHits(f.b,()=>nextTurn(data,f.g,f.b,{onEnemyAction:(...a)=>actions.push(a)}));
    assert.equal(rare.hp,hp-expected);
    const bleed=hits.filter(h=>h.target.side==='enemy');
    assert.equal(bleed.reduce((sum,h)=>sum+h.damage,0),expected);
    if(expected)assert.deepEqual(bleed[0].source,{side:'ally',i:0});
    if(sleep||hp===1)assert.equal(actions.length,0);
    else assert.equal(actions.length,1);
    assert.equal(rare.fled,undefined);
    if(hp===1)assert.equal(f.b.result,'win');
  }
});

test('再付与では侵蝕の確定値と通常DoTの実効威力を比較し、弱化・倍率の二重適用を防ぐ',()=>{
  function landedSeed({passive,stone}){
    const ids=stone?['gem_all_dot_power_low']:[];
    for(let seed=1;seed<=60;seed++){
      const f=build(3,ids,{seed,passive});
      f.e.statusAffinity.bleed='★';
      attack(f,bleedSkill);
      if(f.e.statuses.bleed)return seed;
    }
    assert.fail('再付与用発動シードなし');
  }
  function compare({passive,stone,oldPassive,oldStone,accept}){
    const f=build(3,stone?['gem_all_dot_power_low']:[],{seed:landedSeed({passive,stone}),passive});
    const prior=f.g.party[1];
    if(oldPassive){
      prior.learned.push(dotPassive);
      prior.visitedJobs.push('hexer');
      prior.loadout.passives.push(dotPassive);
    }
    const old={turns:2,n:1,actor:1,potency:oldStone?(oldPassive?1.37:1.07):1,
      ...(oldStone?{stoneDot:{base:1,bonus:.07}}:{})};
    f.e.statuses.bleed=structuredClone(old);
    f.e.statusAffinity.bleed='★';
    attack(f,bleedSkill);
    if(!accept){
      assert.deepEqual(f.e.statuses.bleed,old);
      return;
    }
    assert.equal(f.e.statuses.bleed.actor,0);
    // New ordinary state must not retain the old already-adjusted stone number.
    assert.equal(f.e.statuses.bleed.potency,stone?(passive?1.37:1.07):1);
    assert.equal(Boolean(f.e.statuses.bleed.stoneDot),stone);
    f.e.maxHp=1000;f.e.hp=1000;
    f.b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];
    const hits=collectBattleHits(f.b,()=>nextTurn(data,f.g,f.b));
    const damage=hits.filter(h=>h.target.side==='enemy').reduce((n,h)=>n+h.damage,0);
    assert.equal(damage,Math.round(80*((passive?1.3:1)+(stone?.07:0))));
  }
  compare({passive:false,stone:true,oldPassive:true,oldStone:false,accept:false});
  compare({passive:true,stone:false,oldPassive:false,oldStone:true,accept:true});
  compare({passive:true,stone:false,oldPassive:true,oldStone:true,accept:false});
  compare({passive:false,stone:true,oldPassive:false,oldStone:false,accept:true});
});
