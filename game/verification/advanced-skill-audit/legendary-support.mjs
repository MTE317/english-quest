import { readCsv, readJson } from '../../tests/helpers.js';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill, jobSkills, learnSkill, upgradeSkill, changeJob, skillMaxLevel, usedCapacity } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, allyStatusChance, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../../js/battle.js';
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,f])=>[k,f.endsWith('.json')?readJson(f):readCsv(f).rows]));
const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
const norm= n=>Math.round(n*100)/100;
const jobs=['hero','saint'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=12;g.unlockedJobs=[job];g.gold=100000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={hero:'spear',saint:'staff',white_mage:'staff'}[job];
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
const sum=(arr,fn)=>arr.reduce((n,x)=>n+fn(x),0);
const hpTotal=c=>sum(c.g.party,x=>x.hp),foeTotal=c=>sum(c.enemies,x=>x.hp);
const shields=c=>sum(c.b.allies,x=>sum(Object.values(x.masterEffects??{}),y=>y.shield??0));
function cast(c,id,seed,t=0,x={},i=0){
 const hp=hpTotal(c),foe=foeTotal(c),mp=c.g.party[i].mp;
 const result=act(c,id,t,seed,x,i);
 return [foe-foeTotal(c),mp-c.g.party[i].mp,hpTotal(c)-hp,c.enemies.filter(e=>e.hp<=0).length,Number(Boolean(result?.blocked))];
}
const report={revision:data.worldRoutes.encounterRevision,jobs:{},actions:{},rotations:{},step6:{}};
for(const job of jobs){
 const list=jobSkills(data,job),ult=list.find(s=>s.isFinal),route=minUlt(list),c=gameFor(job);
 c.m.ap=route.ap+ult.apToLearn;
 for(const [id,l] of route.order){learnSkill(data,c.m,id);for(let i=1;i<l;i++)upgradeSkill(data,c.m,id);}
 learnSkill(data,c.m,ult.id);if(c.m.ap!==0)throw Error(job+' failed AP proof');
 report.jobs[job]={weapon25:gameFor(job,25,3).weapon,weapon39:gameFor(job,39,6).weapon,ultAP:route.ap+ult.apToLearn,skills:list.map(s=>({
   id:s.id,name:s.name,slot:s.cost,levels:Array.from({length:skillMaxLevel(s)},(_,i)=>{
   const l=i+1,k=gameFor(job,25,3),d=gameFor(job,39,6);
   const e=effectiveSkill(data,k.m,s,{level:l,generation:1});
   return [l,s.isFinal?route.ap+s.apToLearn:demand([[s.id,l]]).ap,skillMp(data,k.m,e,{battle:k.b,actor:0}),skillMp(data,d.m,e,{battle:d.b,actor:0})];
 })}))};
}
const cases={mid:[25,3,1,{}],late:[39,6,1,{}],lightWeak:[39,6,1,{weak:['light'],resist:['pierce','slash']}],pierceWeak:[39,6,1,{weak:['pierce'],resist:['light','slash']}],five:[39,6,5,{}],sweep:[39,6,8,{hp:180,maxHp:180}],enh:[39,6,1,{},8],legacy:[39,6,1,{},0,0]};
for(const job of jobs)for(const [key,[lv,star,n,enemy,enh,generation]] of Object.entries(cases)){
 const group=report.actions[job+'/'+key]={};
 const list=jobSkills(data,job).filter(s=>s.kind!=='passive');
 for(const s of [null,...list])group[s?.id??'normal']=[1,s?skillMaxLevel(s):1].map(level=>avg(seed=>{
  const c=gameFor(job,lv,star,n,null,enemy,enh,generation??1);
  for(const t of c.g.party){t.hp=Math.floor(t.hp*.24);t.mp=Math.floor(t.mp*.65);}
  if(s){teach(c,s.id,level);if(s.isFinal)c.m.ultimateGauge=100;}
  const id=s?.id;
  if(!['hero_A01','hero_A03','hero_A06'].includes(id))c.a.heroCourage=3;
  if(!['saint_A01','saint_A04','saint_A05'].includes(id))c.a.saintMiracles=3;
  if(['saint_A06','saint_A09','saint_U01'].includes(id))c.g.party[1].hp=c.g.party[2].hp=0;
  c.b.allies[1].statuses.poison={turns:3};
  const r=cast(c,id,seed,['ally','ko_ally'].includes(s?.effect.rules?.legendary_final?.target??s?.effect.rules?.legendary?.target)?1:0,id==='saint_A09'?{targets:[1,2]}:{});
  return [...r,c.a.heroCourage??0,c.a.saintMiracles??0,shields(c)];
 }));
}
const routes={heroWeak:[null,'A04'],heroLight:['A06','A04'],heroRisk:['A03','A03','A08'],heroHeal:['A03','A03','A07'],saintRescue:['A01','A06'],saintMass:['A01','A01','A01','A09'],saintAoE:['A05','A08']};
for(const [k,suffixes] of Object.entries(routes))report.rotations[k]=avg(seed=>{
 const job=k.startsWith('hero')?'hero':'saint',c=gameFor(job,39,6,1,null,{weak:['pierce','light']});
 for(const m of c.g.party)m.hp=Math.floor(m.hp*.12);
 for(const a of new Set(suffixes.filter(Boolean)))teach(c,job+'_'+a,3);
 if(job==='saint'&&k!=='saintAoE')c.g.party[4].hp=c.g.party[5].hp=0;
 const r=suffixes.map((suffix,index)=>cast(c,suffix?job+'_'+suffix:null,Math.imul(seed,index+23),
   ['A03'].includes(suffix)&&job==='hero'?index+1:suffix==='A01'&&job==='saint'?index+1:suffix==='A06'&&job==='saint'?4:0,suffix==='A09'&&job==='saint'?{targets:[4,5]}:{}));
 return [...r[0].map((_,i)=>r.reduce((n,x)=>n+x[i],0)),c.a.heroCourage??0,c.a.saintMiracles??0,shields(c),c.g.party.filter(x=>x.hp<=0).length];
});
for(const mode of ['control','cover','coverP03','saintWard','wardP05','KOPrayer'])report.step6[mode]=avg(seed=>{
 const saint=['saintWard','wardP05','KOPrayer'].includes(mode),c=gameFor(saint?'saint':'hero',39,6);
 const e=makeEnemy(data,'slime',{});e.str=4000;e.statuses.taunt={actor:1,turns:12};e.sureHit=true;c.b.enemies[0]=e;c.enemies=c.b.enemies;
 c.g.party[1].hp=500;
 if(mode.startsWith('cover')){
   teach(c,'hero_A02',3);if(mode.endsWith('P03'))teach(c,'hero_P03',3);cast(c,'hero_A02',seed,1);
 } else if(mode.includes('Ward')||mode==='wardP05'){
   teach(c,'saint_A07',3);if(mode==='wardP05')teach(c,'saint_P05',3);c.a.saintMiracles=2;cast(c,'saint_A07',seed,1);
 }
 if(mode==='KOPrayer'){teach(c,'saint_P04',3);c.m.mp-=10;}
 const start=c.m.mp, hp=c.g.party[1].hp, own=c.m.hp;
 c.b.rng=seed>>>0;c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:2}];nextTurn(data,c.g,c.b);
 return [hp-c.g.party[1].hp,own-c.m.hp,shields(c),c.a.heroCourage??0,c.a.saintMiracles??0,c.m.mp-start];
});
console.log(JSON.stringify(report,null,2));
