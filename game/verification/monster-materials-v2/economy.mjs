import { backpackUsed } from '../legacy-town/backpack-capacity.mjs';
import { writeFileSync } from 'node:fs';
import { buildGameData } from '../../js/gamedata.js';
import { canCraft,craft,craftAccess,craftNeeds } from '../legacy-adventure-v3/workshop.js?v=regional-craft-quality-1';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { equipFromStorage,gearDef,maxHp,maxMp } from '../../js/character.js?v=individual-weapon-rules-1';
import { makeEncounter,makeWorldBountyOffer,planWorldBounty } from '../../js/encounter.js?v=comprehensive-audit-1';
import { addToBackpack,rollBattleLoot,unloadBackpack } from '../../js/loot.js?v=individual-weapon-rules-1';
import { GameSession } from '../../js/save.js';
import { afterBattle,chooseWorldBounty,returnToTown,startNextBattle,startRun } from '../../js/dungeon.js?v=return-rank-1';
import { actionOptions,nextTurn,prepareQuizAction,resolvePending,setPending } from '../../js/battle.js?v=battle-commands-1';
import { stackSellPrice } from '../../js/shop-selling.js';
import { sellPrice } from '../../js/town.js?v=return-rank-1';
import { matchesNeed } from '../legacy-town/material-needs.js';
import { exchangeEssences,essenceExchangeLimit } from '../legacy-town/essence-exchange.js';
import { recordStudy,drawStudyReward } from '../../js/study-journal.js';
import { MemoryStorage,readJson,seededRng } from '../../tests/helpers.js';
import { chooseAction } from '../../../sim/balance.mjs';
import { loadRaw,measureSupply } from './supply.mjs';

const raw=loadRaw();
const data=buildGameData({...raw,materialCraftRecipes:readJson('material_craft_recipes_v2.json')});
const old=buildGameData({...raw,monsterMaterialDrops:null});
const fresh=rules=>createNewGame(rules,defaultPartySpecs(rules));
const supply=measureSupply(data);
const v2={monsterMaterialDropVersion:1};
const legacy={map1CraftingVersion:old.map1Crafting.version,
  regionalCraftingVersion:old.regionalCrafting.version,regionalEssenceVersion:old.regionalCrafting.essenceVersion};
const means=(rows,key)=>rows.reduce((n,r)=>n+r[key],0)/rows.length;
const median=rows=>rows.length ? [...rows].sort((a,b)=>a-b)[Math.floor(rows.length/2)] : null;
const n=Number(process.argv[2]??60);
const dir=new URL('./',import.meta.url);
const q=value=>value==null?null:Math.round(value*100)/100;
const study=readJson('study_rewards.json');
const nodeFor=id=>data.worldRoutes.nodes.find(node=>node.id===id);

function rewardsSite(game,node,season,rng,rules=data) {
  const pack={gear:[],materials:{}};
  const frames=rules.dungeonFloors.filter(row=>row.dungeonId===node.id);
  const schedule=planWorldBounty(rules,game,node,rng);
  let battles=0, kills=0, gold=0, overflow=0;
  for(const row of frames) {
    const battle=makeEncounter(rules,node.id,row.floor,rng,{season,boss:Boolean(row.worldFixedEncounter),elites:false,rowOverride:row});
    const batches=schedule?.floor===row.floor ? [makeWorldBountyOffer(rules,node.id,row,schedule,season,rng).enemies,battle] : [battle];
    for (const foes of batches) {
      battles++; kills+=foes.length;
      const result=rollBattleLoot(rules,game,node.id,row.floor,foes,rng,{ruleSnapshot:rules===data?v2:legacy,route:frames});
      gold+=result.gold;
      overflow+=addToBackpack(rules,game,pack,result.materials.map(row=>({...row,type:'material'}))).length;
    }
  }
  return {pack,battles,kills,gold,overflow,slots:backpackUsed(pack)};
}

