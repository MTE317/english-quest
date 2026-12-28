// Paired native, paid single-action screen with the verified STEP5 reference corpus.
// Usage: node attack-screen.mjs replay.jsonl.gz attack-results.json [samplesPerStage=2] [direct|exchange] [candidate.json]
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {actionOptions,collectBattleHits,createBattle,elementMul,resolvePending,setPending,targetKind} from '../../js/battle.js';
import {maxHp,maxMp} from '../../js/character.js';
import {exchangeEssences,exchangeMixedEssences} from '../legacy-town/essence-exchange.js';
const oldWorkshop = await import('../../js/workshop.js');
const {brew,canBrew} = oldWorkshop.brew ? oldWorkshop : await import('../legacy-adventure-v3/workshop.js');
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {readSnapshots} from '../difficulty-step5/replay.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {formations} from '../star-winrate/measure.mjs';

const [input,out,maxStates='2',sourcing='direct',candidatePath]=process.argv.slice(2);
assert(['direct','exchange'].includes(sourcing));
assert(input&&out&&Number(maxStates)>=1);
const data=liveStats(await loadLiveData());
const historical=readSnapshots(input).filter(s=>!s.diary);
const subset=(key,allowed)=>{
 const chosen=process.env[key]?.split(',').filter(Boolean)??allowed;
 assert(chosen.length&&chosen.every(x=>allowed.includes(x)),key);return new Set(chosen);
};
const selectedStars=subset('EQ7_ATTACK_STARS',['1','2','3','4','5','6','7']);
const items=[...data.items.values()].filter(x=>x.effect==='alchemy_attack'&&selectedStars.has(String(x.alchemyV2.star)));
const recipesByItem=new Map(data.alchemyRecipes.map(r=>[r.result,r]));
const candidate=candidatePath?JSON.parse(readFileSync(candidatePath,'utf8')):null;
const exactPower=i=>candidate?.[i.id]??candidate?.[i.target==='enemies'?'area':'single']?.[i.alchemyV2.star-1];
if(candidate)assert(items.every(i=>Number.isSafeInteger(exactPower(i))&&exactPower(i)>0),'C candidate must cover every screened ID');
const multipliers=candidate?[.5,.75,1,1.25,1.5,'C']:[.5,.75,1,1.25,1.5];
const stages=subset('EQ7_ATTACK_STAGES',['S0','S1','S2','S3','S4']);
const pack=process.env.EQ7_ATTACK_PACK??'typical';
assert(['typical','largest'].includes(pack));
function sourcingPlan(s,recipe){
  if(s.game.items[recipe.result]>0)return {kind:'owned'};
  const g={...s.game,gold:s.goldSpendable??s.game.gold};
  if(canBrew(data,g,recipe))return {kind:'direct'};
  if(sourcing!=='exchange'||g.gold<Number(recipe.gold))return null;
  const targetId=recipe.materials.split('|').find(p=>p.startsWith('essence_v2_'))?.split(':')[0];
  const target=data.essenceDefs.get(targetId);
  if(!target)return null;
  const manaReq=recipe.materials.split('|').find(p=>p.startsWith('mana_star_')).split(':');
  const materials=g.storage.materials;
  if(materials[targetId]>0||(materials[manaReq[0]]??0)<Number(manaReq[1]))return null;
  const sourceId=[...data.essenceDefs.values()].find(x=>x.essenceGradeVersion===2&&
    x.essenceFamily===target.essenceFamily&&x.essenceStage===target.essenceStage-1)?.id;
  if(sourceId&&(materials[sourceId]??0)>=3)return {kind:'upgrade',sourceId,targetId,count:1};
  let left=3;
  const sources=[];
  for(const [id,have] of Object.entries(materials)){
    const m=data.essenceDefs.get(id);
    if(id===targetId||m?.essenceGradeVersion!==2||m.essenceStage!==target.essenceStage||have<=0)continue;
    const count=Math.min(have,left);sources.push({id,count});left-=count;
    if(!left)break;
  }
  return left?null:{kind:'exchange',targetId,sources};
}
const directSkills=s=>s.kind==='attack'&&!s.isFinal&&!s.effect.rules?.delay&&!s.effect.rules?.choose_mode;
const median=values=>{
  const a=values.filter(Number.isFinite).sort((x,y)=>x-y), i=(a.length-1)/2;
  return a.length?(a[Math.floor(i)]+a[Math.ceil(i)])/2:null;
};

