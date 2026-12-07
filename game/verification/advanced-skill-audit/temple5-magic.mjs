import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, maxMp, maxHp, canEquip } from '../../js/character.js';
import { changeJob, learnSkill, upgradeSkill, equipSkill, jobSkills, effectiveSkill, skillMaxLevel, capacity } from '../../js/growth.js';
import { actionOptions, battleStats, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillMp } from '../../js/battle.js';
import { cloneCount } from '../../js/job-combat.js';


const jobs=['spellblade','hexer'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,path])=>[key,path.endsWith('.json')?readJson(path):readCsv(path).rows]));
if (process.argv.includes('--baseline')) for (const id of ['spellblade_A01','spellblade_A02','spellblade_A03','hexer_A05','hexer_A06'])
 delete raw.skillRetuning.additional_changes[id];
export const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});

const mode=process.argv.find(x=>x.startsWith('--mode='))?.split('=')[1]??'candidate';
const samples=Number(process.argv.find(x=>x.startsWith('--samples='))?.split('=')[1]??64);
const chooseGear=(member, kind, star)=>[...data.equipment.values()].filter(row=>row.slot==='weapon'&&row.kind===kind&&row.star===star&&!row.unique).find(row=>canEquip(data,member,'weapon',makeGear({nextGearUid:1},row.id)).ok);
export function fixture(job, {level=14, star=2, enhance=0, count=1, hp=1e5, res=65, def=res, weak=[], resist=[], evasion=0, seed=45}={}){
 const game=createNewGame(data,defaultPartySpecs(data));
 game.facilities.temple=5;game.gold=300000;
 changeJob(data,game,0,job);
 const member=game.party[0]; const kind=job==='spellblade'?'katana':'tome';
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
const seqs={
spellblade:{normal:[null,null,null],blade:['A04','A04','A04'],fire:['A01','A04','A04'],burn:['A01','A09','A09'],heavy:['A09','A09','A09'],release:['A01','A07','A09'],releaseAlready:['A07','A09','A09'],legend:['U01','A09','A09'],res:['A05','A04','A04']},
hexer:{normal:[null,null,null],earth:['A02','A02','A02'],dark:['A04','A04','A04'],heavy:['A08','A08','A08'],bitter:['A01','A08','A08'],release:['A01','A07','A08'],releaseAlready:['A07','A08','A08'],legend:['U01','A08','A08']}
};
const pf=[
 ['unlock',24,3,0,1,1e5,[],[]],['fireWeak',24,3,0,1,1e5,['fire','dark'],[]],['fireResist',24,3,0,1,1e5,[],['fire','dark']],
 ['5',29,4,0,5,5000,[],[]],['8',29,4,8,8,230,[],[]]
];
function enemyTurn(c,i,log=[]){c.b.turn=null;c.b.queue=[{side:'enemy',i},{side:'ally',i:1}];nextTurn(data,c.game,c.b,{onEnemyAction:(i,name)=>log.push(name)});}
const stats={};
for(const job of jobs){
 stats[job]={ap:apCosts(job),result:{}};
 for(const [name,level,star,enhance,count,hp,weak,resist] of pf){
  stats[job].result[name]={};
  for(const [name2,steps] of Object.entries(seqs[job])){
   const acc=[0,0,0,0], tries=32;
   for(let t=0;t<tries;t++){
    const seed=Math.imul(t+1,0x9e3779b1)>>>0;
    const c=fixture(job,{level,star,enhance,count,hp,weak,resist,seed});
    const teachIds=new Set([...steps.filter(Boolean),...(name2==='releaseAlready'?['A01']:[])]);
    for(const id of teachIds)teach(c,job+'_'+id,Math.min(3,skillMaxLevel(data.skills.get(job+'_'+id))));
    c.member.mp=Math.floor(maxMp(data,c.member)*.8);
    if(name2==='releaseAlready')act(c,job+'_A01');
    const mp=c.member.mp;
    for(let j=0;j<steps.length;j++){
     const id=steps[j];
     const target=c.b.enemies.findIndex(e=> e.hp>0);
     if(target<0)break;
     const s=id?effectiveSkill(data,c.member,data.skills.get(job+'_'+id)):null;
     act(c,s?.id,{target,element:'fire',seed:(seed+j*127)>>>0,...(s?.effect.select_targets?{targets:c.b.enemies.flatMap((e,i)=>e.hp>0?[i]:[]).slice(0,s.effect.target_limit)}:{})});
     if(s&&!c.b.log.some(line=>line.includes(s.name+'！'))) throw Error(s.id+' / '+c.b.log.slice(-5));
     if(job==='hexer')for(let i=0;i<c.b.enemies.length;i++)if(c.b.enemies[i].hp>0)enemyTurn(c,i);
    }
    acc[0]+=c.b.enemies.reduce((n,e)=>n+hp-e.hp,0);acc[1]+=mp-c.member.mp;acc[2]+=c.b.enemies.filter(e=>e.hp<=0).length;acc[3]+=c.b.enemies.reduce((n,e)=>n+Object.keys(e.curseMarks??{}).length,0);
   }
   stats[job].result[name][name2]=acc.map(x=>Math.round(x/tries*100)/100);
  }
 }
}
console.log(JSON.stringify(stats));