function matches(row,need) {
  const only=(dict)=>Object.entries(dict).reduce((sum,[id,n])=>sum+(matchesNeed(data,id,need)?n:0),0);
  return only(row.supply)+only(row.bountySupply);
}
const summary=[];
for(const [id] of data.materialCraftRecipes) {
  const def=data.equipment.get(id),recipe=craftAccess(data,def).recipe;
  const needs=craftNeeds(data,def,recipe);
  const pool=supply.map(row=>({id:row.id,season:row.season,battles:row.battles+row.bountyChance,
    rates:needs.map(need=>matches(row,need))}));
  // Separate optimal source for each ingredient: best possible lower bound, not a promise of completion.
  const locations=needs.map((need,i)=>[...pool].sort((a,b)=>b.rates[i]-a.rates[i])[0]);
  const zones=locations.map((row,i)=>row.rates[i]>0 ? needs[i].count/row.rates[i] : Infinity);
  const cost=recipe.gold;
  summary.push({id,star:def.star,slot:def.slot,class:recipe.materialClass,cost,sites:q(Math.max(...zones)),
    battles:q(Math.max(...zones.map((z,i)=>z*locations[i].battles))),target:locations[zones.indexOf(Math.max(...zones))]?.id,
    noDirect:zones.some(x=>!Number.isFinite(x)),threeGold:cost*3,fiveGold:cost*5});
}
const heading=Object.keys(summary[0]).join(',');
writeFileSync(new URL('recipe-effort.csv',dir),heading+'\n'+summary.map(row=>Object.values(row).join(',')).join('\n')+'\n');

function shopPlan(game,star) {
  const targets=[];
  for(const [i,member] of game.party.entries())for(const slot of ['weapon','body']) {
    const base=gearDef(data,member.equip[slot]);
    const candidates=[...data.equipment.values()].filter(d=>d.slot===slot && d.star===star && (slot==='weapon'?d.kind===base.kind:d.armorWeight===base.armorWeight));
    const def=candidates.find(d=>data.materialCraftRecipes.get(d.id)?.materialClass==='plain')
      ?? candidates.find(d=>data.materialCraftRecipes.get(d.id)?.materialClass==='featured');
    if(def)targets.push({i,slot,def});
  }
  return targets;
}
const party=[];
for(const [star,site] of [[1,'map1_grassland'],[2,'map1_cave'],[3,'map2_trail'],[4,'map3_city'],[5,'map4_ridge']]) {
  const selected = nodeFor(site) && supply.some(row=>row.id===site && Object.keys(row.supply).some(id=>data.materials.get(id).monsterMaterialV2&&data.materials.get(id).rank===star))
    ? site : supply.reduce((best,row)=>{
      const score=Object.entries(row.supply).reduce((n,[id,v])=>n+(data.materials.get(id).kind==='common' &&data.materials.get(id).rank===star?v:0),0);
      return score>best.score?{id:row.id,score}:best;
    },{score:-1}).id;
  const node=nodeFor(selected);
  // Odd-star plain recipes can share one route. At featured-only tiers, plan the next site from
  // current shortages (average across four seasons, no foresight into RNG).
  const accessible = data.worldRoutes.nodes.filter(zone=>zone.rank<=star);
  const siteRates = new Map(accessible.map(zone=>[zone.id,supply.filter(row=>row.id===zone.id)]));
  const candidateSite = (game,task) => {
    const needs=craftNeeds(data,task.def,craftAccess(data,task.def).recipe);
    const missing=needs.filter(need=>Object.entries(game.storage.materials).reduce((n,[id,c])=>n+(matchesNeed(data,id,need)?c:0),0)<need.count);
    const pool=missing.some(n=>n.id) ? missing.filter(n=>n.id) : missing;
    if(!pool.length)return node;
    const score=z=>siteRates.get(z.id).reduce((n,row)=>n+pool.reduce((h,need)=>h+matches(row,need),0)/row.battles,0);
    const rated=accessible.map(z=>[z,score(z)]).sort((a,b)=>b[1]-a[1]);
    return rated[0]?.[1]>0 ? rated[0][0] : node;
  };
  for(const [studyMinutes,exchange] of [[0,false],[60,false],[0,true]]) {
    const result=[];
    for(let sample=1;sample<=n;sample++) {
      const game=fresh(data), rng=seededRng(Math.imul(sample,2654435761));
      game.gold=star===1?10000:0;
      const tasks=shopPlan(game,star);
      let sites=0,battles=0, kills=0,totalGold=0,spent=0, first=null, upgrade=null, overflow=0;
      const targets=tasks.length, nWeapons=tasks.filter(x=>x.slot==='weapon').length;
      if(studyMinutes) {
        recordStudy(game,study,{date:'2026-12-08',category:'単語',minutes:studyMinutes},'2026-12-08');
        drawStudyReward(game,data,study,'essence',rng);
      }
      while(tasks.length&&sites<80) {
        const next=tasks.find(t=>t.slot==='weapon')??tasks[0];
        const destination=star%2 ? node : candidateSite(game,next);
        const s=rewardsSite(game,destination,data.seasons[(sites+sample)%data.seasons.length].id,rng);
        sites++; battles+=s.battles; kills+=s.kills; totalGold+=s.gold; overflow+=s.overflow; game.gold+=s.gold;
        unloadBackpack(game,s.pack);
        for(const task of [...tasks].sort((a,b)=>Number(b.slot==='weapon')-Number(a.slot==='weapon'))) {
          if(exchange && !canCraft(data,game,task.def)) {
            const recipe=craftAccess(data,task.def).recipe,needs=craftNeeds(data,task.def,recipe);
            const owned=need=>Object.entries(game.storage.materials).reduce((n,[id,c])=>n+(matchesNeed(data,id,need)?c:0),0);
            if(game.gold>=recipe.gold && needs.every(need=>data.essenceDefs.has(need.id)||owned(need)>=need.count))
              for(const need of needs.filter(n=>data.essenceDefs.has(n.id)&&owned(n)<n.count)) {
                const target=data.essenceDefs.get(need.id);
                const candidate=Object.keys(game.storage.materials).filter(id=>id!==target.id&&data.essenceDefs.get(id)?.essenceStage===target.essenceStage)
                  .sort((a,b)=>game.storage.materials[b]-game.storage.materials[a])[0];
                if(candidate&&essenceExchangeLimit(data,game,candidate)>=1)
                  exchangeEssences(data,game,{sourceId:candidate,targetId:target.id,count:1});
              }
          }
          if(!canCraft(data,game,task.def))continue;
          spent+=craftAccess(data,task.def).recipe.gold;
          craft(data,game,task.def,rng);
          tasks.splice(tasks.indexOf(task),1);
        }
        if(!tasks.some(x=>x.slot==='weapon')&&!first)first={sites,battles,kills};
        if(!tasks.length)upgrade={sites,battles,kills};
      }
      result.push({first,upgrade,totalGold,spent,overflow,targets,nWeapons});
    }
    party.push({star,site:star%2 ? selected : "不足素材の供給を優先（地点★≤装備★）",studyMinutes,exchange,weapons:result[0].nWeapons,targets:result[0].targets,samples:n,
      weaponSites:median(result.flatMap(x=>x.first?[x.first.sites]:[])),weaponBattles:median(result.flatMap(x=>x.first?[x.first.battles]:[])),
      weaponKills:median(result.flatMap(x=>x.first?[x.first.kills]:[])),kitSites:median(result.flatMap(x=>x.upgrade?[x.upgrade.sites]:[])),
      kitBattles:median(result.flatMap(x=>x.upgrade?[x.upgrade.battles]:[])),completed:result.filter(x=>x.upgrade).length,
      meanGold:q(means(result,'totalGold')),meanSpent:q(means(result,'spent'))});
  }
}

