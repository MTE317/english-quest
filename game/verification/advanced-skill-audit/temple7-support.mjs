import { readCsv, readJson } from '../../tests/helpers.js';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill, jobSkills, learnSkill, upgradeSkill, changeJob, skillMaxLevel, usedCapacity } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, allyStatusChance, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../../js/battle.js';
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,f])=>[k,f.endsWith('.json')?readJson(f):readCsv(f).rows]));
if(process.argv.includes('--mode=before')) for(const id of ['beastmaster_A06','merchant_A05']) delete raw.skillRetuning.additional_changes[id];
const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
const norm= n=>Math.round(n*100)/100;
const jobs=['jester','gambler'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=7;g.gold=100000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={jester:'instrument',gambler:'gun',white_mage:'staff'}[job];
 if(kind){
  const d=[...data.equipment.values()].find(x=>x.slot==='weapon'&&x.kind===kind&&x.star===star&&!x.unique&&!x.crafted&&canEquip(data,m,'weapon',{id:x.id}).ok);
  m.equip.weapon=makeGear(g,d.id);m.equip.weapon.enh=enh;
 }
 for(const a of g.party){a.lv=lv;a.hp=maxHp(data,a);a.mp=maxMp(data,a);}
 const enemies=Array.from({length:n},()=>Object.assign(makeEnemy(data,'goblin',{lv:lv}),{skillProfile:null,hp:1e6,maxHp:1e6,def:star===3?100:50,res:star===3?100:50,weak:[],resist:[],types:['beast'],strongWeak:[],immune:[],evasion:0,tactics:null,status:null,magicRate:0},enemy));
 const b=createBattle(data,g,{enemies,seed:1}); b.combatRulesGeneration=generation;b.round=1;
 return {g,m,b,a:b.allies[0],enemies,weapon:m.equip.weapon?.id};
}
function teach(c,id,l=1){
 const s=data.skills.get(id);c.m.learned.push(id);(c.m.skillLevels??={})[id]=l;equipSkill(data,c.m,id);
}
function act(c,id,t=0,seed=7,extra={},i=0,correct=true){
 c.b.turn={side:'ally',i,bleedProcessed:true};c.b.queue=extra.queue??[{side:'ally',i:1}];c.b.rng=seed>>>0;
 setPending(c.b,id?{type:'skill',skillId:id,target:t,...extra}:{type:'attack',target:t},{wordId:'probe'});
 return resolvePending(data,c.g,c.b,correct);
}
function avg(fn,n=64){
 const v=Array.from({length:n},(_,i)=>fn(Math.imul(i+1,0x9e3779b1)));
 return v[0].map((_,i)=>norm(v.reduce((p,x)=>p+x[i],0)/n));
}
function demand(list,idx){
 const result=new Map();
 const f=(id,l)=>{if((result.get(id)??0)>=l)return;
  const s=data.skills.get(id);
  for(const {id:pre,level} of s.effect.prerequisites??[])f(pre,level);
  result.set(id,l);
 };
 for(const [id,l] of list)f(id,l);
 return {ap:[...result].reduce((n,[id,l])=>{const s=data.skills.get(id);return n+s.apToLearn+(s.effect.levels??[]).slice(0,l-1).reduce((sum,v)=>sum+v.ap,0);},0),order:[...result]};
}
function minUlt(ss){
 const pick=ss.filter(s=>!s.isFinal&&!s.effect.optional_mastery);
 let best=null;
 for(let bits=0;bits<(1<<pick.length);bits++){
   let n=0,k=bits;while(k){k&=k-1;n++;}
   if(n!==10)continue;
   const p=demand(pick.flatMap((s,i)=>(bits>>>i&1)?[[s.id,1]]:[]));
   if(!best||p.ap<best.ap)best=p;
 }
 return best;
}
const wounds=c=>c.enemies.reduce((a,e)=>a+e.hp,0);
function cast(c,id,seed,t=0,x={},i=0,correct=true){
 const hp=wounds(c),mp=c.g.party[i].mp,heal=c.g.party[i].hp;
 const count=c.b.log.length,out=act(c,id,t,seed,x,i,correct);
 const lines=c.b.log.slice(count).join(' ');
 return [hp-wounds(c),mp-c.g.party[i].mp,c.enemies.filter(e=>e.hp<=0).length,
   Number(lines.includes('大勝負成功')),Number(lines.includes('大勝負失敗')),c.g.party[i].hp-heal,Number(Boolean(out?.blocked))];
}
function summary(fn,n=128){
 const result=Array.from({length:n},(_,i)=>fn(Math.imul(i+1,0x9e3779b1),i));
 const average=result[0].map((_,i)=>norm(result.reduce((p,x)=>p+x[i],0)/n));
 const vals=result.map(x=>x[0]).sort((a,b)=>a-b);
 const conditioned=flag=>{const rows=result.filter(x=>x[flag]);return rows.length?[rows.length,norm(rows.reduce((s,x)=>s+x[0],0)/rows.length)]:[0,null];};
 return {mean:average,n,q:[vals[0],vals[Math.floor(n*.1)],vals[Math.floor(n*.5)],vals[Math.floor(n*.9)],vals.at(-1)],success:conditioned(3),fail:conditioned(4)};
}
const report={revision:data.worldRoutes.encounterRevision,jobs:{},attacks:{},rotations:{},risk:{}};
for(const job of jobs){
 const list=jobSkills(data,job),ult=list.find(s=>s.isFinal),route=minUlt(list),k=gameFor(job);
 k.m.ap=route.ap+ult.apToLearn;
 for(const [id,l] of route.order){learnSkill(data,k.m,id);for(let i=1;i<l;i++)upgradeSkill(data,k.m,id);}
 learnSkill(data,k.m,ult.id);if(k.m.ap!==0)throw Error(job+' failed AP proof');
 report.jobs[job]={weapon12:k.weapon,weapon25:gameFor(job,25,3).weapon,ultAP:route.ap+ult.apToLearn,skills:list.map(s=>({
   id:s.id,name:s.name,slot:s.cost,levels:Array.from({length:skillMaxLevel(s)},(_,i)=>{
   const l=i+1,c=gameFor(job),d=gameFor(job,25,3);
   const e=effectiveSkill(data,c.m,s,{level:l,generation:1});
   return [l,s.isFinal?route.ap+s.apToLearn:demand([[s.id,l]]).ap,skillMp(data,c.m,e,{battle:c.b,actor:0}),skillMp(data,d.m,e,{battle:d.b,actor:0})];
 })}))};
}
const scenarios={early:[12,2,1,{}],single:[25,3,1,{}],darkWeak:[25,3,1,{weak:['dark'],resist:['wind']}],thunderWeak:[25,3,1,{weak:['thunder'],resist:['pierce']}],boss:[25,3,1,{boss:true,statusAffinity:{blind:'△',taunt:'×'}}],five:[25,3,5,{}],sweep:[25,3,8,{hp:120,maxHp:120}],enh:[25,3,1,{},null,8],dagger:[25,3,1,{},'dagger'],old:[25,3,1,{},null,0,0]};
for(const job of jobs)for(const [key,[lv,star,n,enemy,weapon,enh,generation]] of Object.entries(scenarios)){
 if((job==='jester'&&['thunderWeak','dagger'].includes(key))||(job==='gambler'&&key==='darkWeak'))continue;
 const group=report.attacks[job+'/'+key]={};
 const list=jobSkills(data,job).filter(s=>s.kind==='attack'||s.isFinal||s.id==='jester_A04');
 for(const s of [null,...list]){
  group[s?.id??'normal']={};
  const modes=['gambler_A02','gambler_U01'].includes(s?.id)?['safe','risk']:['risk'];
  for(const mode of modes)group[s?.id??'normal'][mode]=[1,s?skillMaxLevel(s):1].map(level=>summary(seed=>{
   const c=gameFor(job,lv,star,n,weapon,enemy,enh,generation??1);c.m.mp=Math.floor(c.m.mp*.65);
   c.m.hp=Math.floor(c.m.hp*.60);
   if(s){teach(c,s.id,level);if(s.isFinal)c.m.ultimateGauge=100;}
   c.a.decoy={target:1,hp:90,maxHp:100,remaining:2,uses:2,placedClock:-1};
   const r=cast(c,s?.id,seed,0,{secondaryTarget:1,element:mode});
   return [...r,c.enemies.filter(e=>e.statuses.blind).length];
  },64));
 }
}
for(const [id,mode] of [['A02','safe'],['A02','risk'],['A04','risk'],['A06','risk'],['A09','risk'],['U01','safe'],['U01','risk']]){
 for(const variant of ['typical','passives','funded','insured','70pct']){
  const k=id+'/'+mode+'/'+variant;
  report.risk[k]=summary((seed,index)=>{
   const c=gameFor('gambler',25,3,['A09','U01'].includes(id)?5:1);
   teach(c,'gambler_'+id,id==='U01'?1:3);if(id==='U01')c.m.ultimateGauge=100;
   c.m.hp=Math.floor(c.m.hp*.45);c.m.mp=Math.floor(c.m.mp*.75);
   if(variant==='passives')for(const p of ['P01','P02','P03','P04'])teach(c,'gambler_'+p,3);
   if(variant==='funded')c.a.comebackTickets=1;
   if(variant==='insured')c.a.insurance={rate:.4,remaining:2,grantedClock:-1};
   return cast(c,'gambler_'+id,seed,0,{element:mode},0,variant!=='70pct'||index%10<7);
  },384);
 }
}
for(const route of ['jester-wind','jester-prep-burst','jester-no-prep','gambler-safe','gambler-prep-risk','gambler-no-prep-risk']){
 const jester=route.startsWith('jester');
 report.rotations[route]=summary(seed=>{
  const c=gameFor(jester?'jester':'gambler',25,3);
  const ids={'jester-wind':['A02','A02'],'jester-prep-burst':['A01','A08'],'jester-no-prep':[null,'A02'],'gambler-safe':['A02','A02'],'gambler-prep-risk':['A03','A02'],'gambler-no-prep-risk':[null,'A02']}[route];
  for(const id of new Set(ids.filter(Boolean)))teach(c,c.m.job+'_'+id,3);
  c.m.mp=Math.floor(c.m.mp*.7);
  const rs=ids.map((id,i)=>cast(c,id?c.m.job+'_'+id:null,Math.imul(seed,i?733:1),i===0&&id==='A01'&&jester?1:0,{element:route==='gambler-safe'?'safe':'risk'}));
  return rs[0].map((v,i)=>v+rs[1][i]);
 },384);
}
console.log(JSON.stringify(report,null,2));
