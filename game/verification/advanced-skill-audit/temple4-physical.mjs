import {writeFileSync} from 'node:fs';
import {GAME_FILES,buildGameData} from '../../js/gamedata.js';
import {readCsv,readJson} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp,canEquip,equipFromStorage} from '../../js/character.js';
import {effectiveSkill,equipSkill,jobSkills,learnSkill,upgradeSkill,skillMaxLevel,changeJob,jobChangeFee} from '../../js/growth.js';
import {craft,canCraft} from '../legacy-adventure-v3/workshop.js';
import {convertMaterials} from '../../js/essences.js';
import {actionOptions,createBattle,makeEnemy,nextTurn,setPending,resolvePending,skillMp} from '../../js/battle.js';

const ids=['gladiator','assassin'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,p])=>[k,p.endsWith('.json')?readJson(p):readCsv(p).rows]));
raw.worldEnemyRedesign=readJson('world_enemy_redesign.json');
const data=buildGameData(raw);
if(process.env.EQ_PHYSICAL_CANDIDATE){
  const {changes}=await import('./temple4-physical-candidate.mjs');
  for(const [id,definition]of Object.entries(changes)){
    const patch=structuredClone(definition);
    if(id==='assassin_A03'&&process.env.EQ_PHYSICAL_RATE)patch.effect_merge.rules.next_target_damage.rate=Number(process.env.EQ_PHYSICAL_RATE);
    data.skillRulebook.set(id,{...data.skillRulebook.get(id),basic:patch});
  }
}
const jobWeapon={gladiator:'greatsword',assassin:'dagger'};
const N=48;
function fixture(job,{lv=18,star=3,count=1,enhance=0,resist=false,weak=false,low=false,recipient,legacy=false,dragon=false,highDef=false,lowOwn=false,shield=false,enemyId,weapon,dual=false,exactHp=false}={}){
  const specs=defaultPartySpecs(data);specs[0].job=recipient??job;
  const game=createNewGame(data,specs);const member=game.party[0];
  const elig=[...data.equipment.values()].filter(x=>x.slot==='weapon'&&x.kind===(weapon??jobWeapon[job])&&!x.unique&&x.star===star);
  const item=elig.find(x=>canEquip(data,member,'weapon',makeGear(game,x.id)).ok);
  if(!item)return null;
  member.equip.weapon=makeGear(game,item.id,{enh:enhance});
  const weaponIds=[item.id];
  if(dual){
    for(const [skill,visited]of [[job==='gladiator'?'gladiator_P06':'thief_P06','thief']]){
      member.visitedJobs=[...new Set([...(member.visitedJobs??[]),visited])];teach(member,skill,1);
    }
    const other=makeGear(game,item.id);if(!canEquip(data,member,'offhand',other).ok)return null;
    member.equip.offhand=other;weaponIds.push(item.id);
  }
  if(shield){
    const possible=[...data.equipment.values()].filter(x=>x.slot==='shield'&&x.star===star&&!x.unique);
    const cover=possible.find(x=>canEquip(data,member,'offhand',makeGear(game,x.id)).ok);
    if(cover){member.equip.offhand=makeGear(game,cover.id);weaponIds.push(cover.id);}
    else return null;
  }
  for(const m of game.party){m.lv=lv;m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
  if(lowOwn)member.hp=Math.floor(member.hp*.29);
  const enemies=Array.from({length:count},()=>Object.assign(makeEnemy(data,'goblin',{lv}),{
    hp:low?45:1e6,maxHp:low?45:1e6,def:highDef?300:lv===18?70:100,res:lv===18?60:100,evasion:0,
    weak:weak?['fire','thunder','wind']:[],resist:resist?[job==='assassin'?'pierce':'slash']:[],strongWeak:[],immune:[],statusAffinity:{},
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
const scenarios={early:{},resistant:{resist:true,weak:true},five:{count:5},eight:{count:8},sweep:{count:5,low:true},forged:{lv:25,star:3,enhance:8},inherit:{recipient:'warrior'},nearDeath:{lowOwn:true}};
const out={base:'c849011',trials:N,activeGeneration:data.combatRulebook.activeGeneration,jobs:{}};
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
     result.profile=Object.fromEntries(Object.entries({...scenarios,...(job==='assassin'?{bow:{weapon:'bow'},status:{},debuff:{}}:{shield:{weapon:'sword',shield:true},duel:{}})}).map(([tag,config])=>[tag,Object.fromEntries(Array.from({length:skillMaxLevel(s)},(_,k)=>k+1).map(l=>[l,measure(job,s.id,l,config,c=>{if(tag==='status')c.battle.enemies[0].statuses.bind={turns:6};if(tag==='debuff')c.battle.enemies[0].debuffs={def:[.25,6]};if(tag==='duel'){teach(c.member,'gladiator_A01',1);use(c,'gladiator_A01');c.battle.allies[0].duel.wasHit=true;}})]))]));
   }
   return result;
 });
 out.jobs[job]={ultimate:apUltimate(job),normal:Object.fromEntries(Object.entries(scenarios).map(([tag,config])=>[tag,measure(job,null,1,config)])),list};
}
out.combos=[];
function compare(job,label,sequences,conf={},withStatus=false,knock=false){
 const results={};
 for(const [key,seq]of Object.entries(sequences)){
  const c=fixture(job,conf);if(!c){results[key]=null;continue;}
  c.member.mp=Math.floor(maxMp(data,c.member)*.75);
  if(withStatus)c.battle.enemies[0].statuses.bind={turns:6};
  for(const id of seq.filter(Boolean))teach(c.member,id,skillMaxLevel(data.skills.get(id)));
  let damage=0,mpDelta=0,hpDelta=0,ailmentHits=0;
  for(let i=1;i<=N;i++){
    const z=structuredClone(c),before=z.battle.enemies[0].hp,mp=z.member.mp,own=z.member.hp;
    for(const [j,id]of seq.entries()){
      if(knock&&j>0&&z.battle.allies[0].duel)z.battle.allies[0].duel.wasHit=true;
      const seed=Math.imul(i+113*j,0x9e3779b1)>>>0;
      use(z,id,{seed:seed||1});
      if(j===0)ailmentHits+=Number(Boolean(z.battle.enemies[0].statuses.bind));
    }
    damage+=before-z.battle.enemies[0].hp;mpDelta+=z.member.mp-mp;hpDelta+=z.member.hp-own;
  }
  results[key]={damage:damage/N,mpDelta:mpDelta/N,hpDelta:hpDelta/N,ailmentOnTargetAfterFirst:ailmentHits/N};
 }
 out.combos.push({job,label,withStatus,...results});
}
for(const withStatus of [false,true])for(const weapon of ['dagger','bow']){
 const starter=weapon==='dagger'?'assassin_A01':'assassin_A06';
 const finish=weapon==='dagger'?'assassin_A09':'assassin_A08';
 compare('assassin',`2手/自職/${weapon}`,{normal:[null,finish],direct:[starter,finish],prep:['assassin_A03',finish]},{weapon},withStatus);
}
for (const id of ['map2_gate_sylvan','map2_reservoir_aquaguard']){
 compare('assassin',`3手/自前の留め針/${id}`,{normal:['assassin_A04',null,'assassin_A09'],direct:['assassin_A04','assassin_A01','assassin_A09'],prep:['assassin_A04','assassin_A03','assassin_A09']},{weapon:'dagger',enemyId:id});
}
for (const [job,finisher]of [['gladiator','gladiator_A09'],['dark_knight','dark_knight_A09']]){
 compare('gladiator',`2手/継承/${job}`,{normal:[null,finisher],direct:[finisher,finisher],prep:['assassin_A03',finisher]},
   {recipient:job,weapon:'greatsword',lv:25,star:4,enhance:8,enemyId:'map3_bounty_barl'},true);
}
compare('gladiator','two actions with live duel',(function(){return {normal:[null,'gladiator_A06'],direct:['gladiator_A02','gladiator_A06'],duel:['gladiator_A01','gladiator_A06']}})(),{},false,true);
compare('gladiator','three action finisher',{normal:[null,'gladiator_A06','gladiator_A09'],direct:['gladiator_A02','gladiator_A06','gladiator_A09'],duel:['gladiator_A01','gladiator_A06','gladiator_A09']},{},false,true);
out.authentic=[];
for(const [enemyId,lv]of [['m03_001',16],['map2_reservoir_aquaguard',19],['map2_gate_sylvan',14],['map3_bounty_barl',12],['map3_palace_neptos',20]]){
 for(const job of ids){
 const report={enemyId,lv,job,profile:{}};
 const probe={enemyId,lv,star:3};
 for(const id of [null,...(job==='gladiator'?['gladiator_A02','gladiator_A05','gladiator_A06','gladiator_A09']:['assassin_A01','assassin_A02','assassin_A05','assassin_A08','assassin_A09'])]){
   report.profile[id??'normal']=measure(job,id,id?skillMaxLevel(data.skills.get(id)):1,probe);
 }
 out.authentic.push(report);
 }
}
out.defense=[];
for(const [job,skill] of [
 ['gladiator','gladiator_A01'],['gladiator','gladiator_A03'],
 ['gladiator','gladiator_A07'],['gladiator','gladiator_A08'],
 ['gladiator','gladiator_A10'],['assassin','assassin_A07'],
]){
 for(const [enemyId,turns] of [['map2_reservoir_aquaguard',1],['m03_001',3],['map3_palace_neptos',3]]){
  const probe={enemyId,lv:18,...(skill==='gladiator_A10'?{weapon:'sword',shield:true}:{})};
  const c=fixture(job,probe);if(!c)continue;
  c.member.mp=Math.floor(maxMp(data,c.member)*.75);
  if(skill)teach(c.member,skill,skillMaxLevel(data.skills.get(skill)));
  const tally=[];
  for(const enabled of [false,true]){
   let loss=0,allLoss=0,repay=0,mpUsed=0;
   for(let i=1;i<=N;i++){
     const z=structuredClone(c),own=z.member.hp,before=z.battle.enemies[0].hp;
     const total=z.game.party.reduce((n,m)=>n+m.hp,0);
     const e=z.battle.enemies[0];const mp=z.member.mp;
     e.statuses.taunt={actor:0,turns:20};
     z.battle.allies[0].statuses.bind=undefined;delete z.battle.allies[0].statuses.bind;
     const seed=Math.imul(i,0x9e3779b1)>>>0;
     if(enabled)use(z,skill,{seed});
     for(let j=0;j<turns;j++){
       if(z.member.hp<=0)break;
       z.battle.turn=null;z.battle.queue=[{side:'enemy',i:0},{side:'ally',i:4}];
       z.battle.rng=Math.imul(i+51*j,0x9e3779b1)>>>0;
       nextTurn(data,z.game,z.battle);
       z.battle.round++;
       if(j<turns-1&&z.member.hp>0){
         // The watched unit defends by choosing a legal normal attack, ensuring
         // actor-opportunity durations actually advance. Compare equal turns.
         use(z,null,{seed:Math.imul(i+117*j,0x85ebca6b)>>>0});
       }
     }
     loss+=own-z.member.hp;allLoss+=total-z.game.party.reduce((n,m)=>n+m.hp,0);
     repay+=before-e.hp;mpUsed+=mp-z.member.mp;
   }
   tally.push({loss:loss/N,allLoss:allLoss/N,repay:repay/N,mpUsed:mpUsed/N});
  }
  out.defense.push({skill,enemyId,turns,normal:tally[0],prepared:tally[1]});
 }
}
out.stale=[];
for(const [job,id]of [
 ['gladiator','gladiator_A01'],['gladiator','gladiator_A03'],
 ['gladiator','gladiator_A08'],['assassin','assassin_A03'],
]){
 const c=fixture(job,{count:2});teach(c.member,id,1);
 c.battle.enemies[0].hp=0;
 const mp=c.member.mp,gauge=c.member.ultimateGauge;
 const resolved=use(c,id);
 out.stale.push({id,blocked:resolved.blocked??null,keptTurn:!!c.battle.turn,mpDelta:c.member.mp-mp,gaugeDelta:c.member.ultimateGauge-gauge});
}
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(out,null,2)+'\n');
console.log(Object.entries(out.jobs).map(([id,j])=>[id,j.list.length,j.ultimate.minimum]));
console.log(out.combos);
