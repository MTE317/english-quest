import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {makeEncounter,makeWorldBountyOffer,floorRow} from '../js/encounter.js';
import {createBattle,nextTurn,setPending,resolvePending} from '../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {changeJob,learnSkill,equipSkill} from '../js/growth.js';
import {maxHp,maxMp,canEquip} from '../js/character.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../js/dungeon.js';
import {pinEnemyStatPreview,pinEnemyStatsForSite,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../js/enemy-action-order.js';
import {applyEnemyTacticsForRun} from '../js/enemy-tactics-rollout.js';
import {bossPlacements} from '../js/enemy-redesign-boss-data.js';
import {applyBossRedesign} from '../js/enemy-redesign-bosses.js';
import {assignBossPassives,passiveStat,passiveDamageFactor} from '../js/enemy-redesign-passives.js';
import {applySpecialPlacement} from '../js/enemy-redesign-special.js';

const data=await loadPublicGameData();
const bases=new Map();
function base(id,roll=.123){
  const key=id+'@'+roll; if(bases.has(key))return bases.get(key);
  const p=bossPlacements[id],floor=p.floors[0],site=p.site,node=data.worldRoutes.nodes.find(n=>n.id===site);
  const run={...activeWorldEnemyCombatRules(data),dungeonId:site,floor,worldVersion:2};
  pinEnemyStatPreview(data,run);pinEnemyStatsForSite(data,run,node);pinEnemyActionCounts(data,run);
  const live=enemyActionDataForRun(encounterStatsForRun(data,run),run);
  const enemies=p.bounty?makeWorldBountyOffer(live,site,floorRow(live,site,floor),node.bounties.find(x=>x.id===p.actors[0]),'all',()=>roll).enemies:makeEncounter(live,site,floor,()=>roll);
  applyEnemyTacticsForRun(run,enemies);assert.equal(applyBossRedesign(run,enemies),id);
  for(const e of enemies)if(e.redesignBossPlacement===id){assignBossPassives(e,id);applySpecialPlacement(e,id);}
  applyScopedBossBasicAttacks(run,enemies);
  const value={live,enemies};bases.set(key,value);return value;
}
// Candidate branch probes (including unreleased placements), not win-rate
// measurement. Tune attack down to keep the initial party alive and phase HP
// to deliberately exercise one authored condition; keep techniques and passive
// definitions from the actual public data + placement projection.
function fixture(id,{seed=123456,level=30,roll=.123}={}) {
  const {live,enemies:source}=base(id,roll),enemies=structuredClone(source);
  const game=createNewGame(data,defaultPartySpecs(data));
  for(const [i,m] of game.party.entries()){
    m.lv=level;m.ap=100000;m.hp=maxHp(live,m);m.mp=maxMp(live,m);
  }
  for(const e of enemies){
    e.str=e.mag=30;e.sureHit=true;e.gearGapStar=1;e.def=e.res=0;e.evasion=0;
    e.weak=[];e.strongWeak=[];e.resist=[];e.immune=[];
  }
  const b=createBattle(live,game,{enemies,seed});b.round=1;
  const enemy=enemies.find(e=>e.redesignBossPlacement===id),index=enemies.indexOf(enemy);
  return {id,live,game,b,enemy,index};
}
function learn(f,actor,id){
  const member=f.game.party[actor],skill=f.live.skills.get(id);
  assert.ok(skill,id);
  if(member.job!==skill.job){
    f.game.unlockedJobs=f.live.jobs.map(j=>j.id);member.equip={};
    changeJob(f.live,f.game,actor,skill.job);
    for(const model of f.live.fixedEquipmentCatalog.models.filter(x=>x.category==='weapon'&&x.star===1&&['tome','staff'].includes(x.subtype))){
      const gear=makeFixedEquipmentGear(f.live.fixedEquipmentCatalog,f.game,model.id,0);
      if(canEquip(f.live,member,'weapon',gear).ok){member.equip.weapon=gear;break;}
    }
  }
  member.hp=maxHp(f.live,member);member.mp=maxMp(f.live,member);
  if(!member.loadout.actions.includes(id)){learnSkill(f.live,member,id);equipSkill(f.live,member,id);}
}
function playerAttack(f,{actor=0,id}={}){
  if(id)learn(f,actor,id);
  const {b,game,live}=f;
  const before=f.enemy.hp;
  b.turn={side:'ally',i:actor};b.pending=null;b.queue=[{side:'ally',i:(actor+1)%game.party.length}];
  setPending(b,id?{type:'skill',skillId:id,target:f.index}:{type:'attack',target:f.index},{});
  resolvePending(live,game,b,true);
  return before-f.enemy.hp;
}
function enemyAct(f,{name,slots=1,interleave=false}={}){
  const {b,enemy,index,game,live}=f;
  const before=game.party.map(p=>p.hp),profile=enemy.skillProfile.skills;
  if(name){
    const target=profile.find(x=>x.name===name);assert.ok(target,f.id+' missing '+name);
    enemy.skillProfile.skills=[target];
  }
  b.turn=null;b.pending=null;
  b.queue=[...Array.from({length:slots},()=>({side:'enemy',i:index}))];
  b.queue.splice(interleave?1:b.queue.length,0,{side:'ally',i:0});
  const observed=[];
  try {nextTurn(live,game,b,{onEnemyAction:(_,x)=>observed.push(x)});}
  finally {enemy.skillProfile.skills=profile;}
  return {observed,damage:before.reduce((n,x,i)=>n+Math.max(0,x-game.party[i].hp),0),victims:before.map((x,i)=>x>game.party[i].hp?i:null).filter(i=>i!==null)};
}
function finishRound(f){
  const {b,live,game}=f;
  b.turn=null;b.pending=null;b.queue=[];
  for(const e of b.enemies)e.spd=1;
  const before=game.party.map(m=>m.hp),observed=[];
  nextTurn(live,game,b,{onEnemyAction:(_,name)=>observed.push(name)});
  return {observed,damage:before.reduce((n,x,i)=>n+Math.max(0,x-game.party[i].hp),0)};
}
const snapshot=f=>{const b=structuredClone(f.b);return {...f,b,game:structuredClone(f.game),enemy:b.enemies[f.index]};};
const has=(f,id)=>f.enemy.redesignPassiveSeen?.includes(id);
test('K35 圧力は実ラウンド R1→2 で2に達し、予約後の光直撃で単体基本技へ',()=>{
  const f=fixture('E035');
  finishRound(f);assert.equal(f.enemy.redesignPassiveState.pressure,1);
  finishRound(f);assert.equal(f.enemy.redesignPassiveState.pressure,2);
  enemyAct(f);assert.equal(f.enemy.redesignCharge?.skill.name,'暗海の圧潰');
  assert.ok(playerAttack(f,{actor:3,id:'V2-white_mage-A07'})>0);
  assert.equal(f.enemy.redesignPassiveState.pressureCanceled,true);
  f.b.round=f.enemy.redesignCharge.round;
  const result=finishRound(f);
  // Charge is replaced by the basic magic bolt in the resolution slot, so
  // neither additional targets nor an extra cast of the charge can occur.
  assert.ok(result.observed.includes('魔弾'),JSON.stringify(result));
  assert.ok(!result.observed.includes('暗海の圧潰'));
  assert.equal(f.enemy.redesignCharge,undefined);
});
for(const id of ['E039','E043'])test(id+' K39 星爪命中から次R追跡、予約対象を追う／束縛で不発',()=>{
  const f=fixture(id);
  enemyAct(f,{name:'星爪'});
  const mark=f.enemy.redesignPassiveState.footprint;
  assert.equal(mark?.round,2);
  assert.ok(Number.isInteger(mark.target));
  const alt=snapshot(f),taunt=snapshot(f),lost=snapshot(f);f.b.round=2;alt.b.round=2;taunt.b.round=2;lost.b.round=2;
  const result=enemyAct(f,{slots:3,interleave:true});
  assert.ok(result.observed.includes('星爪の光陣'),JSON.stringify(result));
  assert.equal(f.enemy.redesignPassiveState.footprint,undefined);
  assert.deepEqual(result.victims,[mark.target]);
  const taunter=(mark.target+1)%f.game.party.length;
  taunt.enemy.statuses.taunt={actor:taunter,turns:3};
  const redirected=enemyAct(taunt,{slots:3,interleave:true});
  assert.deepEqual(redirected.observed,['星爪の光陣']);
  assert.deepEqual(redirected.victims,[taunter]);
  lost.game.party[mark.target].hp=0;
  assert.deepEqual(enemyAct(lost,{slots:3,interleave:true}).observed,['星爪']);
  alt.enemy.statuses.bind={turns:3};
  assert.ok(!enemyAct(alt,{slots:3,interleave:true}).observed.includes('星爪の光陣'));
});
test('K39 同行者が追跡の印後に撃破された場合の不発（賞金首候補の実編成）',()=>{
  const f=fixture('E039',{roll:.95});
  assert.ok(f.b.enemies.length>1,'同行者ありの候補編成を選択');
  enemyAct(f,{name:'星爪'});
  assert.ok(f.enemy.redesignPassiveState.footprint?.companions?.length>0);
  const escort=f.enemy.redesignPassiveState.footprint.companions[0];
  f.b.enemies[escort].hp=0;
  f.b.round=2;
  const result=enemyAct(f,{slots:3,interleave:true});
  assert.deepEqual(result.observed,['星爪']);
});
test('K41 実際の雷角突き→土攻撃→次Rの震天弱化、同シードの未放電と比較',()=>{
  const f=fixture('E041');f.enemy.mag=100;
  enemyAct(f,{name:'雷角突き'});
  assert.equal(f.enemy.redesignPassiveState.chargeDueRound,2);
  assert.ok(playerAttack(f,{actor:5,id:'V2-elementalist-A05'})>0);
  assert.equal(f.enemy.redesignPassiveState.discharged?.dueRound,2);
  const other=snapshot(f);delete other.enemy.redesignPassiveState.discharged;
  f.b.round=2;other.b.round=2;
  const weak=enemyAct(f),full=enemyAct(other);
  assert.ok(weak.observed.includes('雷角の震天'));
  assert.ok(weak.damage>0&&weak.damage<full.damage*.75,JSON.stringify({weak,full}));
});
test('K42 実際の光弾で1R1灯、闇直撃により解決対象を一人へ縮小',()=>{
  const f=fixture('E042');
  enemyAct(f,{name:'光弾',slots:2});
  assert.equal(f.enemy.redesignPassiveState.lamps,1);
  f.b.round=2;enemyAct(f,{name:'光弾'});
  assert.equal(f.enemy.redesignPassiveState.lamps,2);
  enemyAct(f);assert.equal(f.enemy.redesignCharge?.skill.name,'星泉の光雨');
  const id='V2-necromancer-A01';
  assert.ok(playerAttack(f,{actor:4,id})>0);
  assert.equal(f.enemy.redesignPassiveState.lamps,1);
  const partial=snapshot(f),full=snapshot(f);full.enemy.redesignPassiveState.lamps=2;
  partial.b.round=partial.enemy.redesignCharge.round;full.b.round=full.enemy.redesignCharge.round;
  const reduced=finishRound(partial),original=finishRound(full);
  assert.ok(reduced.damage>0&&reduced.damage<original.damage,JSON.stringify({reduced,original}));
  assert.ok(playerAttack(f,{actor:4,id})>0);
  assert.equal(f.enemy.redesignPassiveState.lamps,0);
  f.b.round=f.enemy.redesignCharge.round;
  const r=finishRound(f);
  assert.ok(r.observed.includes('星泉の光雨'),JSON.stringify(r));
  assert.equal(f.enemy.redesignPassiveState.lightRainDone,true);
});
test('K50 決戦技の発動直後に物防−25%、次の物理攻撃で終了',()=>{
  const f=fixture('E050');f.enemy.hp=Math.floor(f.enemy.maxHp*.40)+1;
  assert.ok(playerAttack(f)>0);
  f.b.round=2;const r=enemyAct(f);
  assert.ok(r.observed.includes('炉心暴走・決戦'),JSON.stringify(r));
  assert.ok(has(f,'K50'));
  assert.equal(passiveStat(f.b,f.enemy,'def').debuff,.25);
  assert.ok(playerAttack(f)>0);
  assert.equal(passiveStat(f.b,f.enemy,'def').debuff,0);
});
test('K60 実際の血風付与で封帯が裂ける、出血そのものは残存、2巡で効果終了',()=>{
  const f=fixture('E060');f.enemy.statusAffinity.bleed='◎';
  for(let i=0;i<8&&!has(f,'K60');i++)playerAttack(f,{id:'V2-warrior-A05'});
  assert.ok(has(f,'K60'),f.b.log.join('|'));
  assert.ok(f.enemy.statuses.bleed);
  assert.equal(passiveStat(f.b,f.enemy,'str').buff,.1);
  assert.equal(passiveStat(f.b,f.enemy,'def').debuff,.2);
  f.enemy.hp=Math.floor(f.enemy.maxHp*.45);
  f.b.round+=1;
  enemyAct(f);assert.equal(f.enemy.redesignCharge,undefined);
  f.b.round+=1;
  assert.equal(passiveStat(f.b,f.enemy,'def').debuff,0);
  enemyAct(f);assert.equal(f.enemy.redesignCharge?.skill.name,'封骸の破壊拳');
});
test('K61 50%を実際の斬撃で割り、記憶魔弾を2発だけ発動',()=>{
  const f=fixture('E061');f.enemy.hp=Math.floor(f.enemy.maxHp*.50)+1;
  assert.ok(playerAttack(f)>0);
  assert.equal(f.enemy.redesignPassiveState.memoElement,'slash',f.b.log.join('|'));
  assert.equal(f.enemy.redesignPassiveState.memoShots,2);
  f.b.round=2;
  const basic=f.enemy.skillProfile.skills.find(s=>s.basic).name;
  assert.deepEqual(enemyAct(f).observed,[basic]);assert.equal(f.enemy.redesignPassiveState.memoShots,1);
  assert.deepEqual(enemyAct(f).observed,[basic]);assert.equal(f.enemy.redesignPassiveState.memoShots,0);
  enemyAct(f,{name:basic});
  const actions=f.game.catalog?.observedActions?.[f.enemy.monsterId]??[];
  assert.ok(actions.some(x=>x.element==='slash'&&x.targets===1),JSON.stringify(actions));
  assert.ok(actions.some(x=>x.element==='none'),JSON.stringify(actions));
});
test('K62 60%通過で次Rの3枠が2枠（第2は準備）、翌R強化された魔弾は1回のみ',()=>{
  const f=fixture('E062');f.enemy.hp=Math.floor(f.enemy.maxHp*.60)+1;
  assert.ok(playerAttack(f)>0);assert.equal(f.enemy.redesignPassiveState.emptyRound,2);
  // Use the real queue-building path and preserve all previously earned state.
  const start=finishRound(f);
  assert.equal(f.b.round,2);
  const ownPending=f.b.queue.filter(u=>u.side==='enemy'&&u.i===f.index);
  const already=start.observed.length;
  assert.ok(ownPending.length+already<=2,JSON.stringify({ownPending,start}));
  const prepSlot=ownPending.find(u=>u.redesignPrep);
  assert.ok(prepSlot||start.observed.includes('虚無の零衝'),JSON.stringify({ownPending,start}));
  f.b.turn=null;
  const observed=[];
  // Drain queued enemy slots, excluding the unrelated player turns.
  f.b.queue=ownPending.length?[...ownPending,{side:'ally',i:0}]:[{side:'ally',i:0}];
  nextTurn(f.live,f.game,f.b,{onEnemyAction:(_,name)=>observed.push(name)});
  assert.ok([...start.observed,...observed].includes('虚無の零衝'),JSON.stringify({start,observed}));
  assert.equal(f.enemy.redesignPassiveState.empoweredRound,3);
  f.b.round=3;f.enemy.mag=75;
  const baseline=snapshot(f),interrupted=snapshot(f);baseline.enemy.redesignPassiveState.empoweredSpent=true;
  const enhanced=enemyAct(f),old=enemyAct(baseline,{name:'魔弾'});
  assert.deepEqual(enhanced.observed,['魔弾']);
  assert.ok(enhanced.damage>old.damage,JSON.stringify({enhanced,old}));
  assert.equal(f.enemy.redesignPassiveState.empoweredSpent,true);
  interrupted.enemy.statuses.stun={turns:1};
  assert.ok(!enemyAct(interrupted).observed.includes('魔弾'));
  assert.equal(interrupted.enemy.redesignPassiveState.empoweredSpent,true);
});
test('K68 実際の予約解決後に物防−25%、物理攻撃を受けて切り返しを1回休止',()=>{
  const f=fixture('E068');f.b.round=2;
  enemyAct(f,{name:'砕氷の震天撃'});assert.ok(f.enemy.redesignCharge);
  f.b.round=f.enemy.redesignCharge.round;
  finishRound(f);
  assert.ok(has(f,'K68'));
  assert.equal(passiveStat(f.b,f.enemy,'def').debuff,.25);
  const before=f.game.party[0].hp;
  assert.ok(playerAttack(f)>0);
  assert.equal(f.game.party[0].hp,before);
  assert.equal(passiveStat(f.b,f.enemy,'def').debuff,0);
});
test('K115 同属性の直撃2行動→1行動25%軽減→余白を開く→次の直撃+10%',()=>{
  const f=fixture('E115');
  assert.ok(playerAttack(f)>0);assert.ok(playerAttack(f)>0);
  assert.equal(passiveDamageFactor(f.b,f.enemy,{element:'slash'}),.75);
  const plain=snapshot(f);delete plain.enemy.redesignPassiveState.effects.K115;
  const reduced=playerAttack(f),full=playerAttack(plain);
  assert.ok(reduced<full);
  assert.equal(f.enemy.redesignPassiveState.marginReady,true);
  const r=enemyAct(f);assert.ok(r.observed.includes('万象の終章'),JSON.stringify(r));
  assert.equal(passiveDamageFactor(f.b,f.enemy,{element:'slash'}),1.1);
  assert.ok(playerAttack(f)>0);assert.equal(passiveDamageFactor(f.b,f.enemy,{element:'slash'}),1);
});
test('K125 実際の黒翼/咆哮後に物理/魔法だけ20%軽減、次R本人の初枠で終了',()=>{
  const f=fixture('E125');
  enemyAct(f,{name:'黒翼の嵐'});
  assert.equal(passiveDamageFactor(f.b,f.enemy,{magic:false}),.8);
  assert.equal(passiveDamageFactor(f.b,f.enemy,{magic:true}),1);
  const unprotected=snapshot(f);delete unprotected.enemy.redesignPassiveState.effects.K125;
  const reduced=playerAttack(f),full=playerAttack(unprotected);
  assert.ok(reduced>0&&reduced<full,JSON.stringify({reduced,full}));
  f.b.round=2;
  enemyAct(f,{name:'漆黒の咆哮'});
  assert.equal(passiveDamageFactor(f.b,f.enemy,{magic:false}),1);
  assert.equal(passiveDamageFactor(f.b,f.enemy,{magic:true}),.8);
  learn(f,3,'V2-white_mage-A07');
  const noMagicCut=snapshot(f);delete noMagicCut.enemy.redesignPassiveState.effects.K125;
  const mReduced=playerAttack(f,{actor:3,id:'V2-white_mage-A07'}),mFull=playerAttack(noMagicCut,{actor:3,id:'V2-white_mage-A07'});
  assert.ok(mReduced>0&&mReduced<mFull,JSON.stringify({mReduced,mFull}));
  f.b.round=3;enemyAct(f,{name:'闇竜の息吹'});
  assert.equal(passiveDamageFactor(f.b,f.enemy,{magic:true}),1);
});
test('K128 実際に回避した後の突進を優先し、回避0の期限が次R末まで続く',()=>{
  const f=fixture('E128');f.enemy.evasion=1;
  for(let i=0;i<10&&!f.enemy.redesignPassiveState.dashReady;i++)playerAttack(f);
  assert.ok(has(f,'K128'),f.b.log.join('|'));
  f.enemy.evasion=.1;
  assert.ok(enemyAct(f).observed.includes('暁天の突進'));
  assert.ok(f.enemy.redesignPassiveState.dashDone);
  assert.equal(f.enemy.evasion,0);
  finishRound(f);assert.equal(f.enemy.evasion,0);
  finishRound(f);assert.equal(f.enemy.evasion,.1);
});

test('K128 回避しなければR3までは突進を抽選しない、R3に普通の突進',()=>{
  const f=fixture('E128');f.b.round=2;
  assert.ok(!enemyAct(f,{name:'暁天の突進'}).observed.includes('暁天の突進'));
  assert.ok(!f.enemy.redesignPassiveState.dashDone);
  f.b.round=3;
  assert.deepEqual(enemyAct(f).observed,['暁天の突進']);
  assert.ok(f.enemy.redesignPassiveState.dashDone);
});

test('K128 攻撃者の暗闇によるミスを回避成功として扱わない',()=>{
  const f=fixture('E128');f.enemy.evasion=0;
  let missed=0;
  for(let i=0;i<10;i++){
    f.b.allies[0].statuses.blind={turns:5};
    if(playerAttack(f)===0)missed++;
  }
  assert.ok(missed>0);
  assert.ok(!f.enemy.redesignPassiveState.dashReady);
});
test('K115 余白の被ダメージ上昇は無属性直撃でも消費する',()=>{
  const f=fixture('E115');
  assert.ok(playerAttack(f)>0);assert.ok(playerAttack(f)>0);assert.ok(playerAttack(f)>0);
  assert.equal(f.enemy.redesignPassiveState.marginReady,true);
  enemyAct(f);
  assert.equal(passiveDamageFactor(f.b,f.enemy,{element:'none'}),1.1);
  assert.ok(playerAttack(f,{actor:0,id:'V2-monk-A03'})>0);
  assert.equal(passiveDamageFactor(f.b,f.enemy,{element:'none'}),1);
  assert.equal(passiveDamageFactor(f.b,f.enemy,{element:'slash'}),1);
});
