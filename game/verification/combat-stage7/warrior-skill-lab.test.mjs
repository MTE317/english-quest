import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {gainXp,maxHp,maxMp,makeGear,canEquip} from '../../js/character.js';
import {combinedNormalBleed} from '../../js/on-hit-status.js';
import {gainAp} from '../../js/ap.js';
import {makeEncounter} from '../../js/encounter.js';
import {rngFor} from '../../../sim/balance.mjs';
import {changeJob,jobChangeFee,jobWeightPlan} from '../../js/growth.js';
import {recoverAfterBattle} from "../../js/dungeon.js";
import {finishBattle,battleRewards,battleStats,collectBattleHits,makeEnemy,nextTurn,skillMp} from '../../js/battle.js';
import {equipStage7,purchaseStage7,stage7Options,startStage7Battle,effectiveSkill,ultimateGate} from './runtime.mjs';
import {createWarriorLab,resolveWarriorLab,warriorId,WAR_SKILLS} from './warrior-skill-lab.mjs';

const d=await loadLiveData({legacySkillFixtures:true});
const master=JSON.parse(execFileSync('python3',[new URL('./master.py',import.meta.url).pathname],
  {encoding:'utf8',maxBuffer:16*1024*1024}));
const fresh=()=>createNewGame(d,defaultPartySpecs(d));
const create=(opts={},game=fresh())=>createWarriorLab(d,game,{verification:true,master,...opts});
function fixture({seed=41,count=5}={}){
  const s=create(),{data,game}=s,i=game.party.findIndex(m=>m.job==='warrior'),m=game.party[i];
  m.lv=30;m.ap=999;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  m.loadout={actions:[],passives:[],ultimate:null};
  const enemies=Array.from({length:count},()=>Object.assign(makeEnemy(data,'slime',{dungeonId:'map1_grassland'}),
    {hp:5000,maxHp:5000,def:100,res:100,statusAffinity:{},boss:false}));
  const b=startStage7Battle(s,{enemies,seed});
  return {s,b,data,game,i,m};
}
function learn(f,suffix,rank=1,selected=true){
  const id=warriorId(suffix),{s,m}=f;
  const spent=[purchaseStage7(s,m,id)];
  for(let i=1;i<rank;i++)spent.push(purchaseStage7(s,m,id,{upgrade:true}));
  if(selected)equipStage7(s,m,id);
  return spent;
}
function turn(f,i=f.i){
  f.b.queue=[{side:'ally',i}];
  assert.deepEqual(nextTurn(f.data,f.game,f.b),{side:'ally',i});
}
function act(f,suffix,opts={},correct=true){
  const id=warriorId(suffix);
  turn(f);
  const options=stage7Options(f.s,f.b,f.i);
  const opt=[...options.skills,...options.ultimates].find(x=>x.skill.id===id);
  assert(opt,suffix);assert.equal(opt.reason,'');
  const mp=f.m.mp;
  const hits=collectBattleHits(f.b,()=>resolveWarriorLab(f.s,f.b,{type:'skill',skillId:id,target:0,...opts},null,correct));
  assert.equal(mp-f.m.mp,opt.skill.isFinal?0:skillMp(f.data,f.m,opt.skill,{battle:f.b,actor:f.i}),suffix);
  return hits.filter(x=>x.target.side==='enemy').map(h=>[h.target.i,h.damage]);
}

test('all 17 audited contracts are explicit; only supported candidates compile and current IDs are preserved',()=>{
  const orig=fresh(), snapshot=structuredClone(orig),s=create({},orig);
  const mapped = new Set(master.skills.filter(x=>x.jobId==="warrior").map(x=>x.legacyEvidence.runtimeId).filter(Boolean));
  assert.equal(mapped.size,13);
  assert.deepEqual([...d.skills.values()].filter(x=>x.job==="warrior"&&!mapped.has(x.id)).map(x=>x.name),["連斬","鉄壁","重心移動"]);
  assert.equal(master.skills.filter(x=>x.jobId==='warrior').length,17);
  assert.equal(WAR_SKILLS.length,17);
  for(const id of ['stage7_lab_white_mage_heal09','stage7_lab_black_mage_focus10','stage7_lab_druid_regen06',
      'stage7_lab_summoner_torrent09','stage7_lab_elementalist_flood11']) assert(s.skills.has(id),id);
  assert.deepEqual(orig,snapshot);
  for(const opts of [{verification:false},{run:{site:'old'}}])assert.equal(create(opts,orig).data,d);
  for(const suffix of WAR_SKILLS){
    const id=warriorId(suffix);
    assert(!d.skills.has(id));assert(s.skills.has(id));
    const row=master.skills.find(r=>r.designId==='V2-warrior-'+suffix);
    assert.equal(s.data.skills.get(id).name,row.name);
    assert.equal(s.data.skills.get(id).mp,row.baseMp??0);
  }
  assert.equal(d.skills.get('warrior_P05').name,'突破の心得');
  assert.equal(s.data.skills.get('warrior_P05').name,'突破の心得');
  assert.equal(s.data.skills.get(warriorId('P05')).name,'剣術の心得');
});

