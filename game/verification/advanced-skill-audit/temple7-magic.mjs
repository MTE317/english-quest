import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson, readRankJobRulesJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, maxMp, maxHp, canEquip } from '../../js/character.js';
import { changeJob, learnSkill, upgradeSkill, equipSkill, jobSkills, effectiveSkill, skillMaxLevel, capacity } from '../../js/growth.js';
import { actionOptions, battleStats, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillMp } from '../../js/battle.js';



const jobs=['alchemist','archaeologist'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,path])=>[key,path.endsWith('.json')?readRankJobRulesJson(path):readCsv(path).rows]));
if(process.argv.includes('--before')) for(const id of ['alchemist_A09','archaeologist_A02','archaeologist_A03']) delete raw.skillRetuning.additional_changes[id];
export const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});

const chooseGear=(member, kind, star)=>[...data.equipment.values()].filter(row=>row.slot==='weapon'&&row.kind===kind&&row.star===star&&!row.unique).find(row=>canEquip(data,member,'weapon',makeGear({nextGearUid:1},row.id)).ok);
export function fixture(job, {level=14, star=2, enhance=0, count=1, hp=1e5, res=65, def=res, weak=[], resist=[], evasion=0, seed=45}={}){
 const game=createNewGame(data,defaultPartySpecs(data));
 game.facilities.temple=7;game.gold=999999;
 changeJob(data,game,0,job);
 const member=game.party[0]; const kind=job==='alchemist'?'gun':'whip';
 if(!gearCache.has(job+star))gearCache.set(job+star,chooseGear(member,kind,star));
 const weapon=gearCache.get(job+star);assert.ok(weapon,job+'/'+star);
 member.equip.weapon=makeGear(game,weapon.id,{enh:enhance});
 member.equip.offhand=null;
 for(const m of game.party){m.lv=level;m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
 const enemies=Array.from({length:count},()=>({...makeEnemy(data,'goblin',{lv:level}),hp,maxHp:hp,def,res,weak,resist,evasion,strongWeak:[],immune:[],statusAffinity:{},skillProfile:null,tactics:null,status:null,spd:1}));
 const b=createBattle(data,game,{enemies,seed});b.round=1;
 return {game,member,b,enemies,weapon};
}
const gearCache=new Map();
export function teach(c,id,level=1){
 const s=data.skills.get(id);
 if(!c.member.learned.includes(id))c.member.learned.push(id);
 (c.member.skillLevels??={})[id]=level;
 equipSkill(data,c.member,id);
 if(s.isFinal)c.member.ultimateGauge=100;
}
export function act(c,id=null,{target=0,actor=0,element,seed,correct=true,...extra}={}){
 c.b.turn={side:'ally',i:actor,bleedProcessed:true};
 c.b.queue=[{side:'ally',i:(actor+1)%6}];
 if(seed!=null)c.b.rng=seed;
 setPending(c.b,id?{type:'skill',skillId:id,target,...(element?{element}:{}),...extra}:{type:'attack',target},{wordId:'audit-probe'});
 return resolvePending(data,c.game,c.b,correct);
}
function apCosts(job){
 const skills=jobSkills(data,job), normal=skills.filter(s=>!s.isFinal), costs=new Map();
 const pick=(choices,id,level)=>{
  if((choices.get(id)??0)>=level)return;
  choices.set(id,level);
  for(const p of data.skills.get(id).effect.prerequisites)pick(choices,p.id,p.level);
 };
 const total=levels=>[...levels].reduce((n,[id,lv])=>{
  const s=data.skills.get(id);
  return n+s.apToLearn+(s.effect.levels??[]).slice(0,lv-1).reduce((sum,x)=>sum+x.ap,0);
 },0);
 let min=Infinity,minSet=null;
 for(let mask=0;mask<(1<<normal.length);mask++){
  let slots=0; for(let v=mask;v;v&=v-1)slots++; if(slots!==10)continue;
  const ch=new Map();
  for(let i=0;i<normal.length;i++)if(mask&(1<<i))pick(ch,normal[i].id,1);
  const c=total(ch);
  if(c<min){min=c;minSet=ch;}
 }
 // Re-run the optimal set's acquisition and the ultimate on real APIs without an AP bypass.
 const mc=fixture(job);mc.member.ap=min+skills.find(s=>s.isFinal).apToLearn;
 function learn(id,lv){
  for(const p of data.skills.get(id).effect.prerequisites)learn(p.id,p.level);
  if(!mc.member.learned.includes(id))learnSkill(data,mc.member,id);
  for(let curr=mc.member.skillLevels?.[id]??1;curr<lv;curr++)upgradeSkill(data,mc.member,id);
 }
 for(const [id,lv] of minSet)learn(id,lv);
 learn(skills.find(s=>s.isFinal).id,1);
 assert.equal(mc.member.ap,0);
 for(const s of skills){
  const row=[];
  for(let lv=1;lv<=skillMaxLevel(s);lv++){
   const choices=new Map();pick(choices,s.id,lv);
   const c=fixture(job);teach(c,s.id,lv);
   row.push({ap:total(choices)+(s.isFinal?min:0),mp:skillMp(data,c.member,s,{battle:c.b,actor:0})});
  }
  costs.set(s.id,row);
 }
 return {min,minSet:[...minSet],costs:Object.fromEntries(costs),capacity:capacity(data,mc.member)};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
const C={
 alchemist:{
 normal:[null,null,null],spray:[['A04','fire'],['A04','fire'],['A04','fire']],release:[['A01','fire'],['A02'],['A04','fire']],mix:[['A01','fire'],['A01','fire'],['A03']],mixed:[['A01','fire'],['A01','thunder'],['A03']],petrify:[['A01','fire'],['A05'],['A04','fire']],chain:[['A01','fire'],['A01','fire'],['A09']],real:[['A06'],['A02'],['A04','fire']],guard:[['A01','fire'],['A07','fire'],['A04','fire']],ult0:[['U01','attack:fire'],['A04','fire'],['A04','fire']],ult2:[['A01','fire'],['A01','fire'],['U01','attack:fire']],ultGuard:[['U01','guard:fire'],['A04','fire'],['A04','fire']],
 },
 archaeologist:{
 normal:[null,null,null],earth:[['A07'],['A07'],['A07']],mark:[['A01'],['A07'],['A07']],light:[['A02','attack'],['A03'],['A03']],switch:[['A02','guard'],['A06'],['A03']],wall:[['A02','guard'],['A04'],['A04']],area:[['A02','attack'],['A09'],['A07']],areaWard:[['A02','guard'],['A09'],['A07']],ult:[['U01'],['A07'],['A07']],markUlt:[['A01'],['U01'],['A07']],
 }
};
const out={samples:16,ap:{},results:{}};
for(const job of jobs) {
 out.ap[job]=apCosts(job);out.results[job]={};
 for(const [name,level,star,enhance,count,hp,weak,resist] of [['single',31,4,0,1,1e5,[],[]],['five',31,4,0,5,1e5,[],[]],['eight',35,4,8,8,320,[],[]],['cleanup',35,4,0,8,140,[],[]],['weak',31,4,0,1,1e5,['fire','thunder','light','earth'],[]],['resist',31,4,0,1,1e5,[],['fire','thunder','light','earth']]]) {
  out.results[job][name]={};
  for(const [tag,steps] of Object.entries(C[job])) {
   const metrics={damage:0,mp:0,ko:0,shield:0,first:0,second:0,third:0,resources:0};const where=['first','second','third'];
   for(let i=0;i<out.samples;i++){
    const seed=Math.imul(i+1,0x9e3779b1)>>>0,c=fixture(job,{level,star,enhance,count,hp,weak,resist,seed});
    for(const id of new Set(steps.filter(Boolean).map(([id])=>id))) teach(c,job+'_'+id,Math.min(3,skillMaxLevel(data.skills.get(job+'_'+id))));
    const material=[...data.materials.values()].find(m=>m.kind==='common'&&m.element==='fire');c.game.storage.materials[material.id]=1;
    c.member.mp=Math.floor(maxMp(data,c.member)*.8);const mp=c.member.mp;
    for(let j=0;j<steps.length;j++){
     const alive=c.b.enemies.findIndex(e=>e.hp>0);
     if(alive<0)break;
     const [id,element]=steps[j]??[], skill=id&&data.skills.get(job+'_'+id);
     const before=c.b.enemies.reduce((a,e)=>a+e.hp,0);
     act(c,skill?.id,{element,itemId:material.id,target:(id==='A04'&&job==='archaeologist'||id==='A07'&&job==='alchemist')?1:alive,seed:(seed+j*127)>>>0});
     if(skill&&!c.b.log.some(n=>n.includes(skill.name+'！')))throw Error(skill.id+' '+c.b.log.slice(-4));
     const d=before-c.b.enemies.reduce((a,e)=>a+e.hp,0);metrics.damage+=d;metrics[where[j]]+=d;
    }
    metrics.mp+=mp-c.member.mp;metrics.ko+=c.b.enemies.filter(e=>e.hp===0).length;
    metrics.shield+=c.b.allies.flatMap(a=>Object.values(a.masterEffects??{})).reduce((sum,e)=>sum+(e.shield??0),0);
    metrics.resources+=job==='alchemist'?c.b.allies[0].reagents?.length??0:c.b.allies[0].relic?.energy??0;
   }
   out.results[job][name][tag]=Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,Math.round(v/out.samples*100)/100]));
  }
 }
}
console.log(JSON.stringify(out));
}
