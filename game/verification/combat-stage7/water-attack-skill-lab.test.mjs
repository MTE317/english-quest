import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp} from '../../js/character.js';
import {makeEnemy,nextTurn,skillMp} from '../../js/battle.js';
import {equipStage7,purchaseStage7,stage7Options,startStage7Battle} from './runtime.mjs';
import {createTimedSupportLab} from "./timed-support-skill-lab.mjs";
import {createWaterAttackLab,resolveWaterAttackLab,FLOOD_ID,TORRENT_ID} from './water-attack-skill-lab.mjs';

const master=JSON.parse(execFileSync('python3',[new URL('./master.py',import.meta.url).pathname],
  {encoding:'utf8',maxBuffer:16*1024*1024}));
const base=await loadLiveData({legacySkillFixtures:true});
const fresh=()=>createNewGame(base,defaultPartySpecs(base));
const create=(opt={})=>createWaterAttackLab(base,fresh(),{verification:true,master,...opt});
const mk=(data,a={})=>Object.assign(makeEnemy(data,'slime',{lv:10}),{
  maxHp:99999,hp:99999,weak:[],strongWeak:[],resist:[],immune:[],evasion:0,statusAffinity:{},...a});

function setup(id,{lv=1,seed=13,enemyMods=[{},{}]}={}){
  const ses=create(),{data,game}=ses,m=game.party[0];
  m.job=data.skills.get(id).job;
  m.visitedJobs=[m.job];m.lv=30;m.equip={};m.ap=110;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  const paid=[purchaseStage7(ses,m,id)];
  for(let i=1;i<lv;i++)paid.push(purchaseStage7(ses,m,id,{upgrade:true}));
  equipStage7(ses,m,id);
  const b=startStage7Battle(ses,{seed,enemies:enemyMods.map(x=>mk(data,x))});
  b.round=2;b.queue=[];b.turn={side:'ally',i:0};
  return {ses,data,game,m,b,paid,id};
}

function cast(f,{correct=true,override={}}={}){
  const {ses,data,m,b,id}=f;
  const opt=stage7Options(ses,b,0).skills.find(x=>x.skill.id===id);
  assert.equal(opt.reason,'');
  const expected=skillMp(data,m,opt.skill,{battle:b,actor:0});
  const before=m.mp,hp=b.enemies.map(e=>e.hp);
  resolveWaterAttackLab(ses,b,{type:'skill',skillId:id,target:0,...override},null,correct);
  assert.equal(before-m.mp,expected);
  return {mp:expected,damage:hp.map((v,i)=>v-b.enemies[i].hp)};
}

test('no default or old-save exposure, no old skill alias, and altered contract is rejected',()=>{
  const original=structuredClone(base.skills.get('summoner_A09'));
  for(const o of [{verification:false},{run:{dungeonId:'old'}}]){
    const s=create(o);
    assert.equal(s.data,base);
    assert(!s.data.skills.has(FLOOD_ID)&&!s.data.skills.has(TORRENT_ID));
  }
  const earlier=createTimedSupportLab(base,fresh(),{master,verification:true});
  assert.deepEqual(create().data.skills.get('summoner_A09'),earlier.data.skills.get('summoner_A09'));
  assert.deepEqual(base.skills.get('summoner_A09'),original);
  const changed=structuredClone(master);
  changed.skills.find(r=>r.designId==='V2-summoner-A09').levels[0].effectText='未定';
  assert.throws(()=>create({master:changed}),/Unexpected slow/);
});

test('大瀑布 pays authored AP and actual MP, scales by skill level and MAG, and observes water affinity',()=>{
  const mods=[{weak:['water']},{immune:['water']},{hp:0}];
  const low=setup(FLOOD_ID,{enemyMods:mods}),high=setup(FLOOD_ID,{lv:5,enemyMods:mods});
  assert.deepEqual(high.paid,[25,10,15,25,35]);assert.equal(high.m.ap,0);
  const r1=cast(low),r5=cast(high);
  assert.equal(r1.mp,38);
  assert(r1.damage[0]>0&&r5.damage[0]>r1.damage[0]);
  assert.deepEqual(r1.damage.slice(1),[0,0]);
  const buffed=setup(FLOOD_ID,{enemyMods:mods});
  buffed.b.allies[0].buffs.mag=[.5,3];
  assert(cast(buffed).damage[0]>r1.damage[0]);
  assert(cast(setup(FLOOD_ID,{enemyMods:mods}),{correct:false}).damage[0]<r1.damage[0]);
});

test('unaffordable and target overrides cannot spend MP or alter targets',()=>{
  const unlearned=create(),m=unlearned.game.party[0];
  m.job='elementalist';m.visitedJobs=[m.job];m.ap=24;
  assert.throws(()=>purchaseStage7(unlearned,m,FLOOD_ID),/AP/);
  assert.equal(m.ap,24);assert(!m.learned.includes(FLOOD_ID));
  const f=setup(FLOOD_ID),mp=f.m.mp;
  assert.throws(()=>resolveWaterAttackLab(f.ses,f.b,{type:'skill',skillId:FLOOD_ID,targets:[0]},null,true),/all-enemy/);
  assert.equal(f.m.mp,mp);
  f.m.mp=0;
  assert.throws(()=>resolveWaterAttackLab(f.ses,f.b,{type:'skill',skillId:FLOOD_ID,target:0},null,true),/MP/);
  assert.equal(f.m.mp,0);assert.deepEqual(f.b.enemies.map(x=>x.hp),[99999,99999]);
});

test('水精の奔流 only slows living, damaged targets passing the statdown roll',()=>{
  const mods=[{}, {statusAffinity:{statdown:'×'}},{immune:['water']},{evasion:1},{hp:1}];
  const effect=e=>e.masterDebuffs?.[TORRENT_ID+':spd'];
  const f=setup(TORRENT_ID,{lv:5,enemyMods:mods});
  const result=cast(f);
  assert.equal(result.mp,29);
  assert(result.damage[0]>0&&result.damage[1]>0);
  assert.equal(result.damage[2],0);assert.equal(result.damage[3],0);
  assert.deepEqual(effect(f.b.enemies[0]),{stat:'spd',value:.15,turns:3});
  assert.deepEqual(f.b.enemies.slice(1).map(effect),[undefined,undefined,undefined,undefined]);
  // Other targets' turns do not consume this enemy's debuff.
  function opportunity(i){f.b.turn=null;f.b.queue=[{side:'enemy',i},{side:'ally',i:0}];nextTurn(f.data,f.game,f.b);}
  opportunity(1);
  assert.equal(effect(f.b.enemies[0]).turns,3);
  opportunity(0);assert.equal(effect(f.b.enemies[0]).turns,2);
  opportunity(0);assert.equal(effect(f.b.enemies[0]).turns,1);
  opportunity(0);assert.equal(effect(f.b.enemies[0]),undefined);
});