test('all active ranks use authored multipliers and costs, with real single and capped-four enemy damage',()=>{
  const one=fixture(),multi=fixture();
  assert.deepEqual(learn(one,'A01',5),[10,10,15,25,35]);
  const oneSkill=effectiveSkill(one.data,one.m,one.data.skills.get(warriorId('A01')));
  assert.equal(oneSkill.effect.m,1.8);
  assert.equal(oneSkill.mp,6);
  const first=act(one,'A01');assert.equal(first.length,1);assert(first[0][1]>0);
  learn(multi,'A02',5);
  turn(multi);
  const mp=multi.m.mp;
  assert.throws(()=>resolveWarriorLab(multi.s,multi.b,{type:'skill',skillId:warriorId('A02'),targets:[0,0,1]},null,true),/distinct/);
  assert.throws(()=>resolveWarriorLab(multi.s,multi.b,{type:'skill',skillId:warriorId('A02'),targets:[0,1,2,3,4]},null,true),/distinct/);
  assert.equal(multi.m.mp,mp);assert(!multi.b.pending);
  multi.b.turn=null;
  assert.deepEqual(act(multi,'A02',{targets:[0,1,2,3]}).map(h=>h[0]),[0,1,2,3]);
  assert.equal(multi.b.enemies[4].hp,5000);
});

test('debuffs and bleed are separate on-hit effects with three target opportunities',()=>{
  for(const [suffix,key] of [['A03','def'],['A04','str'],['A05','bleed']]){
    let successful;
    for(let seed=41;seed<=60&&!successful;seed++){
      const f=fixture({seed});learn(f,suffix,5);
      act(f,suffix);
      const e=f.b.enemies[0], effect=key==='bleed'?e.statuses.bleed:e.masterDebuffs?.[warriorId(suffix)+':'+key];
      if(effect)successful={f,e,effect};
    }
    assert(successful,suffix);
    if(key==='bleed')assert.equal(successful.effect.turns,3);
    else assert.deepEqual(successful.effect,{stat:key,value:.3,turns:3});
    assert.deepEqual(successful.f.b.enemies[1].statuses,{});
  }
});

test('self STR uses the caster clock; C50 armor attack has both shares and def-only penetration',()=>{
  const f=fixture();learn(f,'A06',5);
  const before=battleStats(f.data,f.game,f.b,f.i).str;
  assert.deepEqual(act(f,'A06'),[]);
  const effect=f.b.allies[f.i].masterEffects[warriorId('A06')];
  assert.equal(effect.values.str,.3);assert.equal(effect.remaining,3);
  assert(battleStats(f.data,f.game,f.b,f.i).str>before);
  const p=fixture();learn(p,'A07',5);
  const skill=effectiveSkill(p.data,p.m,p.data.skills.get(warriorId('A07')));
  assert.equal(skill.effect.defign,.3);assert.equal(skill.effect.element,'blunt');
  assert(act(p,'A07')[0][1]>0);
  assert(!p.b.enemies[0].masterDebuffs);
  assert(p.game.catalog.affinities.slime.elements.includes('slash'));
  assert(p.game.catalog.affinities.slime.elements.includes('blunt'));
});

test('MP/STR/HP passives and warrior EX gate connect without relying on purchased old IDs',()=>{
  const f=fixture();learn(f,'A01',5);learn(f,'A02',1,false);
  const beforeMp=skillMp(f.data,f.m,f.data.skills.get(warriorId('A01')));
  const beforeHp=maxHp(f.data,f.m),beforeStr=battleStats(f.data,f.game,f.b,f.i).str;
  assert(!ultimateGate(f.s,f.m,'warrior').ok);
  learn(f,'P01',5);learn(f,'P02',5);
  assert(maxHp(f.data,f.m)>beforeHp);
  assert(battleStats(f.data,f.game,f.b,f.i).str>beforeStr);
  assert(skillMp(f.data,f.m,f.data.skills.get(warriorId('A01')))<beforeMp);
  assert(ultimateGate(f.s,f.m,'warrior').ok);
  assert.deepEqual(learn(f,'U01'),[60]);
  f.m.ultimateGauge=100;
  assert.deepEqual(act(f,'U01',{targets:[0]}).map(x=>x[0]),[0,1,2,3,4]);
  assert.equal(f.m.ultimateGauge,0);
});

