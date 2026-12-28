import {writeFileSync} from 'node:fs';
import {GAME_FILES,buildGameData} from '../../js/gamedata.js';
import {readCsv,readJson} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp,canEquip,equipFromStorage} from '../../js/character.js';
import {effectiveSkill,equipSkill,jobSkills,learnSkill,upgradeSkill,skillMaxLevel,changeJob,jobChangeFee} from '../../js/growth.js';
import {craft,canCraft} from '../legacy-adventure-v3/workshop.js';
import {convertMaterials} from '../../js/essences.js';
import {actionOptions,createBattle,makeEnemy,nextTurn,setPending,resolvePending,skillMp} from '../../js/battle.js';

const ids=['dark_knight','dragoon'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,p])=>[k,p.endsWith('.json')?readJson(p):readCsv(p).rows]));
raw.worldEnemyRedesign=readJson('world_enemy_redesign.json');
const data=buildGameData(raw);
if(process.env.EQ_PHYSICAL_CANDIDATE){
  const {changes}=await import('./temple3-physical-candidate.mjs');
  for(const [id,definition]of Object.entries(changes))
    data.skillRulebook.set(id,{...data.skillRulebook.get(id),basic:definition});
}
const jobWeapon={dark_knight:'greatsword',dragoon:'spear'};
const N=48;
function fixture(job,{lv=14,star=2,count=1,enhance=0,resist=false,weak=false,low=false,recipient,legacy=false,dragon=false,highDef=false,lowOwn=false,shield=false,enemyId,matchingGear=false,exactHp=false}={}){
  const specs=defaultPartySpecs(data);specs[0].job=recipient??job;
  const game=createNewGame(data,specs);const member=game.party[0];
  const elig=[...data.equipment.values()].filter(x=>x.slot==='weapon'&&x.kind===jobWeapon[job]&&!x.unique&&x.star===star);
  const item=(matchingGear?elig.find(x=>x.id==='spear_t11'):null)??elig.find(x=>canEquip(data,member,'weapon',makeGear(game,x.id)).ok);
  if(!item)throw Error(job+' weapon');
  member.equip.weapon=makeGear(game,item.id,{enh:enhance});
  const weaponIds=[item.id];
  if(shield){
    const possible=[...data.equipment.values()].filter(x=>x.slot==='shield'&&x.star===star&&!x.unique);
    const cover=possible.find(x=>canEquip(data,member,'offhand',makeGear(game,x.id)).ok);
    if(cover){member.equip.offhand=makeGear(game,cover.id);weaponIds.push(cover.id);}
    else return null;
  }
  for(const m of game.party){m.lv=lv;m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
  if(lowOwn)member.hp=Math.floor(member.hp*.29);
  const enemies=Array.from({length:count},()=>Object.assign(makeEnemy(data,'goblin',{lv}),{
    hp:low?45:1e6,maxHp:low?45:1e6,def:highDef?300:lv===14?60:100,res:lv===14?50:100,evasion:0,
    weak:weak?['fire','thunder','wind']:[],resist:resist?[job==='dragoon'?'pierce':'slash']:[],strongWeak:[],immune:[],statusAffinity:{},
  }));
  if(dragon)enemies.forEach(e=>{e.types=['dragon'];});
  if(enemyId)for(let i=0;i<enemies.length;i++){
    const authentic=makeEnemy(data,enemyId,{lv});
    enemies[i]=exactHp?authentic:{...authentic,hp:1e6,maxHp:1e6};
  }
  const battle=createBattle(data,game,{enemies,seed:7,ruleSnapshot:legacy?{combatRulesGeneration:0}:undefined});
  if(legacy)battle.combatRulesGeneration=0;
  battle.round=1;
  return {game,battle,member,weaponIds};
}
function teach(m,id,lv){
  if(!m.learned.includes(id))m.learned.push(id);
  (m.skillLevels??={})[id]=lv;
  const skill=data.skills.get(id);
  if(skill.isFinal)m.loadout.ultimate=id;
  else{const slot=skill.kind==='passive'?'passives':'actions';if(!m.loadout[slot].includes(id))m.loadout[slot].push(id);}
}
function use(c,id,{seed=7,target=0,correct=true,actor=0,element='slash'}={}){
  c.battle.turn={side:'ally',i:actor,bleedProcessed:true};
  c.battle.queue=[{side:'ally',i:(actor+1)%6}];
  c.battle.rng=seed;
  const skill=id&&effectiveSkill(data,c.game.party[actor],data.skills.get(id));
  const act=skill?{type:'skill',skillId:id,target,element}:{type:'attack',target};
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
const scenarios={early:{},resistant:{resist:true,weak:true},five:{count:5},eight:{count:8},sweep:{count:5,low:true},forged:{lv:25,star:3,enhance:8},inherit:{recipient:'warrior'},dragon:{dragon:true},dragonArmor:{dragon:true,highDef:true},nearDeath:{lowOwn:true},shield:{shield:true}};
const out={base:'55c9dcc',trials:N,activeGeneration:data.combatRulebook.activeGeneration,jobs:{}};
for(const job of ids){
 const skills=jobSkills(data,job);
 const list=skills.map(s=>{
   const levels=Array.from({length:skillMaxLevel(s)},(_,k)=>{
      const c=fixture(job);teach(c.member,s.id,k+1);
      const e=effectiveSkill(data,c.member,s);
      return {level:k+1,ap:apTotal(costs(s.id,k+1)),mp:skillMp(data,c.member,e,{battle:c.battle,actor:0}),nominal:e.mp,effect:e.effect.description};
   });
   const result={id:s.id,name:s.name,kind:s.kind,capacity:s.cost,levels};
   if(s.kind==='attack'){
     result.profile=Object.fromEntries(Object.entries(scenarios).map(([tag,config])=>[tag,Object.fromEntries(Array.from({length:skillMaxLevel(s)},(_,k)=>k+1).map(l=>[l,measure(job,s.id,l,config)]))]));
   }
   return result;
 });
 out.jobs[job]={ultimate:apUltimate(job),normal:Object.fromEntries(Object.entries(scenarios).map(([tag,config])=>[tag,measure(job,null,1,config)])),list};
}
out.setup=[];
function slot(c,id,seed){
  if(c.battle.allies[0].jump){
    c.battle.queue=[{side:'ally',i:0}];c.battle.turn=null;
    nextTurn(data,c.game,c.battle);
  }
  use(c,id,{seed});
}
function compare(job,label,sequences,conf={}){
 const results={};
 for(const [key,seq]of Object.entries(sequences)){
  const c=fixture(job,conf); c.member.mp=Math.floor(maxMp(data,c.member)*.75);
  for(const id of seq.filter(Boolean))teach(c.member,id,skillMaxLevel(data.skills.get(id)));
  let damage=0,mpDelta=0,hpDelta=0,airborne=0;
  for(let i=1;i<=N;i++){
    const z=structuredClone(c),before=z.battle.enemies[0].hp,mp=z.member.mp,own=z.member.hp;
    for(const [j,id]of seq.entries()){
      slot(z,id,Math.imul(i+113*j,0x9e3779b1)>>>0);
      airborne+=Number(Boolean(z.battle.allies[0].jump));
    }
    damage+=before-z.battle.enemies[0].hp;mpDelta+=z.member.mp-mp;hpDelta+=z.member.hp-own;
  }
  results[key]={damage:damage/N,mpDelta:mpDelta/N,hpDelta:hpDelta/N,airborne:airborne/N};
 }
 out.setup.push({job,label,...results});
}
const dark='dark_knight',dr='dragoon';
compare(dark,'reduce HP spend',{normal:[null,'dark_knight_A09'],prepare:['dark_knight_A06','dark_knight_A09']});
compare(dark,'drain after HP cost',{normal:['dark_knight_A09',null],drain:['dark_knight_A09','dark_knight_A02']},{lowOwn:true});
compare(dr,'two-turn jump',{normal:[null,null],repeat:['dragoon_A01','dragoon_A01'],jump:['dragoon_A02',null]});
compare(dr,'three-turn jump setup',{normal:[null,null,null],repeat:['dragoon_A01','dragoon_A01','dragoon_A01'],jumpFollow:['dragoon_A02',null,'dragoon_A09'],prepare:['dragoon_A06','dragoon_A02',null]});
compare(dr,'three-turn jump setup, higher equipment',{normal:[null,null,null],repeat:['dragoon_A01','dragoon_A01','dragoon_A01'],jumpFollow:['dragoon_A02',null,'dragoon_A09'],prepare:['dragoon_A06','dragoon_A02',null]},{lv:25,star:3,enhance:8});
out.authentic=[];
for(const [enemyId,lv,star,enhance]of [
 ['map4_ash_drake',20,4,0],
 ['map4_ridge_zaig',32,6,8],
 ['map4_den_rhodra',34,6,8],
 ['map4_den_ryuzan',40,7,8],
 ['eq3_sealed_dragon',43,7,8],
 ['map4_ash_hound',22,4,0],
]){
 const report={enemyId,lv,star,enhance,profile:{}};
 const probe={enemyId,lv,star,enhance,matchingGear:star===6};
 for(const id of [null,'dragoon_A01','dragoon_A03','dragoon_A05','dragoon_A08','dragoon_U01']){
   report.profile[id??'normal']=measure('dragoon',id,id?skillMaxLevel(data.skills.get(id)):1,probe);
 }
 out.authentic.push(report);
}
out.airborne=[];
for(const type of ['regular','sureHit']){
 let baseline=0,jump=0,allyShift=0;
 for(let i=1;i<=N;i++){
  const c=fixture('dragoon');teach(c.member,'dragoon_A02',5);
  const seed=Math.imul(i,0x9e3779b1)>>>0;
  for(const airborne of [false,true]){
   const z=structuredClone(c);
   const e=z.battle.enemies[0]; const own=z.member.hp;
   const before=z.game.party.slice(1).reduce((n,m)=>n+m.hp,0);
   Object.assign(e,{str:120,mag:120,mp:0,magicRate:0,tactics:null,pattern:undefined,status:null,statusRate:0,attackElement:'slash',skillProfile:null,sureHit:type==='sureHit'});
   e.statuses.taunt={actor:0,turns:4};
   // Trigger actual priority rules; does not freeze the enemy's alternate target.
   z.battle.allies[0].statuses.bind={turns:5};
   if(airborne)use(z,'dragoon_A02',{seed});
   z.battle.queue=[{side:'enemy',i:0},{side:'ally',i:4}];z.battle.turn=null;z.battle.rng=seed;
   nextTurn(data,z.game,z.battle);
   const after=z.game.party.slice(1).reduce((n,m)=>n+m.hp,0);
   if(airborne){jump+=own-z.member.hp;allyShift+=before-after;}
   else baseline+=own-z.member.hp;
  }
 }
 out.airborne.push({type,ground:baseline/N,airborne:jump/N,otherAllyLossWhileAirborne:allyShift/N});
}
out.emptySetup=[];
for(const [job,setup,follow]of [['dragoon','dragoon_A06','dragoon_A02'],['dark_knight','dark_knight_A06','dark_knight_A09']]){
 const c=fixture(job);teach(c.member,setup,1);
 const inspect=()=>actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id===setup)?.reason;
 let noFollow=inspect();
 teach(c.member,follow,1);c.battle.allies[0].statuses.fear={turns:3};
 c.member.hp=1;
 out.emptySetup.push({job,setup,noFollow,followTemporarilyUnavailable:inspect()});
}
out.hpPayment=[];
for(const generation of [0,1]){
 const c=fixture('dark_knight',{legacy:generation===0});
 c.member.hp=1;teach(c.member,'dark_knight_A09',1);
 const choice=actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id==='dark_knight_A09');
 const hp=c.member.hp,mp=c.member.mp,gauge=c.member.ultimateGauge,result=use(c,'dark_knight_A09');
 out.hpPayment.push({generation,reason:choice.reason,resolvedBlock:result.blocked??null,preservedAction:!!c.battle.turn,hp:c.member.hp-hp,mp:c.member.mp-mp,gauge:c.member.ultimateGauge-gauge});
}
out.switch=[];
{
 const game=createNewGame(data,defaultPartySpecs(data));const member=game.party[0];
 // Only resources/qualification are staged. Transfer does not forge a new weapon.
 game.facilities.temple=3;game.gold=50000;member.ap=100;
 const weaponBefore=member.equip.weapon?.id;
 const before=jobChangeFee(data,member,'dragoon');changeJob(data,game,0,'dragoon');
 const after=member.equip.weapon?.id;
 learnSkill(data,member,'dragoon_A01');learnSkill(data,member,'dragoon_A02');
 equipSkill(data,member,'dragoon_A01');equipSkill(data,member,'dragoon_A02');
 const ordered=[...data.equipment.values()].filter(x=>x.id==='cr1_spear');
 const b=createBattle(data,game,{enemies:[makeEnemy(data,'goblin',{lv:1})],seed:100});
 const reasons=()=>actionOptions(data,game,b,0).skills.filter(x=>x.skill.job==='dragoon').map(x=>[x.skill.id,x.reason]);
 const withoutSpear=reasons();const item=ordered[0];
 const knightGame=createNewGame(data,defaultPartySpecs(data));const kt=knightGame.party.find(x=>x.job==='knight');
 const starterSpear=kt?.equip.weapon?.id??null;
 // Workshop payment is real; seed five normal drops as a source fixture.
 const needsMaterials=!canCraft(data,game,item);game.storage.materials.nut_squirrel_mat=5;game.storage.materials.wolf_pup_rare=1;
 convertMaterials(data,game);
 const cash=game.gold;
 craft(data,game,item,()=>.37);
 const gear=game.storage.gear.find(x=>x.id===item.id&&x.crafted);
 equipFromStorage(data,game,member,'weapon',gear.uid);
 out.switch.push({weaponBefore,after,fee:before,AP:member.ap,withoutSpear,withSpear:reasons(),starterSpear,craftedWeapon:item.id,source:item.source,star:item.star,craftFee:cash-game.gold,needsMaterials,previousGearInStorage:game.storage.gear.some(x=>x.id===weaponBefore)});
}
out.dragonSealers=Object.values(raw.worldEnemyRedesign.enemies).filter(e=>e.types?.includes('dragon')).map(e=>[e.name,e.immune,e.statusAffinity]);
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(out,null,2)+'\n');
console.log(Object.entries(out.jobs).map(([id,j])=>[id,j.list.length,j.ultimate.minimum]));
console.log(JSON.stringify({setup:out.setup,airborne:out.airborne,hpPayment:out.hpPayment,emptySetup:out.emptySetup},null,2));