const pack=[];
for (const node of data.worldRoutes.nodes) {
  const rows=[];
  for (let i=1;i<=n;i++) {
    for (const rules of [old,data]) {
      const result=rewardsSite(fresh(rules),node,data.seasons[(i-1)%4].id,seededRng(Math.imul(i,2654435761)),rules);
      const sale=Object.entries(result.pack.materials).reduce((n,[id,count])=>n+count*stackSellPrice(rules,'material',id),0);
      rows.push({...result,sale,v2:rules===data});
    }
  }
  for(const modern of [false,true]){
    const subset=rows.filter(row=>row.v2===modern);
    pack.push({site:node.id,modern,meanSlots:q(means(subset,'slots')),overflow:subset.filter(x=>x.overflow).length,samples:subset.length,
      meanSale:q(means(subset,'sale')),meanGold:q(means(subset,'gold')),meanPowder:q(subset.reduce((s,r)=>s+(r.pack.materials.enchant_powder??0),0)/subset.length),
      meanStones:q(subset.reduce((s,r)=>s+Object.entries(r.pack.materials).filter(([id])=>/^enhancement_stone_\d$/.test(id)).reduce((s,[,n])=>s+n,0),0)/subset.length)});
  }
}

function playBattle(rules,session,accuracy,seed) {
  const r=seededRng(seed),game=session.game,b=session.run.battle;
  let questions=0;
  while(nextTurn(rules,game,b)&&questions<450){
    const options=actionOptions(rules,game,b,b.turn.i),action=chooseAction(rules,game,b,options);
    if(!prepareQuizAction(rules,game,b))continue;
    setPending(b,action,{wordId:'sim'});
    resolvePending(rules,game,b,r()<accuracy); questions++;
  }
  return questions;
}
function firstLocation(rules,seed,accuracy,build) {
  const storage=new MemoryStorage(),s=new GameSession({storage});
  s.startNew(fresh(rules));
  const game=s.game;
  game.day=0;
  if(build) for(const m of game.party){
    const starter=gearDef(rules,m.equip.weapon);
    const target=[...rules.equipment.values()].find(def=>def.star===1&&def.slot==='weapon'&&def.kind===starter.kind&&craftAccess(rules,def));
    if(target&&canCraft(rules,game,target)){craft(rules,game,target,seededRng(seed));equipFromStorage(rules,game,m,'weapon',game.storage.gear.at(-1).uid);}
  }
  startRun(rules,s,{dungeonId:'map1_grassland',seed});
  let questions=0, battle=0;
  for(;s.run&&!s.run.cleared&&battle<=10;){
    if(s.run.state==='loot')throw Error('Unexpected first location overflow');
    startNextBattle(rules,s);
    if(s.run.state==='bounty_choice'){
      chooseWorldBounty(rules,s,'skip',s.run.bountyEncounter.instanceId);
    }
    questions+=playBattle(rules,s,.8,seed+ ++battle);
    if(!s.run.battle.result) return {win:false,questions,battle};
    const result=afterBattle(rules,s);
    if(result.result!=='win')return {win:false,questions,battle};
  }
  if(!s.run?.cleared)return {win:false,questions,battle};
  returnToTown(rules,s);
  const restored=new GameSession({storage});
  return {win:true,questions,battle,gold:restored.game.gold,materials:restored.game.storage.materials,
    craftSilver:canCraft(rules,restored.game,rules.equipment.get('sword_t6')),
    kitPossible:restored.game.party.filter(m=>{const w=gearDef(rules,m.equip.weapon);
      const def=[...rules.equipment.values()].find(d=>d.slot==='weapon'&&d.star===1&&d.kind===w.kind&&craftAccess(rules,d));
      return def&&canCraft(rules,restored.game,def);}).length};
}

