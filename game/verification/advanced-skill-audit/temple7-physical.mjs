import {writeFileSync} from 'node:fs';
import {GAME_FILES,buildGameData} from '../../js/gamedata.js';
import {readCsv,readJson} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp,canEquip,equipFromStorage} from '../../js/character.js';
import {effectiveSkill,equipSkill,jobSkills,learnSkill,upgradeSkill,skillMaxLevel,changeJob,jobChangeFee} from '../../js/growth.js';
import {craft,canCraft} from '../legacy-adventure-v3/workshop.js';
import {convertMaterials} from '../../js/essences.js';
import {actionOptions,createBattle,makeEnemy,nextTurn,setPending,resolvePending,skillMp} from '../../js/battle.js';

const ids=['puppeteer','machinist'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,p])=>[k,p.endsWith('.json')?readJson(p):readCsv(p).rows]));
raw.worldEnemyRedesign=readJson('world_enemy_redesign.json');
const data=buildGameData(raw);
const jobWeapon={puppeteer:'instrument',machinist:'hammer'};
const N=48;
function fixture(job,{lv=32,star=6,count=1,enhance=0,resist=false,weak=false,low=false,recipient,legacy=false,dragon=false,highDef=false,lowOwn=false,shield=false,enemyId,weapon,dual=false,exactHp=false}={}){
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
    hp:low?45:1e6,maxHp:low?350:1e6,def:highDef?300:lv===32?104:135,res:lv===32?100:130,evasion:0,
    weak:weak?['fire','thunder','wind']:[],resist:resist?[job==='puppeteer'?'none':'blunt']:[],strongWeak:[],immune:[],statusAffinity:{},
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


if (process.env.EQ_TEMPLE7_MAIN) {

const p='puppeteer',m='machinist';
const A=(job,n)=>`${job}_A0${n}`,U=job=>`${job}_U01`;
const status=(c,job)=>job===p?c.battle.allies[0].puppet:c.battle.allies[0].machine;
function boot(c,job,l=1){
 const id=A(job,1);teach(c.member,id,l);use(c,id,{target:0});
}
function splitMeasure(job,seq,{pre,config={},full=false}={}){
 const sums={damage:0,mp:0,legal:0,remaining:0,shield:0};
 for(let i=1;i<=N;i++){
  const c=fixture(job,config);if(!c)return null;
  c.member.mp=Math.round(maxMp(data,c.member)*.75);
  for(const [id,lv]of seq)if(id)teach(c.member,id,lv);
  pre?.(c);
  const before=c.battle.enemies.reduce((z,e)=>z+e.hp,0),mp=c.member.mp;
  for(const [j,[id,lv,target=0,element='attack']]of seq.entries()){
   if(id&&data.skills.get(id).isFinal)c.member.ultimateGauge=100;
   const opt=id&&(data.skills.get(id).isFinal?actionOptions(data,c.game,c.battle,0).ultimate:actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id===id));
   if(opt?.reason)continue;
   use(c,id,{seed:Math.imul(i+17*j,0x9e3779b1)>>>0,target,element});sums.legal++;
  }
  sums.damage+=before-c.battle.enemies.reduce((z,e)=>z+e.hp,0);sums.mp+=mp-c.member.mp;
  sums.remaining+=status(c,job)?.remaining??0;sums.shield+=c.battle.allies.reduce((n,a)=>n+Object.values(a.masterEffects??{}).reduce((r,e)=>r+(e.shield??0),0),0);
 }
 return Object.fromEntries(Object.entries(sums).map(([k,v])=>[k,Math.round(v/N*100)/100]));
}
const out={base:'ac7aeab',trials:N,jobs:{}};
for(const job of ids){
 const c=fixture(job);c.game.facilities.temple=7;c.game.gold=1e6;const fee=changeJob(data,c.game,1,job);
 const skills=jobSkills(data,job).map(s=>{
  const rank=skillMaxLevel(s);
  const values=Array.from({length:rank},(_,i)=>{
   const c=fixture(job);teach(c.member,s.id,i+1);
   const e=effectiveSkill(data,c.member,s);
   return {ap:s.isFinal?apUltimate(job).minimum:apTotal(costs(s.id,i+1)),mp:skillMp(data,c.member,e,{battle:c.battle,actor:0}),rule:e.effect.rules,desc:e.effect.description};
  });
  return {id:s.id,name:s.name,kind:s.kind,capacity:s.cost,values,...(s.kind==='attack'?{
   hits:Object.fromEntries(Object.entries({single:{},five:{count:5},eight:{count:8},sweep:{count:5,low:true},neptos:{enemyId:'map3_palace_neptos'},olarn:{enemyId:'map4_ridge_olarn'},azravel:{enemyId:'map5_null_azravel'},forged:{enhance:8},inherit:{recipient:job===p?'black_mage':'warrior',weapon:job===p?'rod':'axe'}}).map(([key,config])=>[key,splitMeasure(job,[[s.id,rank]],{config,pre:c=>{if(!s.isFinal)boot(c,job,5);}})]))
  }:{})};
 });
 out.jobs[job]={fee,normal:measure(job,null,1,{}),skills};
}
const probe=(job,id,prep={},useExtra={})=>{
 const c=fixture(job,{count:3});teach(c.member,id,1);boot(c,job);
 Object.assign(status(c,job),prep.device??{});
 if(prep.dead)c.battle.enemies[1].hp=0;
 if(prep.hurt)status(c,job).hp-=Math.min(10,status(c,job).hp-1);
 const opt=actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id===id);
 const before={mp:c.member.mp,device:structuredClone(status(c,job)),repair:c.battle.allies[0].puppetRepairs??c.battle.allies[0].machineRepairs};
 const result=use(c,id,useExtra);
 return {id,reason:opt?.reason,targetReasons:opt?.targetReasons,before,after:{mp:c.member.mp,device:status(c,job),repair:c.battle.allies[0].puppetRepairs??c.battle.allies[0].machineRepairs},turn:c.battle.turn,result};
};
out.noops=[
 probe(p,A(p,3),{device:{stance:'guard'}}),probe(p,A(p,5)),probe(p,A(p,5),{hurt:true,device:{remaining:1}}),
 probe(p,A(p,7),{dead:true},{target:1}),probe(p,A(p,9),{device:{remaining:1}},{element:'guard'}),
 probe(m,A(m,4),{device:{mode:'guard',modeBonus:.08}},{element:'guard'}),probe(m,A(m,4),{},{element:'ice'}),
 probe(m,A(m,7),{hurt:true,device:{remaining:1,fuel:0}}),probe(m,A(m,8),{device:{remaining:1,fuel:2}}),
];
out.sequences=[];
for(const [job,enemyId,config] of [[p,'map3_palace_neptos',{}],[p,'map4_ridge_olarn',{}],[m,'map3_palace_neptos',{}],[m,'map4_ridge_olarn',{}],[m,'map5_null_azravel',{lv:48,star:7,enhance:10}]]){
 config.enemyId=enemyId;
 for(const count of [1,5,8]){
 const plain=Array.from({length:3},()=>[null,1]);
 const sequences=job===p?{normal:plain,shoot:[[A(p,1),5],[A(p,2),5],[A(p,2),5]],aoe:[[A(p,1),5],[A(p,6),3],[A(p,6),3]],shield:[[A(p,1),5],[A(p,3),1],[A(p,8),3]],quick:[[A(p,1),5],[A(p,9),3,0,'guard'],[A(p,8),3]]}
 :{normal:plain,shoot:[[A(m,1),5],[A(m,2),5],[A(m,2),5]],aoe:[[A(m,1),5],[A(m,6),3],[A(m,5),5]],over:[[A(m,1),5],[A(m,8),3],[A(m,2),5]],repair:[[A(m,1),5],[A(m,5),5],[A(m,6),3]],fire:[[A(m,1),5],[A(m,5),5],[A(m,9),3]]};
 const vals=Object.fromEntries(Object.entries(sequences).map(([key,seq])=>[key,splitMeasure(job,seq,{config:{...config,count}})]));
 out.sequences.push({job,enemyId,count,vals});
 }
}
console.log(JSON.stringify(out));

}
