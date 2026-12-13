// Verification only. Exercises the production drop mint, equip checks and stats.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,formations,prepareBenchmarkEnemies,profiles} from '../star-winrate/measure.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {canEquip,equipmentPerformance,gearAffixValue,gearDef,maxHp,maxMp} from '../../js/character.js';
import {definitionWeight,equipmentWeight} from '../../js/equipment-weight.js';
import {dropRefreshBrandWeight,dropRefreshPool,rollOrdinaryBattleGear} from '../../js/drop-refresh.js';
import {introTrialRoute} from '../../js/intro-equipment-trial.js';
import {MND_AFFIX_GENERATION,ON_HIT_AFFIX_GENERATION,randomMndActive,randomOnHitActive} from '../../js/affix-rulebook-v2.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {encounterStatsForRun,pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {actionOptions,createBattle,finishBattle,nextTurn,prepareQuizAction,resolvePending,setPending} from '../../js/battle.js';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';

const seed=(...parts)=>[...parts.join(':')].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261);
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const median=xs=>{const s=[...xs].sort((a,b)=>a-b);return (s[Math.floor(s.length/2)]+s[Math.floor((s.length-1)/2)])/2;};
const round=x=>Math.round(x*100)/100;
const flat=new Set(['hp','mp','str','dex','mag','mnd','def','res','spd','luk']);
const primary={weapon:['weapon','spell','scytheSpell'],head:['def','res','hp','mp','str','dex','mag','mnd','spd','luk'],
  body:['def','res','hp','mp','str','dex','mag','mnd','spd','luk'],arm:['def','res','hp','mp','str','dex','mag','mnd','spd','luk'],
  shield:['def','res'],cloak:['def','res','hp','mp','str','dex','mag','mnd','spd','luk'],
  accessory:['def','res','hp','mp','str','dex','mag','mnd','spd','luk']};
const raw=await loadLiveData(),pin={};
pinEnemyStatPreview(raw,pin);
const d=encounterStatsForRun(raw,pin);
const game=createNewGame(d,defaultPartySpecs(d));
const cfg=d.balance.loot_refresh.rarityFirst;
const generation=d.dropRefreshRoleIdentityVersion??0;
const generations={lineupGeneration:generation,cloakAccessoryTrial:game.cloakAccessoryTrial===1,
 mndGeneration:randomMndActive(d)?MND_AFFIX_GENERATION:0,onHitGeneration:randomOnHitActive(d)?ON_HIT_AFFIX_GENERATION:0};
