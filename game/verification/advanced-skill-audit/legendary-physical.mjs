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


import {collectBattleHits} from '../../js/battle.js';
if(process.env.EQ_LEGEND_PHYSICAL_MAIN){

const restoreSkillData = new Map(['sword_saint_A03','sword_saint_A07'].map(id=>[id,data.skillRulebook.get(id)]));
for(const [id,entry] of restoreSkillData) if (entry?.additional){const {additional,...old}=entry;data.skillRulebook.set(id,old);}

const ss='sword_saint',ov='overlord';
const A=(job,n)=>`${job}_A0${n}`;
const U=job=>`${job}_U01`;
const out={base:'e5bd8a8',trials:N,jobs:{},probe:[]};
function measureLegend(job,id,lv,config,opts={}){
 return measure(job,id,lv,config,c=>{
  if(opts.inj)c.member.hp-=Math.min(150,c.member.hp-1);
  if(job===ov)c.battle.allies[0].overlordHaki=opts.haki??3;
  if(job===ss&&opts.chain){
   c.battle.allies[0].swordChainStage=opts.chain;
   c.battle.allies[0].swordChainId=id;
   for(const x of [1,3,4])teach(c.member,`${ss}_P0${x}`,3);
  }
 });
}
for(const [job,weapon] of [[ss,'katana'],[ov,'axe']]){
 const c=fixture(job),a=c.battle.allies[0];
 a.overlordHaki=3;
 out.jobs[job]={fee:c.charged,ultimate:apUltimate(job),normal:measureLegend(job,null,1,{}),list:jobSkills(data,job).map(s=>{
 const L=skillMaxLevel(s);
 const levels=Array.from({length:L},(_,k)=>{
   const c=fixture(job);teach(c.member,s.id,k+1);const e=effectiveSkill(data,c.member,s);
   return [apTotal(costs(s.id,k+1)),skillMp(data,c.member,e,{battle:c.battle,actor:0}),e.effect.m];
 });
 const row={id:s.id,name:s.name,kind:s.kind,capacity:s.cost,levels};
 if(s.kind==='attack')for(const [tag,conf]of Object.entries({neutral:{},five:{count:5},eight:{count:8},sweep:{count:5,low:true},def:{defBuff:true},forged:{enhance:8},inherit:{recipient:'warrior'},dual:{dual:true,weapon:'sword'},neptos:{enemyId:'map3_palace_neptos'},olarn:{enemyId:'map4_ridge_olarn'},azravel:{enemyId:'map5_null_azravel'}}))
  row[tag]=measureLegend(job,s.id,L,conf,{chain:tag==='forged'?3:0,haki:tag==='neutral'&&s.id===U(job)?0:3});
 return row;
 })};
}
for(const job of [ss,ov]){
 for(const [target,id,prep]of job===ss?[[1,A(job,1),'dead'],[0,A(job,4),'full']]:[[1,A(job,3),'dead'],[1,A(job,4),'deadAlly'],[0,A(job,5),'alone'],[0,A(job,2),'march']]){
 const c=fixture(job,{count:3});teach(c.member,id,1);
 const a=c.battle.allies[0];a.overlordHaki=3;
 if(prep==='dead')c.battle.enemies[1].hp=0;
 if(prep==='deadAlly')c.game.party[1].hp=0;
 if(prep==='alone')for(const m of c.game.party.slice(1))m.hp=0;
 if(prep==='march')for(const x of c.battle.allies)x.overlordMarch={rate:.08,remaining:2,uses:2,grantedClock:0};
 const opt=actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id===id),mp=c.member.mp,gauge=c.member.ultimateGauge;
 const result=use(c,id,{target});
 out.probe.push({job,id,target,prep,mp:c.member.mp-mp,gauge:c.member.ultimateGauge-gauge,reason:opt?.reason,targetReasons:opt?.targetReasons,turn:c.battle.turn,result,haki:a.overlordHaki,march:a.overlordMarch,guard:a.swordGuard});
 }
}
console.log(JSON.stringify(out));
for(const [id,entry]of restoreSkillData)if(entry)data.skillRulebook.set(id,entry);else data.skillRulebook.delete(id);
{

const ss='sword_saint',targets=['sword_saint_A03','sword_saint_A07'],base=new Map(targets.map(id=>[id,data.skillRulebook.get(id)]));
for(const candidate of [false,true]){
 for(const [j,id]of targets.entries()) {
   const old=base.get(id); if(!candidate){if(old){const {additional,...rest}=old;data.skillRulebook.set(id,rest);}continue;}
   data.skillRulebook.set(id,{...old,additional:{...(j===0?{base_mp:5}:{}),effects_by_level:(j===0?[1.06,1.22,1.38,1.54,1.70]:[1.15,1.30,1.45,1.60,1.75]).map(m=>({m}))}});
 }
 for(const [key,cfg]of [
  ['neptos',{enemyId:'map3_palace_neptos'}],['olarn',{enemyId:'map4_ridge_olarn'}],
  ['olarn dual',{enemyId:'map4_ridge_olarn',dual:true,weapon:'sword'}],
  ['azravel inherit',{enemyId:'map5_null_azravel',recipient:'warrior',weapon:'sword',lv:48,star:7,enhance:10}],
  ['resist',{resist:true}],['DEF up',{defBuff:true}],['legacy',{legacy:true}]
 ]){
  const vals={};for(const [suffix,lv]of [[null,1],['A01',5],['A02',5],['A03',5],['A07',1],['A07',2],['A07',3],['A07',4],['A07',5],['A09',3]]){
    const o=measure(ss,suffix?ss+'_'+suffix:null,lv,cfg);
    vals[(suffix??'normal')+'/'+lv]=[o.damage,o.mpDelta];
  }
  console.log(JSON.stringify({candidate,key,vals}));
 }
}

}