const opening=[];
for(const rules of [old,data]){
  const rows=Array.from({length:Math.min(n,24)},(_,i)=>firstLocation(rules,i+1,.8,false));
  opening.push({modern:rules===data,samples:rows.length,wins:rows.filter(x=>x.win).length,questionsMedian:median(rows.map(x=>x.questions)),
    silverAvailable:rows.filter(x=>x.craftSilver).length,meanReturnedGold:q(means(rows.filter(x=>x.win),'gold'))});
}

const groups={};
for(const star of [1,2,3,4,5])for(const type of ['plain','featured','specialist','premium','boss','counter']){
  const group=summary.filter(r=>r.star===star&&r.class===type);
  if(group.length)groups[star+'_'+type]={count:group.length,medianMinSites:median(group.map(r=>r.sites??Infinity)),
    medianMinBattles:median(group.map(r=>r.battles??Infinity)),noDirect:group.filter(x=>x.noDirect).length};
}
const upgradeVsReroll=[];
for (const [star,id] of [[1,'sword_t2'],[2,'sword_t4'],[3,'sword_t6'],[4,'sword_t8'],[5,'sword_t10']]) {
  const def=data.equipment.get(id), recipe=craftAccess(data,def).recipe;
  const game=fresh(data);
  for(const need of craftNeeds(data,def,recipe)) {
    const material=need.id ?? [...data.materials.keys()].find(id=>matchesNeed(data,id,need));
    game.storage.materials[material]=need.count;
  }
  game.gold=recipe.gold;
  craft(data,game,def,seededRng(123));
  const gear=game.storage.gear.at(-1);
  upgradeVsReroll.push({star,id,price:recipe.gold,three:recipe.gold*3,five:recipe.gold*5,resale:sellPrice(data,gear)});
}
const result={conditions:{samples:n,winOnlyEconomy:true,partyFarmsRepresentativeSources:true,normalInitialBountyChance:data.worldRoutes.bountyChance,
  opening:'Actual first-location battles, default six jobs, 80% correct, skip bounty'},
  party,pack,opening,groups,upgradeVsReroll,slow:summary.filter(x=>x.class!=='boss'&&x.class!=='compatibility'&&(x.sites===null||x.sites>4)).sort((a,b)=>(b.sites??Infinity)-(a.sites??Infinity)).slice(0,30),
  studyRankE:[q(study.tiers.reduce((n,t)=>n+t.weight*t.multiplier,0)/100),q(study.tiers.reduce((n,t)=>n+t.weight*t.multiplier,0)/100*5)]};
writeFileSync(new URL('economy-results.json',dir),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({opening,party,groups,slow:result.slow.slice(0,5)},null,2));