assert(d.balance.loot_refresh.active&&cfg.enabled&&generation);
const options={mint:new Map()};
const nodesByStar=Array.from({length:8},(_,star)=>d.worldRoutes.nodes.filter(x=>x.rank===star&&!x.pending&&d.dungeonFloors.some(r=>r.dungeonId===x.id)));
const group=def=>[def.slot,def.armorWeight??def.kind??''].join(':');
const variants=star=>[...new Set(nodesByStar[star].map(x=>Number(introTrialRoute(game,x.id,star))))].sort();
const pickMid=(rows,target,weight)=>{
  const index=rows.indexOf(target),total=rows.reduce((s,x)=>s+weight(x),0);
  assert(index>=0&&weight(target)>0);
  return (rows.slice(0,index).reduce((s,x)=>s+weight(x),0)+weight(target)/2)/total;
};
const dominantGroup=new Map();
for(let star=1;star<=7;star++)for(const leaf of dropRefreshPool(d,star,generation)){
  for(const def of leaf.defs)dominantGroup.set(def.id,{def,leaf});
}
// Pin only the first selection / rarity rolls; the native function constructs
// all acquired-generation fields and actual affix values from a seeded RNG.
function mint(star,id,rarity,trial,affixSeed){
  const key=[star,id,rarity,trial,affixSeed].join('/');
  if(options.mint.has(key))return options.mint.get(key);
  const {def,leaf}=dominantGroup.get(id),rows=dropRefreshPool(d,star,generation);
  const weights=cfg.ordinaryWeights??cfg.weights;
  const pick=[0,pickMid(rows,leaf,x=>x.weight),
    generation===2?pickMid(leaf.defs,def,x=>dropRefreshBrandWeight(d,x,generation)):(leaf.defs.indexOf(def)+.5)/leaf.defs.length,
    (weights.slice(0,rarity).reduce((s,w)=>s+w,0)+weights[rarity]/2)/100];
  let i=0;const rng=rngFor(affixSeed);
  const [g]=rollOrdinaryBattleGear(d,game,star,()=>i<pick.length?pick[i++]:rng(),()=>1,
    {...generations,introEquipmentTrial:Boolean(trial)});
  assert(g.id===id&&g.rarity===RARITY_FIRST_IDS[rarity]&&g.dropRarityGeneration===1,id);
  options.mint.set(key,g);return g;
}
const stars=process.argv[3]?process.argv[3].split(',').map(Number):[1,2,3,4,5,6,7];
assert(stars.length&&stars.every(x=>Number.isInteger(x)&&x>=1&&x<=7));
const mode=process.argv[4]??'all';
assert(['all','battle-only'].includes(mode));
const levelsA=[0,3,5,7],levelsB=[0,1,3,5];
const rarityCases=[...RARITY_FIRST_IDS.map((_,i)=>[i,i]),[2,0],[3,0],[4,0]];
const affixSamples=[2191,7067,8851];
const noAffixes=g=>({...g,affixes:{},affixOrigins:{},affixPositions:{}});
const counterpart=[...game.party];
const snapshots=new Map();
function snapshot(g){
  const k=[g.uid,g.id,g.enh,Object.keys(g.affixes??{}).length].join('/');
  if(snapshots.has(k))return snapshots.get(k);
  const def=gearDef(d,g),m=counterpart[0];
  const {base,fixed}=equipmentPerformance(d,m,g,undefined,{includeAptitude:false});
  const values={...base}, condition={};
  for(const [key,v] of Object.entries(fixed)){
    if(flat.has(key.toLowerCase()))values[key.toLowerCase()]=(values[key.toLowerCase()]??0)+v;
    else condition[key]=v;
  }
  for(const [key,raw] of Object.entries(g.affixes??{})){
    const v=gearAffixValue(d,g,def,m,key,raw);
    if(flat.has(key.toLowerCase()))values[key.toLowerCase()]=(values[key.toLowerCase()]??0)+v;
    else condition[key]=(condition[key]??0)+v;
  }
  const out={values,base,fixed,affixes:g.affixes,condition,weight:definitionWeight(d,def),name:def.name};
  snapshots.set(k,out);
  return out;
}
const stats=new Map();
const examples=new Map();
function Add(key,val,prev){
  let x=stats.get(key);
  if(!x){x={a:[],b:[],d:[],p:[]};stats.set(key,x);}
  x.a.push(prev);x.b.push(val);x.d.push(val-prev);
  if(prev>0)x.p.push((val/prev-1)*100);
}
function compare(star,a,b,ra,rb,la,lb,ta,tb,sample,starter=false){
  const A=snapshot(a),B=snapshot(b),cat=gearDef(d,b).slot;
  const keys=primary[cat],valueKeys=[...new Set([...keys,...Object.keys(A.values),...Object.keys(B.values)])],mode=sample==null?'no_affixes':'actual_rolls',range=starter?'starter':ta+':'+tb;
  const prefix=[star,range,cat,ra,rb,la,lb,mode];
  for(const stat of valueKeys){
    const av=A.values[stat]??0,bv=B.values[stat]??0;
    if(av!==0||bv!==0)Add([...prefix,stat].join(','),bv,av);
    if((A.base[stat]??0)!==0||(B.base[stat]??0)!==0)Add([...prefix,'base:'+stat].join(','),B.base[stat]??0,A.base[stat]??0);
  }
  Add([...prefix,'weight'].join(','),B.weight,A.weight);
  Add([...prefix,'conditionalEffectCount'].join(','),Object.keys(B.condition).length,Object.keys(A.condition).length);
  const effectChange=new Set([...Object.keys(A.fixed),...Object.keys(B.fixed)]);
  Add([...prefix,'changedFixedEffectKeys'].join(','),[...effectChange].filter(k=>(A.fixed[k]??0)!==(B.fixed[k]??0)).length,0);
  // Exact item IDs for actionable negative examples (rather than aggregate scores).
  if(sample==null&&ra===rb&&[0,5].includes(la)&&lb===0&&tb===1&&(starter||ta===1)){
    const stat=keys.find(k=>(A.base[k]??0)>0&&(B.base[k]??0)>0);
    const diff=stat&&(B.base[stat]-A.base[stat]);
    if(diff<0){
      const k=[star,cat,la,ra].join('/'),found=examples.get(k);
      if(!found||diff<found.delta)examples.set(k,{star,cat,enh:la,rarity:ra,stat,delta:diff,
       old:{id:a.id,name:A.name,value:A.base[stat],weight:A.weight,fixed:A.fixed},next:{id:b.id,name:B.name,value:B.base[stat],weight:B.weight,fixed:B.fixed}});
    }
  }
}
const coverage=[];
for(const star of (mode==='battle-only'?[]:stars)){
  const defs=s=>dropRefreshPool(d,s,generation).flatMap(x=>x.defs);
  const next=defs(star),prev=star===1?[...new Map(game.party.flatMap(m=>Object.values(m.equip).filter(Boolean)).map(g=>[g.id,g])).values()]:defs(star-1);
  const pairs=next.flatMap(b=>prev.filter(a=>group(star===1?gearDef(d,a):a)===group(b)).map(a=>[a,b]));
  console.error(`★${star}: ${pairs.length} brand pairs, ${next.length} current brands`);
  coverage.push({star,nextDropBrands:next.length,previousBrands:prev.length,brandPairs:pairs.length,
    variants:variants(star),unmatchedNext:next.filter(b=>!pairs.some(([,x])=>x===b)).map(x=>x.id),
    categories:Object.fromEntries(Object.keys(primary).map(cat=>[cat,{next:next.filter(x=>x.slot===cat).length,pairs:pairs.filter(([,b])=>b.slot===cat).length}]))});
  for(const ta of (star===1?[0]:variants(star-1)))for(const tb of variants(star)){
    for(const [a,b] of pairs)for(const [ra,rb] of (star===1?[[0,0],[0,2],[0,3]]:rarityCases)){
      for(const sample of [null,...(rb>0||ra>0?affixSamples:[])]){
        const B=mint(star,b.id,rb,tb,sample??0);
        const A=star===1?a:mint(star-1,a.id,ra,ta,sample??0);
        for(const la of (star===1?[0]:levelsA))for(const lb of levelsB)
          compare(star,{...(sample===null?noAffixes(A):A),enh:la},{...(sample===null?noAffixes(B):B),enh:lb},
            ra,rb,la,lb,ta,tb,sample,star===1);
      }
    }
  }
}
function summarize(metrics){
  const packed=[];
  for(const [k,{a,b,d:ds,p}] of metrics){
    const fields=k.split(',');
    packed.push([...fields.slice(0,8).map((x,i)=>[0,3,4,5,6].includes(i)?Number(x):x),fields[8],ds.length,
      ds.filter(x=>x>0).length,ds.filter(x=>x===0).length,ds.filter(x=>x<0).length,
      round(median(a)),round(median(b)),round(median(ds)),p.length?round(median(p)):null]);
  }
  return packed;
}
const battles=[];
const trials=Number(process.argv[2]??12);
assert(Number.isInteger(trials)&&trials>=0);
function matchedKits(star,from,to,keepAffixes){
  const model=fixture(d,profiles.find(p=>p.star===star&&p.stage===2),{supplies:'shop'}).game;
  const prev=structuredClone(model),next=structuredClone(model),examples=[];
  const prevDefs=dropRefreshPool(d,star-1,generation).flatMap(x=>x.defs);
  for(let i=0;i<model.party.length;i++){
    const p=prev.party[i],n=next.party[i];
    for(const [slot,current] of Object.entries(model.party[i].equip)){
      if(!current)continue;
      const def=gearDef(d,current),alternatives=prevDefs.filter(x=>group(x)===group(def));
      const salt=seed(star,i,slot);
      const convert=(g,lv)=>({...structuredClone(keepAffixes?g:noAffixes(g)),enh:lv});
      const b=convert(mint(star,current.id,to.rarity,1,salt),to.enh);
      if(!canEquip(d,n,slot,b).ok)continue;
      const a=alternatives.map(x=>convert(mint(star-1,x.id,from.rarity,1,salt),from.enh))
        .find(x=>canEquip(d,p,slot,x).ok);
      if(!a)continue;
      p.equip[slot]=a;n.equip[slot]=b;
      examples.push({member:p.job,slot,old:a.id,next:b.id});
    }
    for(const m of [p,n]){
      assert(equipmentWeight(d,m).ok);
      m.hp=maxHp(d,m);m.mp=maxMp(d,m);
    }
  }
  return {prev,next,swapped:examples.length,examples};
}
const rules=activeWorldEnemyCombatRules(d);
function runFight(g,enemies,battleSeed){
  const b=createBattle(d,g,{enemies,seed:battleSeed,firstBattle:true,canFlee:false});
  const answers=rngFor(battleSeed^0x5f3759df);
  let questions=0,ticks=0;
  while(!b.result&&questions<400&&ticks++<1500&&nextTurn(d,g,b)){
    const options=actionOptions(d,g,b,b.turn.i);
    const action=chooseAction(d,g,b,options);
    if(!prepareQuizAction(d,g,b))continue;
    setPending(b,action,{wordId:'simulation'});
    resolvePending(d,g,b,answers()<.8);
    questions++;
  }
  if(b.result==='win')finishBattle(d,g,b);
  return {b,questions,rounds:b.round,win:b.result==='win'};
}
for(const star of stars.filter(x=>x>=2&&trials)){
  const scenarios=nodesByStar[star].map(node=>({node,byRole:formations(d,node,trials,1281)}));
  console.error(`★${star}: paired battle fixtures`);
  const select=role=>scenarios.flatMap(({node,byRole})=>byRole[role].map(x=>({...x,node:node.id})))
    .filter((_,i,x)=>i%Math.max(1,Math.floor(x.length/trials))===0).slice(0,trials);
  const samples=[['normal',select('normal')],['boss',select('boss')]];
  for(const [from,to] of [[{rarity:0,enh:5},{rarity:0,enh:0}],[{rarity:2,enh:5},{rarity:0,enh:0}],
     [{rarity:2,enh:5},{rarity:2,enh:1}],[{rarity:2,enh:5},{rarity:2,enh:3}]]){
    const {prev,next,swapped,examples}=matchedKits(star,from,to,true);
    assert(swapped>0);
    for(const [role,foes] of samples){
      if(!foes.length)continue;
      function run(template){
        const out=foes.map(x=>{
          const g=structuredClone(template);
          const enemy=prepareBenchmarkEnemies(x.foes,{...rules,dungeonId:x.node,floor:x.floor});
          const r=runFight(g,enemy,x.seed);
          return {win:r.win,questions:r.questions,rounds:r.rounds,timeout:!['win','lose'].includes(r.b.result),
            hp:g.party.reduce((n,m)=>n+Math.max(0,m.hp),0)/g.party.reduce((n,m)=>n+maxHp(d,m),0),
            mp:g.party.reduce((n,m)=>n+Math.max(0,m.mp),0)/g.party.reduce((n,m)=>n+maxMp(d,m),0)};
        });
        return {wins:out.filter(x=>x.win).length,timeout:out.filter(x=>x.timeout).length,
          ...Object.fromEntries(['questions','rounds','hp','mp'].map(k=>[k,round(mean(out.map(x=>x[k])))]))};
      }
      battles.push({star,from,to,swapped,examples,role,n:foes.length,sites:[...new Set(foes.map(x=>x.node))],before:run(prev),after:run(next)});
    }
  }
}

console.log(JSON.stringify({
  schema:['star','publishedVariantPair','slot','oldRarity','newRarity','oldEnh','newEnh','affixes','metric','n','up','same','down','oldMedian','newMedian','pairedMedianDelta','pairedMedianPercent'],
  rarityIds:RARITY_FIRST_IDS,rollSeeds:affixSamples,levelsA,levelsB,coverage,
  examples:[...examples.values()],metrics:summarize(stats),battles
}));
