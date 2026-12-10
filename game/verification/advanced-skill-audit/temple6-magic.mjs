import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson, readRankJobRulesJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, maxMp, maxHp, canEquip } from '../../js/character.js';
import { changeJob, learnSkill, upgradeSkill, equipSkill, jobSkills, effectiveSkill, skillMaxLevel, capacity } from '../../js/growth.js';
import { actionOptions, battleStats, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillMp } from '../../js/battle.js';



const jobs=['necromancer','astrologer'];
export const temple6MagicChanges={
 astrologer_A06:{effect_merge:{rules:{nature:{requiresAccelerationWindow:true}},description:'残り2行動以上ある自分の未発動の予兆1つを選び、残り本人行動数を1減らす。通常の経過と合わせて0になった予兆はこの行動終了時に1回解決する。'},reason:'残り1行動の予兆は通常の行動でも解決し、加速で手番とMPを払う意味がない。'},
 necromancer_A02:{base_mp:4,reason:'魂の確保と召喚で2行動必要な亡霊指示の準備費を軽減する。回数と期限は維持。'},
 necromancer_A06:{base_mp:3,effects_by_level:[1.05,1.20,1.35,1.50,1.65].map(power=>({
  m:power,rules:{mystic:{power}},description:`生存中の自分の亡霊に命じ、敵1体へ無属性M${power.toFixed(2)}倍の直接攻撃。亡霊の指示回数を1消費する。追加行動・追撃・魂獲得は起こさない。`
 })),reason:'魂灯→召喚の2行動と魂1を前払いする代わりに、闇耐性戦に備える中立術のMP・初動威力を改善。'},
};
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,path])=>[key,path.endsWith('.json')?readRankJobRulesJson(path):readCsv(path).rows]));
if(process.argv.includes('--mode=before')){
 for(const id of Object.keys(temple6MagicChanges)) delete raw.skillRetuning.additional_changes[id];
}
export const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});

const mode=process.argv.find(x=>x.startsWith('--mode='))?.split('=')[1]??'candidate';
const samples=Number(process.argv.find(x=>x.startsWith('--samples='))?.split('=')[1]??64);
const chooseGear=(member, kind, star)=>[...data.equipment.values()].filter(row=>row.slot==='weapon'&&row.kind===kind&&row.star===star&&!row.unique).find(row=>canEquip(data,member,'weapon',makeGear({nextGearUid:1},row.id)).ok);
export function fixture(job, {level=14, star=2, enhance=0, count=1, hp=1e5, res=65, def=res, weak=[], resist=[], evasion=0, seed=45}={}){
 const game=createNewGame(data,defaultPartySpecs(data));
 game.facilities.temple=6;game.gold=300000;
 changeJob(data,game,0,job);
 const member=game.party[0]; const kind=job==='necromancer'?'scythe':'tome';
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
export const cohorts={
 necromancer:{
  'normal':[null,null,null,null],'lamp':['A01','A01','A01','A01'], 'drain':['A03','A03','A03','A03'], 'burn':['A04','A04','A04','A04'],
  'soul':['A01','A05','A01','A05'],'ghost':['A01','A02','A06','A06'],'spirit-wall':['A01','A08','A01','A01'],
  'soul-wave':['A01','A01','A09','A01'],'ult0':['U01','A06','A06','A01'],'ult3':['A01','A01','A01','U01']
 },
 astrologer:{
  'normal':[null,null,null,null],'dust':['A03','A03','A03','A03'],'meteor':['A01','A03','A01','A03'],
  'far':['A05','A03','A03','A03'],'far-accelerate':['A05','A06','A03','A03'],
  'sphere':['A09','A03','A09','A03'],'shield':['A02','A03','A02','A03'],
  'heal':['A04','A03','A04','A03'],'guide':['A01','A08','A03','A03'],'ultimate':['A05','U01','A03','A03']
 }
};
const round=x=>Math.round(x*100)/100;
const profiles=[
 ['single',27,3,0,1,100000,[],[]],['five',27,3,0,5,100000,[],[]],
 ['eight',33,4,8,8,300,[],[]],['cleanup',33,4,0,8,140,[],[]],
 ['weak',27,3,0,1,100000,['dark','light'],[]],['resist',27,3,0,1,100000,[],['dark','light']]
];
function run(job,[name,level,star,enhance,count,hp,weak,resist],steps,stage=3){
 const totals={damage:0,mp:0,kills:0,shield:0,heal:0,soul:0,first:0,second:0,third:0,fourth:0};
 const times=['first','second','third','fourth'];
 for(let i=0;i<samples;i++){
  const seed=Math.imul(i+1,0x9e3779b1)>>>0;
  const c=fixture(job,{seed,level,star,enhance,count,hp,weak,resist});
  for(const id of new Set(steps.filter(Boolean)))teach(c,job+'_'+id,Math.min(stage,skillMaxLevel(data.skills.get(job+'_'+id))));
  c.member.mp=Math.floor(maxMp(data,c.member)*.7);
  c.game.party[1].hp=Math.floor(c.game.party[1].hp*.3);
  c.member.hp=Math.floor(c.member.hp*.5);
  const initMp=c.member.mp,initHp=c.game.party.map(m=>m.hp);
  for(let j=0;j<steps.length;j++){
   const id=steps[j],skill=id&&data.skills.get(job+'_'+id);
   const firstAlive=c.b.enemies.findIndex(e=>e.hp>0);
   if(firstAlive<0)break;
   const initial=c.b.enemies.reduce((hp,e)=>hp+e.hp,0);
   const living=c.b.enemies.map(e=>e.hp>0);
   act(c,skill?.id,{target:skill?.effect.rules?.nature_target==='ally'||id==='A08'&&job==='necromancer'?1:firstAlive,seed:(seed+j*127)>>>0});
   assert.ok(!skill||c.b.log.some(x=>x.includes(skill.name+'！')),skill?.id+' '+c.b.log.slice(-5));
   const dmg=initial-c.b.enemies.reduce((hp,e)=>hp+e.hp,0);
   totals.damage+=dmg;totals[times[j]]+=dmg;
   totals.kills+=c.b.enemies.filter((e,k)=>living[k]&&e.hp<=0).length;
  }
  totals.mp+=initMp-c.member.mp;totals.heal+=c.game.party.reduce((sum,m,i)=>sum+m.hp-initHp[i],0);
  totals.shield+=c.b.allies.flatMap(a=>Object.values(a.masterEffects??{})).reduce((sum,e)=>sum+(e.shield??0),0);
  totals.soul+=c.b.allies[0].soul??0;
 }
 return Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,round(v/samples)]));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const out={samples,ap:{},results:{}};
 for(const job of jobs){
  out.ap[job]=apCosts(job);out.results[job]={};
  for(const p of profiles){
   out.results[job][p[0]]=Object.fromEntries(Object.entries(cohorts[job]).map(([id,steps])=>[id,run(job,p,steps)]));
  }
 }
 console.log(JSON.stringify(out,null,2));
}
