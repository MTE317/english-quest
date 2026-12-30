import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {makeEncounter,makeWorldBountyOffer,floorRow} from '../js/encounter.js';
import {makeEnemy,createBattle,nextTurn,setPending,resolvePending} from '../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {changeJob,learnSkill,equipSkill} from '../js/growth.js';
import {maxHp,maxMp,canEquip} from '../js/character.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../js/dungeon.js';
import {pinEnemyStatPreview,pinEnemyStatsForSite,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../js/enemy-action-order.js';
import {applyEnemyTacticsForRun} from '../js/enemy-tactics-rollout.js';
import {bossPlacements} from '../js/enemy-redesign-boss-data.js';
import {applyOrdinaryProfile} from '../js/enemy-ordinary-v2.js';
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
  let drawIndex=0;const rng=()=>Array.isArray(roll)?roll[Math.min(drawIndex++,roll.length-1)]:roll;
  const enemies=p.bounty?makeWorldBountyOffer(live,site,floorRow(live,site,floor),node.bounties.find(x=>x.id===p.actors[0]),'all',rng).enemies:makeEncounter(live,site,floor,rng);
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
function playerAttack(f,{actor=0,id,target=f.index}={}){
  if(id)learn(f,actor,id);
  const {b,game,live}=f;
  const before=f.enemy.hp;
  b.turn={side:'ally',i:actor};b.pending=null;b.queue=[{side:'ally',i:(actor+1)%game.party.length}];
  setPending(b,id?{type:'skill',skillId:id,target}:{type:'attack',target},{});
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
  const viewer=game.party.findIndex((m,j)=>m.hp>0&&!['sleep','freeze','petrify','stun','paralysis','confusion','charm'].some(id=>b.allies[j].statuses[id]));
  b.queue.splice(interleave?1:b.queue.length,0,{side:'ally',i:viewer<0?0:viewer});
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
const names=x=>x.observed;
function statusOn(f,i,id){f.b.allies[i].statuses[id]={turns:5};(f.b.allies[i].redesignStatusClock??={})[id]=f.b.redesignPlayerActions??0;}
function clear(f,id){for(const a of f.b.allies)delete a.statuses[id];}
function currentSkill(f,n){return f.enemy.skillProfile.skills.find(s=>s.name===n);}
function use(f,n){return f.enemy.redesignBossState?.records?.[n]?.count??0;}
test('E063 凍結追撃は操作機会後の対象だけ・解除後は猛襲、溜め中は凍結なし',()=>{
  const f=fixture('E063');statusOn(f,1,'freeze');
  assert.deepEqual(names(enemyAct(f)),['氷牙の噛みつき']);
  f.b.redesignPlayerActions=1;
  const follow=enemyAct(f);assert.deepEqual(names(follow),['白狼の追撃']);assert.deepEqual(follow.victims,[1]);
  clear(f,'freeze');f.b.round=2;
  assert.equal(names(enemyAct(f)).length,1);
  assert.equal(f.enemy.redesignCharge?.skill.name,'氷原の猛襲');
  const before=use(f,'凍牙の吐息');enemyAct(f);
  assert.equal(use(f,'凍牙の吐息'),before);
});
test('E066 凍結者がいれば非凍結2人以下への散弾、非凍結1人なら氷弾、縛鎖は外す',()=>{
  const f=fixture('E066');statusOn(f,0,'freeze');
  const scatter=enemyAct(f);assert.deepEqual(names(scatter),['雪霊の散弾']);assert.equal(scatter.victims.length,2);assert.ok(!scatter.victims.includes(0));
  const g=fixture('E066');for(let i=0;i<5;i++)statusOn(g,i,'freeze');
  assert.deepEqual(names(enemyAct(g)),['吹雪の氷弾']);
  const h=fixture('E066');assert.deepEqual(names(enemyAct(h)),['氷霊の縛鎖']);
});
test('E069 毒対象への単体突進→殻角突き、毒解除後は角払い、同R再毒付与なし',()=>{
  const f=fixture('E069');
  assert.deepEqual(names(enemyAct(f)),['毒胞子']);clear(f,'poison');statusOn(f,2,'poison');
  const rush=enemyAct(f);assert.deepEqual(names(rush),['胞殻の大突進']);assert.deepEqual(rush.victims,[2]);
  assert.deepEqual(names(enemyAct(f)),['殻角突き']);
  clear(f,'poison');f.b.round=2;
  const sweep=enemyAct(f);assert.deepEqual(names(sweep),['角払い']);
  assert.deepEqual(names(enemyAct(f)),['殻角突き']);
  assert.equal(use(f,'毒胞子'),1);
});
test('E071 混乱中は残像、解除後の大嵐を予約し鱗粉を再付与しない',()=>{
  const f=fixture('E071');statusOn(f,3,'confusion');
  assert.deepEqual(names(enemyAct(f)),['残像の風']);
  clear(f,'confusion');f.b.round=2;
  assert.equal(names(enemyAct(f)).length,1);assert.equal(f.enemy.redesignCharge?.skill.name,'夢境の大嵐');
  enemyAct(f);assert.equal(use(f,'夢惑いの鱗粉'),0);
});
test('E074 実際の毒の奔流だけが発生源を記録し、本人由来毒の菌核弾+20%各R一度',()=>{
  const f=fixture('E074');const skill=currentSkill(f,'毒の奔流');skill.ailments[0].rate=1;f.enemy.mag=75;
  for(let i=0;i<4&&!f.b.allies.some(a=>a.statuses.poison?.extraBPoisonFrom===f.index);i++){
    f.b.round=1+i*3;enemyAct(f,{name:'毒の奔流'});
  }
  const target=f.b.allies.findIndex(a=>a.statuses.poison?.extraBPoisonFrom===f.index);assert.ok(target>=0,f.b.log.join('|'));
  f.enemy.statuses.taunt={actor:target,turns:3};
  const plain=snapshot(f);delete plain.b.allies[target].statuses.poison.extraBPoisonFrom;
  const boosted=enemyAct(f),normal=enemyAct(plain,{name:'菌核弾'});
  assert.deepEqual(names(boosted),['菌核弾']);assert.deepEqual(boosted.victims,[target]);
  assert.ok(boosted.damage>normal.damage,JSON.stringify({boosted,normal}));
  assert.equal(f.enemy.redesignExtraB.kromilBoostRound,f.b.round);
  const used=enemyAct(f,{name:'菌核弾'});assert.equal(f.enemy.redesignExtraB.kromilBoostRound,f.b.round);
  assert.ok(used.damage>0);
  // Another actual enemy's poison refresh replaces the source, including on
  // a persistent poison instance. Use a native poison normal attack.
  const other=makeEnemy(f.live,'m01_001',{dungeonId:'map1_grassland',lv:3});
  assert.equal(applyOrdinaryProfile(other,1),true);other.str=20;other.gearGapStar=1;other.sureHit=true;
  other.skillProfile.skills=other.skillProfile.skills.filter(s=>s.basic);other.skillProfile.skills[0].ailments[0].rate=1;
  other.statuses.taunt={actor:target,turns:3};
  const oi=f.b.enemies.length;f.b.enemies.push(other);
  for(let n=0;n<4&&f.b.allies[target].statuses.poison?.extraBPoisonFrom===f.index;n++)
    enemyAct({...f,enemy:other,index:oi});
  assert.ok(f.b.allies[target].statuses.poison);
  assert.equal(f.b.allies[target].statuses.poison.extraBPoisonFrom,undefined);
  // An unrelated poison cannot access the boost on a new round.
  f.b.round++;
  enemyAct(f,{name:'菌核弾'});
  assert.notEqual(f.enemy.redesignExtraB.kromilBoostRound,f.b.round);
  assert.equal(currentSkill(f,'腐土の噴出'),undefined);
});
test('E076 初動宵闇、暗闇対象だけの鍵束・解除時紫灯、旧行列なし',()=>{
  const f=fixture('E076');assert.deepEqual(names(enemyAct(f)),['宿場の宵闇']);
  clear(f,'blind');statusOn(f,4,'blind');
  const k=enemyAct(f);assert.deepEqual(names(k),['鍵束の影']);assert.deepEqual(k.victims,[4]);
  clear(f,'blind');assert.deepEqual(names(enemyAct(f)),['紫灯']);
  assert.equal(currentSkill(f,'亡者の行列'),undefined);
});
test('E077 開幕障壁、呪い対象だけ葬列、同Rは黒霧禁止、呪いなしは骸の矢',()=>{
  const f=fixture('E077');assert.ok(f.enemy.buffs.barrier?.[0]>0);
  assert.deepEqual(names(enemyAct(f)),['群王の呪詛']);clear(f,'curse');statusOn(f,2,'curse');
  const x=enemyAct(f);assert.deepEqual(names(x),['塩骸の葬列']);assert.deepEqual(x.victims,[2]);
  assert.deepEqual(names(enemyAct(f)),['骸の矢']);
  f.b.round=2;assert.deepEqual(names(enemyAct(f)),['霊廟の黒霧']);
  clear(f,'curse');assert.deepEqual(names(enemyAct(f)),['骸の矢']);
});
test('E078 光槍→守り→蹄、次R突撃準備中に許された地響きだけ、解決で障壁消費',()=>{
  const f=fixture('E078');
  const opening=enemyAct(f,{slots:3});
  assert.deepEqual(names(opening),['光槍','埋葬騎兵の守り','蹄の地響き']);
  assert.ok(f.enemy.buffs.barrier);
  f.b.round=2;
  const a=enemyAct(f);assert.equal(f.enemy.redesignCharge?.skill.name,'葬送突撃',JSON.stringify(a));
  const later=enemyAct(f,{slots:2});assert.ok(later.observed.every(n=>['蹄の地響き','待機'].includes(n)),JSON.stringify(later));
  assert.ok(later.observed.filter(n=>n==='蹄の地響き').length<=1);
  f.b.round=f.enemy.redesignCharge.round;finishRound(f);
  assert.equal(f.enemy.buffs.barrier,undefined);
  const noCharge=fixture('E078');enemyAct(noCharge,{slots:2});assert.ok(noCharge.enemy.buffs.barrier);
  enemyAct(noCharge,{name:'光槍'});assert.equal(noCharge.enemy.buffs.barrier,undefined);
  const prepared=fixture('E078');enemyAct(prepared,{slots:2});prepared.b.round=2;enemyAct(prepared);
  const during=enemyAct(prepared,{slots:2});assert.equal(during.observed.filter(n=>n==='蹄の地響き').length,1,JSON.stringify(during));
});
test('E080 羽ばたき→潮風、白翼予約後はくちばし温存、解決後の次行動で使用',()=>{
  const f=fixture('E080');
  const opening=enemyAct(f,{slots:2});assert.deepEqual(names(opening),['羽ばたき','潮風の刃']);
  f.b.round=2;enemyAct(f);assert.equal(f.enemy.redesignCharge?.skill.name,'天降る白翼');
  assert.equal(use(f,'鋭いくちばし'),0);enemyAct(f,{slots:2});assert.equal(use(f,'鋭いくちばし'),0);
  f.b.round=f.enemy.redesignCharge.round;const after=finishRound(f);
  const observed=[...after.observed];
  assert.ok(!observed.includes('鋭いくちばし'),'resolution followed by player input before next enemy slot');
  {
    const marked=f.enemy.redesignExtraB.beakTarget;
    const lost=snapshot(f);assert.ok(Number.isInteger(marked));
    lost.game.party[marked].hp=0;
    const missed=enemyAct(lost);assert.deepEqual(missed.observed,['鋭いくちばし']);
    assert.ok(missed.victims.every(i=>i!==marked));
    const aimed=enemyAct(f);assert.deepEqual(aimed.victims,[marked]);observed.push(...aimed.observed);
  }
  assert.ok(observed.includes('天降る白翼'),JSON.stringify(observed));
  assert.ok(observed.includes('鋭いくちばし'),JSON.stringify(observed));
});
test('E083 渦潮実命中が突進の条件、外れたなら水槍を挟む',()=>{
  const f=fixture('E083');
  assert.deepEqual(names(enemyAct(f)),['槍吻']);
  assert.deepEqual(names(enemyAct(f)),['渦潮']);
  assert.equal(f.enemy.redesignExtraB.swirlLanded,true);
  f.b.round=2;enemyAct(f);assert.equal(f.enemy.redesignCharge?.skill.name,'礁穿ちの突進');
  const m=fixture('E083');m.enemy.sureHit=false;m.enemy.statuses.blind={turns:5};
  // Force a real miss with independent deterministic initial seeds, not a
  // fabricated history record. Only the missed attack branch is examined.
  let missed=false;
  for(let seed=1;seed<=24&&!missed;seed++){
    m.b.rng=seed;m.b.round=seed*4;m.enemy.skillReadyRound={};m.enemy.skillUses={};
    enemyAct(m,{name:'渦潮'});missed=m.enemy.redesignExtraB.swirlAttempted&&!m.enemy.redesignExtraB.swirlLanded;
  }
  assert.ok(missed,'actual miss needed');
  assert.deepEqual(names(enemyAct(m)),['水槍']);
  m.b.round+=3;delete m.enemy.statuses.blind;m.enemy.sureHit=true;
  assert.deepEqual(names(enemyAct(m)),['渦潮']);assert.equal(m.enemy.redesignExtraB.swirlLanded,true);
  assert.equal(names(enemyAct(m)).length,1);assert.equal(m.enemy.redesignCharge?.skill.name,'礁穿ちの突進');

});
test('E085 王槍→螺旋、翌R万槍貫き2人各1回、単体を挟み同R槍の雨なし',()=>{
  const f=fixture('E085');
  assert.deepEqual(names(enemyAct(f,{slots:2})),['王槍','螺旋の突き']);f.b.round=2;
  const wide=enemyAct(f);assert.deepEqual(names(wide),['万槍貫き']);assert.equal(wide.victims.length,2);
  assert.deepEqual(names(enemyAct(f)),['王槍']);
  assert.ok(!enemyAct(f).observed.includes('槍の雨'));
  assert.equal(currentSkill(f,'万槍貫き').kind,'attack');
});
test('E093 単独構えと同行護衛の切替、護衛終了後だけ大波、同行退場時に構え追加なし',()=>{
  const solo=fixture('E093');assert.equal(solo.b.enemies.length,1);
  assert.deepEqual(names(enemyAct(solo)),['甲殻の構え']);
  const f=fixture('E093',{roll:.95});assert.ok(f.b.enemies.length>1);
  assert.deepEqual(names(enemyAct(f)),['大鋏の護り']);
  f.b.round=2;enemyAct(f);assert.equal(f.enemy.redesignCharge?.skill.name,'外殻の大波');
  const gone=fixture('E093',{roll:.95});for(const u of gone.b.enemies)if(u!==gone.enemy)u.hp=0;
  assert.deepEqual(names(enemyAct(gone)),['泡弾']);
  assert.deepEqual(names(enemyAct(gone)),['大鋏打ち']);
  assert.equal(use(gone,'甲殻の構え'),0);
});
test('E098 トルグ同行時のみ護衛、他では構え・拳、構え/護衛終了後に地鳴り',()=>{
  const solo=fixture('E098');assert.equal(solo.b.enemies.length,1);
  assert.deepEqual(names(enemyAct(solo)),['岩門の構え']);
  assert.deepEqual(names(enemyAct(solo)),['巨像の拳']);
  solo.b.round=2;delete solo.enemy.buffs.def;enemyAct(solo);assert.equal(solo.enemy.redesignCharge?.skill.name,'風蝕の地鳴り');
  let torg,clam;
  for(const roll of [[.95,.01],[.95,.25],[.95,.5],[.95,.75],[.95,.99]]){
    const q=fixture('E098',{roll});
    if(q.b.enemies.some(e=>e.monsterId==='map12_torg'))torg=q;
    if(q.b.enemies.some(e=>e.monsterId==='map12_cram'))clam=q;
    if(torg&&clam)break;
  }
  assert.ok(torg&&clam,'both actual escort cases needed');
  assert.deepEqual(names(enemyAct(torg)),['巨像の護り']);
  const escort=torg.enemy.redesignCover.target;
  assert.equal(torg.b.enemies[escort].monsterId,'map12_torg');
  const before=torg.enemy.hp,otherBefore=torg.b.enemies[escort].hp;
  playerAttack(torg,{target:escort});
  assert.ok(torg.enemy.hp<before);assert.equal(torg.b.enemies[escort].hp,otherBefore);
  assert.ok(torg.enemy.redesignPassiveState.effects.E07);
  torg.b.round=2;
  assert.deepEqual(names(enemyAct(torg)),['巨像の拳']);
  assert.equal(torg.enemy.redesignPassiveState.effects.E07,undefined);
  const afterGuard=enemyAct(torg);assert.equal(torg.enemy.redesignCharge?.skill.name,'風蝕の地鳴り',JSON.stringify(afterGuard));

  assert.deepEqual(names(enemyAct(clam)),['岩門の構え']);
  assert.notEqual(names(enemyAct(clam))[0],'巨像の護り');
});
