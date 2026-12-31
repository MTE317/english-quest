// Synthetic isolated trigger fixtures. Current published engine, curated enemy
// state/gear and earned-like AP for mechanism tests, NOT natural progression.
import assert from 'node:assert/strict';
import {actionOptions,collectBattleHits,createBattle,makeEnemy,nextTurn,resolvePending,setPending} from '../../js/battle.js';
import {maxHp,maxMp,canEquip} from '../../js/character.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {changeJob,equipSkill,learnSkill,learnedSkillLevel,upgradeSkill} from '../../js/growth.js';
import {JOB_ARENA_TIERS,grantArenaJobs} from '../../js/arena-jobs.js';
import {supplyJobMaterials} from '../job-material-fixture.mjs';
import {recoverAfterBattle} from '../../js/dungeon.js';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {makeFixedEquipmentGear} from '../../js/fixed-equipment.js';
const d=await loadLiveData({fixedEquipmentPublicRelease:true});
function fixture(job,passive=null,level=1,seed=41){
 const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true}),m=g.party[0];
 for(const tier of JOB_ARENA_TIERS){if(g.unlockedJobs.includes(job))break;grantArenaJobs(d,g,tier.id);}
 g.gold=30000;m.equip={};
 supplyJobMaterials(d,g,0,job);if(m.job!==job)changeJob(d,g,0,job);
 m.lv=35;m.ap=3000;m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:[]};
 const equip=(suffix,rank=1)=>{
  const id='V2-'+job+'-'+suffix;
  if(!m.learned.includes(id))learnSkill(d,m,id);
  while(learnedSkillLevel(m,d.skills.get(id))<rank)upgradeSkill(d,m,id);
  if(!m.loadout.actions.includes(id)&&!m.loadout.passives.includes(id))equipSkill(d,m,id);
  return id;
 };
 if(passive){
  const id=equip(passive,level);assert.equal(learnedSkillLevel(m,d.skills.get(id)),level);
 }
 const arm=kind=>{
  const def=d.fixedEquipmentCatalog.models.find(e=>e.subtype===kind&&e.slot==='weapon'&&e.star===1);
  const weapon=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,def.id,0);
  assert.ok(canEquip(d,m,'weapon',weapon).ok);m.equip.weapon=weapon;
 };
 for(const a of g.party){a.hp=maxHp(d,a);a.mp=maxMp(d,a);}
 const e={...makeEnemy(d,'slime'),hp:9000,maxHp:9000,str:110,mag:110,magicRate:0,skillProfile:undefined,
   tactics:undefined,attackElement:'blunt',weak:['light'],resist:[],strongWeak:[],immune:[],evasion:0};
 const b=createBattle(d,g,{enemies:[e],seed});b.round=1;
 const use=(suffix,target=0,extra={})=>{
  const id=equip(suffix);
  m.mp=maxMp(d,m);
  b.turn=null;b.queue=[{side:'ally',i:0}];
  assert.deepEqual(nextTurn(d,g,b),{side:'ally',i:0});
  assert.equal(actionOptions(d,g,b,0).skills.find(x=>x.skill.id===id).reason,'',id);
  setPending(b,{type:'skill',skillId:id,target,...extra},{answerIndex:0});
  assert.equal(resolvePending(d,g,b,true).blocked,undefined,id);
 };
 const incoming=target=>{
  e.statuses.taunt={actor:target,turns:1,n:1};
  b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  const hp=g.party[target].hp;nextTurn(d,g,b);return hp-g.party[target].hp;
 };
 return {g,m,e,b,use,incoming,arm};
}
function row(job,id,lv,baseline,withPassive,proof,conditions,controls){
 console.log(JSON.stringify({id:'V2-'+job+'-'+id,level:lv,baseline,withPassive,proof,conditions,controls}));
}
function puppet(passive,level,guard){
 const f=fixture('puppeteer',passive,level);f.use('A01');
 if(guard)f.use('A04',1);
 const ally=f.g.party[1];ally.hp=Math.floor(maxHp(d,ally)*.29);
 const before=f.b.allies[0].puppet.hp;
 const allyDamage=f.incoming(1);
 return {unitDamage:before-(f.b.allies[0].puppet?.hp??0),allyDamage};
}
for(const level of [1,5]){
 const base=puppet(null,1,true),on=puppet('P03',level,true);
 assert.ok(base.unitDamage>0&&on.unitDamage<base.unitDamage);
 row('puppeteer','P03',level,base,on,'actual incoming puppet HP','A01 summoned, A04 targeted guard; physical attack');
}
{
 const base=puppet(null,1,false),on=puppet('P06',1,false);
 assert.ok(base.allyDamage>0&&on.allyDamage<base.allyDamage&&on.unitDamage>0);
 row('puppeteer','P06',1,base,on,'actual autonomous guard','A01 summoned; ally HP29%; no explicit guard');
}
function machine(passive,level){
 const f=fixture('machinist',passive,level);f.use('A01');
 f.b.turn=null;f.b.queue=[];
 const hits=collectBattleHits(f.b,()=>nextTurn(d,f.g,f.b));
 return hits.filter(x=>x.source?.side==='ally'&&x.target.side==='enemy').reduce((n,x)=>n+x.damage,0);
}
for(const level of [1,5]){
 const base=machine(null,1),on=machine('P04',level);assert.ok(on>base&&base>0);
 row('machinist','P04',level,base,on,'actual machine autoattack damage','A01 deployed; next round start');
}
function archaeology(passive,level,scan,inbound){
 const f=fixture('archaeologist',passive,level);
 if(scan)f.use('A01');else f.b.actionClock++;
 f.b.rng=2027;
 if(inbound)return f.incoming(0);
 f.use('A03');return 9000-f.e.hp;
}
for(const [passive,inbound] of [['P03',false],['P04',true]])for(const level of [1,5]){
 const baseline=archaeology(null,1,true,inbound),on=archaeology(passive,level,true,inbound);
 const controlBase=archaeology(null,1,false,inbound),controlOn=archaeology(passive,level,false,inbound);
 assert.ok(baseline>0&&(inbound?on<baseline:on>baseline));assert.equal(controlBase,controlOn);
 row('archaeologist',passive,level,baseline,on,'actual '+(inbound?'incoming HP loss':'outgoing HP loss'),'A01 real analysis; '+(inbound?'enemy direct attack':'A03 weakness'),{controlBase,controlOn});
}
function hero(passive,level){
 const f=fixture('hero',passive,level);
 // Lethal direct attack on another member; actor and another ally remain alive.
 f.g.party[1].hp=1;f.incoming(1);
 const first={hp:f.g.party[1].hp,shield:f.b.allies[1].masterEffects?.f2Ward?.shield??0,rescued:!!f.b.f2Rescued};
 f.g.party[2].hp=1;f.incoming(2);
 return {...first,secondHp:f.g.party[2].hp};
}
for(const level of [1,5]){
 const base=hero(null,1),on=hero('P04',level);
 assert.equal(base.hp,0);assert.equal(on.hp,1);assert.equal(on.rescued,true);assert.equal(on.secondHp,0);
 assert.ok(level===1?on.shield===0:on.shield>0);
 row('hero','P04',level,base,on,'actual other-ally lethal rescue + ward','two sequential enemy direct lethal attacks');
}
function berserker(passive,level,weapon,skill){
 // Current accuracy can miss at seed 41. Use the paired landed seed so the test measures power, not hit probability.
 const f=fixture('berserker',passive,level,930217);f.arm(weapon);
 const before=f.e.hp;f.use(skill);return before-f.e.hp;
}
for(const level of [1,5]){
 const base=berserker(null,1,'greatsword','A01'),on=berserker('P03',level,'greatsword','A01');
 const controlBase=berserker(null,1,'greatsword','A02'),controlOn=berserker('P03',level,'greatsword','A02');
 assert.ok(on>base&&base>0);assert.equal(controlBase,controlOn);
 row('berserker','P03',level,base,on,'actual outgoing damage','single-target A01 + two-handed weapon',{allTargetBase:controlBase,allTargetOn:controlOn});
}
function mage(passive,dead=false){
 const f=fixture('black_mage',passive,1);f.m.mp=0;if(dead)f.m.hp=0;
 recoverAfterBattle(d,f.g);return {mp:f.m.mp,max:maxMp(d,f.m)};
}
{
 const base=mage(null),on=mage('P10'),dead=mage('P10',true);
 assert.equal(base.mp,0);assert.equal(on.mp,Math.round(on.max*.05));assert.equal(dead.mp,0);
 row('black_mage','P10',1,base,on,'native recoverAfterBattle call','surviving member at MP0 immediately after victory',{dead});
}
function ninja(passive,level,clone){
 const f=fixture('ninja',passive,level);f.arm('katana');
 if(clone)f.use('A01');else f.b.actionClock++;
 f.b.rng=2027;
 const before=f.e.hp,clonesBefore=f.b.allies[0].clones?.length??0;
 const hits=collectBattleHits(f.b,()=>f.use('A08',0,{consumeClone:clone}));
 const clonesAfter=f.b.allies[0].clones?.length??0;
 assert.equal(clonesBefore,clone?1:0);assert.equal(clonesAfter,0);
 return {damage:before-f.e.hp,hitDamages:hits.filter(x=>x.source?.side==='ally'&&x.target.side==='enemy').map(h=>h.damage),
   clonesBefore,clonesAfter,followup:f.b.log.some(l=>l.includes('影の追撃'))};
}
for(const level of [1,5]){
 const base=ninja(null,1,true),on=ninja('P01',level,true);
 const controlBase=ninja(null,1,false),controlOn=ninja('P01',level,false);
 assert.ok(on.damage>base.damage&&base.followup&&on.followup);assert.deepEqual(controlBase,controlOn);
 row('ninja','P01',level,base,on,'actual clone-spending follow-up','A01 clone created; A08 consumes it',{controlBase,controlOn});
}
