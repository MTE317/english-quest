import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {maxHp,maxMp,computeStats,canEquip} from '../js/character.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {fixedLoadout} from '../js/fixed-equipment-combat.js';
import {battleStats,createBattle,makeEnemy,setPending,resolvePending,targetKind} from '../js/battle.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot} from '../js/magic-stone-state.js';
import {stoneProcAttempts} from '../js/magic-stone-combat.js';
import {effectiveEvasion,sweepMultiplier,weaponAccuracy} from '../js/weapon-combat-v6.js';
import {enemyAccuracy} from '../js/enemy-accuracy-v6.js';

const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const catalog=data.fixedEquipmentCatalog;
const weapons=catalog.models.filter(m=>m.category==='weapon');
const final=weapons.filter(m=>m.star===12);
const make=(game,model)=>makeFixedEquipmentGear(catalog,game,model.id,0);
const model=(type,series)=>final.find(m=>m.subtype===type&&m.fixed.series_name===series);

test('V6 has 16 kinds, 101 final series and the approved irregular release schedule',()=>{
  assert.equal(new Set(weapons.map(m=>m.subtype)).size,16);
  assert.equal(new Set(weapons.map(m=>m.series)).size,101);
  assert.equal(weapons.filter(m=>!m.fixed.series_name).length,260);
  assert.deepEqual(Array.from({length:12},(_,i)=>weapons.filter(m=>m.star===i+1).length),[39,52,57,63,68,69,70,73,73,74,78,101]);
  assert.equal(final.length,101);
  assert.deepEqual(final.filter(m=>m.fixed.normal_all_pct).map(m=>m.subtype).sort(),['bow','fan','gun','scythe','whip']);
  const game=createNewGame(data,defaultPartySpecs(data)),m=game.party[0];
  m.equip={};
  const initial=computeStats(data,m);
  for(const [series,key] of [['守護剣','def'],['盾刃の大剣','def'],['封護の鎚','res'],['護法杖','res'],['不屈の拳','hp'],['城塞槍','hp']]){
    const row=final.find(x=>x.fixed.series_name===series);
    m.equip.weapon=make(game,row);
    assert.ok(row.qualityBase[0][key]>0 && computeStats(data,m)[key]>initial[key],series);
  }
  m.equip.weapon=make(game,model('fan','霞の扇'));
  assert.equal(fixedLoadout(data,m).eva,5);
  // SPD also contributes to evasion, and this fan carries a speed penalty.
  assert.ok(computeStats(data,m).evasion>initial.evasion);
});

test('enemy placement, grassland and accuracy limits include negative modifiers after the evasion cap',()=>{
  const dragonfly=makeEnemy(data,'wisp_dragonfly',{dungeonId:'map2_sluice_ruins'});
  assert.equal(dragonfly.evasion,.04);
  assert.equal(dragonfly.physicalHit,undefined); // enemy-specific accuracy was retired by plan B
  assert.equal(enemyAccuracy('map1_bounty_oberon',1,'map1_grassland').evasion,0);
  assert.equal(enemyAccuracy('map1_bounty_oberon',1,null).evasion,.03);
  assert.equal(effectiveEvasion(.75,.12,.6),.48);
  assert.equal(effectiveEvasion(.05,.12,.6),0);
  assert.equal(effectiveEvasion(.60,-.05,.6),.60);
  const enemy={evasion:.25};
  assert.equal(weaponAccuracy(enemy,false,-16,1),.92);
  assert.equal(weaponAccuracy(enemy,false,-16),.59);
  assert.equal(weaponAccuracy(enemy,true,-16),0);
  assert.equal(weaponAccuracy(enemy,false,30),1);
  for(const id of ['bind','sleep','freeze']){
    assert.equal(weaponAccuracy({...enemy,statuses:{[id]:1}},false,-16),.84);
  }
});

