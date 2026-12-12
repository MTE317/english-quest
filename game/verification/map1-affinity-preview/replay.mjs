// Offline paired replay only. Never toggles a game flag or writes player saves.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {actionOptions,attackProfile,collectBattleHits,elementMul,makeEnemy,nextTurn,prepareQuizAction,resolvePending,setPending,skillAffinityTargets} from '../../js/battle.js';
import {affinityAverage,readCombatFormula} from '../../js/combat-formula.js';
import {knownMonsterAffinities} from '../../js/monster-knowledge.js';
import {equipBlock,equipSkill,jobSkills,isLearned,learnBlock,learnSkill,skillWeaponBlock} from '../../js/growth.js';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';

const proposal=JSON.parse(readFileSync(new URL('../../../docs/design/enemy-affinity-20261212/proposed-affinity.json',import.meta.url)));
assert.equal(proposal.designOnly,true);
const affinityKeys=['weak','resist','strongWeak','immune'];
const newEnemyKeys=new Set([...affinityKeys,'statusAffinity']);
export const stripAffinity=foes=>foes.map(foe=>Object.fromEntries(Object.entries(foe).filter(([key])=>!newEnemyKeys.has(key))));

export function applyMap1Affinities(data,foes){
  for(const f of foes){
    const src=proposal.enemies[f.monsterId];
    assert(src,'No #528 affinity for captured enemy: '+f.monsterId);
    const entries=affinityKeys.flatMap(key=>src[key]);
    assert(entries.every(id=>data.elements.has(id))&&entries.length===new Set(entries).size,f.monsterId);
    assert(Object.entries(src.status).every(([id,v])=>data.statusEffects.has(id)&&['★','◎','〇','△','×'].includes(v)),f.monsterId);
    for(const key of affinityKeys)f[key]=[...src[key]];
    f.statusAffinity={...src.status};
  }
  return foes;
}

function playerKnownOnly(game,b){
  const enemies=b.enemies.map(f=>{
    const known=knownMonsterAffinities(game,f);
    return {...f,...Object.fromEntries(affinityKeys.map(key=>[key,(f[key]??[]).filter(x=>known.has(x))])),
      statusAffinity:game.catalog?.affinities?.[f.monsterId]?.statuses?f.statusAffinity:{}};
  });
  return {...b,enemies};
}
const directSkills=opts=>opts.skills.filter(x=>!x.reason && x.skill.kind==='attack');
const optionsFor=(opts,t)=>[null,...directSkills(opts).filter(o=>!o.targetReasons?.[t]).flatMap(o=>
  o.elements?.length ? o.elements.map(el=>({...o.skill,elements:[el],effect:{...o.skill.effect,element:el}})) : [o.skill])];
const actionable=(data,game,b,i)=>game.party[i].hp>0&&!b.allies[i].statuses.petrify;
const weaknessLabels=new Set(['weak','strongWeak']);

export function coverage(data,game,b){
  const formula=readCombatFormula(b),split=Boolean(formula&&formula.affinityMode!=='legacy');
  const profiles=game.party.map((m,i)=>actionable(data,game,b,i)?actionOptions(data,game,b,i):null);
  return b.enemies.map((f,t)=>{
    const known=knownMonsterAffinities(game,f), all=new Set(), available=new Set(), seen=new Set(), badge=new Set();
    for(const [i,opts] of profiles.entries())if(opts)for(const s of optionsFor(opts,t)){
      const p=attackProfile(data,game.party[i],b.allies[i],f,s,false,undefined,formula), elements=p.elements;
      if(!elements.length)continue;
      for(const el of elements)all.add(el);
      const vals=elements.map(el=>elementMul(data,f,el));
      const affinity=split?affinityAverage(elements,el=>elementMul(data,f,el),p.elementShares):Math.max(...vals);
      if(affinity<1.5)continue;
      const key=game.party[i].job+':'+(s?.id??'normal');
      available.add(key);
      if(elements.every(el=>known.has(el)||el==='none'))seen.add(key);
      const action=s?{type:'skill',skillId:s.id,target:t,element:s.effect.element}:{type:'attack',target:t};
      if(weaknessLabels.has(skillAffinityTargets(data,game,b,i,action,[t]).get(t)))badge.add(key);
    }
    return {id:f.monsterId,all:[...all].sort(),available:[...available].sort(),seen:[...seen].sort(),
      badge:[...badge].sort(),weak:[...(f.strongWeak??[]),...f.weak]};
  });
}

