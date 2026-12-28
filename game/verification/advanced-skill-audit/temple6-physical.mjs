import {writeFileSync} from 'node:fs';
import {GAME_FILES,buildGameData} from '../../js/gamedata.js';
import {readCsv,readJson} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeGear,maxHp,maxMp,canEquip,equipFromStorage} from '../../js/character.js';
import {effectiveSkill,equipSkill,jobSkills,learnSkill,upgradeSkill,skillMaxLevel,changeJob,jobChangeFee} from '../../js/growth.js';
import {craft,canCraft} from '../legacy-adventure-v3/workshop.js';
import {convertMaterials} from '../../js/essences.js';
import {actionOptions,createBattle,makeEnemy,nextTurn,setPending,resolvePending,skillMp} from '../../js/battle.js';

const ids=['ascetic','bounty_hunter'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,p])=>[k,p.endsWith('.json')?readJson(p):readCsv(p).rows]));
raw.worldEnemyRedesign=readJson('world_enemy_redesign.json');
const data=buildGameData(raw);
const jobWeapon={ascetic:'fist',bounty_hunter:'bow'};
const N=48;
function fixture(job,{lv=28,star=5,count=1,enhance=0,resist=false,weak=false,low=false,recipient,legacy=false,dragon=false,highDef=false,lowOwn=false,shield=false,enemyId,weapon,dual=false,exactHp=false}={}){
  const specs=defaultPartySpecs(data);specs[0].job=recipient??job;
  const game=createNewGame(data,specs);const member=game.party[0];
  member.lv=Math.max(lv,(star-1)*10); // Set up legal gear before restoring the measured combat Lv.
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
    hp:low?45:1e6,maxHp:low?350:1e6,def:highDef?300:lv===28?100:125,res:lv===28?90:110,evasion:0,
    weak:weak?['fire','thunder','wind']:[],resist:resist?[job==='bounty_hunter'?'pierce':'blunt']:[],strongWeak:[],immune:[],statusAffinity:{},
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
if(process.env.EQ_TEMPLE6_MAIN){
const summary={base:'6c6c2ee',trials:N,jobs:{},scenarios:[]};
for(const job of ids){
 const c=fixture(job);c.game.facilities.temple=6;c.game.gold=1e6;
 const paid=changeJob(data,c.game,1,job);
 summary.jobs[job]={
  ultimate:apUltimate(job),normal:measure(job,null,1,{}),paid,fee:jobChangeFee(data,c.game.party[2],job),
  list:jobSkills(data,job).map(s=>({
   id:s.id,name:s.name,kind:s.kind,capacity:s.cost,
   levels:Array.from({length:skillMaxLevel(s)},(_,k)=>{
    const c=fixture(job);teach(c.member,s.id,k+1);const e=effectiveSkill(data,c.member,s);
    return {ap:apTotal(costs(s.id,k+1)),mp:skillMp(data,c.member,e,{battle:c.battle,actor:0}),effect:e.effect};
   }),
   ...(s.kind==='attack'?{profile:Object.fromEntries(Object.entries({
    neutral:{},resist:{resist:true},sweep:{count:5,low:true},five:{count:5},eight:{count:8},forged:{enhance:8},inherit:{recipient:'warrior'},
    barl:{enemyId:'map3_bounty_barl'},neptos:{enemyId:'map3_palace_neptos'},azravel:{enemyId:'map5_null_azravel'},
    ...(job==='bounty_hunter'?{gun:{weapon:'gun'}}:{})
   }).map(([tag,opt])=>[tag,measure(job,s.id,skillMaxLevel(s),opt)]))}:{})
  }))
 };
}
function play({job,config={},setup,seq}){
 const keys=['dmg','mp','heal','pursuit','mark','bind','skillTurns'];const sum=Object.fromEntries(keys.map(k=>[k,0]));
 for(let i=1;i<=N;i++){
  const c=fixture(job,config);if(!c)return null;
  c.member.mp=Math.floor(maxMp(data,c.member)*.65);setup?.(c);
  for(const [id,,rank]of seq)if(id)teach(c.member,id,rank??1);
  const mh=c.member.hp,mp=c.member.mp,before=c.battle.enemies.reduce((a,e)=>a+e.hp,0);
  for(const [j,[id,target=0]]of seq.entries()){
   if(id&&data.skills.get(id).isFinal)c.member.ultimateGauge=100;
   const choice=id&&(data.skills.get(id).isFinal?actionOptions(data,c.game,c.battle,0).ultimate:actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id===id));
   if(id&&(!choice||choice.reason))continue;
   sum.skillTurns+=Number(Boolean(id));
   use(c,id,{seed:(Math.imul(i+113*j,0x9e3779b1)>>>0)||1,target,extra:id==='bounty_hunter_A07'?{targets:c.battle.enemies.map((_,j)=>j).slice(0,effectiveSkill(data,c.member,data.skills.get(id)).effect.target_limit??1)}:{}});
  }
  sum.dmg+=before-c.battle.enemies.reduce((a,e)=>a+e.hp,0);
  sum.mp+=mp-c.member.mp;sum.heal+=c.member.hp-mh;
  sum.pursuit+=c.battle.allies[0].pursuit??0;sum.mark+=Number(Boolean(c.battle.allies[0].mark));
  sum.bind+=c.battle.enemies.filter(e=>e.statuses.bind).length;
 }
 return Object.fromEntries(keys.map(k=>[k,Math.round(sum[k]/N*100)/100]));
}
const Q='ascetic_A02',R='ascetic_A01',C='ascetic_A09',H='bounty_hunter_A02',M='bounty_hunter_A01',F='bounty_hunter_A09',S='bounty_hunter_A05',T='bounty_hunter_A06';
for(const [job,config,tag,setup,seq] of [
 ...['map3_palace_neptos','map4_ridge_olarn'].flatMap(enemyId=>[false,true].flatMap(forge=>Object.entries({basic:[[null],[C,0,3]],double:[[Q,0,3],[C,0,3]],prep:[[R,0,3],[C,0,3]]}).map(([key,seq])=>['ascetic',{enemyId,enhance:forge?8:0},enemyId+'/'+forge+'/'+key,c=>{c.member.hp-=100;teach(c.member,'ascetic_P01',1);},seq]))),
 ...['map3_palace_neptos','map4_ridge_olarn'].flatMap(enemyId=>Object.entries({direct:[[H,0,3],[H,0,3],[H,0,3],[F,0,3]],mark:[[M],[H,0,3],[H,0,3],[F,0,3]],line:[[M],[S,0,3],[H,0,3],[F,0,3]],full:[[M],[H,0,3],[H,0,3],[H,0,3],[F,0,3]]}).map(([key,seq])=>['bounty_hunter',{enemyId},enemyId+'/'+key,c=>teach(c.member,'bounty_hunter_P01',1),seq])),
 ...[1,5,8].map(count=>['bounty_hunter',{count},'bind/'+count,undefined,[['bounty_hunter_A07',0,3]]]),
]){
 summary.scenarios.push({job,tag,result:play({job,config,setup,seq})});
}
function probe(job,id,{legacy=false,mark=false,dead=false}={}){
 const c=fixture(job,{count:2,legacy});teach(c.member,id,1);
 if(mark){c.battle.allies[0].mark={target:0,remaining:4};c.battle.allies[0].pursuit=0;}
 if(dead)c.battle.enemies[1].hp=0;
 const opt=actionOptions(data,c.game,c.battle,0).skills.find(s=>s.skill.id===id);
 const before=[c.member.mp,c.member.ultimateGauge];
 const result=use(c,id,{target:dead?1:0});
 return {id,legacy,reason:opt?.reason,targetReasons:opt?.targetReasons,mp:c.member.mp-before[0],gauge:c.member.ultimateGauge-before[1],turn:c.battle.turn,result,master:c.battle.allies[0].masterEffects};
}
summary.noops=[probe('ascetic','ascetic_A05'),probe('ascetic','ascetic_A01'),probe('bounty_hunter',M,{dead:true}),probe('bounty_hunter',S,{mark:true}),probe('bounty_hunter',T,{mark:true,dead:true})];
if(process.env.EQ_TEMPLE6_MAIN)console.log(JSON.stringify(summary));
const transfer=[];
for (const [label,rules] of [['prior',{}],['candidate',{bounty_hunter_A06:{effects_by_level:[{rules:{move_mark:{carry:1}}},{rules:{move_mark:{carry:2}}},{rules:{move_mark:{carry:3}}}]},
 bounty_hunter_A02:{effect_merge:{rules:{own_mark_damage:.24}}},
 bounty_hunter_A01:{base_mp:2}}]]) {
 const backups=[M,H,T].map(id=>[id,data.skillRulebook.get(id)]);
 if(label==='prior')for(const [id,entry]of backups)if(entry){const {additional,...carry}=entry;data.skillRulebook.set(id,carry);}
 for (const [id,additional]of Object.entries(rules))data.skillRulebook.set(id,{...data.skillRulebook.get(id),additional});
 for(const [enemyId,lv,star,enhance] of [['map3_palace_neptos',28,5,0],['map4_ridge_olarn',28,5,0],['map5_null_azravel',48,7,10]]) {
  for(const [context,recipient,weapon]of [['self',null,'bow'],['inherit','gunner','gun']]){
   const job='bounty_hunter',config={enemyId,lv,star,enhance,recipient,weapon};
   const selected=fixture(job,config);if(!selected)continue;
   const setup=c=>teach(c.member,'bounty_hunter_P01',1);
   const base=[[H,0,3],[H,0,3],[H,0,3],[F,0,3]];
   const mark=[[M],[H,0,3],[H,0,3],[F,0,3]];
   const extended=[[M],[H,0,3],[H,0,3],[H,0,3],[F,0,3]];
   const extendedBase=[[H,0,3],[H,0,3],[H,0,3],[H,0,3],[F,0,3]];
   transfer.push({label,enemyId,context,base:play({job,config,setup,seq:base}),mark:play({job,config,setup,seq:mark}),extended:play({job,config,setup,seq:extended}),extendedBase:play({job,config,setup,seq:extendedBase})});
  }
 }
 const job='bounty_hunter',config={enemyId:'map4_ridge_olarn',count:5};
 for(const rank of [1,2,3]) {
  const setup=c=>{teach(c.member,'bounty_hunter_P01',1);c.battle.allies[0].mark={target:0,remaining:1};c.battle.allies[0].pursuit=3;};
  transfer.push({label,rank,retag:play({job,config,setup,seq:[[M,1]]}),move:play({job,config,setup,seq:[[T,1,rank]]}),
   retagStrike:play({job,config,setup,seq:[[M,1],[H,1,3]]}),moveStrike:play({job,config,setup,seq:[[T,1,rank],[H,1,3]]})});
 }
 for(const [id,prior]of backups)if(prior)data.skillRulebook.set(id,prior);else data.skillRulebook.delete(id);
}
if(process.env.EQ_TEMPLE6_MAIN)console.log(JSON.stringify(transfer));

const qi=[];
for(const label of ['prior','candidate']){
 const prior=data.skillRulebook.get(C);
 if(label==='candidate')data.skillRulebook.set(C,{...prior,additional:{...prior?.additional,base_mp:10}});
 else if(prior){const {additional,...carry}=prior;data.skillRulebook.set(C,carry);}
 for(const [enemyId,lv,star,enhance,recipient,weapon]of [
  ['map3_palace_neptos',28,5,0,'ascetic','fist'],['map4_ridge_olarn',28,5,0,'ascetic','fist'],
  ['map5_null_azravel',48,7,10,'ascetic','fist'],['map5_null_azravel',48,7,10,'warrior','sword'],
  ['map4_ridge_olarn',28,5,0,'ascetic',false],
 ]){
  const setup=c=>{c.member.hp-=Math.min(300,c.member.hp-1);teach(c.member,'ascetic_P01',1);if(weapon===false) c.member.equip.weapon=null;};
  const config={enemyId,lv,star,enhance,recipient,weapon:weapon||'fist'},job='ascetic';
  const results={};
  for(const [tag,seq]of Object.entries({normal:[[null],[C,0,3]],attacks:[[Q,0,3],[C,0,3]],breath:[[R,0,3],[C,0,3]]})){
   results[tag]=play({job,config,setup,seq});
  }
  qi.push({label,config,results});
 }
 if(prior)data.skillRulebook.set(C,prior);else data.skillRulebook.delete(C);
}
if(process.env.EQ_TEMPLE6_MAIN)console.log(JSON.stringify(qi));

}