function fixture(row,count=3,seed=100,poison=false){
  const game=createNewGame(data,defaultPartySpecs(data)),m=game.party[0];
  m.lv=50;m.equip={weapon:make(game,row)};m.loadout={actions:[],passives:[]};m.learned=[];m.persist=[];
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  if(poison)game.magicStoneV1={...emptyMagicStoneState(),nextUid:2,
    instances:[{uid:'ms:1',itemId:'gem_ranged_proc_poison_low',ownerMemberId:m.id,slotIndex:0}]};
  const enemies=Array.from({length:count},()=>Object.assign(makeEnemy(data,'goblin',{lv:1}),{
    hp:100000,maxHp:100000,def:0,res:0,evasion:0,weak:[],strongWeak:[],resist:[],immune:[],statusAffinity:{}}));
  const b=createBattle(data,game,{enemies,seed,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(game)});
  b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};
  return {game,m,b};
}
function strike({game,m,b},skill,correct=true){
  if(skill){m.learned=[skill];m.loadout.actions=[skill];}
  const action=skill?{type:'skill',skillId:skill,target:1}:{type:'attack'};
  setPending(b,action,{});
  const result=resolvePending(data,game,b,correct);
  assert.ok(!result.blocked,result.blocked);
  return b.enemies.map(e=>100000-e.hp);
}

test('all five sweeping weapons skip selection, require both hands and preserve single-target skills',()=>{
  for(const row of final.filter(r=>r.fixed.normal_all_pct)){
    const f=fixture(row);
    assert.equal(row.fixed.hands,2);
    assert.equal(row.fixed.dual_eligible,false);
    assert.equal(canEquip(data,f.m,'offhand',make(f.game,catalog.models.find(r=>r.category==='shield'))).ok,false);
    assert.equal(targetKind(data,{type:'attack'},f.m,f.b),'enemies');
    assert.ok(strike(f).every(d=>d>0),row.id);
  }
  const bow=model('bow','散射弓');
  assert.deepEqual(strike(fixture(bow),'V2-warrior-A01').map(Boolean),[false,true,false]);
  assert.deepEqual([1,2,3,4,6].map(n=>Math.round(sweepMultiplier(65,n)*n*100)),[65,130,165,165,165]);
  const single=strike(fixture(bow,1))[0];
  const group=strike(fixture(bow,3))[0];
  assert.ok(Math.abs(group-single*.55/.65)<2);
});

test('sweeping proc checks unique directly hit survivors once, never replacing immune or retired targets',()=>{
  const enemies=Array.from({length:9},(_,i)=>({hp:1,statuses:{},magicStoneTargetId:String(i)}));
  enemies[1].hp=0;enemies[2].retired=true;enemies[3].statuses.petrify=1;
  enemies[4].statuses.toxic=1;enemies[5].statuses.poison=1;
  const magicStoneRoot={originSkillId:'NORMAL',cm:1,sweepingNormal:true,primaryTargetId:'0',
    stonesSnapshot:[{itemId:'gem_ranged_proc_poison_low'}],startStatusesByTarget:{'6':['poison']},
    intrinsicRolls:[{targetStableId:'7',statusId:'poison'}],
    positiveDirectHits:[...enemies,enemies[8]].map(e=>({targetStableId:e.magicStoneTargetId,damage:1}))};
  const b={enemies,magicStoneRoot};
  assert.deepEqual(stoneProcAttempts(b,null).map(a=>a.target),[0,8]);
  assert.deepEqual(stoneProcAttempts(b,null),[]);
});

test('sweeping proc is reduced after resistance, can reach every index and requires correct answers',()=>{
  const bow=model('bow','散射弓'),counts=[0,0,0];
  for(let seed=1;seed<=80;seed++){
    const f=fixture(bow,3,seed,true);
    strike(f);
    f.b.enemies.forEach((e,i)=>{if(e.statuses.poison)counts[i]++;});
    if(seed<=12){
      const wrong=fixture(bow,3,seed,true);
      strike(wrong,null,false);
      assert.ok(wrong.b.enemies.every(e=>!e.statuses.poison));
    }
  }
  assert.ok(counts.every(n=>n>0&&n<20),counts.join(','));
});

test('series critical is removed before the cap and precise weapons replace the default random spread',()=>{
  const {game,m,b}=fixture(model('katana','超会心'));
  assert.ok(Math.abs(battleStats(data,game,b,0).crit-battleStats(data,game,b,0,true).crit-.12)<1e-8);
  const sample=series=>new Set(Array.from({length:20},(_,i)=>strike(fixture(model('gun',series),1,60+i))[0]));
  assert.ok(sample('精密').size<=2);
  assert.ok(sample('博打').size>10);
});
