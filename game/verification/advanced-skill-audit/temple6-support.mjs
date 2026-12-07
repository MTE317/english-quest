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
const jobs=['beastmaster','merchant'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=6;g.gold=100000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={beastmaster:'whip',merchant:'dagger',white_mage:'staff'}[job];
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
const hpSum=c=>c.enemies.reduce((a,e)=>a+e.hp,0);
function cast(c,id,seed,t=0,x={}){
 const hp=hpSum(c),mp=c.m.mp,partyhp=c.g.party.reduce((a,m)=>a+m.hp,0),other=c.g.party.slice(1).reduce((a,m)=>a+m.mp,0);
 const out=act(c,id,t,seed,x);
 return [hp-hpSum(c),mp-c.m.mp,c.enemies.filter(e=>e.hp<=0).length,
   c.g.party.reduce((a,m)=>a+m.hp,0)-partyhp,c.g.party.slice(1).reduce((a,m)=>a+m.mp,0)-other,Number(Boolean(out?.blocked))];
}
const heldShield=c=>c.b.allies.reduce((a,m)=>a+Object.values(m.masterEffects??{}).reduce((sum,e)=>sum+(e.shield??0),0),0);
const add=xs=>xs.reduce((a,x)=>a.map((v,i)=>i===2?x[i]:v+x[i]),[0,0,0,0,0,0]);
const seedAt=(seed,index)=>Math.imul(seed,Math.imul(index+1,733));
const report={revision:data.worldRoutes.encounterRevision,jobs:{},attacks:{},rotations:{},resources:{}};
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
const cases={early:[12,2,1,{}],single:[25,3,1,{}],windWeak:[25,3,1,{resist:['blunt'],weak:['wind']}],five:[25,3,5,{}],finish:[25,3,8,{hp:100,maxHp:100}],enh:[25,3,1,{},8],boss:[25,3,1,{boss:true,statusAffinity:{fear:'△'}}],legacy:[25,3,1,{},0,0]};
for(const job of jobs)for(const [key,[lv,star,n,enemy,enh,generation]] of Object.entries(cases)){
 report.attacks[job+'/'+key]={};
 const list=jobSkills(data,job).filter(s=>s.kind==='attack'||s.isFinal||s.id==='beastmaster_A08');
 for(const s of [null,...list]) report.attacks[job+'/'+key][s?.id??'normal']=[1,s?skillMaxLevel(s):1].map(level=>avg(seed=>{
  const c=gameFor(job,lv,star,n,null,enemy,enh,generation??1);c.m.mp=Math.floor(c.m.mp*.65);
  if(s){teach(c,s.id,level);if(s.isFinal)c.m.ultimateGauge=100;}
  c.a.companion={hp:100,maxHp:100,remaining:4,grantedClock:-1};
  const r=cast(c,s?.id,seed,0,{targets:s?.id==='beastmaster_A08'?Array.from({length:Math.min(level,n)},(_,x)=>x):undefined});
  return [...r,c.enemies.filter(e=>e.statuses.fear).length,heldShield(c)];
 }));
}
for(const [id,skills] of Object.entries({
 'whip-three':['A02','A02','A02'], 'summon-fangs':['A01','A03','A03'],
 'summon-wind':['A01','A04','A04'],'summon-rush':['A01','A09','A09'],
 'summon-dual':['A01','A07','A07'],'fear-combo':['A01','A08','A03'], 'beast-ultimate':['U01'],
}))report.rotations[id]=avg(seed=>{
 const c=gameFor('beastmaster',25,3);
 for(const s of new Set(skills))teach(c,'beastmaster_'+s,s==='U01'?1:3);
 c.m.mp=Math.floor(c.m.mp*.7);c.m.ultimateGauge=100;
 const rs=skills.map((s,i)=>cast(c,'beastmaster_'+s,seedAt(seed,i),0));
 return [...add(rs),c.a.companion?.hp??0,c.a.companion?.remaining??0];
});
for(const [id,skills,passives] of [
 ['merchant-heal',['A01','A02'],[]],['merchant-mp',['A01','A03'],['P03']],
 ['merchant-shield',['A01','A04'],[]],['merchant-boost-shield',['A01','A04'],['P01']],
 ['merchant-team',['A01','A01','A09'],['P02','P04']],['merchant-ultimate',['U01'],[]],
])report.rotations[id]=avg(seed=>{
 const c=gameFor('merchant',25,3);
 for(const s of new Set([...skills,...passives]))teach(c,'merchant_'+s,s==='U01'?1:3);
 c.m.ultimateGauge=100;
 for(const t of c.g.party){t.hp=Math.floor(t.hp*.35);t.mp=Math.floor(t.mp*.45);}
 const rs=skills.map((s,i)=>cast(c,'merchant_'+s,seedAt(seed,i),1));
 return [...add(rs),heldShield(c),c.a.supply,c.a.supplyGained];
});
for(const itemId of ['potion','hi_potion','elixir'])for(const mode of ['plain','A05'])report.resources[itemId+'/'+mode]=avg(seed=>{
 const c=gameFor('merchant',25,3);c.g.items[itemId]=1;c.g.party[1].hp=100;
 const hp=c.g.party[1].hp,mp=c.m.mp,gold=c.g.gold;
 if(mode==='plain'){
  c.b.rng=seed>>>0;c.b.turn={side:'ally',i:0,bleedProcessed:true};c.b.queue=[{side:'ally',i:1}];
  setPending(c.b,{type:'item',itemId,target:1},{});resolvePending(data,c.g,c.b,true);
 } else {teach(c,'merchant_A05',3);cast(c,'merchant_A05',seed,1,{itemId});}
 return [c.g.party[1].hp-hp,mp-c.m.mp,1-(c.g.items[itemId]??0),c.g.gold-gold];
});
console.log(JSON.stringify(report,null,2));
