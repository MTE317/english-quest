import { readCsv, readJson } from '../../tests/helpers.js';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { effectiveSkill, equipSkill, jobSkills, learnSkill, upgradeSkill, changeJob, skillMaxLevel, usedCapacity } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { actionOptions, allyStatusChance, createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../../js/battle.js';
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([k,f])=>[k,f.endsWith('.json')?readJson(f):readCsv(f).rows]));
const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
const norm= n=>Math.round(n*100)/100;
const jobs=['warrior_monk','apothecary'];
function gameFor(job,lv=12,star=2,n=1,kind=null,enemy={},enh=0,generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=3;g.gold=10000;
 if(g.party[0].job!==job)changeJob(data,g,0,job);
 const m=g.party[0];m.combatRulesGeneration=generation;
 kind??={warrior_monk:'spear',apothecary:'dagger',white_mage:'staff'}[job];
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
 c.b.turn={side:'ally',i,bleedProcessed:true};c.b.queue=[{side:'ally',i:1}];c.b.rng=seed>>>0;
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
const o={metadata:{generation:data.combatRulebook.activeGeneration,enemyRevision:data.worldRoutes.encounterRevision},jobs:{}};
for(const job of jobs){
 const ss=jobSkills(data,job),rows=[];
 const ult=ss.find(s=>s.isFinal),route=minUlt(ss);
 const k=gameFor(job);k.m.ap=route.ap+ult.apToLearn;
 for(const [id,l] of route.order){learnSkill(data,k.m,id);for(let i=1;i<l;i++)upgradeSkill(data,k.m,id);}
 learnSkill(data,k.m,ult.id);if(k.m.ap!==0)throw Error(job+' failed AP proof');
 for(const s of ss)rows.push({id:s.id,name:s.name,kind:s.kind,slots:s.cost,l:Array.from({length:skillMaxLevel(s)},(_,i)=>{
  const l=i+1,c=gameFor(job),late=gameFor(job,25,3);
  const e=effectiveSkill(data,c.m,s,{level:l});
  return [l,s.isFinal?route.ap+s.apToLearn:demand([[s.id,l]]).ap,skillMp(data,c.m,e,{battle:c.b,actor:0}),skillMp(data,late.m,e,{battle:late.b,actor:0})];
 })});
 const cases={early:[12,2,1,null,{},0,1],late:[25,3,1,null,{},0,1],pierceRes:[25,3,1,null,{resist:['pierce']},0,1],lightWeak:[25,3,1,null,{weak:['light']},0,1],earthWeak:[25,3,1,null,{weak:['earth']},0,1],undead:[25,3,1,null,{types:['undead']},0,1],boss:[25,3,1,null,{boss:true},0,1],five:[25,3,5,null,{},0,1],sweep:[25,3,8,null,{hp:85,maxHp:85},0,1],enh:[25,3,1,null,{},8,1],old:[25,3,1,null,{},0,0]};
 const attacks={};
 for(const [key,args] of Object.entries(cases)){
   attacks[key]={};
   for(const entry of [null,...ss.filter(s=>s.kind==='attack')]){
    function compute(l){return avg(seed=>{
      const c=gameFor(job,...args);
      if(entry){teach(c,entry.id,l);if(entry.isFinal)c.m.ultimateGauge=100;}
      c.m.mp=Math.floor(maxMp(data,c.m)*.65);
      const mp=c.m.mp, before=c.enemies.reduce((n,x)=>n+x.hp,0);
      act(c,entry?.id,0,seed);
      return [before-c.enemies.reduce((n,x)=>n+x.hp,0),mp-c.m.mp,c.enemies.filter(e=>e.hp<=0).length,Number(Boolean(c.enemies[0].statuses.poison))*100];
    });}
    attacks[key][entry?.id??'normal']=Array.from({length:entry?skillMaxLevel(entry):1},(_,i)=>compute(i+1));
   }
 }
 o.jobs[job]={rows,attacks,baseWeapon:gameFor(job).weapon,lateWeapon:gameFor(job,25,3).weapon,ultAp:route.ap+ult.apToLearn,n:rows.length,levels:rows.reduce((n,r)=>n+r.l.length,0)};
}
o.prayer={};
for(const lv of [12,25]){
 const star=lv===12?2:3, configs=[['plain',[],'warrior_monk_A02'],['regular',['warrior_monk_A01'],'warrior_monk_A02'],['ordinaryStrike',['warrior_monk_A01'],null],['cashoutNone',[],'warrior_monk_A09'],['cashout',['warrior_monk_A01','warrior_monk_A05'],'warrior_monk_A09'],['shield',['warrior_monk_A01','warrior_monk_A05'],'warrior_monk_A08']];
 o.prayer[lv]=Object.fromEntries(configs.map(([label,pre,id])=>[label,avg(seed=>{
   const c=gameFor('warrior_monk',lv,star);
   teach(c,'warrior_monk_P01');teach(c,'warrior_monk_P05');
   if(id)teach(c,id);
   const before=c.enemies[0].hp,mp=c.m.mp;
   for(const preId of pre){teach(c,preId);act(c,preId,1,seed);}
   const accumulated=c.a.prayer??0;
   act(c,id,0,seed);
   const shield=c.b.allies.reduce((n,x)=>n+(x.masterEffects?.warrior_monk_A08?.shield??0),0);
   return [accumulated,c.a.prayer??0,before-c.enemies[0].hp,mp-c.m.mp,shield,Number(Boolean(c.a.masterEffects.warrior_monk_P05))];
 })]));
}
o.pharmacy={};
function pharmacy(id,level,targetHp,statuses=[],passive=[],medicine=0,extra={},lv=12){
 const c=gameFor('apothecary',lv,lv===12?2:3);teach(c,id,level);
 for(const p of passive)teach(c,p,3);
 const t=c.g.party[1];t.hp=targetHp==null?maxHp(data,t):targetHp;
 c.g.items.potion=1;c.a.medicine=medicine;c.a.trioInitialized=true;
 c.b.allies[1].statuses=Object.fromEntries(statuses.map(s=>[s,{turns:3}]));
 const s=data.skills.get(id);if(s.isFinal)c.m.ultimateGauge=100;
 if(extra.mark) c.b.allies[1].masterEffects[extra.mark]={remaining:2,source:0,statusResist:{statuses:['poison'],rate:.3}};
 const menu=actionOptions(data,c.g,c.b,0);const option=s.isFinal?menu.ultimate:menu.skills.find(x=>x.skill.id===id);
 const mp=c.m.mp,hp=t.hp,r=act(c,id,1,7,extra);
 return {spentMp:mp-c.m.mp,actualHp:t.hp-hp,medicine:c.a.medicine,items:c.g.items.potion??0,states:Object.keys(c.b.allies[1].statuses),reason:option.reason,targetReason:option.allyTargetReasons?.[1]??'',block:r.blocked??null};
}
for(const lv of [12,25]){
 const ph={};for(const [id,med,extra] of [['A01',0,{}],['A02',1,{}],['A03',1,{}],['A06',0,{itemId:'potion'}],['A08',2,{}],['A09',2,{}]]){
  const key='apothecary_'+id;
  ph[id]={full:pharmacy(key,1,null,[],[],med,extra,lv),hurt:pharmacy(key,1,id==='A08'?0:1,[],[],med,extra,lv)};
  if(['A02','A03','A09'].includes(id))ph[id].statusOnly=pharmacy(key,1,null,[id==='A03'?'blind':'poison'],[],med,extra,lv);
 }
 ph.emergency=[[],['apothecary_P03']].map(p=>[pharmacy('apothecary_A01',1,1,[],p,0,{},lv),pharmacy('apothecary_A02',1,1,[],p,1,{},lv)]);
 ph.preemptive=[null,'apothecary_A04','apothecary_U01','other_same_owner'].map(mark=>pharmacy('apothecary_A01',1,1,[],['apothecary_P05'],0,{mark},lv));
 o.pharmacy[lv]=ph;
}
console.log(JSON.stringify(o,null,2));
