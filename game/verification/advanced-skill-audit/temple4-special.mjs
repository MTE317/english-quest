import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson, readRankJobRulesJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, maxMp, maxHp, canEquip } from '../../js/character.js';
import { changeJob, learnSkill, upgradeSkill, equipSkill, jobSkills, effectiveSkill, skillMaxLevel, capacity } from '../../js/growth.js';
import { actionOptions, battleStats, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillMp } from '../../js/battle.js';



const jobs=['gunner','summoner'];
const shot=(element,from,note)=>[0,.15,.30,.45,.60].map(x=>{
 const m=Math.round((from+x)*100)/100;
 return {m,description:`敵1体へW基準、${element}属性${m.toFixed(2)}倍の直接攻撃。装填1発を必ず前払いする。残数不足なら使用不可。${note}`};
});
export const temple4SpecialChanges={
 gunner_A03:{effects_by_level:shot('炎',1.35,'火傷や爆発追撃は付けない。'),reason:'装填に1行動を要するため属性弱点を突く場合の割増を改善。'},
 gunner_A04:{effects_by_level:shot('雷',1.35,'麻痺・追加手番は付けない。'),reason:'雷属性に固有の付加効果がなく、炎弾に揃える。'},
 summoner_A03:{base_mp:6,effects_by_level:[1.65,1.85,2.05,2.25,2.45].map(power=>({m:power,rules:{nature:{power}},description:`火の契約の呼び出し回数1を消費し、敵1体へ炎属性M${power.toFixed(2)}倍の直接攻撃。別属性の契約では使えない。`})),reason:'準備込みの火精が小精霊の数%の増加に留まる一方、MPを3倍超使う。水・土や残回数には手を加えない。'},
 summoner_A07:{effect_merge:{rules:{nature:{switchRequiresNext:true}},description:'残回数2以上・残り2行動以上の自分の契約を、現在とは異なる炎・土・水の1つに変更する。残回数を1消費し、残り期限を延長しない。'},reason:'期限が今の行動で切れる契約を変更して消費する空振りを防ぐ。'},
};
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,path])=>[key,path.endsWith('.json')?readRankJobRulesJson(path):readCsv(path).rows]));
const candidate=process.argv.includes('--mode=candidate');
if(candidate)Object.assign(raw.skillRetuning.additional_changes,temple4SpecialChanges);
export const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});

