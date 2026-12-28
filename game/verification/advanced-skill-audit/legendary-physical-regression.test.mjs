import {writeFileSync} from 'node:fs';
import {GAME_FILES,buildGameData} from '../../js/gamedata.js';
import {readCsv,readJson} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp,canEquip,equipFromStorage} from '../../js/character.js';
import {effectiveSkill,equipSkill,jobSkills,learnSkill,upgradeSkill,skillMaxLevel,changeJob,jobChangeFee} from '../../js/growth.js';
import {craft,canCraft} from '../legacy-adventure-v3/workshop.js';
import {convertMaterials} from '../../js/essences.js';
import {actionOptions,createBattle,makeEnemy,nextTurn,setPending,resolvePending,skillMp} from '../../js/battle.js';

const ids=['sword_saint','overlord'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,p])=>[k,p.endsWith('.json')?readJson(p):readCsv(p).rows]));
raw.worldEnemyRedesign=readJson('world_enemy_redesign.json');
const data=buildGameData(raw);
const jobWeapon={sword_saint:'katana',overlord:'axe'};
const N=48;
function fixture(job,{lv=38,star=6,count=1,enhance=0,resist=false,weak=false,low=false,recipient,legacy=false,dragon=false,highDef=false,lowOwn=false,shield=false,enemyId,weapon,dual=false,exactHp=false,defBuff=false,ownHp=null}={}){
  const specs=defaultPartySpecs(data);
  const game=createNewGame(data,specs);
  game.unlockedJobs=[...new Set([...(game.unlockedJobs??[]),job,recipient].filter(Boolean))];
  game.gold=1e6;const charged=changeJob(data,game,0,job);
  if(recipient&&recipient!==job)changeJob(data,game,0,recipient);
  const member=game.party[0];
  member.lv=Math.max(lv,(star-1)*10); // Set up legal gear before restoring the measured combat Lv.
  const elig=[...data.equipment.values()].filter(x=>x.slot==='weapon'&&x.kind===(weapon??jobWeapon[job])&&!x.unique&&x.star===star);
  const item=elig.find(x=>canEquip(data,member,'weapon',makeGear(game,x.id)).ok);
  if(!item)return null;
  member.equip.weapon=makeGear(game,item.id,{enh:enhance});
  const weaponIds=[item.id];
  if(dual){
    teach(member,'sword_saint_P06',1);
    const off=[...data.equipment.values()].filter(x=>x.slot==='weapon'&&x.kind==='sword'&&x.star===star&&!x.unique).find(x=>canEquip(data,member,'offhand',makeGear(game,x.id)).ok);
    if(!off)return null;
    const other=makeGear(game,off.id);
    member.equip.offhand=other;weaponIds.push(off.id);
  }
  if(shield){
    const possible=[...data.equipment.values()].filter(x=>x.slot==='shield'&&x.star===star&&!x.unique);
    const cover=possible.find(x=>canEquip(data,member,'offhand',makeGear(game,x.id)).ok);
    if(cover){member.equip.offhand=makeGear(game,cover.id);weaponIds.push(cover.id);}
    else return null;
  }
  for(const m of game.party){m.lv=lv;m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
  if(lowOwn)member.hp=Math.floor(member.hp*.29);
  if(ownHp!=null)member.hp=ownHp;
  const enemies=Array.from({length:count},()=>Object.assign(makeEnemy(data,'goblin',{lv}),{
    hp:low?45:1e6,maxHp:low?350:1e6,def:highDef?300:lv===38?110:135,res:lv===38?95:130,evasion:0,
    weak:weak?['fire','thunder','wind']:[],resist:resist?['slash']:[],strongWeak:[],immune:[],statusAffinity:{},
  }));
  if(dragon)enemies.forEach(e=>{e.types=['dragon'];});
  if(enemyId)for(let i=0;i<enemies.length;i++){
    const authentic=makeEnemy(data,enemyId,{lv});
    enemies[i]=exactHp?authentic:{...authentic,hp:1e6,maxHp:1e6};
  }
  if(defBuff)enemies.forEach(e=>e.buffs={def:[.35,5]});
  const battle=createBattle(data,game,{enemies,seed:7,ruleSnapshot:legacy?{combatRulesGeneration:0}:undefined});
  if(legacy)battle.combatRulesGeneration=0;
  battle.round=1;
  return {game,battle,member,weaponIds,charged};
}
function teach(m,id,lv){
  if(!m.learned.includes(id))m.learned.push(id);
  (m.skillLevels??={})[id]=lv;
  const skill=data.skills.get(id);
  if(skill.isFinal)m.loadout.ultimate=id;
  else{const slot=skill.kind==='passive'?'passives':'actions';if(!m.loadout[slot].includes(id))m.loadout[slot].push(id);}
}
function use(c,id,{seed=7,target=0,correct=true,actor=0,element='slash',extra={}}={}){
  c.battle.turn={side:'ally',i:actor,bleedProcessed:true};
  c.battle.queue=[{side:'ally',i:(actor+1)%6}];
  c.battle.rng=seed;
  const skill=id&&effectiveSkill(data,c.game.party[actor],data.skills.get(id));
  const act=skill?{type:'skill',skillId:id,target,element,...extra}:{type:'attack',target};
  setPending(c.battle,act,{wordId:'probe'});
  return resolvePending(data,c.game,c.battle,correct);
}
function measure(job,id,rank,config,prep){
  const sums={damage:0,kills:0,spread:0,mpDelta:0,legal:0,hpDelta:0,status:0};let gear;
  const template=fixture(job,config);
  if(!template)return null;
  gear=template.weaponIds;
  if(id)teach(template.member,id,rank);
  if(data.skills.get(id)?.isFinal)template.member.ultimateGauge=100;
  prep?.(template);
  template.member.mp=Math.floor(maxMp(data,template.member)*.75);
  for(let i=1;i<=N;i++){
    const c=structuredClone(template),mp=c.member.mp,ownhp=c.member.hp,hp=c.battle.enemies.map(e=>e.hp);
    const choice=id&&(data.skills.get(id).isFinal?actionOptions(data,c.game,c.battle,0).ultimate:actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id===id));
    if(id&&(!choice||choice.reason))continue;
    sums.legal++;
    use(c,id,{seed:(Math.imul(i,0x9e3779b1)>>>0)||1});
    for(const [j,e]of c.battle.enemies.entries()){sums.damage+=hp[j]-e.hp;sums.spread+=Number(e.hp<hp[j]);sums.kills+=Number(e.hp===0);sums.status+=Number(!!(e.statuses?.seal||e.statuses?.bleed||e.statuses?.bind||Object.keys(e.debuffs??{}).length));}
    sums.mpDelta+=c.member.mp-mp;sums.hpDelta+=c.member.hp-ownhp;
  }
  return {gear,...Object.fromEntries(Object.entries(sums).map(([k,v])=>[k,k==='legal'?v:Math.round(v/N*100)/100]))};
}
function costs(id,level=1,needed=new Map()){
  needed.set(id,Math.max(level,needed.get(id)??0));
  for(const x of data.skills.get(id).effect.prerequisites??[])costs(x.id,x.level,needed);
  return needed;
}
function apTotal(needed){return [...needed].reduce((n,[id,l])=>{const s=data.skills.get(id);return n+s.apToLearn+(s.effect.levels??[]).slice(0,l-1).reduce((a,v)=>a+v.ap,0);},0);}
function apUltimate(job){
  const us=jobSkills(data,job).find(x=>x.isFinal);
  const list=jobSkills(data,job).filter(x=>!x.isFinal&&!x.effect.optional_mastery);
  let min=Infinity,answer;
  for(let bits=0;bits<2**list.length;bits++){
    let picked=0,need=new Map();
    for(let i=0;i<list.length;i++)if(bits&(1<<i)){picked++;costs(list[i].id,1,need);}
    if(picked!==10)continue;
    const total=apTotal(need)+us.apToLearn;
    if(total<min){min=total;answer=need;}
  }
  const m=fixture(job).member;m.ap=min;
  const buy=(id,l)=>{
    if(!m.learned.includes(id)){for(const p of data.skills.get(id).effect.prerequisites??[])buy(p.id,p.level);learnSkill(data,m,id);}
    for(let i=m.skillLevels?.[id]??1;i<l;i++)upgradeSkill(data,m,id);
  };
  for(const [id,l] of answer)buy(id,l);
  buy(us.id,1);
  return {minimum:min,remaining:m.ap,prerequisites:[...answer]};
}

