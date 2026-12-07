import {writeFileSync} from 'node:fs';
import {GAME_FILES,buildGameData} from '../../js/gamedata.js';
import {readCsv,readJson} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp,canEquip} from '../../js/character.js';
import {effectiveSkill,jobSkills,learnSkill,upgradeSkill,skillMaxLevel} from '../../js/growth.js';
import {actionOptions,createBattle,makeEnemy,nextTurn,setPending,resolvePending,skillMp} from '../../js/battle.js';

const ids=['berserker','samurai'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,p])=>[k,p.endsWith('.json')?readJson(p):readCsv(p).rows]));
raw.worldEnemyRedesign=readJson('world_enemy_redesign.json');
const data=buildGameData(raw);
if(process.env.EQ_PHYSICAL_CANDIDATE){
  const {changes}=await import('./early-physical-candidate.mjs');
  for(const [id,definition]of Object.entries(changes))
    data.skillRulebook.set(id,{...data.skillRulebook.get(id),basic:definition});
}
const jobWeapon={berserker:'axe',samurai:'katana'};
const N=48;
function fixture(job,{lv=7,star=2,count=1,enhance=0,resist=false,weak=false,low=false,dual=false,recipient,legacy=false}={}){
  const specs=defaultPartySpecs(data);specs[0].job=recipient??job;
  const game=createNewGame(data,specs);const member=game.party[0];
  const elig=[...data.equipment.values()].filter(x=>x.slot==='weapon'&&x.kind===jobWeapon[job]&&!x.unique&&x.star===star);
  const item=elig.find(x=>canEquip(data,member,'weapon',makeGear(game,x.id)).ok);
  if(!item)throw Error(job+' weapon');
  member.equip.weapon=makeGear(game,item.id,{enh:enhance});
  const weaponIds=[item.id];
  if(dual){
    teach(member,`${job}_P06`,1);
    const pair=elig.find(x=>canEquip(data,member,'offhand',makeGear(game,x.id)).ok);
    if(!pair) return null;
    member.equip.offhand=makeGear(game,pair.id,{enh:enhance}); weaponIds.push(pair.id);
  }
  for(const m of game.party){m.lv=lv;m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
  const enemies=Array.from({length:count},()=>Object.assign(makeEnemy(data,'goblin',{lv}),{
    hp:low?45:1e6,maxHp:low?45:1e6,def:lv===7?35:100,res:lv===7?30:100,evasion:0,
    weak:weak?['fire','thunder']:[],resist:resist?['slash']:[],strongWeak:[],immune:[],statusAffinity:{},
  }));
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
  const sums={damage:0,kills:0,spread:0,mpDelta:0,legal:0};let gear;
  const template=fixture(job,config);
  if(!template)return null;
  gear=template.weaponIds;
  if(id)teach(template.member,id,rank);
  if(data.skills.get(id)?.isFinal)template.member.ultimateGauge=100;
  prep?.(template);
  template.member.mp=Math.floor(maxMp(data,template.member)*.75);
  for(let i=1;i<=N;i++){
    const c=structuredClone(template),mp=c.member.mp,hp=c.battle.enemies.map(e=>e.hp);
    const choice=id&&(data.skills.get(id).isFinal?actionOptions(data,c.game,c.battle,0).ultimate:actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id===id));
    if(id&&(!choice||choice.reason))continue;
    sums.legal++;
    use(c,id,{seed:(Math.imul(i,0x9e3779b1)>>>0)||1});
    for(const [j,e]of c.battle.enemies.entries()){sums.damage+=hp[j]-e.hp;sums.spread+=Number(e.hp<hp[j]);sums.kills+=Number(e.hp===0);}
    sums.mpDelta+=c.member.mp-mp;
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
const scenarios={early:{},resistant:{resist:true,weak:true},five:{count:5},eight:{count:8},sweep:{count:5,low:true},forged:{lv:25,star:3,enhance:8},twoHands:{dual:true},inherit:{recipient:'warrior'}};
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
     if(s.id==='berserker_A04'||s.id==='berserker_U01')result.prepared=measure(job,s.id,skillMaxLevel(s),{},c=>{teach(c.member,'berserker_P01',1);c.battle.allies[0].anger=3;});
     if(s.id==='samurai_A09'||s.id==='samurai_U01')result.prepared=Object.fromEntries(['A01','A02'].map(k=>[k,measure(job,s.id,skillMaxLevel(s),{},c=>{teach(c.member,'samurai_'+k,1);use(c,'samurai_'+k);})]));
   }
   return result;
 });
 out.jobs[job]={ultimate:apUltimate(job),normal:Object.fromEntries(Object.entries(scenarios).map(([tag,config])=>[tag,measure(job,null,1,config)])),list};
}
out.setup=[];
for(const dual of [false,true]) for(const [setupLv,attackLv]of [[1,1],[3,3],[5,5]]) {
 const alternatives={};
 for(const withPrep of [false,true]){
   let damage=0,mpDelta=0;
   for(let i=1;i<=N;i++){
     const c=fixture('samurai',{dual});c.member.mp=Math.floor(maxMp(data,c.member)*.75);
     const hp=c.battle.enemies[0].hp,mp=c.member.mp;
     teach(c.member,'samurai_A07',setupLv);teach(c.member,'samurai_A09',attackLv);
     use(c,withPrep?'samurai_A07':null,{seed:Math.imul(i,0x9e3779b1)>>>0});
     use(c,'samurai_A09',{seed:Math.imul(i+987,0x85ebca6b)>>>0});
     damage+=hp-c.battle.enemies[0].hp;mpDelta+=c.member.mp-mp;
   }
   alternatives[withPrep?'preparationThenSkill':'normalThenSkill']={damage:damage/N,mpDelta:mpDelta/N};
 }
 out.setup.push({dual,setupLv,attackLv,...alternatives});
}
out.incoming=[];
for(const [job,setup,extra]of [
 ['samurai','samurai_A02',null],['samurai','samurai_A02','samurai_P04'],
 ['samurai','samurai_A05',null],['samurai','samurai_A06',null],
 ['samurai','samurai_A08',null],
 ['berserker','berserker_A03',null],['berserker',null,'berserker_P04'],
]) for(const attack of ['slash','blunt','magic']){
  const results={};
  for(const enabled of [false,true]){
    let taken=0,returnDmg=0;
    for(let i=1;i<=N;i++){
      const c=fixture(job);
      const e=c.battle.enemies[0];
      Object.assign(e,{str:100,mag:100,mp:1000,magicRate:attack==='magic'?1:0,tactics:null,status:null,statusRate:0,pattern:undefined,attackElement:attack==='magic'?'fire':attack,skillProfile:null});
      e.statuses.taunt={actor:0,turns:10};
      if(extra==='berserker_P04')c.battle.allies[0].statuses.burn={turns:10};
      if(enabled&&extra)teach(c.member,extra,skillMaxLevel(data.skills.get(extra)));
      if(enabled&&setup){
        teach(c.member,setup,skillMaxLevel(data.skills.get(setup)));
        use(c,setup,{seed:i});
      }
      const hp=c.member.hp,before=e.hp;
      c.battle.turn=null;c.battle.pending=null;
      c.battle.queue=[{side:'enemy',i:0},{side:'ally',i:4}];c.battle.rng=Math.imul(i,0x9e3779b1)>>>0;
      nextTurn(data,c.game,c.battle);
      taken+=hp-c.member.hp;returnDmg+=before-e.hp;
    }
    results[enabled?'prepared':'noPreparation']={hpLost:taken/N,retaliation:returnDmg/N};
  }
  out.incoming.push({job,setup,extra,attack,...results});
}
const combos=[['berserker','berserker_A05'],['berserker','berserker_A07']];
out.noOp=combos.map(([job,id])=>{
 const c=fixture(job);teach(c.member,id,1);
 const can=actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id===id);
 const hp=c.member.hp,mp=c.member.mp,gauge=c.member.ultimateGauge;
 use(c,id);
 return {id,block:can.reason,hpDelta:c.member.hp-hp,mpDelta:c.member.mp-mp,gaugeDelta:c.member.ultimateGauge-gauge,ownAction:!c.battle.turn};
});
const conditions=Object.values(raw.worldEnemyRedesign.enemies);
out.fearEnemies=conditions.filter(e=>e.actions.some(a=>a.ailments?.some(x=>x.id==='fear'))).map(e=>e.name);
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(out,null,2)+'\n');
console.log(Object.entries(out.jobs).map(([id,j])=>[id,j.list.length,j.ultimate.minimum]));
console.log(out.noOp,out.fearEnemies);