function passiveDamage(passive, {condition, added, active='A01', weapon=true}){
  const f=fixture(),e=f.b.enemies[0];
  Object.assign(e,{weak:[],strongWeak:[],resist:[],immune:[]});
  if(condition==='down') e.masterDebuffs={fixture:{stat:'def',value:.25,turns:3}};
  if(condition==='buff') e.buffs.def=[.25,3];
  if(!weapon)f.m.equip.weapon=null;
  if(added)learn(f,passive,5);
  if(active){
    learn(f,active);
    return act(f,active)[0][1];
  }
  turn(f);
  const hits=collectBattleHits(f.b,()=>resolveWarriorLab(f.s,f.b,{type:'attack',target:0},null,true));
  return hits.find(h=>h.target.side==='enemy').damage;
}

test('conditional weapon passives stay off outside their authored condition and slash buff only affects its C50 share',()=>{
  for(const [passive,condition] of [['P03','down'],['P04','buff']]){
    assert.equal(passiveDamage(passive,{added:true}),passiveDamage(passive,{added:false}),passive);
    assert(passiveDamage(passive,{added:true,condition})>passiveDamage(passive,{added:false,condition}),passive);
  }
  assert.equal(passiveDamage('P03',{added:true,active:'A03'}),passiveDamage('P03',{added:false,active:'A03'}),
    'newly applied DEF down cannot buff the hit that applied it');
  assert(passiveDamage('P05',{added:true})>passiveDamage('P05',{added:false}));
  assert.equal(passiveDamage('P05',{added:true,active:null,weapon:false}),passiveDamage('P05',{added:false,active:null,weapon:false}));
  const ratio=active=>passiveDamage('P07',{added:true,active})/passiveDamage('P07',{added:false,active});
  assert(ratio('A07')>1.10&&ratio('A07')<1.20);
  assert(ratio('A01')>1.25&&ratio('A01')<1.35);
});

test('attack self-buff route applies DEF only to the caster for three opportunities',()=>{
  const f=fixture(); learn(f,'A08',5);
  const before=battleStats(f.data,f.game,f.b,f.i).def;
  assert.equal(act(f,'A08').length,1);
  const key=warriorId('A08')+':attack-self',effects=f.b.allies[f.i].masterEffects;
  assert.equal(effects[key].values.def,.3);assert.equal(effects[key].remaining,3);
  assert(f.b.allies.every((a,i)=>i===f.i||!a.masterEffects?.[key]));
  assert(battleStats(f.data,f.game,f.b,f.i).def>before);
  for(const expected of [2,1,undefined]){
    turn(f);resolveWarriorLab(f.s,f.b,{type:'redesignGuard'},null,true);
    assert.equal(effects[key]?.remaining,expected);
  }
});

test('武撃の極意 boosts selected normal damage, not a weapon skill',()=>{
  const damage = (added,active)=>passiveDamage('P08',{added,active});
  assert(damage(true,null)>damage(false,null));
  assert.equal(damage(true,'A01'),damage(false,'A01'));
});


test('裂傷の刃 uses one bleed roll after a real normal hit, preserving cap sources and three target turns',()=>{
  assert.equal(combinedNormalBleed([.4,.2],[.30]),.55);
  assert.equal(combinedNormalBleed([.1,.15],[.30,.2]),.60);
  assert(Math.abs(combinedNormalBleed([.1,-1,NaN],[.2])-.30)<1e-12);
  const hit=f=>{turn(f);resolveWarriorLab(f.s,f.b,{type:'attack',target:0},null,true);};
  let success=0;
  for(let seed=1;seed<=24;seed++){
    const f=fixture({seed,count:1}),e=f.b.enemies[0];
    e.evasion=0;learn(f,'P06',5);hit(f);
    if(e.statuses.bleed){success++;assert.equal(e.statuses.bleed.turns,3);assert.equal(e.statusHits.bleed,1);}
  }
  assert(success>0&&success<24);
  const gear=()=>{const f=fixture({seed:17,count:1});
    f.m.equip.weapon.affixes={'STATUS_ON_HIT:bleed':90};
    const e=f.b.enemies[0];e.evasion=0;e.statusAffinity.bleed='×';return f;};
  const a=gear(),b=gear();learn(b,'P06',5);hit(a);hit(b);
  assert.equal(a.b.rng,b.b.rng,'gear and passive must share one roll');
  assert.equal(b.b.enemies[0].statuses.bleed,undefined);
  const miss=fixture({count:1});learn(miss,'P06',5);miss.b.enemies[0].evasion=1;
  hit(miss);assert.equal(miss.b.enemies[0].hp,5000);assert.equal(miss.b.enemies[0].statuses.bleed,undefined);
});