function party(s){
  const g=structuredClone(s.game);
  if(Number.isFinite(s.goldSpendable))g.gold=s.goldSpendable;
  for(const a of g.party){a.persist=[];a.persistState={};a.hp=maxHp(data,a);a.mp=maxMp(data,a);}
  return g;
}
function doAction(g0,b0,actor,action,correct,stats=data){
  const g=structuredClone(g0), b=structuredClone(b0), init=b.enemies.map(e=>e.hp);
  const before=g.party[actor].mp, count=g.items[action.itemId]??0;
  b.turn={side:'ally',i:actor,bleedProcessed:true};
  let result;
  const h=collectBattleHits(b,()=>{setPending(b,action,{wordId:'step7-action-screen'});result=resolvePending(stats,g,b,correct)});
  if(result?.blocked)return null;
  const hits=h.filter(x=>x.target.side==='enemy'&&x.source?.side==='ally');
  const targets=hits.map(x=>x.target.i);
  return {
    mp:before-g.party[actor].mp,
    consumed:count-(g.items[action.itemId]??0),
    itemUsed: action.type==='item'?b.log.includes(g.party[actor].name+'は'+stats.items.get(action.itemId).name+'を使った'):false,
    dealt:hits.reduce((n,x)=>n+x.damage,0),
    actual:init.reduce((n,x,i)=>n+Math.max(0,x-b.enemies[i].hp),0),
    primary:hits.filter(x=>x.target.i===action.target).reduce((n,x)=>n+x.damage,0),
    casualties:b.enemies.filter(e=>e.hp<=0).length,
    targets:new Set(targets).size,
  };
}
function options(g,b,focus){
  return g.party.map((m,i)=>actionOptions(data,g,b,i).skills.flatMap(row=>{
    const s=row.skill;
    if(row.reason||row.targetReasons?.[focus]||!directSkills(s)||row.civicItems?.length||row.natureChoices?.length||row.itemChoices?.length)return [];
    const action={type:'skill',skillId:s.id,target:focus};
    if(row.elements?.length)action.element=row.elements.find(x=>elementMul(data,b.enemies[focus],x)>1)??row.elements[0];
    const scope=targetKind(data,action,m,b);
    return scope==='enemy'||scope==='enemies'?[{scope,action}]:[];
  }));
}

function benchmarks(g,b,target,seeds){
  const legal=options(g,b,target);
  return seeds.map(({rng,correct})=>{
    const state={...b,rng};
    const picked={attack:[],single:[],area:[]};
    for(let i=0;i<g.party.length;i++){
      const hit=doAction(g,state,i,{type:'attack',target},correct);
      if(hit)picked.attack.push(hit);
      for(const {scope,action} of legal[i]){
        const x=doAction(g,state,i,action,correct);
        if(x) picked[scope==='enemy'?'single':'area'].push({...x,skillId:action.skillId});
      }
    }
    return Object.fromEntries(Object.entries(picked).map(([k,values])=>[k,{
      typical:median(values.map(x=>x.actual)), strongest:values.length?Math.max(...values.map(x=>x.actual)):null,
      samples:values.length,costMpMedian:median(values.map(x=>x.mp)),
    }]));
  });
}