for(const [id,entry]of restoreSkillData)if(entry)data.skillRulebook.set(id,entry);else data.skillRulebook.delete(id);
{


for(const [job,key]of [['sword_saint','sword_saint_U01'],['overlord','overlord_U01']]){
 for(const count of [1,5,8])for(const stage of [0,3])for(const weak of [false,true]){
 const c=fixture(job,{count,enemyId:'map4_ridge_olarn'}),a=c.battle.allies[0];teach(c.member,key,1);c.member.ultimateGauge=100;
 if(weak)c.battle.enemies[0].hp=1;
 if(job==='sword_saint'){a.swordChainId='sword_saint_A07';a.swordChainStage=stage;}
 else a.overlordHaki=stage;
 const hits=collectBattleHits(c.battle,()=>use(c,key,{seed:7})).filter(h=>h.target.side==='enemy');
 console.log(JSON.stringify({job,count,stage,weak,hits:hits.map(h=>[h.target.i,h.damage]),bank:a.overlordHaki??a.swordChainStage,gauge:c.member.ultimateGauge,ownNext:c.battle.queue.filter(u=>u.side==='ally'&&u.i===0).length}));
 }
}
for(const killed of [false,true]){
 const c=fixture('sword_saint',{count:5});const a=c.battle.allies[0],id='sword_saint_A07';
 teach(c.member,id,5);a.swordChainStage=1;a.swordChainId=id;
 if(killed)c.battle.enemies[0].hp=1;
 const hits=collectBattleHits(c.battle,()=>use(c,id,{seed:7})).filter(h=>h.target.side==='enemy');
 console.log(JSON.stringify({id,killed,hits:hits.map(h=>[h.target.i,h.damage]),stage:a.swordChainStage,ownNext:c.battle.queue.filter(u=>u.side==='ally'&&u.i===0).length}));
}
for(const policy of ['self-only','ally-then-self','two-allies']){
 const c=fixture('overlord',{count:5,enemyId:'map4_ridge_olarn'}),a=c.battle.allies[0]; const list=[];
 for(let round=1;round<=6;round++){
  c.battle.round=round;
  for(const i of policy==='self-only'?[0]:policy==='ally-then-self'?[1,0]:[1,2,0])use(c,null,{actor:i,seed:7+round});
  list.push([round,a.overlordHaki??0,a.overlordEarnedTotal??0]);
 }
 console.log(JSON.stringify({policy,list}));
}

}
{

for(const [job,skill]of [['sword_saint','sword_saint_A01'],['overlord','overlord_A01']])for(const start of [0,40,80]){
 const c=fixture(job,{enemyId:'map3_palace_neptos'});const a=c.battle.allies[0],ultimate=job+'_U01';teach(c.member,skill,1);teach(c.member,ultimate,1);
 c.member.ultimateGauge=start;
 const g=[start],r=[];
 for(let n=1;n<=6;n++){c.battle.round=n;
  if(job==='overlord')for(const i of [1,2])use(c,null,{actor:i,seed:17+i});
  const old=c.member.ultimateGauge;const can=!actionOptions(data,c.game,c.battle,0).ultimate.reason;
  use(c,can?ultimate:skill,{seed:7+n});g.push(c.member.ultimateGauge);r.push([old,can,a.swordChainStage??a.overlordHaki??0]);
  if(can)break;
 }console.log(JSON.stringify({job,start,g,r}));
}

}
{

for(const kind of ['none','cap','barrier'])for(const guard of [false,true]){
 let hp=0,mp=0,hit=0;
 for(let i=1;i<=48;i++){
  const c=fixture('sword_saint',{enemyId:'map4_ridge_olarn'}),a=c.battle.allies[0];
  teach(c.member,'sword_saint_P05',3);teach(c.member,'sword_saint_A08',3);
  c.member.mp=Math.floor(maxMp(data,c.member)*.5);
  if(guard)use(c,'sword_saint_A08');
  if(kind==='cap')c.battle.partyBuffs.cut=[1,10];
  if(kind==='barrier')a.masterEffects.test={source:0,shield:100000,remaining:2};
  c.battle.turn=null;c.battle.queue=[{side:'enemy',i:0},{side:'ally',i:2}];
  c.battle.enemies[0].statuses.taunt={actor:0,turns:10};c.battle.rng=Math.imul(i,0x9E3779B1)>>>0;
  const before=[c.member.hp,c.member.mp];
  nextTurn(data,c.game,c.battle);
  hp+=before[0]-c.member.hp;mp+=c.member.mp-before[1];hit+=Number(before[0]>c.member.hp);
 }
 console.log(JSON.stringify({kind,guard,hp:hp/48,mp:mp/48,hit}));
}
}
{

for(const [id,wait]of [[null,false],['sword_saint_A04',false],['sword_saint_A04',true],['sword_saint_A08',false],['sword_saint_A08',true]]){
 const rows=[];
 for(const legacy of [false,true]){
  let loss=0,mpPaid=0,mpGain=0,guardAfterOwn=0,hit=0;
  for(let i=1;i<=48;i++){
   const c=fixture('sword_saint',{legacy,enemyId:'map4_ridge_olarn'}),a=c.battle.allies[0],startHp=c.member.hp;
   teach(c.member,'sword_saint_P05',3);if(id)teach(c.member,id,3);
   c.member.mp=Math.floor(maxMp(data,c.member)*.50);
   const startMP=c.member.mp;
   if(id)use(c,id,{seed:Math.imul(i,0x9e3779b1)>>>0});
   if(wait)use(c,null,{seed:i});
   mpPaid+=startMP-c.member.mp;
   guardAfterOwn+=Number(Boolean(a.swordGuard));
   c.battle.turn=null;c.battle.queue=[{side:'enemy',i:0},{side:'ally',i:2}];
   c.battle.rng=Math.imul(i,0x9e3779b1)>>>0;c.battle.enemies[0].statuses.taunt={actor:0,turns:10};
   const before=c.member.mp;nextTurn(data,c.game,c.battle);
   mpGain+=c.member.mp-before;loss+=startHp-c.member.hp;hit+=Number(startHp>c.member.hp);
  }
  rows.push({legacy,loss:loss/48,mpPaid:mpPaid/48,mpGain:mpGain/48,guardAfterOwn,hit});
 }
 console.log(JSON.stringify({id,wait,rows}));
}

}
}
