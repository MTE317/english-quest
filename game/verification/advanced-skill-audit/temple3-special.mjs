import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson, readRankJobRulesJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, maxMp, maxHp, canEquip } from '../../js/character.js';
import { changeJob, learnSkill, upgradeSkill, equipSkill, jobSkills, effectiveSkill, skillMaxLevel, capacity } from '../../js/growth.js';
import { actionOptions, battleStats, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillMp } from '../../js/battle.js';
import { cloneCount } from '../../js/job-combat.js';


const jobs=['ninja','witch'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,path])=>[key,path.endsWith('.json')?readRankJobRulesJson(path):readCsv(path).rows]));
export const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});

const mode=process.argv.find(x=>x.startsWith('--mode='))?.split('=')[1]??'candidate';
const samples=Number(process.argv.find(x=>x.startsWith('--samples='))?.split('=')[1]??64);
const chooseGear=(member, kind, star)=>[...data.equipment.values()].filter(row=>row.slot==='weapon'&&row.kind===kind&&row.star===star&&!row.unique).find(row=>canEquip(data,member,'weapon',makeGear({nextGearUid:1},row.id)).ok);
export function fixture(job, {level=14, star=2, enhance=0, count=1, hp=1e5, res=65, def=res, weak=[], resist=[], evasion=0, seed=45}={}){
 const game=createNewGame(data,defaultPartySpecs(data));
 game.facilities.temple=3;game.gold=30000;
 changeJob(data,game,0,job);
 const member=game.party[0]; const kind=job==='ninja'?'katana':'scythe';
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
const profile=[
 {name:'entry-1',level:14,star:2,count:1},
 {name:'entry-5',level:14,star:2,count:5},
 {name:'late-8',level:25,star:3,count:8,hp:220,res:100,enhance:8},
 {name:'cleanup-8',level:25,star:3,count:8,hp:90,res:100},
 {name:'native-weak',level:25,star:3,count:1,res:100,weak:['wind','ice']},
 {name:'native-resistant',level:25,star:3,count:1,res:100,resist:['wind','ice']} ,
 {name:'evade-synthetic',level:25,star:3,count:1,res:100,evasion:.25},
];
const fmt=x=>Math.round(x*100)/100;
function turnOptions(c,s){
 const rule=s?.effect.rules??{};
 return {element:rule.choose_element?.[0]??rule.choose_mode?.[0],...(s?.effect.select_targets?{targets:Array.from({length:Math.min(c.enemies.length,s.effect.target_limit)},(_,i)=>i)}:{})};
}
function damage(job,s,lv,p){
 let sum=0,kills=0,hits=0,mp=0;
 let weapon;
 for(let i=0;i<samples;i++){
  const seed=Math.imul(i+1,0x9e3779b1)>>>0;
  const c=fixture(job,{...p,seed});weapon=c.weapon.id;
  if(s)teach(c,s.id,lv);
  c.member.mp=maxMp(data,c.member)-10;
  const before=c.member.mp;
  const effective=s?effectiveSkill(data,c.member,s):null;
  const initial=c.enemies.map(e=>e.hp);
  act(c,s?.id,turnOptions(c,effective));
  if(s && !c.b.log.some(line=>line.includes(s.name+'！')))throw Error('Action was blocked: '+s.id+' '+c.b.log.at(-1));
  sum+=c.enemies.reduce((n,e,j)=>n+initial[j]-e.hp,0);
  kills+=c.enemies.filter(e=>e.hp<=0).length;
  hits+=c.enemies.filter((e,j)=>e.hp<initial[j]).length;
  mp+=before-c.member.mp;
 }
 return {weapon,damage:fmt(sum/samples),kills:fmt(kills/samples),hits:fmt(hits/samples),mp:fmt(mp/samples)};
}
export const temple3SpecialChanges={
 ninja_A06:{
  base_mp:4,
  effects_by_level:[2,3,8].map(n=>({m:.75,description:`異なる敵を最大${n}体まで選び、DEX基準・武器威力なしの刺突攻撃（威力0.75倍）。命中後に基礎40%で束縛を次の2行動まで付与する。束縛は回避を封じるが、行動自体は止めない。`}))
 },
 ninja_A08:{base_mp:8},
 witch_A05:{effect_merge:{rules:{familiar_switch_requires_next:true},description:'使い魔を追撃型または悪戯型へ切り替える。能力・装備・強化と残回数・期限は引き継ぎ、回復しない。使い魔不在・同じ型指定・切り替え後に使える本人の行動が残らない場合は使用不可。'}},
 witch_A04:{
  base_mp:4,
  effects_by_level:[2,3,4].map(n=>({rules:{attack_after:{debuff:{spd:.12},rate:.7,turns:n}},
   description:`敵1体に氷魔法（威力0.70倍）。実ダメージ後、基礎40%で束縛、別判定の基礎70%でSPDを12%低下させる。どちらも次の${n}行動まで。弱体・状態異常耐性を適用し、凍結・手番スキップは起こさない。`}))
 }
};
function enabledPatches(){
 if(mode==='candidate')for(const [id,entry] of Object.entries(temple3SpecialChanges)){
  const existing=data.skillRulebook.get(id);
  // Group2 production files may not yet have the common additional_changes mechanism.
  // Overlay raw cloned fixture definitions for effect/engine measurement only in that case.
  if(existing?.additional)continue;
  const s=data.skills.get(id),levels=s.effect.levels;
  const apply=(effect,i)=>{
   const x=entry.effects_by_level?.[i]??{};
   return {...effect,...entry.effect_merge,...x,rules:{...effect.rules,...entry.effect_merge?.rules,...x.rules}};
  };
  s.mp=entry.base_mp??s.mp;s.effect={...s.effect,...entry.effect_merge,...apply(s.effect,0)};
  s.effect.levels=levels?.map((row,i)=>({...row,mp:entry.base_mp??row.mp,effect:apply(row.effect,i+1)}));
 }
 if(mode==='baseline')for(const id of Object.keys(temple3SpecialChanges)){
  const existing=data.skillRulebook.get(id);
  if(existing?.additional){const clean={...existing};delete clean.additional;data.skillRulebook.set(id,clean);}
 }
}
function resources(){
 const result={};
 const defs={
  ninja:{
   '霞×3':['ninja_A03','ninja_A03','ninja_A03'],
   '風×3':['ninja_A04','ninja_A04','ninja_A04'],
   '分身→影写し→風':['ninja_A01','ninja_A09','ninja_A04'],
   '分身→影刃×2':['ninja_A01','ninja_A08','ninja_A08']
  },
  witch:{
   '宵闇×4':['witch_A03','witch_A03','witch_A03','witch_A03'],
   '契約→宵闇×3':['witch_A02','witch_A03','witch_A03','witch_A03'],
   '契約→黒鎌×3':['witch_A02','witch_A06','witch_A06','witch_A06'],
   '契約→解放→宵闇×2':['witch_A02','witch_A09','witch_A03','witch_A03'],
   '先に二巡使い最後を解放':['witch_A02','witch_A03','witch_A03','witch_A09','witch_A03']
  }
 };
 for(const [j,rs] of Object.entries(defs))result[j]=Object.fromEntries(Object.entries(rs).map(([name,seq])=>{
  let dealt=0,mp=0;
  for(let i=0;i<samples;i++){
   const c=fixture(j,{level:25,star:3,res:100,count:1,seed:Math.imul(i+1,0x9e3779b1)>>>0});
   for(const id of new Set(seq))teach(c,id,id==='ninja_A01'?3:1);
   const hp=c.enemies[0].hp, before=c.member.mp;
   for(const id of seq)act(c,id,{...turnOptions(c,data.skills.get(id)),consumeClone:true});
   dealt+=hp-c.enemies[0].hp;mp+=before-c.member.mp;
  }
  return [name,{damage:fmt(dealt/samples),mp:fmt(mp/samples),actions:seq.length}];
 }));
 return result;
}
function liveProfiles(){
 const config=readJson('world_enemy_redesign.json');
 const ids=Object.keys(config.enemies);
 const releaseProfiles=ids.map(id=>makeEnemy(data,id,{lv:10,eliteId:'elite'}));
 return {count:ids.length,evade:releaseProfiles.filter(e=>e.evasion>0).map(e=>e.monsterId),bindIneffective:releaseProfiles.filter(e=>e.statusAffinity.bind==='×').length,windAffected:releaseProfiles.filter(e=>e.weak.includes('wind')||e.strongWeak.includes('wind')).length,iceAffected:releaseProfiles.filter(e=>e.weak.includes('ice')||e.strongWeak.includes('ice')).length,statusMoves:Object.fromEntries(['fear','silence','seal','bind'].map(s=>[s,ids.filter(id=>config.enemies[id].actions.some(a=>a.ailments?.some(x=>x.id===s))).length]))};
}
export function rangedSupport(trials=samples){
 const spd=[];
 for(const condition of ['neutral','weaken-resist','weaken-immune','ice-immune','bind-immune']){
  let landed=0,slow=0,bind=0,moved=0;
  for(let i=0;i<trials;i++){
   const seed=Math.imul(i+1,0x9e3779b1)>>>0;
   const c=fixture('witch',{seed});teach(c,'witch_A04',3);
   const e=c.enemies[0]; e.spd=battleStats(data,c.game,c.b,1).spd*1.02;
   if(condition==='weaken-resist')e.statusAffinity.statdown='△';
   if(condition==='weaken-immune')e.statusAffinity.statdown='×';
   if(condition==='bind-immune')e.statusAffinity.bind='×';
   if(condition==='ice-immune')e.immune=['ice'];
   act(c,'witch_A04');
   if(e.hp<e.maxHp)landed++;
   if(e.statuses.bind)bind++;
   const debuff=e.masterDebuffs?.['witch_A04:spd'];
   if(debuff)slow++;
   const order=()=>{c.b.queue=[];c.b.round=1;c.b.rng=seed;c.b.turn=null;
    nextTurn(data,c.game,c.b);
    const seq=[c.b.turn,...c.b.queue];
    return seq.findIndex(q=>q?.side==='ally'&&q.i===1)<seq.findIndex(q=>q?.side==='enemy');
   };
   const withEffect=order();
   if(debuff){delete e.masterDebuffs['witch_A04:spd']; if(withEffect&&!order())moved++;}
  }
  spd.push({condition,landed,slow,bind,moved});
 }
 const bind={};
 for(const id of ['m01_001','fire_lizard','map1_well_keeper','map5_null_azravel']){
  let present=0,nameChanges=0,actionStops=0;
  for(let i=0;i<trials;i++){
   const seed=Math.imul(i+1,0x9e3779b1)>>>0;
   const arms=[];
   for(const active of [false,true]){
    const c=fixture('witch',{seed});
    const target=makeEnemy(data,id,{lv:14,eliteId:'elite'});if(active)target.statuses.bind={turns:2};
    c.b.enemies[0]=target; c.b.rng=seed;c.b.round=3;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];
    const actions=[];nextTurn(data,c.game,c.b,{onEnemyAction:(_,name)=>actions.push(name)});arms.push(actions);
   }
   if(arms[0].length)present++;
   if(arms[0].length>arms[1].length)actionStops++;
   if(JSON.stringify(arms[0])!==JSON.stringify(arms[1]))nameChanges++;
  }
  bind[id]={present,nameChanges,actionStops};
 }
 return {spd,bind};
}
function guardAndGates(){
 const checks=[];
 for(const [job,ids] of [['ninja',['ninja_A02','ninja_A09']],['witch',['witch_A05','witch_A07','witch_A09']]])for(const id of ids){
  const c=fixture(job);teach(c,id);
  const before=c.member.mp, reason=actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id===id).reason;
  const result=act(c,id,{element:id==='witch_A05'?'pursuit':undefined});
  checks.push({id,option:reason,result:result.blocked??null,spent:before-c.member.mp,turnRetained:!!c.b.turn});
 }
 const a=fixture('ninja');teach(a,'ninja_A01',3);teach(a,'ninja_A02');const count=[];act(a,'ninja_A01');count.push(cloneCount(a.b.allies[0]));
 act(a,'ninja_A02'); count.push(cloneCount(a.b.allies[0]));
 const one=a.enemies[0];Object.assign(one,{str:65,mp:0,magicRate:0,sureHit:false});
 one.statuses.taunt={actor:0,turns:2};a.b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];
 const before=a.member.hp;nextTurn(data,a.game,a.b);count.push(cloneCount(a.b.allies[0]));
 return {checks,cloneCount:count,shieldHpLoss:before-a.member.hp};
}
function main(){
 enabledPatches();
 const out={samples,mode,profiles:profile,live:liveProfiles(),ap:{},damage:{},resources:resources(),support:rangedSupport(),gates:guardAndGates()};
 for(const j of jobs){
  out.ap[j]=apCosts(j);
  const attacks=jobSkills(data,j).filter(s=>s.kind==='attack');
  out.damage[j]=profile.map(p=>({name:p.name,normal:damage(j,null,1,p),values:Object.fromEntries(attacks.map(s=>[s.id,[...Array(skillMaxLevel(s))].map((_,i)=>({lvl:i+1,...damage(j,s,i+1,p)}))]))}));
 }
 return out;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(main(),null,2));