test('warrior active, passive and ultimate remain usable after a paid real job change',()=>{
  const f=fixture({count:2});
  learn(f,'A01',3);learn(f,'A02',3,false);learn(f,'P01',3);
  assert(ultimateGate(f.s,f.m,'warrior').ok);
  learn(f,'U01');
  const ap=f.m.ap, gold=f.game.gold, fee=jobChangeFee(f.data,f.m,'knight');
  const plan=jobWeightPlan(f.data,f.m,'knight');
  assert.equal(changeJob(f.data,f.game,f.i,'knight',{removeUids:plan?.removed.map(x=>x.uid)??[]}),fee);
  assert.equal(f.game.gold,gold-fee);assert.equal(f.m.ap,ap);assert.equal(f.m.job,'knight');
  assert(f.m.loadout.actions.includes(warriorId('A01')));
  assert(f.m.loadout.passives.includes(warriorId('P01')));
  assert(f.m.stage7.ultimates.includes(warriorId('U01')));
  f.b=startStage7Battle(f.s,{seed:41,enemies:f.b.enemies});
  assert(act(f,'A01')[0][1]>0);
  f.m.ultimateGauge=100;
  assert.equal(act(f,'U01').length,2);
  assert.equal(f.m.ultimateGauge,0);
});

test('held legal weight does not make a technique usable with an incompatible weapon',()=>{
  const f=fixture();
  learn(f,'A07',1);
  const tome=makeGear(f.game,'tome_t1');
  // Both are real gear definitions. A tome fits the weight system but this
  // technique uses the legacy weapon allowlist pending final design.
  assert.equal(canEquip(f.data,f.m,'weapon',tome).ok,true);
  f.m.equip.weapon=tome;f.m.equip.offhand=null;
  f.b=startStage7Battle(f.s,{seed:41,enemies:f.b.enemies});
  turn(f);
  const opt=stage7Options(f.s,f.b,f.i).skills.find(x=>x.skill.id===warriorId('A07'));
  assert(opt.reason);
  const mp=f.m.mp;
  assert.throws(()=>resolveWarriorLab(f.s,f.b,{type:'skill',skillId:warriorId('A07'),target:0},null,true));
  assert.equal(f.m.mp,mp);
});


test('starter warrior needs earned early AP before buying a third skill',()=>{
  const s=create(),{data,game}=s,i=game.party.findIndex(x=>x.job==='warrior'),m=game.party[i];
  const ids=['A01','A03','P02'].map(warriorId);
  assert.equal(m.ap,20);
  for(const id of ids.slice(0,2)){assert.equal(purchaseStage7(s,m,id),10);equipStage7(s,m,id);}
  assert.equal(m.ap,0);
  assert.throws(()=>purchaseStage7(s,m,ids[2]),/AP/);
  const price=data.skills.get(ids[2]).apToLearn;
  let fights=0, earned=0;
  for(let seed=10;m.ap<price&&seed<22;seed++){
    const b=startStage7Battle(s,{seed,enemies:makeEncounter(data,'map1_grassland',1,rngFor(seed),{season:'spring'})});
    assert(b.enemies.length>0);
    for(let count=0;count<60&&!b.result;count++){
      if(!nextTurn(data,game,b))break;
      resolveWarriorLab(s,b,{type:'attack',target:b.enemies.findIndex(e=>e.hp>0)},null,true);
    }
    assert.equal(b.result,'win');
    finishBattle(data,game,b);
    const award=battleRewards(data,game,b,{dungeonId:'map1_grassland'});
    earned+=award.ap[i];fights++;
    for(const [n,member] of game.party.entries()){gainAp(data,member,award.ap[n]);gainXp(data,member,award.xp[n]);}
    recoverAfterBattle(data,game);
    if(m.ap<price)assert.throws(()=>purchaseStage7(s,m,ids[2]),/AP/);
  }
  assert(earned>=price);
  assert(fights>1,'one first-route fixture does not fund the third skill by itself');
  const paid=purchaseStage7(s,m,ids[2]);
  assert.equal(m.ap,earned-paid);
});
