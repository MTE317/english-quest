import { readCsv, readJson } from '../../tests/helpers.js';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill, jobSkills, learnSkill, upgradeSkill, changeJob, skillMaxLevel, usedCapacity } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, allyStatusChance, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../../js/battle.js';
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,f])=>[k,f.endsWith('.json')?readJson(f):readCsv(f).rows]));
const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
const norm= n=>Math.round(n*100)/100;
const jobs=['druid','cook'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=5;g.gold=100000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={druid:'staff',cook:'dagger',white_mage:'staff'}[job];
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
function cast(c,id,seed,t=0,x={},i=0){
 const h=c.enemies.reduce((a,e)=>a+e.hp,0),member=c.g.party[i],mp=member.mp;
 const hp=c.g.party.reduce((a,m)=>a+m.hp,0),other=c.g.party.slice(1).reduce((a,m)=>a+m.mp,0);
 const out=act(c,id,t,seed,x,i);
 return [h-c.enemies.reduce((a,e)=>a+e.hp,0),mp-member.mp,c.enemies.filter(e=>e.hp<=0).length,
   c.g.party.reduce((a,m)=>a+m.hp,0)-hp,c.g.party.slice(1).reduce((a,m)=>a+m.mp,0)-other, Number(Boolean(out?.blocked))];
}
const combo=(arr)=>arr.reduce((r,x)=>r.map((v,j)=>j===2?x[j]:v+x[j]),[0,0,0,0,0,0]);
const seedAt=(seed,index)=>Math.imul(seed,Math.imul(index+1,733));
const report={generation:data.combatRulebook.activeGeneration,enemyRevision:data.worldRoutes.encounterRevision,jobs:{},actions:{},rotations:{}};
for(const job of jobs){
 const list=jobSkills(data,job), ult=list.find(s=>s.isFinal),route=minUlt(list);
 const k=gameFor(job);k.m.ap=route.ap+ult.apToLearn;
 for(const [id,l] of route.order){learnSkill(data,k.m,id);for(let i=1;i<l;i++)upgradeSkill(data,k.m,id);}
 learnSkill(data,k.m,ult.id);if(k.m.ap!==0)throw Error(job+' failed AP proof');
 report.jobs[job]={weapon12:k.weapon,weapon25:gameFor(job,25,3).weapon,ultAP:route.ap+ult.apToLearn,skills:list.map(s=>({
   id:s.id,name:s.name,slot:s.cost,levels:Array.from({length:skillMaxLevel(s)},(_,i)=>{
   const l=i+1,c=gameFor(job),d=gameFor(job,25,3);
   const e=effectiveSkill(data,c.m,s,{level:l,generation:1});
   return [l,s.isFinal?route.ap+s.apToLearn:demand([[s.id,l]]).ap,skillMp(data,c.m,e,{battle:c.b,actor:0}),skillMp(data,d.m,e,{battle:d.b,actor:0})];
 })}))};
}
const cases={early:[12,2,1,{}],single:[25,3,1,{}],magicRes:[25,3,1,{res:210,weak:['earth'],resist:['water','fire']}],boss:[25,3,1,{boss:true,statusAffinity:{bind:.2,fear:.2}}],five:[25,3,5,{}],sweep:[25,3,8,{hp:95,maxHp:95}],enhance:[25,3,1,{},8],old:[25,3,1,{},0,0]};
for(const job of jobs)for(const [key,[lv,star,n,enemy,enh,generation]] of Object.entries(cases)){
 report.actions[job+'/'+key]={};
 const list=jobSkills(data,job).filter(s=>s.kind==='attack'||s.isFinal||s.id==='druid_A05');
 for(const s of [null,...list])report.actions[job+'/'+key][s?.id??'normal']=[1,skillMaxLevel(s??{effect:{}})].map(level=>avg(seed=>{
  const c=gameFor(job,lv,star,n,null,enemy,enh,generation??1); c.m.mp=Math.floor(c.m.mp*.65);
  if(s){teach(c,s.id,level);if(s.isFinal)c.m.ultimateGauge=100;}
  if(s?.id==='druid_A08'||s?.id==='druid_A09')c.a.beast={remaining:3,grantedClock:-1};
  if(s?.id==='druid_A05')c.a.seeds=[{growth:2,remaining:3,grantedClock:-1}];
  if(s?.id==='cook_A09')c.a.dish={remaining:3,portions:key==='old'?4:3,taste:'meat',grantedClock:-1};
  const r=cast(c,s?.id,seed);
  return [...r,c.enemies.filter(e=>e.statuses.fear).length,c.enemies.filter(e=>e.statuses.bind).length];
 }));
}
const rows=[
 ['druid','seed-normal-ultimate',3,5,['A01',null,'U01']],
 ['druid','seed-grow-ultimate',3,5,['A01','A04','U01']],
 ['druid','seed-magic-recover',3,5,['A01','A02','A06']],
 ['druid','all-human',3,5,['A02','A02','A02']],
 ['druid','beast-area',3,5,['A07','A09','A09']],
 ['druid','beast-one',3,1,['A07','A08','A08']],
 ['druid','human-one',3,1,['A02','A02','A02']],
 ['white_mage','basic-heal',3,5,[null,null,'A01']],
 ['cook','plain',3,5,[null,null,null]],
 ['cook','fast-heal',3,5,['A02','A02','A02']],
 ['cook','dish-ready-two-servings',3,5,['A01',null,'A08','A05']],
 ['cook','three-portions',3,5,['A01',null,'A09']],
 ['cook','four-portions',3,5,['A01',null,'A09'],'P01'],
 ['cook','party-ultimate',1,5,['U01']],
 ['cook','soup-nohp',3,5,['A01',null,'A05']],
];
for(const [job,name,level,n,sequence,passive] of rows)report.rotations[name]=avg(seed=>{
 const c=gameFor(job,25,3,n);
 const taste='soup';
 for(const id of [...new Set(sequence.filter(Boolean)),...(passive?[passive]:[])])teach(c,job+'_'+id,Math.min(level,skillMaxLevel(data.skills.get(job+'_'+id))));
 for(const t of c.g.party){t.hp=name==='soup-nohp'?maxHp(data,t):Math.floor(t.hp*.3);t.mp=Math.floor(t.mp*.55);}
 const results=sequence.map((id,i)=>{
  if(id==='U01')c.m.ultimateGauge=100;
  return cast(c,id?job+'_'+id:null,seedAt(seed,i),['A05','A06'].includes(id)&&name!=='beast-area'?1:0,{element:taste});
 });
 return combo(results);
});

report.support={};
function foeTurn(c,target,seed,element){
 const e=c.enemies[0],magic=element!=='blunt';
 Object.assign(e,{str:150,mag:150,mp:100,sureHit:true,attackElement:element,magicRate:magic?1:0});
 e.statuses.taunt={actor:target,turns:12};
 c.b.rng=seed>>>0;c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:2}];
 const hp=c.g.party[target].hp;nextTurn(data,c.g,c.b);
 return hp-c.g.party[target].hp;
}
for(const move of ['blunt','light'])for(const mode of ['control','bound','meat','vegetable','afterMeal','beast','beastHide']){
 report.support[move+'/'+mode]=avg(seed=>{
  const cook=['meat','vegetable','afterMeal'].includes(mode),isBeast=['beast','beastHide'].includes(mode),target=isBeast?0:1;
  const c=gameFor(cook?'cook':'druid',25,3,1,null,{evasion:.35});
  const selected={bound:['A01','A05'],meat:['A01','A03'],vegetable:['A01','A04'],afterMeal:['A01','A03','P03'],beast:['A07'],beastHide:['A07','P03']}[mode]??[];
  c.g.party[target].hp-=100;
  for(const id of selected)teach(c,(cook?'cook':'druid')+'_'+id,3);
  if(cook){
    cast(c,'cook_A01',seedAt(seed,0),0,{element:mode==='vegetable'?'vegetable':'meat'});
    cast(c,null,seedAt(seed,1));cast(c,mode==='vegetable'?'cook_A04':'cook_A03',seedAt(seed,2),1);
  } else if(mode==='bound'){
    cast(c,'druid_A01',seedAt(seed,0));cast(c,null,seedAt(seed,1));cast(c,'druid_A05',seedAt(seed,2));
  } else if(isBeast)cast(c,'druid_A07',seedAt(seed,0));
  const bound=Boolean(c.enemies[0].statuses.bind), hp=c.g.party[target].hp;
  const damage=foeTurn(c,target,seedAt(seed,3),move);
  const attack=cast(c,null,seedAt(seed,4),0,{},1)[0];
  return [damage,attack,hp,Number(bound)];
 });
}
console.log(JSON.stringify(report,null,2));
