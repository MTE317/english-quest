import { readCsv, readJson } from '../../tests/helpers.js';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill, jobSkills, learnSkill, upgradeSkill, changeJob, skillMaxLevel, usedCapacity } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, allyStatusChance, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../../js/battle.js';
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,f])=>[k,f.endsWith('.json')?readJson(f):readCsv(f).rows]));
const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
const norm= n=>Math.round(n*100)/100;
const jobs=['onmyoji','strategist'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=4;g.gold=100000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={onmyoji:'fan',strategist:'fan',white_mage:'staff'}[job];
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
function equipAs(c,i,kind,star){
 const gear=[...data.equipment.values()].find(x=>x.slot==='weapon'&&x.kind===kind&&x.star===star&&!x.unique&&!x.crafted&&canEquip(data,c.g.party[i],'weapon',{id:x.id}).ok);
 if(!gear)throw Error('no permitted '+kind);
 c.g.party[i].equip.weapon=makeGear(c.g,gear.id);
 return gear.id;
}
const seeded= (n,seed)=>Math.imul(seed,Math.imul(n+1,733));
function sumHp(c){return c.enemies.reduce((n,x)=>n+x.hp,0);}
function cast(c,id,seed,t=0,x={},i=0){
 const h=sumHp(c),m=c.g.party[i],mp=m.mp;
 const out=act(c,id,t,seed,x,i);
 return [h-sumHp(c),mp-m.mp,c.enemies.filter(y=>y.hp<=0).length,out?.blocked??''];
}

for(const ability of ['astrologer_A05','necromancer_A09','hexer_A08']) for(const n of [1,5,8]) for(const mode of ['raw','prepare','repeat']){
 const r=avg(seed=>{
  const c=gameFor('onmyoji',25,3,n,null,{hp:360,maxHp:360});
  for(const [id,level] of [['onmyoji_A01',3],['onmyoji_A02',3],['onmyoji_A07',3],[ability,ability==='hexer_A08'?3:5]])teach(c,id,level);
  c.a.soul=3;
 const mp=c.m.mp,hp=sumHp(c);
  const ids=['onmyoji_A01','onmyoji_A02',...(mode==='prepare'?['onmyoji_A07']:mode==='repeat'?[ability]:[]),ability];
  for(const [i,id] of ids.entries())cast(c,id,seeded(i,seed),0);
  return [hp-sumHp(c), mp-c.m.mp, c.enemies.filter(e=>e.hp<=0).length];
 });
 console.log(ability,n,mode,r);
}
