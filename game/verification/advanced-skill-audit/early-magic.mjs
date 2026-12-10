import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson, readRankJobRulesJson } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeGear, maxMp, maxHp, canEquip } from '../../js/character.js';
import { changeJob, learnSkill, upgradeSkill, equipSkill, jobSkills, effectiveSkill, skillMaxLevel, capacity } from '../../js/growth.js';
import { actionOptions, battleStats, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillMp } from '../../js/battle.js';


const jobs=['elementalist','dancer'];
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,path])=>[key,path.endsWith('.json')?readRankJobRulesJson(path):readCsv(path).rows]));
export const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
const patchedIds=['elementalist_A07','dancer_A02','dancer_A03','dancer_A05','dancer_A06','dancer_U01'];
const mode=process.argv.find(x=>x.startsWith('--mode='))?.split('=')[1]??'candidate';
const samples=Number(process.argv.find(x=>x.startsWith('--samples='))?.split('=')[1]??64);
const chooseGear=(member, kind, star)=>[...data.equipment.values()].filter(row=>row.slot==='weapon'&&row.kind===kind&&row.star===star&&!row.unique).find(row=>canEquip(data,member,'weapon',makeGear({nextGearUid:1},row.id)).ok);
export function fixture(job, {level=8, star=1, enhance=0, count=1, hp=1e5, res=35, def=res, weak=[], resist=[], evasion=0, seed=45}={}){
 const game=createNewGame(data,defaultPartySpecs(data));
 game.facilities.temple=2;game.gold=30000;
 changeJob(data,game,0,job);
 const member=game.party[0]; const kind=job==='elementalist'?'staff':'fan';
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
export function act(c,id=null,{target=0,actor=0,element,seed,correct=true}={}){
 c.b.turn={side:'ally',i:actor,bleedProcessed:true};
 c.b.queue=[{side:'ally',i:(actor+1)%6}];
 if(seed!=null)c.b.rng=seed;
 setPending(c.b,id?{type:'skill',skillId:id,target,...(element?{element}:{})}:{type:'attack',target},{wordId:'audit-probe'});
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
 {name:'entry-1',level:8,star:1,count:1},
 {name:'entry-5',level:8,star:1,count:5},
 {name:'late-8',level:25,star:3,count:8,hp:220,res:100,enhance:8},
 {name:'cleanup-8',level:25,star:3,count:8,hp:90,res:100},
 {name:'wind-weak',level:25,star:3,count:1,res:100,weak:['wind']},
 {name:'wind-resistant',level:25,star:3,count:1,res:100,resist:['wind'],evasion:.25},
];
const fmt=x=>Math.round(x*100)/100;
function damage(job,s,lv,p,{rhythm=0,field=false}={}){
 let sum=0,kills=0,hits=0,mp=0;
 let weapon;
 for(let i=0;i<samples;i++){
  const seed=Math.imul(i+1,0x9e3779b1)>>>0;
  const c=fixture(job,{...p,seed});weapon=c.weapon.id;
  if(s)teach(c,s.id,lv);
  c.member.mp=maxMp(data,c.member)-10;
  c.b.allies[0].rhythm=rhythm;
  if(field)c.b.field={source:0,element:'wind',rate:.15,remaining:2,grantedClock:-1};
  const before=c.member.mp;
  const element=s?.effect.rules?.choose_element?.[0];
  const initial=c.enemies.map(e=>e.hp);
  act(c,s?.id,{element});
  if(s && !c.b.log.some(line=>line.includes(s.name+'！')))throw Error('Action was blocked: '+s.id+' '+c.b.log.at(-1));
  sum+=c.enemies.reduce((n,e,j)=>n+initial[j]-e.hp,0);
  kills+=c.enemies.filter(e=>e.hp<=0).length;
  hits+=c.enemies.filter((e,j)=>e.hp<initial[j]).length;
  mp+=before-c.member.mp;
 }
 return {weapon,damage:fmt(sum/samples),kills:fmt(kills/samples),hits:fmt(hits/samples),mp:fmt(mp/samples)};
}
export function rhythmProbe(){
 const c=fixture('dancer',{count:5});
 for(const id of ['dancer_A01','dancer_A02','dancer_A05','dancer_P05'])teach(c,id);
 const counts=[];
 for(const id of ['dancer_A01','dancer_A02','dancer_A01',null,'dancer_A02','dancer_A01','dancer_A02','dancer_A05']){
  c.member.mp=maxMp(data,c.member);
  const before=c.member.mp;
  const beforeRhythm=c.b.allies[0].rhythm??0;
  act(c,id);
  counts.push({id,rhythm:c.b.allies[0].rhythm,beforeRhythm,mp:before-c.member.mp});
 }
 return counts;
}
export function fieldProbe({guard=false,rate=.15,element='wind',seed=103}={}){
 const c=fixture('elementalist',{seed});
 teach(c,'elementalist_A01');teach(c,'elementalist_A07');
 if(rate)c.b.field={source:0,element:'wind',rate,remaining:3,grantedClock:-1};
 if(guard)act(c,'elementalist_A07');
 const a=c.game.party[1];
 const e=c.enemies[0];Object.assign(e,{str:99,mag:99,mp:100,sureHit:true,attackElement:element,magicRate:0});
 e.statuses.taunt={actor:1,turns:20};
 c.b.turn=null;c.b.pending=null;c.b.rng=seed;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:4}];
 const start=a.hp;nextTurn(data,c.game,c.b);
 return start-a.hp;
}
export function speedProbe({buff=false,seed=103}={}){
 const c=fixture('dancer',{seed});
 teach(c,'dancer_A02');
 if(buff)act(c,'dancer_A02');
 const pending=c.b.allies.map(a=>a.masterEffects.dancer_A02?.remaining??0);
 // Four slower allies and one before the caster, as in a late-in-round cast.
 for(const i of [1,2,3,4])act(c,null,{actor:i});
 const after=c.b.allies.map(a=>a.masterEffects.dancer_A02?.remaining??0);
 c.b.turn=null;c.b.queue=[];c.b.rng=seed;
 nextTurn(data,c.game,c.b);
 return {pending,after,queue:[c.b.turn,...c.b.queue].map(x=>[x.side,x.i,x.spd]),speed:c.game.party.map((_,i)=>Math.round(battleStats(data,c.game,c.b,i).spd*100)/100)};
}
function outcomeProbes() {
 const round=n=>Math.round(n*100)/100;
 const seedFor=i=>Math.imul(i+1,0x9e3779b1)>>>0;
 const missParty=c=>{for(const m of c.game.party)m.hp=Math.max(1,Math.floor(maxHp(data,m)*.3));};
 const totalHp=c=>c.game.party.reduce((n,a)=>n+a.hp,0);
 const healing=[];
 for (const [id,level,rhythm] of [['dancer_A04',1,0],['dancer_A04',3,0],['dancer_U01',1,0],['dancer_U01',1,2]]) {
  const c=fixture('dancer',{level:25,star:3,count:5});
  teach(c,id,level);c.b.allies[0].rhythm=rhythm;missParty(c);
  c.b.allies[2].statuses.poison={turns:3};
  const before=totalHp(c),mp=c.member.mp;
  act(c,id);
  healing.push({id,level,rhythm,healed:totalHp(c)-before,mp:mp-c.member.mp,cured:!c.b.allies[2].statuses.poison});
 }
 const charm=[];
 for(const [boss,resistant] of [[false,false],[false,true],[true,false]])for(const passive of [false,true]){
  let applied=0,enemyTurnNamed=0;
  for(let i=0;i<samples;i++){
   const c=fixture('dancer',{seed:seedFor(i),count:2});
   const e=c.enemies[0];e.boss=boss;
   if(resistant)e.statusAffinity.charm='×';
   teach(c,'dancer_A03',3);if(passive)teach(c,'dancer_P04',3);
   act(c,'dancer_A03');
   if(e.statuses.charm)applied++;
   c.b.queue=[{side:'enemy',i:0},{side:'ally',i:4}];
   nextTurn(data,c.game,c.b,{onEnemyAction:(_,name)=>{if(name.includes('魅了'))enemyTurnNamed++}});
  }
  charm.push({boss,resistant,passive,applied,count:samples,forcedCharmActions:enemyTurnNamed});
 }
 const release=[];
 for(const variant of ['straight','set-then-cast','set-release-cast']){
  let damage=0,mp=0,spent=0;
  for(let i=0;i<samples;i++){
   const c=fixture('elementalist',{seed:seedFor(i)});teach(c,'elementalist_A01');teach(c,'elementalist_A08');teach(c,'elementalist_A04');
   const ids=variant==='straight'?['elementalist_A04','elementalist_A04','elementalist_A04']:variant==='set-then-cast'?['elementalist_A01','elementalist_A04','elementalist_A04']:['elementalist_A01','elementalist_A08','elementalist_A04'];
   const before=c.member.mp;
   for(const id of ids){act(c,id);spent+=1;}
   damage+=1e5-c.enemies[0].hp;mp+=before-c.member.mp;
  }
  release.push({variant,damage:round(damage/samples),mp:round(mp/samples),actions:spent/samples});
 }
 const command=[];
 for(const level of [1,3])for(const rhythm of [0,2])for(const [recipientCount,recipientAction] of [[2,'normal'],[5,'normal'],[5,'native']]){
  let delta=0,normal=0,buffed=0,mp=0;
  for(let i=0;i<samples;i++){
   const seed=seedFor(i);
   for(const buff of [false,true]){
    const c=fixture('dancer',{seed,level:25,star:3,count:1});
    teach(c,'dancer_A06',level);c.b.allies[0].rhythm=rhythm;
    const first=c.enemies[0].hp,before=c.member.mp;
    act(c,buff?'dancer_A06':null,{seed});
    if(buff)mp+=before-c.member.mp;
    for(let j=1;j<=recipientCount;j++){
     const ally=c.game.party[j];
     const native=recipientAction==='native' ? jobSkills(data,ally.job).find(s=>s.kind==='attack'&&s.apToLearn===10&&!s.effect.prerequisites.length):null;
     if(native){ally.learned.push(native.id);equipSkill(data,ally,native.id);}
     act(c,native?.id,{actor:j,seed:seed+j});
    }
    const dealt=first-c.enemies[0].hp;
    if(buff){buffed+=dealt;delta+=dealt;}
    else{normal+=dealt;delta-=dealt;}
   }
  }
  command.push({level,rhythm,recipientCount,recipientAction,normal:round(normal/samples),buffed:round(buffed/samples),delta:round(delta/samples),mp:round(mp/samples)});
 }
 const mitigation=[];
 for(const element of ['wind','earth']){
  const mean=opts=>round(Array.from({length:samples},(_,i)=>fieldProbe({seed:seedFor(i),element,...opts})).reduce((a,b)=>a+b)/samples);
  mitigation.push({element,noField:mean({rate:0}),field:mean({}),guard:mean({guard:true})});
 }
 const passives={};
 for(const lv of [0,1,2,3]){
  const e=fixture('elementalist');teach(e,'elementalist_A01');if(lv)teach(e,'elementalist_P04',lv);
  (passives.fieldMp??=[]).push(skillMp(data,e.member,data.skills.get('elementalist_A01'),{battle:e.b,actor:0}));
  const d=fixture('dancer');teach(d,'dancer_A05');if(lv)teach(d,'dancer_P05',lv);d.b.allies[0].rhythm=2;
  (passives.finishMp??=[]).push(skillMp(data,d.member,data.skills.get('dancer_A05'),{battle:d.b,actor:0}));
 }
 const ultimate={};
 for(const j of jobs) {
   const id=j+'_U01';
   ultimate[j]=[0,60,100].map(carry=>{
    const c=fixture(j,{count:5});teach(c,id); c.member.ultimateGauge=carry;
    let actions=0;
    while(actionOptions(data,c.game,c.b,0).ultimate.reason && actions<10){act(c);actions++;}
    const option=actionOptions(data,c.game,c.b,0).ultimate;assert.equal(option.reason,'');
    act(c,id,{element:j==='elementalist'?'wind':undefined});
    return {carry,actions,after:c.member.ultimateGauge,field:c.b.field?.rate??null,shield:c.b.allies.map(a=>a.masterEffects[id]?.shield??0).reduce((a,b)=>a+b,0)};
   });
 }
 const inherited={};
 for(const [j,id,newJob] of [['elementalist','elementalist_A04','black_mage'],['dancer','dancer_A01','bard']]){
   const c=fixture(j);
   teach(c,id);changeJob(data,c.game,0,newJob);
   const start=c.enemies[0].hp;
   const choice=actionOptions(data,c.game,c.b,0).skills.find(s=>s.skill.id===id);
   if(choice?.reason==='')act(c,id);
   inherited[j]={newJob,reason:choice?.reason??'not equipped',damage:start-c.enemies[0].hp};
 }
 return {healing,charm,release,command,mitigation,passives,ultimate,inherited};
}
function summary(){
 const out={samples,mode,profiles:profile,ap:{},damage:{},support:{},speed:{},rhythm:[]};
 if(mode==='baseline')for(const id of patchedIds)data.skillRulebook.delete(id);
 else if(mode==='candidate')assert.ok(patchedIds.every(id=>data.skillRulebook.get(id)?.additional));
 else throw Error('unknown mode '+mode);
 for(const j of jobs){
  out.ap[j]=apCosts(j);
  const attacks=jobSkills(data,j).filter(s=>s.kind==='attack');
  out.damage[j]=profile.map(p=>({name:p.name,normal:damage(j,null,1,p),values:Object.fromEntries(attacks.map(s=>[s.id,[...Array(skillMaxLevel(s))].map((_,i)=>({lvl:i+1,...damage(j,s,i+1,p),
   ...(s.id==='dancer_A05'||s.id==='dancer_A09'?{with2:damage(j,s,i+1,p,{rhythm:2})}:{}),
   ...(s.id==='elementalist_A09'||s.id==='elementalist_A04'?{withField:damage(j,s,i+1,p,{field:true})}:{}),
   }))]))}));
 }
 out.support=outcomeProbes();
 out.speed={normal:speedProbe(),buffed:speedProbe({buff:true})};
 out.rhythm=rhythmProbe();
 return out;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(summary(),null,2));