const catalog=[];
for(let star=1;star<=7;star++){
  if(!selectedStars.has(String(star)))continue;
  for(const node of data.worldRoutes.nodes.filter(n=>n.rank===star&&!n.pending)){
    const pools=formations(data,node,pack==='largest'?32:6,7);
    for(const [role,rows] of Object.entries(pools))for(const row of rows){
      catalog.push({star,node:node.id,role,...row});
    }
  }
}
const cases=[],coverage=[];
for(const item of items){
  const {star,key:el}=item.alchemyV2, recipe=recipesByItem.get(item.id);
  assert(recipe);
  const arms=multipliers.map(m=>{
    const power=m==='C'?exactPower(item):Math.round(item.value*m);
    return {...data,items:new Map(data.items).set(item.id,{...item,value:power})};
  });
  const available=catalog.filter(r=>r.star===star);
  const examples=[];
  for(const affinity of ['weak','neutral','resist','immune']){
    const byAffinity=x=>affinity==='weak'?x>1:affinity==='neutral'?x===1:affinity==='resist'?x>0&&x<1:x===0;
    for(const role of ['normal','boss']){
      const choices=available.filter(f=>f.role===role||(role==='boss'&&f.role==='midboss')).flatMap(f=>{
        const matched=f.foes.map((e,i)=>[elementMul(data,e,el),i]).filter(([n])=>byAffinity(n));
        return matched.length?[{...f,focus:matched[0][1]}]:[];
      });
      const chosen=choices.sort((a,b)=>a.role.localeCompare(b.role)|| (role==='normal'?(pack==='largest'?b.foes.length-a.foes.length:Math.abs(a.foes.length-4)-Math.abs(b.foes.length-4)):a.foes.length-b.foes.length))[0];
      if(chosen)examples.push({...chosen,affinity});
    }
  }
  for(const stage of stages){
    const states=historical.filter(s=>s.star===star&&s.stage===stage);
    const saved=states.map(s=>[s,sourcingPlan(s,recipe)]).filter(([,plan])=>plan)
      .sort(([a,pa],[b,pb])=>(['exchange','upgrade'].includes(pa.kind))-(['exchange','upgrade'].includes(pb.kind))||
        (a.profile!=='standard')-(b.profile!=='standard')||a.partySeed-b.partySeed);
    const sampled=saved.slice(0,Number(maxStates));
    coverage.push({id:item.id,star,stage,saved:states.length,affordable:saved.length,measured:sampled.length,
      exchangeOnly:saved.filter(([,p])=>p.kind==='exchange').length,upgradeOnly:saved.filter(([,p])=>p.kind==='upgrade').length,conditions:examples.map(f=>[f.role,f.affinity])});
    for(const [s,plan] of sampled){
      const g=party(s);
      if(plan.kind==='exchange')exchangeMixedEssences(data,g,plan);
      if(plan.kind==='upgrade')exchangeEssences(data,g,plan);
      if(plan.kind!=='owned'){assert(canBrew(data,g,recipe));brew(data,g,recipe);}
      assert(g.items[item.id]>0,'candidate item was not legally obtained');
      for(const f of examples){
        const seeds=Array.from({length:5},(_,i)=>({rng:seedFor('step7',star,s.partySeed,f.node,f.seed,i),correct:i!==4}));
        const b=createBattle(data,g,{enemies:structuredClone(f.foes),seed:seeds[0].rng,firstBattle:true});
        const refs=benchmarks(g,b,f.focus,seeds);
        for(const [j,seed] of seeds.entries()){
          const state={...b,rng:seed.rng};
          // Item power is actor-independent; actor 0 provides a consistent native action slot.
          const obs=arms.map((arm,i)=>{
            const hit=doAction(g,state,0,{type:'item',itemId:item.id,target:f.focus},seed.correct,arm);
            assert.equal(hit?.itemUsed,true,'item effect did not execute');
            return {multiplier:multipliers[i],power:arm.items.get(item.id).value,...hit};
          });
          cases.push({id:item.id,star,stage,partySeed:s.partySeed,profile:s.profile,source:s.source?.kind,sourcing:plan.kind,
            role:f.role,site:f.node,floor:f.floor,affinity:f.affinity,focus:f.focus,enemies:f.foes.map(e=>[e.monsterId,e.hp,elementMul(data,e,el)]),
            seed:seed.rng,correct:seed.correct,scope:item.target,refs:refs[j],arms:obs});
        }
      }
    }
  }
}
writeFileSync(out,JSON.stringify({multipliers,candidate,sourcing,pack,coverage,cases},null,0)+'\n');
console.log(JSON.stringify({attackItems:items.length,coverage:coverage.length,cases:cases.length,itemActions:cases.length*multipliers.length}));