// Predetermined variety plan, not an oracle fit to a specific enemy.
// Run on copies and pay from actually held AP; training happens before departure.
export function prepareEarnedElements(data,source,departure=source){
  const entry=structuredClone(source), purchases=[];
  const rank=['fire','ice','thunder','wind','water','earth','light','dark'];
  for(const [i,m] of entry.game.party.entries()){
    const d=departure.game.party[i];
    if(d.job!==m.job)continue;
    const budget=Math.min(d.ap,m.ap),spent=m.ap,candidates=jobSkills(data,m.job,m)
      .filter(s=>s.kind==='attack'&&!s.isFinal&&rank.includes(s.effect.element))
      .sort((a,b)=>rank.indexOf(a.effect.element)-rank.indexOf(b.effect.element)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
    const chosen=new Set();
    for(const skill of candidates){
      const el=skill.effect.element;
      if(chosen.has(el)||chosen.size>=2||skillWeaponBlock(data,m,skill))continue;
      if(!isLearned(m,skill)){
        if(skill.apToLearn>budget-(spent-m.ap)||learnBlock(data,m,skill))continue;
        const previous=m.ap;
        learnSkill(data,m,skill.id);
        purchases.push({job:m.job,id:skill.id,element:el,cost:previous-m.ap});
      }
      if(!equipBlock(data,m,skill))equipSkill(data,m,skill.id);
      if(m.loadout.actions.includes(skill.id))chosen.add(el);
    }
    assert(m.ap>=0&&spent-m.ap<=budget);
  }
  assert.deepEqual(entry.battle,source.battle,'preparation changes no encounter objects');
  return {entry,purchases};
}

export function runBattle(data,entry,profile,accuracy,seed){
  const game=structuredClone(entry.game), b=structuredClone(entry.battle);
  assert.equal(b.round,0,'capture must be the genuine encounter start');
  if(profile==='candidate')applyMap1Affinities(data,b.enemies);
  else assert.equal(profile,'control');
  assert.deepEqual(stripAffinity(b.enemies),stripAffinity(entry.battle.enemies),'encounter changed other than affinity');
  assert.deepEqual(game,entry.game,'party gear/stat/knowledge changed');
  const direction=coverage(data,game,b), dice=rngFor(seed);
  let asked=0,right=0,weakHits=0,firstWeak=null,firstShown=null,damageTaken=0;
  const skillUses={},enemyActions={};
  for(let ticks=0;ticks<1500&&!b.result;ticks++){
    const incoming=collectBattleHits(b,()=>nextTurn(data,game,b,{onEnemyAction:(i,id)=>{
      const key=b.enemies[i].monsterId+':'+id;
      enemyActions[key]=(enemyActions[key]??0)+1;
    }}));
    damageTaken+=incoming.filter(x=>x.target.side==='ally').reduce((n,x)=>n+x.damage,0);
    if(!b.turn||!prepareQuizAction(data,game,b))continue;
    const actor=b.turn.i, opts=actionOptions(data,game,b,actor);
    // The existing action heuristic reads target affinities. Mask unrevealed values
    // only for deciding actions; the real battle and subsequent discovery stay native.
    const action=chooseAction(data,game,playerKnownOnly(game,b),opts);
    if(firstShown==null) for(const t of b.enemies.keys()){
      if(b.enemies[t].hp<=0)continue;
      const actions=[{type:'attack',target:t},...optionsFor(opts,t).filter(Boolean)
        .map(s=>({type:'skill',skillId:s.id,target:t,element:s.effect.element}))];
      if(actions.some(x=>weaknessLabels.has(skillAffinityTargets(data,game,b,actor,x,[t]).get(t)))){
        firstShown=asked+1;break;
      }
    }
    asked++; const correct=dice()<accuracy; if(correct)right++;
    const name=action.skillId??action.itemId??action.type;
    skillUses[name]=(skillUses[name]??0)+1;
    setPending(b,action,{wordId:'synthetic-answer'});
    const hits=collectBattleHits(b,()=>resolvePending(data,game,b,correct));
    for(const x of hits){
      if(x.target.side==='ally')damageTaken+=x.damage;
      if(x.target.side==='enemy'&&weaknessLabels.has(x.effectiveness)){weakHits++;firstWeak??=asked;}
    }
  }
  const a=direction.filter(d=>d.available.length),k=direction.filter(d=>d.seen.length),visible=direction.filter(d=>d.badge.length);
  return {outcome:b.result??'timeout',rounds:b.round,asked,right,weakHits,firstWeak,firstShown,damageTaken,skillUses,enemyActions,
    entryCoverage:{targets:direction.length,available:a.length,learned:k.length,badge:visible.length},direction};
}

export function inventory(data){
  const siteNodes=data.worldRoutes.nodes.filter(n=>n.id.startsWith('map1_'));
  const ids=[...new Set(siteNodes.flatMap(n=>[
    ...(n.pool??[]),...(n.habitat??[]).map(e=>e.id),...(n.bossId?[n.bossId]:[]),
    ...Object.values(n.fixedBattles??{}).flatMap(e=>[...(e.enemies??[]),...(e.boss?[e.boss]:[])]),
    ...(n.bounties??[]).map(e=>e.id),
  ]))].sort();
  const effects=ids.map(id=>{
    const a=makeEnemy(data,id), [b]=applyMap1Affinities(data,[structuredClone(a)]);
    assert.deepEqual(stripAffinity([a]),stripAffinity([b]));
    const elements=[...data.elements.keys()].flatMap(el=>{
      const before=elementMul(data,a,el),after=elementMul(data,b,el);
      return before===after?[]:[{el,before,after}];
    });
    const statuses=[...data.statusEffects.keys()].flatMap(status=>{
      const before=a.statusAffinity?.[status]??'〇',after=b.statusAffinity?.[status]??'〇';
      return before===after?[]:[{status,before,after}];
    });
    return {id,elements,statuses};
  });
  return {mapSites:siteNodes.map(n=>n.id),totalSpecies:ids.length,
    changedElements:effects.filter(r=>r.elements.length).length,
    changedStatuses:effects.filter(r=>r.statuses.length).length,
    effects:effects.filter(r=>r.elements.length||r.statuses.length)};
}

const sum=(rows,key)=>rows.reduce((a,r)=>a+r[key],0);
function post(rows){
  return {wins:rows.filter(r=>r.outcome==='win').length,asked:sum(rows,'asked'),rounds:sum(rows,'rounds'),
    weakHits:sum(rows,'weakHits'),damageTaken:sum(rows,'damageTaken'),everWeak:rows.filter(r=>r.firstWeak!=null).length,
    everShown:rows.filter(r=>r.firstShown!=null).length,entryCoverage:Object.fromEntries(['targets','available','learned','badge'].map(k=>[k,sum(rows.map(r=>r.entryCoverage),k)]))};
}
export async function main(file,accuracies=[.65,.8,.95]){
  const data=await loadLiveData(),s=JSON.parse(readFileSync(file)), pairs=[];
  const sites=new Set();
  for(const [index,run] of s.results.base.runs.entries()){
    const entries=run.bossStates??[];
    for(const entry of entries){
    assert(entry.site.startsWith('map1_'));
    sites.add(entry.site);
    const departure=entries.find(e=>e.trip===entry.trip);
    const trained=prepareEarnedElements(data,entry,departure);
    for(const [prep,fixture] of [['equipped',entry],['earnedAP',trained.entry]])for(const accuracy of accuracies){
      const seed=(Math.imul(index+s.seedStart,0x746e2815)^entry.battleNumber)>>>0;
      const control=runBattle(data,fixture,'control',accuracy,seed), candidate=runBattle(data,fixture,'candidate',accuracy,seed);
      pairs.push({site:entry.site,trip:entry.trip,battle:entry.battleNumber,floor:entry.floor,seed,accuracy,
        prep,purchases:prep==='earnedAP'?trained.purchases:[],boss:entry.battle.enemies.some(x=>x.boss&&!x.bounty),foes:entry.battle.enemies.map(x=>x.monsterId),
        gear:fixture.game.party.map(m=>({job:m.job,lv:m.lv,ids:Object.values(m.equip).filter(Boolean).map(g=>g.id),skills:m.loadout})),
        control,candidate});
    }
  }
  }
  assert(pairs.some(x=>x.boss)&&pairs.some(x=>!x.boss),'need ordinary and boss entries');
  const slice=rows=>({pairs:rows.length,control:post(rows.map(x=>x.control)),candidate:post(rows.map(x=>x.candidate)),
    improvedWins:rows.filter(p=>p.candidate.outcome==='win'&&p.control.outcome!=='win').length,
    lostWins:rows.filter(p=>p.control.outcome==='win'&&p.candidate.outcome!=='win').length});
  const summarize=rows=>({all:slice(rows),normal:slice(rows.filter(p=>!p.boss)),boss:slice(rows.filter(p=>p.boss)),
    byAccuracy:Object.fromEntries(accuracies.map(a=>[a,slice(rows.filter(p=>p.accuracy===a))])),
    bySite:Object.fromEntries([...sites].map(site=>[site,slice(rows.filter(p=>p.site===site))]))});
  return {sites:[...sites].sort(),inventory:inventory(data),accuracies,
    summary:Object.fromEntries(['equipped','earnedAP'].map(k=>[k,summarize(pairs.filter(p=>p.prep===k))])),pairs};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await main(process.argv[2]),null,2));