export {data,fixture,teach,use,measure,N,apTotal,costs,apUltimate,skillMaxLevel,ids};


import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectBattleHits} from '../../js/battle.js';
import {availableJobs} from '../../js/growth.js';
const skill=(c,id)=>actionOptions(data,c.game,c.battle,0).skills.find(s=>s.skill.id===id);
const hits=(c,id,opts)=>collectBattleHits(c.battle,()=>use(c,id,opts)).filter(x=>x.target.side==='enemy');
function buy(c,id,rank=1,active=true){
 for(const p of data.skills.get(id).effect.prerequisites??[])buy(c,p.id,p.level,false);
 if(!c.member.learned.includes(id))learnSkill(data,c.member,id);
 while((c.member.skillLevels?.[id]??1)<rank)upgradeSkill(data,c.member,id);
 if(active&&![...c.member.loadout.actions,...c.member.loadout.passives].includes(id))equipSkill(data,c.member,id);
}
function block(c,id,target,pattern){
 const a=c.battle.allies[0],before=[c.member.mp,c.member.ultimateGauge,a.overlordHaki,a.swordChainStage];
 assert.match(use(c,id,{target}).blocked,pattern);
 assert.deepEqual([c.member.mp,c.member.ultimateGauge,a.overlordHaki,a.swordChainStage],before);
 assert.equal(c.battle.turn?.i,0);
 assert.equal(c.battle.pending,null);
}
test('未定の伝説職を通常の転職に追加せず、検証フラグで前提を満たす',()=>{
 const game=createNewGame(data,defaultPartySpecs(data));
 game.gold=1e6;
 for(const [job,ap]of [['sword_saint',198],['overlord',206]]){
  assert.ok(!availableJobs(data,game).some(j=>j.id===job));
  assert.throws(()=>changeJob(data,game,0,job),/選べない/);
  assert.equal(apUltimate(job).minimum,ap);
 }
});
test('二段斬りは現行だけ設計倍率へ戻り、最大二打・反復一段、撃破でそこで停止',()=>{
 const id='sword_saint_A07';
 for(const legacy of [false,true]){
  const c=fixture('sword_saint',{count:5,legacy});c.member.ap=500;buy(c,id,5);
  for(const [i,value]of [1.15,1.30,1.45,1.60,1.75].entries()){
   const e=effectiveSkill(data,c.member,data.skills.get(id),{generation:legacy?0:1,level:i+1});
   assert.equal(e.effect.m??1,legacy?1:value);
  }
  const other=c.battle.enemies[1].hp,a=c.battle.allies[0];a.swordChainStage=1;a.swordChainId=id;
  assert.equal(hits(c,id,{seed:7}).length,2);assert.equal(a.swordChainStage,2);
  c.battle.enemies[0].hp=1;
  const recorded=hits(c,id,{seed:7});assert.equal(recorded.length,1);
  assert.equal(recorded[0].target.i,0);assert.equal(c.battle.enemies[1].hp,other);
  assert.equal(a.swordChainStage,3);assert.ok(!c.battle.queue.some(x=>x.side==='ally'&&x.i===0));
 }
});
test('生存標的・味方だけを選べ、保存済みの空攻撃や単独の檄を無消費で拒否する',()=>{
 for(const [job,id]of [['sword_saint','sword_saint_A01'],['overlord','overlord_A03']]){
  const c=fixture(job,{count:3});c.member.ap=125;buy(c,id);
  c.battle.allies[0].overlordHaki=3;c.battle.enemies[1].hp=0;
  assert.match(skill(c,id).targetReasons[1],/敵/);assert.equal(skill(c,id).targetReasons[2],'');
  block(c,id,1,/敵/);
 }
 const c=fixture('overlord');c.member.ap=200;
 buy(c,'overlord_A04');buy(c,'overlord_A05');c.battle.allies[0].overlordHaki=1;
 c.game.party[1].hp=0;
 assert.match(skill(c,'overlord_A04').allyTargetReasons[1],/味方/);
 block(c,'overlord_A04',1,/味方/);
 for(const m of c.game.party.slice(1))m.hp=0;
 assert.match(skill(c,'overlord_A05').reason,/味方/);
 block(c,'overlord_A05',0,/味方/);
});
test('呼吸の間は次の本人行動で失効し、残心は有効な無心の備えでのみ回復',()=>{
 const enemy='map4_ridge_olarn',id='sword_saint_A08';
 const go=(guard,{wait=false,cap=false,barrier=false,legacy=false,saved=false}={})=>{
  const c=fixture('sword_saint',{enemyId:enemy,legacy});const a=c.battle.allies[0];c.member.ap=500;
  buy(c,'sword_saint_P05',3);buy(c,'sword_saint_A08',3);buy(c,'sword_saint_A04',3);
  c.member.mp=Math.floor(maxMp(data,c.member)*.5);
  if(saved){a.swordGuard=.05;c.battle=JSON.parse(JSON.stringify(c.battle));}
  if(guard)use(c,guard);
  if(wait)use(c,null);
  if(cap)c.battle.partyBuffs.cut=[1,10];
  if(barrier)c.battle.allies[0].masterEffects.probe={source:0,shield:100000,remaining:2};
  const before=[c.member.hp,c.member.mp];
  c.battle.turn=null;c.battle.queue=[{side:'enemy',i:0},{side:'ally',i:2}];
  c.battle.enemies[0].statuses.taunt={actor:0,turns:10};c.battle.rng=0x9E3779B1;
  nextTurn(data,c.game,c.battle);
  return {hp:before[0]-c.member.hp,mp:c.member.mp-before[1]};
 };
 const baseline=go(null);
 const mild=go('sword_saint_A04');
 assert.ok(mild.hp>0&&mild.hp<baseline.hp);assert.equal(mild.mp,0);
 assert.deepEqual(go('sword_saint_A04',{wait:true}),baseline);
 assert.deepEqual(go(null,{wait:true,saved:true}),baseline);
 const strong=go(id);assert.ok(strong.hp<mild.hp);assert.equal(strong.mp,3);
 assert.deepEqual(go(id,{cap:true}),go(null,{cap:true}));
 assert.deepEqual(go(id,{barrier:true}),{hp:0,mp:0});
 assert.equal(go('sword_saint_A04',{legacy:true}).mp,3);
});
test('覇王の号令は弱い出陣で上書きされず、より強い出陣で更新される',()=>{
 for(const legacy of [false,true]){
  const c=fixture('overlord',{count:5,legacy});
  c.member.ap=150;buy(c,'overlord_A02',1);teach(c.member,'overlord_U01',1);
  const ally=c.battle.allies[1]; c.member.ultimateGauge=100;
  use(c,'overlord_U01');assert.equal(ally.overlordMarch.rate,.08);assert.equal(ally.overlordMarch.uses,2);
  use(c,'overlord_A02');assert.equal(ally.overlordMarch.rate,legacy?.05:.08);assert.equal(ally.overlordMarch.uses,legacy?1:2);
  upgradeSkill(data,c.member,'overlord_A02');upgradeSkill(data,c.member,'overlord_A02');
  use(c,'overlord_A02');assert.equal(ally.overlordMarch.rate,.09);assert.equal(ally.overlordMarch.uses,1);
 }
});
test('奥義の演出は剣聖は一体一打、覇王は敵ごと一打で、覇気と極意を残さない',()=>{
 for(const [job,expected]of [['sword_saint',1],['overlord',8]])for(const stage of [0,3]){
  const c=fixture(job,{count:8,enemyId:'map4_ridge_olarn'}),a=c.battle.allies[0],id=job+'_U01';
  teach(c.member,id,1);c.member.ultimateGauge=100;c.battle.enemies[0].hp=1;
  if(job==='sword_saint'){a.swordChainId='sword_saint_A07';a.swordChainStage=stage;}
  else a.overlordHaki=stage;
  const h=hits(c,id,{seed:7});
  assert.equal(h.length,expected);assert.equal(new Set(h.map(x=>x.target.i)).size,expected);
  assert.equal(c.member.ultimateGauge,0);
  assert.equal(job==='sword_saint'?a.swordChainStage:a.overlordHaki,0);
  assert.ok(!c.battle.queue.some(u=>u.side==='ally'&&u.i===0));
 }
});
