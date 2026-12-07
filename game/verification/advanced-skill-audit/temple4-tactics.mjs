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
const o={metadata:{generation:data.combatRulebook.activeGeneration,enemyRevision:data.worldRoutes.encounterRevision,n:64},jobs:{}};
for(const job of jobs){
 const ss=jobSkills(data,job),rows=[];
 const ult=ss.find(s=>s.isFinal),route=minUlt(ss);
 const k=gameFor(job);k.m.ap=route.ap+ult.apToLearn;
 for(const [id,l] of route.order){learnSkill(data,k.m,id);for(let i=1;i<l;i++)upgradeSkill(data,k.m,id);}
 learnSkill(data,k.m,ult.id);if(k.m.ap!==0)throw Error(job+' failed AP proof');
 for(const s of ss)rows.push({id:s.id,name:s.name,kind:s.kind,slots:s.cost,l:Array.from({length:skillMaxLevel(s)},(_,i)=>{
  const l=i+1,c=gameFor(job),late=gameFor(job,25,3);
  const e=effectiveSkill(data,c.m,s,{level:l,generation:1});
  return [l,s.isFinal?route.ap+s.apToLearn:demand([[s.id,l]]).ap,skillMp(data,c.m,e,{battle:c.b,actor:0}),skillMp(data,late.m,e,{battle:late.b,actor:0})];
 })});
 const at={};
 const scenarios={early:[12,2,1,{}],mid:[25,3,1,{}],lightWeakDarkRes:[25,3,1,{weak:['light'],resist:['dark']}],boss:[25,3,1,{boss:true,statusAffinity:{bind:.2}}],five:[25,3,5,{}],sweep:[25,3,8,{hp:90,maxHp:90}],enh:[25,3,1,{},8],old:[25,3,1,{},0,0]};
 for(const [caseId,[lv,star,n,enemy,enh,gen]] of Object.entries(scenarios)){
  at[caseId]={};
  for(const s of [null,...ss.filter(x=>x.kind==='attack')]){
   const probe=l=>avg(seed=>{
    const c=gameFor(job,lv,star,n,null,enemy,enh,gen??1);
    equipAs(c,1,'sword',star);c.m.mp=Math.floor(maxMp(data,c.m)*.65);
    if(s){teach(c,s.id,l);if(s.isFinal)c.m.ultimateGauge=100;}
    c.a.seals=1;c.a.lastPolarity='dark';
    const r=cast(c,s?.id,seed,0,{element:'light',sourceTarget:1,secondaryTarget:0});
    return [...r.slice(0,3),Number(!!c.enemies[0].statuses.bind)];
   });
   at[caseId][s?.id??'normal']=[probe(1),probe(s?skillMaxLevel(s):1)];
  }
 }
 o.jobs[job]={rows,ultimateAp:route.ap+ult.apToLearn,at};
}
o.seal={};
for(const mode of ['spend','prepare','noPrepare','guard','ult0','ult2']){
 o.seal[mode]=[1,3].map(l=>avg(seed=>{
 const c=gameFor('onmyoji',25,3,['ult0','ult2'].includes(mode)?5:1);
 for(const id of {spend:['A01','A02','A06'],prepare:['A01','A02','A07','A06'],noPrepare:['A01','A02','A06'],guard:['A01','A02','A03'],ult0:['U01'],ult2:['A01','A02','U01']}[mode])teach(c,'onmyoji_'+id,id==='U01'?1:l);
 const sequence={spend:['A01','A02','A06'],prepare:['A01','A02','A01','A07','A06'],noPrepare:['A01','A02','A01','A02','A06'],guard:['A01','A02','A03'],ult0:['U01'],ult2:['A01','A02','A01','U01']}[mode];
 const hp=sumHp(c),mp=c.m.mp;
 for(const [k,id] of sequence.entries()){
  if(id==='U01')c.m.ultimateGauge=100;
  cast(c,'onmyoji_'+id,seeded(k,seed),id==='A03'?1:0,{element:'light'});
 }
 return [hp-sumHp(c),mp-c.m.mp,c.a.seals??0,c.b.allies.reduce((n,a)=>n+Object.values(a.masterEffects).reduce((s,e)=>s+(e.shield??0),0),0)];
 }));
}
o.commands={};
for(const kind of ['sword','spear']) for(const mode of ['normal','A01','A04','A06','A09','U01']){
 o.commands[kind+'/'+mode]=[1,3].map(l=>avg(seed=>{
 const c=gameFor('strategist',25,3,5);
 equipAs(c,1,kind,3);
 const mp=c.m.mp, hp=sumHp(c); c.g.party[1].mp=Math.floor(maxMp(data,c.g.party[1])*.65);
 if(mode!=='normal'){teach(c,'strategist_'+mode,mode==='U01'?1:l);if(mode==='U01')c.m.ultimateGauge=100;}
 cast(c,mode==='normal'?null:'strategist_'+mode,seed,1,{targets:l===1?[1,2]:[1,2,3,4],secondaryTarget:0});
 for(let i=1;i<=5;i++)cast(c,null,seeded(i,seed),0,{},i);
 return [hp-sumHp(c),mp-c.m.mp];
 }));
}

o.incoming={};
for(const move of ['physical','light','dark','fire'])for(const condition of ['none','order','orderP','ultimate','ward','lightGuard']){
 o.incoming[move+'/'+condition]=avg(seed=>{
  const c=gameFor(condition==='ward'||condition==='lightGuard'?'onmyoji':'strategist',25,3);
  const t=1, idx=condition==='lightGuard'?0:t;
  const e=c.enemies[0], magic=['light','dark','fire'].includes(move);
  Object.assign(e,{str:120,mag:130,mp:100,sureHit:true,attackElement:magic?move:'blunt',magicRate:magic?1:0,tactics:null,status:null});
  e.statuses.taunt={actor:idx,turns:20};
  if(condition==='order'||condition==='orderP'){
    teach(c,'strategist_A02',3);if(condition==='orderP')teach(c,'strategist_P03',3);
    cast(c,'strategist_A02',seed,t);
  }else if(condition==='ultimate'){
    teach(c,'strategist_U01');c.m.ultimateGauge=100;cast(c,'strategist_U01',seed);
  }else if(condition==='ward'){
    teach(c,'onmyoji_A03',3);c.a.seals=1;cast(c,'onmyoji_A03',seed,t);
  }else if(condition==='lightGuard'){
    teach(c,'onmyoji_P05',3);teach(c,'onmyoji_A01');teach(c,'onmyoji_A02');
    cast(c,'onmyoji_A01',seed);cast(c,'onmyoji_A02',seed);
  }
  const shield=c.b.allies[idx].masterEffects.onmyoji_A03?.shield??0;
  const before=c.g.party[idx].hp;
  c.b.rng=seed>>>0;c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:4}];nextTurn(data,c.g,c.b);
  return [before-c.g.party[idx].hp,shield];
 });
}
export {data,gameFor,teach,cast,avg,sumHp,seeded,o};
if (!process.env.TACTICAL_IMPORT_ONLY) console.log(JSON.stringify(o,null,2));