const mode=process.argv.find(x=>x.startsWith('--mode='))?.split('=')[1]??'candidate';
const samples=Number(process.argv.find(x=>x.startsWith('--samples='))?.split('=')[1]??64);
const chooseGear=(member, kind, star)=>[...data.equipment.values()].filter(row=>row.slot==='weapon'&&row.kind===kind&&row.star===star&&!row.unique).find(row=>canEquip(data,member,'weapon',makeGear({nextGearUid:1},row.id)).ok);
export function fixture(job, {level=14, star=2, enhance=0, count=1, hp=1e5, res=65, def=res, weak=[], resist=[], evasion=0, seed=45}={}){
 const game=createNewGame(data,defaultPartySpecs(data));
 game.facilities.temple=4;game.gold=30000;
 changeJob(data,game,0,job);
 const member=game.party[0]; const kind=job==='gunner'?'gun':'staff';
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
const round=x=>Math.round(x*100)/100;
const seq=(job,ids,lv,profile)=>{
 let dmg=0,kills=0,mp=0,heal=0,shield=0,remaining=0;
 for(let i=0;i<samples;i++){
  const seed=Math.imul(i+1,0x9e3779b1)>>>0;
  const c=fixture(job,{...profile,seed});
  for(const id of new Set(ids.map(x=>x[0])))if(id)teach(c,job+'_'+id,Math.min(lv,skillMaxLevel(data.skills.get(job+'_'+id))));
  c.member.mp=Math.floor(maxMp(data,c.member)*.85);
  for(const m of c.game.party)m.hp=Math.floor(m.hp*.55);
  const before=c.enemies.reduce((n,e)=>n+e.hp,0), mpBefore=c.member.mp, hpBefore=c.game.party.reduce((n,m)=>n+m.hp,0);
  for(let j=0;j<ids.length;j++){
   const [id,element]=ids[j];
   const target=c.enemies.findIndex(e=>e.hp>0);
   if(target<0)break;
   const s=id?effectiveSkill(data,c.member,data.skills.get(job+'_'+id)):null;
   act(c,s?.id,{target,element,seed:(seed+j*127)>>>0,
    ...(s?.effect.select_targets?{targets:c.enemies.flatMap((e,t)=>e.hp>0?[t]:[]).slice(0,s.effect.target_limit)}:{})});
   if(s && !c.b.log.some(line=>line.includes(s.name+'！')))throw Error(s.id+' '+c.b.log.slice(-4));
  }
  dmg+=before-c.enemies.reduce((n,e)=>n+e.hp,0);
  kills+=c.enemies.filter(e=>e.hp<=0).length;
  mp+=mpBefore-c.member.mp;
  heal+=c.game.party.reduce((n,m)=>n+m.hp,0)-hpBefore;
  shield+=c.b.allies.flatMap(a=>Object.values(a.masterEffects)).reduce((n,e)=>n+(e.shield??0),0);
  remaining+=job==='gunner'?c.b.allies[0].loaded:(c.b.allies[0].contract?.charges??0);
 }
 return Object.fromEntries(Object.entries({dmg,kills,mp,heal,shield,remaining}).map(([k,v])=>[k,round(v/samples)]));
};
const G=[['normal',[[null],[null],[null]]],['steady',[['A01'],['A01'],['A01']]],['fire',[['A02'],['A03'],['A03']]],['lightning',[['A02'],['A04'],['A04']]],['blind',[['A02'],['A05'],['A05']]],['armor',[['A02'],['A06'],['A01']]],['aim',[['A07'],['A01'],['A01']]],['area',[['A02'],['A08'],['A08']]],['double',[['A02'],['A09'],['A01']]],['final',[['U01'],['A09'],['A08']]],['steady-5',Array.from({length:5},()=>['A01'])],['fire-5',[['A02'],['A03'],['A03'],['A03'],['A01']]],['lightning-5',[['A02'],['A04'],['A04'],['A04'],['A01']]]];
const S=[['normal',[[null],[null],[null]]],['spirit',[['A02'],['A02'],['A02']]],['fire',[['A01','fire'],['A03'],['A03']]],['earth',[['A01','earth'],['A04'],[null]]],['water',[['A01','water'],['A05'],[null]]],['status',[['A01','water'],['A06'],[null]]],['switch',[['A01','earth'],['A07','fire'],['A03']]],...['fire','earth','water'].flatMap(e=>[['area-'+e,[['A01',e],['A08'],['A02']]],['release-'+e,[['A01',e],['A09'],['A02']]],['final-'+e,[['A01',e],['U01',e],['A02']]]])];
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const out={candidate,samples,weapons:{},ap:{},results:{}};
 for(const job of jobs){
  out.ap[job]=apCosts(job);out.results[job]={};
  for(const [level,star,enhance,count,hp,weak,resist] of [[18,3,0,1,100000],[18,3,0,5,100000],[26,4,8,8,265],[26,4,0,8,90],[26,4,0,1,100000,['fire','thunder']],[26,4,0,1,100000,[],['fire','thunder']]]){
   const profile={level,star,enhance,count,hp,weak,resist};out.weapons[star]??={};out.weapons[star][job]=fixture(job,profile).weapon.id;
   const key=[level,star,enhance,count,hp,weak?.join(','),resist?.join(',')].join('/');
   out.results[job][key]={};
   for(const lv of [1,2,3,5]) out.results[job][key][lv]=Object.fromEntries((job==='gunner'?G:S).filter(([name])=>job!=='gunner'||!['fire-5','lightning-5'].includes(name)&&lv>1||!['fire','lightning','blind','armor','area','double','fire-5','lightning-5'].includes(name)||lv>=3).map(([name,steps])=>[name,seq(job,steps,lv,profile)]));
  }
 }
 console.log(JSON.stringify(out,null,2));
}
