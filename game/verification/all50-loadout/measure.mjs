import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { loadData, rngFor, chooseAction, prepareNextBattle } from '../../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { availableJobs, changeJob, jobSkills, learnBlock, learnSkill, equipBlock, equipSkill, upgradeSkillBlock, upgradeSkill } from '../../js/growth.js';
import { canEquip, makeGear, maxHp, maxMp } from '../../js/character.js';
import { worldNode } from '../../js/world-journey.js';
import { makeEncounter, floorRow } from '../../js/encounter.js';
import { actionOptions, collectBattleHits, createBattle, elementMul, enemyCanAct, finishBattle, nextTurn, prepareQuizAction, resolvePending, setPending, targetKind } from '../../js/battle.js';
import { recoverAfterBattle } from '../../js/dungeon.js';
import { weaponAllowed, activeMark, activeField, activeDuel, ownCurseMark, ownedBlessing, cloneCount } from '../../js/job-combat.js';
import { weaponHands } from '../../js/dual-wield.js';

const data=loadData({worldLayout:'map5'});
const jobs=data.jobs.filter(j=>j.skillsReady);
const names=Object.fromEntries(jobs.map(j=>[j.id,j.name]));
const stage={
 road:{key:'04',floors:[1,2,3],lv:4,star:1,ap:32,temple:1,elite:false},
 coast:{key:'23',floors:[1,2,3,4],lv:14,star:3,ap:110,temple:3},
 cave:{key:'32',floors:[1,2,3,4,5],lv:28,star:5,ap:250,temple:5},
 dragon:{key:'36',floors:[4,5,9],lv:39,star:6,ap:360,temple:7,postUnlock:true},
 core:{key:'44',floors:[1,3,4,7],lv:39,star:6,ap:360,temple:7,postUnlock:true},
 seal:{key:'45',floors:[4,5,6,10],lv:45,star:7,ap:420,temple:7,postUnlock:true},
};
const groups=[
 ['warrior','monk','dark_knight','berserker','samurai','ascetic','executioner','pirate','hero','demon_lord','sword_saint','overlord'],
 ['knight','paladin','gladiator','dragoon','puppeteer','machinist'],
 ['hunter','thief','ninja','assassin','bounty_hunter','gunner','beastmaster','jester','gambler','archaeologist'],
 ['black_mage','spellblade','elementalist','witch','hexer','necromancer','onmyoji','summoner','druid','astrologer','alchemist','sage'],
 ['white_mage','warrior_monk','shrine_maiden','apothecary','saint'],
 ['bard','dancer','strategist','merchant','cook'],
];
const slotByJob=Object.fromEntries(groups.flatMap((js,i)=>js.map(j=>[j,i])));
assert.equal(jobs.length,50);
assert.deepEqual([...jobs.map(j=>j.id)].sort(),Object.keys(slotByJob).sort());
const families={
 standard:['warrior','knight','hunter','black_mage','white_mage','bard'],
 elemental:['samurai','paladin','thief','elementalist','white_mage','dancer'],
};
const main=(m)=>data.equipment.get(m.equip.weapon?.id);
const battleItems={potion:5,ether:3,revive_salts:2,antidote:2};
const preparedItems={hi_potion:5,hi_ether:3,life_drop:2,purify_draught:2,awaken_draught:2,clarity_draught:2};
const supportKind=new Set(['heal','heal_all','revive','cure','cure_all']);
const dmgKind=new Set(['attack','fixed_damage','delayed','jump']);
const book=Object.fromEntries(jobs.map(j=>[j.id,jobSkills(data,j.id)]));
function normalDefs(slot,star,condition=()=>true){
 return [...data.equipment.values()].filter(x=>x.slot===slot&&x.star===star&&!x.unique&&!x.recipeId&&!x.setId&&condition(x))
   .sort((a,b)=>a.itemLv-b.itemLv||a.id.localeCompare(b.id));
}
function put(g,m,slot,defs){
 for(const def of defs){
  const gear=makeGear(g,def.id);
  if(!canEquip(data,m,slot,gear).ok)continue;
  m.equip[slot]=gear; return true;
 }
 return false;
}
function equip(g,m,cfg,variant){
 const def=data.jobsById.get(m.job);
 m.equip=Object.fromEntries(Object.keys(m.equip).map(k=>[k,null]));
 const weapons=normalDefs('weapon',cfg.star,w=>w.kind===def.startWeapon);
 const preferred=variant==='guard'?[...weapons.filter(w=>weaponHands(data,w,m.equipmentRulesGeneration)===1),...weapons]:weapons;
 assert.ok(put(g,m,'weapon',preferred),`${m.job} missing test weapon`);
 for(const slot of ['head','body','arm']){
  const normal=normalDefs(slot,cfg.star);
  assert.ok(put(g,m,slot,[...normal.filter(x=>x.armorWeight===def.startArmorWeight),...normal]),`${m.job} missing ${slot}`);
 }
 if(variant==='guard'&&weaponHands(data,main(m),m.equipmentRulesGeneration)===1)
   put(g,m,'offhand',normalDefs('shield',cfg.star));
}
function plan(m,variant){
 const isFit=s=>weaponAllowed(data,m,s);
 const native=book[m.job];
 const sort=(a,b)=>{
   function priority(s){
    const n=+s.id.slice(-2);
    if(sageCompound&&m.job==='sage'&&['sage_A01','sage_A03','sage_A04','sage_A08'].includes(s.id))return -1+['sage_A01','sage_A03','sage_A04','sage_A08'].indexOf(s.id)/10;
    if(s.isFinal)return 50;
    if(!isFit(s))return 40+n/100;
    if(variant==='focus'){
      if(s.kind==='passive')return 1+n/100;
      if(n===1||n===2||supportKind.has(s.kind))return n/100;
      if(dmgKind.has(s.kind))return 2+n/100;
      return 3+n/100;
    }
    if(n<=3 && s.kind!=='passive')return n/100;
    if(s.kind==='passive')return 1+n/100;
    if(s.kind==='attack'||supportKind.has(s.kind))return 2+n/100;
    return 3+n/100;
   }
   return priority(a)-priority(b)||a.id.localeCompare(b.id)
 };
 const order=[...native].sort(sort);
 for(let pass=0;pass<3;pass++){
  for(const s of order) if(!learnBlock(data,m,s))learnSkill(data,m,s.id);
  for(const s of order.filter(s=>isFit(s)&&!s.isFinal)){
   if(!m.learned.includes(s.id))continue;
   if(!upgradeSkillBlock(data,m,s))upgradeSkill(data,m,s.id);
  }
 }
 for(const s of order.filter(isFit)) if(!equipBlock(data,m,s))equipSkill(data,m,s.id);
}
function fixture(cfg,family,job,variant,postUnlock=false){
 const ids=[...families[family]],slot=slotByJob[job];
 ids[slot]=job;
 const g=createNewGame(data,defaultPartySpecs(data));
 g.facilities.temple=cfg.temple;
 if(postUnlock)g.unlockedJobs=jobs.filter(x=>x.tier==='legendary').map(x=>x.id);
 ids.forEach((id,i)=>{
   const m=g.party[i];
   if(m.job!==id)changeJob(data,g,i,id);
   m.lv=cfg.lv;m.ap=cfg.ap;
   equip(g,m,cfg,i===slot?variant:'native');plan(m,i===slot?variant:'native');
   m.hp=maxHp(data,m);m.mp=maxMp(data,m);m.ultimateGauge=0;
 });
 g.items={...(prepared?preparedItems:battleItems)};return {g,slot};
}
function ratios(game,b){
 return game.party.flatMap((m,i)=>m.hp>0&&!b.allies[i].statuses.petrify?[{i,hp:m.hp/maxHp(data,m),mp:m.mp/maxMp(data,m)}]:[])
  .sort((x,y)=>x.hp-y.hp);
}
const candidate=(opts,id)=>opts.find(x=>x.skill.id===id);
const tacticalByJob={
 knight:(a,b,g,i,w)=>w?.hp<.72&&!a.cover?'A01':null,
 paladin:(a,b,g,i,w)=>w?.hp<.76&&!ownedBlessing(b,i,w.i)?'A02':null,
 samurai:(a)=>!a.stance?'A01':null,
 gladiator:(a,b,g,i,w,e)=>e?.boss&&!activeDuel(g,b,i)?'A01':null,
 ninja:(a,b,g,i,w,e)=>e?.boss&&!cloneCount(a)?'A01':null,
 bounty_hunter:(a,b,g,i,w,e)=>e?.boss&&!activeMark(g,b,i)?'A01':null,
 dragoon:(a,b,g,i,w,e)=>e?.boss&&b.round%2===1?'A02':null,
 gunner:(a,b,g,i,w,e,os)=>e?.boss&&(a.loaded??0)<1&&os.some(x=>x.skill.effect.rules?.ammo)?'A02':null,
 spellblade:(a,b,g,i,w,e)=>e?.boss&&!a.weaponEnchant&&elementMul(data,e,'fire')>1?'A01':null,
 elementalist:(a,b,g,i,w,e)=>e?.boss&&!activeField(g,b)&&elementMul(data,e,'wind')>=1?'A01':null,
 witch:(a,b,g,i,w,e)=>e?.boss&&!a.familiar?'A02':null,
 hexer:(a,b,g,i,w,e,os,t)=>e?.boss&&!ownCurseMark(b,i,t)?'A01':null,
};
function legalize(a,entry,game,b){
 if(entry){
  if(entry.elements?.length&&!a.element)a.element=[...entry.elements].sort((x,y)=>elementMul(data,b.enemies[a.target]??b.enemies[0],y)-elementMul(data,b.enemies[a.target]??b.enemies[0],x))[0];
  if(entry.natureChoices?.length)a.resourceIndex=entry.natureChoices[0].index;
  if(entry.itemChoices?.length||entry.civicItems?.length)a.itemId=(entry.itemChoices?.[0]??entry.civicItems?.[0]).id;
  if(entry.optionalClone)a.consumeClone=true;
  if(entry.optionalBlessing)a.consumeBlessing=true;
  if(entry.optionalCourage)a.spendCourage=true;
  if(entry.optionalHaki)a.spendHaki=true;
 }
 const i=b.turn.i,m=game.party[i],s=entry?.skill,r=s?.effect.rules??{};
 const live=b.enemies.flatMap((e,k)=>enemyCanAct(e)&&!entry?.targetReasons?.[k]?[k]:[]);
 if(!live.length)return null;
 const alive=ratios(game,b);
 if(r.civic_transfer||r.proxy_attack){
  a.sourceTarget=alive.filter(o=>o.i!==i).sort((a,z)=>z.mp-a.mp)[0]?.i;
  if(a.sourceTarget==null)return null;
 }
 if(r.move_blessing){
  a.sourceTarget=alive.find(o=>ownedBlessing(b,i,o.i))?.i;
  if(a.sourceTarget==null)return null;
 }
 const tk=targetKind(data,a,m);
 if(s?.effect.select_targets){
  a.targets=[...new Set([a.target,...live])].filter(x=>live.includes(x)).slice(0,s.effect.target_limit??live.length);
 }
 if(tk==='enemy'&&!live.includes(a.target))a.target=live[0];
 if(tk==='self')a.target=i;
 if(tk==='ally'){
  const candidates=alive.map(o=>o.i).filter(j=>!entry?.allyTargetReasons?.[j]&&j!==a.sourceTarget
    && !((r.cover?.target==='selected'||s?.kind==='mp_give')&&j===i));
  if(!candidates.length)return null;
  if(!candidates.includes(a.target))a.target=candidates[0];
 }
 if(tk==='ko_ally'){
  const fallen=game.party.findIndex((m,j)=>m.hp<=0&&!b.allies[j].statuses.petrify);
  if(fallen<0&&!(s?.kind==='heal_all'&&r.revive))return null;
  a.target=fallen>=0?fallen:null;
 }
 if(r.kill_followup)a.secondaryTarget=live.find(j=>j!==a.target)??null;
 return a;
}
function policy(game,b,variant,measured,omitted,counts,opportunities){
 const i=b.turn.i,m=game.party[i],all=actionOptions(data,game,b,i);
 if(all.landing)return all.landing;
 const omit=i===measured?omitted:null;
 const targeted=i===measured&&roleProbe;
 const opts={...all,skills:all.skills.filter(o=>o.skill.id!==omit),ultimate:all.ultimate?.skill.id===omit?null:all.ultimate};
 const os=[...opts.skills,...(opts.ultimate?[opts.ultimate]:[])].filter(o=>!o.reason);
 if(i===measured)for(const o of os)opportunities[o.skill.id]=(opportunities[o.skill.id]??0)+1;
 const weakest=ratios(game,b)[0],threat=b.enemies.map((e,j)=>({e,j})).filter(x=>enemyCanAct(x.e)).sort((a,z)=>z.e.hp-a.e.hp)[0];
 let a=chooseAction(data,game,b,opts);
 const urgent=a.type==='item'||supportKind.has(data.skills.get(a.skillId)?.kind);
 if(!urgent){
  const activeCount=b.enemies.filter(enemyCanAct).length;
  let special=null;
  if(sageCompound&&i===measured&&m.job==='sage'&&threat){
    const mem=b.allies[i].sageMemory?.element;
    if(mem&&activeCount>=2&&candidate(os,'sage_A08'))special=['sage_A08',threat.j];
    else if(mem&&candidate(os,'sage_A04'))special=['sage_A04',threat.j];
    else if(candidate(os,'sage_A03'))special=['sage_A03',threat.j];
    else if(candidate(os,'sage_A01'))special=['sage_A01',threat.j];
    if(opts.ultimate&&!opts.ultimate.reason&&(activeCount>=2||mem))special=['sage_U01',threat.j];
  }
  if(targeted&&m.job==='elementalist'){
    if(!activeField(game,b)&&activeCount>=3&&threat?.e.hp>maxHp(data,m)*.4)
       special=['elementalist_A01',i];
    else if(threat&&elementMul(data,threat.e,'wind')>=1)special=['elementalist_A04',threat.j];
  }
  if(targeted&&m.job==='witch'&&!b.allies[i].familiar&&activeCount>=3&&threat?.e.hp>maxHp(data,m)*.4)
    special=['witch_A02',i];
  if(targeted&&(m.job==='shrine_maiden'||m.job==='apothecary')&&weakest?.hp<.75){
   const support=os.find(x=>x.skill.effect.target?.includes('回復')||['heal','heal_all'].includes(x.skill.kind));
   if(support)special=[support.skill.id,weakest.i];
  }
  if(special&&candidate(os,special[0]))a={type:'skill',skillId:special[0],target:special[1]};
  else{
  const chosen=variant==='focus'?null:tacticalByJob[m.job]?.(b.allies[i],b,game,i,weakest,threat?.e,os,threat?.j);
  if(chosen&&candidate(os,`${m.job}_${chosen}`)){
   const target=(m.job==='paladin'||m.job==='knight')?weakest?.i:threat?.j;
   a={type:'skill',skillId:`${m.job}_${chosen}`,target};
  }else if(opts.ultimate&&!opts.ultimate.reason&&(variant!=='focus'||threat?.e.boss)
     &&(dmgKind.has(opts.ultimate.skill.kind)||opts.ultimate.skill.kind==='party_buff'&&threat?.e.boss)){
   a={type:'skill',skillId:opts.ultimate.skill.id,target:threat?.j};
  }
  }
 }
 const option=candidate(os,a.skillId);
 if(a.type==='skill'&&!option)return {type:'attack',target:threat?.j??0};
 return legalize(a,option,game,b)??{type:'attack',target:threat?.j??0};
}
function simulate(template,cfg,node,seed,season,accuracy,variant,omitted=null){
 const game=structuredClone(template.g),measured=template.slot,counts={},opportunities={};
 let q=0,rounds=0,wins=0,received=0,dealt=0,survivors=6,rejected=0,battleCap=false;
 for(const [n,floor] of cfg.floors.entries()){
  if(n)prepareNextBattle(data,game);
  const row=floorRow(data,node.id,floor);
  const enemies=makeEncounter(data,node.id,floor,rngFor(seed+floor*937),{boss:Boolean(row.worldFixedEncounter),season,elites:false});
  const b=createBattle(data,game,{enemies,seed:seed+floor*991,canFlee:false,firstBattle:n===0});
  const answer=rngFor(seed^floor*0x9e3779b9);
  const collect=fn=>{
    for(const hit of collectBattleHits(b,fn)){
      if(hit.target.side==='ally')received+=hit.damage;
      if(hit.target.side==='enemy'&&hit.source?.side==='ally'&&hit.source.i===measured)dealt+=hit.damage;
    }
  };
  let turn;
  for(let n=0;;n++){
   if(n>=640){battleCap=true;break;}
   collect(()=>{turn=nextTurn(data,game,b)});
   if(!turn)break;
   let read;collect(()=>{read=prepareQuizAction(data,game,b)});if(!read)continue;
   const i=b.turn.i,a=policy(game,b,i===measured?variant:'native',measured,omitted,counts,opportunities);
   let result;collect(()=>{setPending(b,a,{wordId:'simulation',reason:'neutral'});result=resolvePending(data,game,b,answer()<accuracy)});
   if(result?.blocked){rejected++;}else if(i===measured){const k=a.skillId??a.type;counts[k]=(counts[k]??0)+1;}
   q++;
  }
  rounds+=b.round;
  survivors=ratios(game,b).length;
  if(b.result!=='win')break;
  wins++;finishBattle(data,game,b);recoverAfterBattle(data,game);
 }
 return {win:wins===cfg.floors.length,battlesWon:wins,q,rounds,received,dealt,survivors,rejected,battleCap,counts,opportunities};
}
const params=new Map(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
const area=params.get('area')??'core',cfg={...stage[area]},node=worldNode(data,cfg?.key);
if(params.get('floors'))cfg.floors=params.get('floors').split(',').map(Number);
assert.ok(cfg&&node&&cfg.floors.every(n=>Number.isInteger(n)&&n>=1&&n<=node.battles));
const num=Number(params.get('samples')??8),family=params.get('party')??'standard',seedBase=Number(params.get('seed')??198416);
const variant=params.get('variant')??'native',query=params.get('job')?.split(','),ablation=params.get('ablate')??null;
const roleProbe=params.get('role-probe')==='1',sageCompound=params.get('sage-compound')==='1';
const within=params.get('within')==='1',prepared=params.get('supplies')==='prepared';
const levels=String(params.get('accuracies')??'.7,.85').split(',').map(Number);
const output=params.get('out')??`/tmp/job-balance-${area}-${family}-${variant}.json`;
assert.ok(Number.isInteger(num)&&num>0&&families[family]&&['native','focus','guard'].includes(variant));
const roster=families[family], unlocked=new Set(availableJobs(data,{facilities:{temple:cfg.temple},unlockedJobs:cfg.postUnlock?jobs.filter(j=>j.tier==='legendary').map(j=>j.id):[]}).map(x=>x.id));
const scenarios=jobs.filter(x=>unlocked.has(x.id)&&(!query||query.includes(x.id)||roster.includes(x.id)));
if(ablation)assert.ok(data.skills.has(ablation));
const avg=list=>list.length?Math.round(list.reduce((x,v)=>x+v,0)/list.length*100)/100:null;
const med=list=>list.length?list.slice().sort((a,z)=>a-z)[Math.floor(list.length/2)]:null;
const sumFields=(rows,field)=>Object.fromEntries(Object.entries(rows.reduce((a,x)=>{for(const [k,v] of Object.entries(x[field]))a[k]=(a[k]??0)+v;return a;},{})).sort(([,x],[,z])=>z-x));
const summarize=rows=>({runs:rows.length,win:rows.filter(x=>x.win).length,questions:med(rows.filter(x=>x.win).map(x=>x.q)),survivors:avg(rows.map(x=>x.survivors)),damageTaken:avg(rows.map(x=>x.received)),slotDamage:avg(rows.map(x=>x.dealt)),rejected:rows.reduce((a,r)=>a+r.rejected,0),cap:rows.filter(x=>x.battleCap).length,uses:sumFields(rows,'counts'),available:sumFields(rows,'opportunities')});
const out={base:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),area,node:node.name,fixture:cfg,family,variant,within,prepared,roleProbe,sageCompound,seedBase,num,ablation,jobs:scenarios.map(j=>j.id),results:{}};
const cases=Array.from({length:num},(_,n)=>({seed:seedBase+n*7919,season:n%2?'autumn':'spring'}));
const run=(f,accuracy,action,omit)=>cases.map(({seed,season})=>simulate(f,cfg,node,seed,season,accuracy,action,omit));
for(const accuracy of levels){
 const baselines={};
 for(const id of roster) if(unlocked.has(id))baselines[id]=run(fixture(cfg,family,id,'native',cfg.postUnlock),accuracy,'native');
 const entries={};
 out.results[accuracy]=entries;
 for(const j of scenarios){
  const ref=roster[slotByJob[j.id]],base=baselines[ref],f=fixture(cfg,family,j.id,variant,cfg.postUnlock);
  const omit=ablation?.startsWith(j.id+'_')?ablation:null;
  const actual=ref===j.id&&variant==='native'&&!omit&&!roleProbe?base:run(f,accuracy,variant,omit);
  const comparison=omit?run(f,accuracy,variant):within?run(fixture(cfg,family,j.id,'native',cfg.postUnlock),accuracy,'native'):base;
  const sameWins=actual.flatMap((r,i)=>r.win&&comparison[i].win?[r.q-comparison[i].q]:[]);
  entries[j.id]={name:names[j.id], ref:within||omit?j.id:ref,slot:slotByJob[j.id],...summarize(actual),
    compared:summarize(comparison),pairedWinningCases:sameWins.length,deltaQuestions:avg(sameWins),
    gainedWins:actual.filter((r,i)=>r.win&&!comparison[i].win).length,lostWins:actual.filter((r,i)=>!r.win&&comparison[i].win).length,
    equipment:Object.fromEntries(Object.entries(f.g.party[f.slot].equip).flatMap(([k,v])=>v?[[k,v.id]]:[])),loadout:f.g.party[f.slot].loadout,apLeft:f.g.party[f.slot].ap};
  if(params.get('checkpoint')==='1')writeFileSync(output,JSON.stringify(out,null,2)+'\n');
 }
 out.results[accuracy]=entries;
}
writeFileSync(output,JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({output,node:node.name,scenarios:scenarios.length,accuracy:levels,samples:num}));
