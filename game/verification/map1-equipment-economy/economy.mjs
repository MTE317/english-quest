/** Design-only paired settlement/inventory simulation; no changes to runtime. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { buildGameData } from '../../js/gamedata.js';
import { parseCsv } from '../../js/csv.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { makeEncounter } from '../../js/encounter.js';
import { goldForEnemy } from '../../js/loot.js';
import { rollMonsterMaterials } from '../../js/monster-material-drops.js';
import { currentSeasonId, worldEntries } from '../../js/world-journey.js';
import { awardBattleGuildPoints, awardFirstClear, ensureGuildRecords } from '../../js/guild-points.js';
import { recordRecipeArrival, recordRecipeVictory, isRecipeUnlocked } from '../../js/recipe-unlocks.js';
import { checkRankUp, matchesNeed, parseMaterialNeed } from '../../js/town.js';
import { recordMonsterDefeats } from '../../js/monster-knowledge.js';
import { catalogMonsters, monsterUnlocks } from '../../js/monster-catalog.js';
import { craftAccess, craftNeeds, enhanceQuote } from '../../js/workshop.js';
import { effectiveAlchemyRecipe } from '../../js/individual-equipment.js';
import { rankJobOfferingQuote } from '../../js/temple.js';
import { jobChangeFee } from '../../js/growth.js';
import { recordStudy, drawStudyReward } from '../../js/study-journal.js';
import { STONE_STAGES } from '../../js/workshop-materials.js';
import { readJson, seededRng } from '../../tests/helpers.js';
import { loadRaw } from '../monster-materials-v2/supply.mjs';

const raw = loadRaw();
const data = buildGameData({...raw, materialCraftRecipes:readJson('material_craft_recipes_v2.json'), recipeUnlocks:readJson('recipe_unlocks.json')});
const initial = createNewGame(data, defaultPartySpecs(data));
const fresh = () => structuredClone(initial);
const journal = readJson('study_rewards.json');
const samples = Number(process.argv.find((x,i)=>i>1 && /^\d+$/.test(x)) ?? 750);
assert.ok(Number.isSafeInteger(samples) && samples>0);
const dir = new URL('./', import.meta.url);
const proposal = parseCsv(readFileSync(new URL('recipes.csv',dir),'utf8')).rows;
const grass = 'map1_grassland', well = 'map1_well';
const sites = [grass,well,'map1_woods','map1_old_road','map1_hill','map1_highway','map1_field'];
const nodeBy = new Map(data.worldRoutes.nodes.map(n=>[n.id,n]));
const routes = new Map(sites.map(id=>[id,data.dungeonFloors.filter(r=>r.dungeonId===id)]));
const gathering = Object.fromEntries(sites.map((id,i)=>[id,
  [[.60,.60,.40,.40],[.80,.50,.30,.40],[.50,.80,.30,.40],[.80,.60,.40,.40],[.40,.40,.80,.40],[.90,.50,.40,.40],[.50,.60,.70,.40]][i]]));
const kinds = ['weapon','armor','accessory'];
const gatherId = kind => 'gather:'+kind;
const targetWins = [10,30,50,100];
const caseLabels = ['normal','feather','wipe'];
const oddsByRole = {normal:[.8,.15,0],strong:[.9,.25,0],seasonal:[.9,.30,0],
  midboss:[.9,.4,.1],regionalBoss:[.9,.4,.1],optionalBoss:[.9,.4,.1],bounty:[.9,.5,.15]};
const commonBy = Object.fromEntries([...data.materials].map(([id,m])=>[id,m.rank===1 && m.kind==='common' && m.monsterMaterialV2]));
const firstEssence = Object.fromEntries([...data.essenceDefs].map(([id,m])=>[id,m.essenceStage===1]));
const targetWeaponIds = initial.party.map(m=> m.equip.weapon.id.replace(/_t1$/,'_t2'));
const targetWeapons = new Set(targetWeaponIds);
const stockOf = game => game.storage.materials;
const add = (o,k,n=1) => {if (n) o[k]=(o[k]??0)+n;};
const take = (o,k,n) => {if((o[k]??0)<n) return false; o[k]-=n; if (!o[k]) delete o[k]; return true;};
const sum = (o,pred) => Object.entries(o).reduce((s,[k,n])=>s+(pred(k)?n:0),0);
const round = n => Math.round(n*10000)/10000;
const RNG = (seed, tag) => seededRng((seed ^ Math.imul(tag,0x9e3779b9))>>>0);
const bookIds = new Set(catalogMonsters(data).map(m=>m.id));
const seedOf = i => Math.imul(i+1,0x45d9f3b)>>>0;
const amount = (rng,min,max) => min+Math.floor(rng()*(max-min+1));
const first = {grassBattle:.96,wellBattle:.9,gram:.55,other:.91,featherOffer:.20};
const steady = {...first};
const countGold = (data, id, row, route, enemies, rng) =>
  enemies.reduce((total,e)=>total+goldForEnemy(data,id,e,rng,route),0);

// Cache only the sampled enemy compositions for runtime speed. Each pool has 512 independent
// evaluations of the production sampler, with the actual formation and seasonal weights.
const encounterSamples = 512;
const encounters = new Map();
function sampleEnemies(id, row, season, rng) {
  const key = [id,row.floor,season].join('/');
  if (!encounters.has(key)) {
    let s = 0;
    for (const ch of key) s=(Math.imul(s,31)+ch.charCodeAt(0))>>>0;
    const rng0=seededRng(s);
    encounters.set(key, Array.from({length:encounterSamples},() =>
      makeEncounter(data,id,row.floor,rng0,{season,boss:Boolean(row.worldFixedEncounter),elites:false,rowOverride:row})
        .map(e=>({monsterId:e.monsterId,boss:e.boss,bounty:e.bounty,eliteId:e.eliteId,hp:0,...(e.rewardProfile?{rewardProfile:e.rewardProfile}:{})}))));
  }
  return encounters.get(key)[Math.floor(rng()*encounterSamples)];
}
function stoneId(weights,roll) {
  const i = weights.findIndex(w=>(roll-=w)<0);
  return STONE_STAGES[i].id;
}
// Four separate checks for draft and current: the topology is paired even though the choice of
// material (and the number of random draws to compute it) differs.
function drop(draft,id,enemies,rng,{armorRate,grassWeaponRate}={}) {
  const out={};
  for(const e of enemies) {
    if(!draft){
      for(const {id:key,count} of rollMonsterMaterials(data,e,rng)) add(out,key,count);
      continue;
    }
    const d=data.monsterMaterialDrops.drops.get(e.monsterId);
    assert.ok(d,e.monsterId);
    const [common,rare,sr]=oddsByRole[d.role];
    for(const [key,p] of [[d.common,common],[d.rare,rare],['sr:'+e.monsterId,sr]]) if(rng()<p)add(out,key);
    const boss=['midboss','regionalBoss','optionalBoss'].includes(d.role);
    const bounty=d.role==='bounty', seasonal=d.role==='seasonal', strong=d.role==='strong';
    const stone=strong?null:bounty?[.9,2,4]:boss?[.8,2,3]:seasonal?[.5,1,2]:[.3,1,1];
    const essence=strong?null:boss||bounty||seasonal?[.9,1,3]:[.7,1,1];
    for(const [key,range] of [['stone',stone],['enchant_powder',stone],[d.essence,essence]]) {
      const [p,min,max]=range??data.monsterMaterialDrops.grades.strong[key==='enchant_powder'?'powder':key==='stone'?'stone':'essence'];
      if(rng()<p) add(out,key==='stone'?stoneId(data.monsterMaterialDrops.stoneWeights[Math.min(4,Math.floor((d.star-1)/2))],rng()*100):key,amount(rng,min,max));
    }
    const other = bounty?[.10,.15,.05,.15,.08,.05,.02,.01,.005]
      :boss?[.10,.10,.03,.10,.05,.03,.01,.005,.002]
      :seasonal?[.20,.20,.05,.15,.10,.05,.03,.02,.01]
      :[.05,.05,.005,.02,.01,.005,.002,.001,.0005];
    for(const [i,key] of ['draft:healing','draft:attack','return_feather','draft:EC1','draft:EC2','draft:EC3','draft:EC4','draft:EC5','draft:rarity'].entries())
      if(rng()<other[i]) add(out,key);
  }
  if(draft)for(const [i,key] of [...kinds.map(gatherId),'local:'+id].entries()){
    const rate=i===1 && armorRate!=null ? Math.max(armorRate,gathering[id][i])
      : i===0 && id===grass && grassWeaponRate!=null ? grassWeaponRate : gathering[id][i];
    if(rng()<rate)add(out,key);
  }
  return out;
}
const retain = (pack,ratio,rng) => {
  const kept={};
  for(const [id,n] of Object.entries(pack)) {
    if (id==='return_feather') add(kept,id,n);
    else if(ratio===1) add(kept,id,n);
    else if(ratio>0) for(let i=0;i<n;i++) if(rng()<ratio) add(kept,id);
  }
  return kept;
};
for (const p of [0,.3,.7,1]) {
  assert.deepEqual(retain({a:1,b:2,return_feather:1},p,()=>.999),p===1?{a:1,b:2,return_feather:1}:{return_feather:1});
  if(p>0)assert.deepEqual(retain({a:1,return_feather:1},p,()=>0),{a:1,return_feather:1});
}

const privateVisits = new WeakMap();
function markVisit(game,id) {
  privateVisits.get(game).add(id);
  recordRecipeArrival(data,game,id);
}
const gate = (game,value) => {
  if(!value || value==='start')return true;
  if(value==='rank_e_plus')return game.rank!=='E';
  if(value.startsWith('visit:'))return privateVisits.get(game).has(value.slice(6));
  if(value.startsWith('kill:'))return (game.catalog?.defeats?.[value.slice(5)]??0)>0;
  throw Error('Unknown proposal gate: '+value);
};
const req = (pred,n,label,ids) => ({pred,n:Number(n),label,ids});
const specific = (id,n) => req(key=>key===id,n,id,[id]);
const generalCommon = n => req(id=>commonBy[id],n,'common');
const generalEssence = n => req(id=>firstEssence[id],n,'essence');
function extras(id,n) {
  if(!id) return [];
  if (id.includes('|') || id.includes(';')) return id.split(/[|;]/).flatMap(part=>{
    const m=/^(.*):(\d+)$/.exec(part);
    return extras(m?.[1]??part,m?.[2]??n);
  });
  return [id==='essence:any'?generalEssence(n):specific(id.startsWith('essence:')?'essence_'+id.slice(8)+'_1':id,n)];
}
const draftRecipes = new Map(proposal.map(row=>[row.id,{
  id:row.id,slot:row.slot,gold:Number(row.gold),gate:game=>gate(game,row.gate),
  needs:[...extras(row.extra_id,row.extra_qty),specific(gatherId(row.gather),row.gather_qty),generalCommon(row.common)],
}]));
const currentRecipes = new Map([...data.equipment.values()].filter(def=>def.star===1&&craftAccess(data,def)).map(def=>{
  const {recipe}=craftAccess(data,def);
  return [def.id,{id:def.id,slot:def.slot,gold:Number(recipe.gold),
    gate:game=>isRecipeUnlocked(data,game,def.id),
    needs:craftNeeds(data,def,recipe).sort((a,b)=>Number(!a.id)-Number(!b.id)).map(need=>
      req(id=>matchesNeed(data,id,need),need.count,need.id??(need.exactStage?'essence':'common'),need.id?[need.id]:null))}];
}));
function payMaterials(stock, needs) {
  const next={...stock};
  for(const need of needs) {
    let n=need.n;
    if(n<=0)continue;
    const ids=need.ids??Object.keys(next).filter(need.pred).sort((a,b)=>next[b]-next[a]||a.localeCompare(b,'en'));
    for(const id of ids) {
      const use=Math.min(n,next[id]??0);
      if(use) take(next,id,use);
      n-=use;
      if(!n)break;
    }
    if(n)return null;
  }
  return next;
}
function feasible(game,recipe,wallet=game) {
  if (recipe && wallet.gold>=recipe.gold && recipe.gate(game)) return payMaterials(stockOf(wallet),recipe.needs);
  return null;
}
function spend(game,recipe,wallet) {
  const stock = feasible(game,recipe,wallet);
  if(!stock)return false;
  wallet.storage.materials=stock;
  wallet.gold-=recipe.gold;
  return true;
}
const weapon = game=>game.party[0].equip.weapon.id.replace(/_t1$/,'_t2');
assert.equal(weapon(initial),'sword_t2');
for (const id of targetWeapons) assert.ok(draftRecipes.has(id),'Missing default-party weapon '+id);
const possibleLists = new Map([false,true].map(draft=>{
  const all=[...(draft?draftRecipes:currentRecipes).values()].sort((a,b)=>a.gold-b.gold);
  return [draft,[all,all.filter(r=>targetWeapons.has(r.id)),
    all.filter(r=>r.slot!=='weapon'),all.filter(r=>r.id==='sword_t2')]];
}));
function craftFlags(game,draft) {
  const flags=possibleLists.get(draft).map(list=>list.some(r=>Boolean(feasible(game,r))));
  return [...flags,flags[1]&&flags[2]];
}
const normalLoadout = (draft,defenseFirst) => {
  const recipes = draft?draftRecipes:currentRecipes;
  const shield = recipes.get('shield_t1');
  const armorId = (m,slot) => m.equip[slot].id.replace(/_t1$/,'_t2');
  const body=initial.party.map(m=>armorId(m,'body'));
  const edge= ['head','arm'].flatMap(slot=>initial.party.map(m=>armorId(m,slot)));
  const deco=['cloak_t2','ring_t2','necklace_t2'].flatMap(id=>Array(6).fill(id));
  const armor=[...body,...(shield?.gate(initial)?[shield.id]:[]),...edge];
  const ids=defenseFirst?[...armor,...targetWeaponIds,...deco]:[...targetWeaponIds,...armor,...deco];
  return ids.map(id=>recipes.get(id)).filter(Boolean);
};
const benchmarks = new Map([false,true].map(draft=>[draft,[normalLoadout(draft,false),normalLoadout(draft,true)]]));
function newWallet(game) {return {gold:game.gold,storage:{materials:{...stockOf(game)}}};}
function balances(stock) {
  return [sum(stock,id=>commonBy[id]),stock[gatherId('weapon')]??0,stock[gatherId('armor')]??0,stock[gatherId('accessory')]??0,
    sum(stock,id=>firstEssence[id]),stock.enhancement_stone_1??0,stock.enchant_powder??0,
    sum(stock,id=>data.materials.has(id)&&data.materials.get(id).kind!=='common'&&!firstEssence[id]&&!id.startsWith('enhancement_stone')&&id!=='enchant_powder')+
    sum(stock,id=>id.startsWith('sr:')),sum(stock,id=>id.startsWith('local:'))];
}
function allocate(game,tasks) {
  const wallet = newWallet(game), counts={weapon:0,armor:0,accessory:0};
  for(const recipe of tasks) if(spend(game,recipe,wallet)) counts[recipe.slot==='weapon'?'weapon':
    recipe.slot==='cloak'||recipe.slot==='accessory'?'accessory':'armor']++;
  return {counts,surplus:[wallet.gold,...balances(stockOf(wallet))]};
}
const job = rankJobOfferingQuote(data,{...initial,rank:'E+'},'samurai');
const jobFee = jobChangeFee(data,initial.party[0],'samurai');
const enhancement = [0,1,2].map(enh=>enhanceQuote(data,initial,{id:'sword_t2',enh}));
assert.ok(enhancement.every(q=>q.unlocked&&q.odds===1&&!q.basicMaterials&&q.stone.id==='enhancement_stone_1'));
const brewRecipes = Object.fromEntries(data.alchemyRecipes.filter(r=>['rc_return_feather','rc_buff_str_1'].includes(r.id)).map(r=>{
  const recipe = effectiveAlchemyRecipe(data,r);
  return [r.id,{id:r.id,item:recipe.result,itemQty:Number(recipe.qty),gold:Number(recipe.gold),
    gate:game=>(game.items[recipe.result]??0)+Number(recipe.qty)<=10,
    needs:parseMaterialNeed(data,recipe.materials).map(n=>req(id=>matchesNeed(data,id,n),n.count,n.id??'common',n.id?[n.id]:null))}];
}));
const cost = {
  enhance:enhancement.map(q=>({gold:q.price,stone:q.stone.count})),
  samurai:{gold:jobFee,common:job.count,star:job.star,rank:'E+'},
  brew:Object.fromEntries(Object.entries(brewRecipes).map(([k,r])=>[k,{gold:r.gold,itemQty:r.itemQty,needs:r.needs.map(({label,n})=>[label,n])}]))
};
function competing(game,draft,priority) {
  const recipes=draft?draftRecipes:currentRecipes;
  const w=newWallet(game), result={madeSword:0,enh:0,job:0,katana:0,brew:0,blocked:{}};
  const tryTask=(id,r)=>{const ok=spend(game,r,w);if(!ok) result.blocked[id]=!r||!r.gate(game)?'gate':w.gold<r.gold?'gold':
    r.needs.find(need=>!payMaterials(stockOf(w),[need]))?.label??'shared common';
    return ok;};
  const doEnh=()=>{if(!result.madeSword)return;for(const [i,x] of cost.enhance.entries()){
    if(!tryTask('enh'+(i+1),{gold:x.gold,gate:()=>true,needs:[specific('enhancement_stone_1',x.stone)]}))break;
    result.enh++;}};
  const doWeapon=()=>{result.madeSword=Number(tryTask('weapon',recipes.get('sword_t2')));doEnh();};
  const doJob=()=>{result.job=Number(tryTask('job',{gold:cost.samurai.gold,gate:g=>g.rank!=='E',needs:[generalCommon(cost.samurai.common)]}));
    if(result.job)result.katana=Number(tryTask('katana',recipes.get('katana_t2')));};
  const doBrew=()=>{result.brew=Number(tryTask('brew',brewRecipes[priority.includes('Feather')?'rc_return_feather':'rc_buff_str_1']));};
  for (const task of priority.split('-')) {
    if(task==='weapon')doWeapon();
    else if(task==='job')doJob();
    else doBrew();
  }
  return {...result,surplus:[w.gold,...balances(stockOf(w))]};
}
const priorities=['weapon-job-brewSTR','job-weapon-brewSTR','brewSTR-weapon-job','brewFeather-weapon-job','weapon-job-brewFeather'];

function earned(game, id, enemies){
  recordMonsterDefeats(game,enemies);
  recordRecipeVictory(data,game,enemies);
  if(enemies.some(e=>e.boss||e.bounty||(bookIds.has(e.monsterId)
      && !game.guildRecords.bestiary.includes(e.monsterId)
      && monsterUnlocks(data.monsters.get(e.monsterId),game.catalog.defeats[e.monsterId]).drops))){
    awardBattleGuildPoints(data,game,{dungeonId:id},enemies);
    checkRankUp(data,game);
  }
}
function reached(game,id) {
  game.cleared??={}; add(game.cleared,id);
  awardFirstClear(data,game,null,nodeBy.get(id));
  checkRankUp(data,game);
}
// Start in grass until first complete return. Unlock adjacent nodes by traversing visited ones.
// Optional fights (bounties) are skipped. Once unlocked, rotate 7 available ★1 sites.
const stages = [[grass],[grass,well],[well,'map1_woods'],['map1_woods','map1_old_road'],['map1_woods','map1_hill'],
  [grass,'map1_highway'],[grass,'map1_field']];
for(const route of stages)for(let i=1;i<route.length;i++)
  assert.ok(nodeBy.get(route[i-1]).exits.some(e=>e.to===nodeBy.get(route[i]).key),route.join('>'));
function routeFor(game,visited,round) {
  const destinations=worldEntries(data,game).map(x=>x.id);
  const planned = stages.find(route=>!game.cleared?.[route.at(-1)] && route.some(id=>destinations.includes(id)));
  if (planned) return planned.slice(planned.findLastIndex(id=>destinations.includes(id)));
  const active=sites.filter(id=>visited.has(id)&&destinations.includes(id));
  return [active[round%active.length]??grass];
}
const ggr = (g,kind,rng) => {
  if(kind==='none') return;
  recordStudy(g,journal,{date:'2026-12-10',category:'単語',minutes:60},'2026-12-10');
  drawStudyReward(g,data,journal,kind,rng);
};
function play(config,index,deep) {
  const {draft,ratio,study,policy=first}=config;
  const seed=seedOf(index), rngW=RNG(seed,1), rngFormation=RNG(seed,2), rngGold=RNG(seed,3),
    rngLoot=RNG(seed,4), rngRetain=RNG(seed,5), rngFeather=RNG(seed,6);
  const game=fresh(), visits=new Set([grass]);
  privateVisits.set(game,visits);
  ggr(game,study,RNG(seed,7));
  ensureGuildRecords(data,game);
  const attemptFeather=rngFeather()<policy.featherOffer;
  let atWell=null,atGram=null;
  let wins=0,round=0,totalSettledGold=0,settledWins=0,firstEPlus=null,atRoundOne=null,wellReady=null;
  const milestone=[], achieved=[null,null,null,null,null];
  const gross={gold:0,materials:{}};
  while(round<(deep?160:30) && (deep?settledWins<(deep===true?100:deep):round<=1||!wellReady||!atGram||achieved.some(x=>x==null))) {
    // For the first expedition/first grass success figures, retry the grass if needed.
    // Advance to Well and the other ★1 sites only after that normal return.
    const route=round===0 && (config.chain || config.featherFromWell) ? [grass,well]
      : !wellReady ? [grass] : routeFor(game,visits,round);
    const atDeparture=!atWell || !atGram ? craftFlags(game,draft) : null;
    const before=deep&&targetWins.some(k=>wins<k&&wins+route.reduce((n,id)=>n+routes.get(id).length,0)>=k)
      ? {actualWins:wins,supply:[game.gold,...balances(stockOf(game))],states:benchmarks.get(draft).map(list=>allocate(game,list))} : null;
    game.day+=data.worldRoutes.expeditionDays;
    const season=currentSeasonId(data,game);
    round++;
    const pack={}; let packGold=0, end='normal', wonThis=0;
    const tripVisits=[];
    site: for(const id of route) {
      markVisit(game,id);
      tripVisits.push(id);
      if(id===well){
        atWell??={wins,round,flags:atDeparture};
        if(round===1&&config.featherFromWell&&take(game.items,'return_feather',1)){end='feather';break site;}
      }
      const steps=routes.get(id);
      for(const row of steps) {
        if(id===well&&row.worldFixedEncounter)atGram??={wins,round,flags:atDeparture};
        const foes=sampleEnemies(id,row,season,rngFormation);
        const p=id===grass?policy.grassBattle:row.worldFixedEncounter?policy.gram:id===well?policy.wellBattle:policy.other;
        if(rngW()>=p) {end='wipe';break site;}
        wins++; wonThis++;
        earned(game,id,foes);
        const gold=countGold(data,id,row,steps,foes,rngGold);
        packGold+=gold;
        gross.gold+=gold;
        for (const [key,n] of Object.entries(drop(draft,id,foes,rngLoot,config))) {
          add(pack,key,n); add(gross.materials,key,n);
        }
        if(wonThis===2&&round===1&&attemptFeather&&(game.items.return_feather??0)>0&&row!==steps.at(-1)){
          take(game.items,'return_feather',1);end='feather';break site;
        }
      }
      reached(game,id);
    }
    const paid=end==='wipe'?ratio:1;
    const retained=retain(pack,paid,rngRetain);
    for(const [id,n] of Object.entries(retained)) {
      if(id==='return_feather')game.items[id]=Math.min(10,(game.items[id]??0)+n);
      else add(stockOf(game),id,n);
    }
    const money=Math.floor(packGold*paid);
    game.gold+=money;totalSettledGold+=money;
    // True wipes (unlike timeout rollbacks) retain world journey and awarded rank/recipe records.
    for(const id of tripVisits){
      const k=nodeBy.get(id).key;
      if(!game.worldJourney.visited.includes(k))game.worldJourney.visited.push(k);
    }
    const flags=round===1||!wellReady||achieved.some(x=>x==null) ? craftFlags(game,draft) : null;
    if(flags)for(let i=0;i<flags.length;i++) if(flags[i]&&!achieved[i]) achieved[i]=[wins,round];
    if(round===1)atRoundOne={end,flags,wins:wonThis,priority:competing(game,draft,'weapon-job-brewSTR'),kept:[money,...balances(retained)],gross:[packGold,...balances(pack)]};
    if(!wellReady && end!=='wipe' && game.cleared?.[grass])wellReady={flags,at:[wins,round],rank:game.rank,priority:competing(game,draft,'weapon-job-brewSTR'),stock:[game.gold,...balances(stockOf(game))]};
    if(firstEPlus==null&&game.rank!=='E')firstEPlus=[wins,round];
    if(deep){
      const hit=targetWins.filter(x=>settledWins<x&&x<=wins);
      if(hit.length){
        const loadouts=benchmarks.get(draft);
        const byPriority=Object.fromEntries(priorities.map(p=>[p,competing(game,draft,p)]));
        const states=loadouts.map(list=>allocate(game,list));
        for(const key of hit) milestone.push({key,actualWins:wins,runs:round,rank:game.rank,gold:game.gold,earnedGold:totalSettledGold,
          supply:balances(stockOf(game)),gross:[gross.gold,...balances(gross.materials)],states,byPriority,exactTown:before});
      }
    }
    settledWins=wins;
  }
  return {atRoundOne,achieved,wellReady,atWell,atGram,firstEPlus,milestone};
}
const percentile=(arr,p)=>{const sorted=arr.slice().sort((a,b)=>a-b);return sorted[Math.ceil(sorted.length*p)-1]??null;};
const sampleMean=values=>round(values.reduce((sum,n)=>sum+n,0)/values.length||0);
function describe(list) {
  return {p50:percentile(list,.5),p90:percentile(list,.9),mean:sampleMean(list)};
}
const metrics=['any','mainWeapon','defenseOrAccessory','ironSword','choiceOfBothCategories'];
const walletMetrics=['gold','basic1','gatherWeapon','gatherArmor','gatherAccessory','essence1','stone1','powder','rareOrSR','siteGather'];
const mix=(rows,fn)=>Object.fromEntries(metrics.map((k,i)=>[k,rows.length?sampleMean(rows.map(r=>Number(fn(r)?.[i]??false))):null]));
const vec=(rows,keys,fn)=>Object.fromEntries(keys.map((k,i)=>[k,describe(rows.map(x=>fn(x)[i]))]));
function summarize(rows,deep) {
  const grouped=Object.fromEntries(['all',...caseLabels].map(k=>{
    const rr=rows.map(r=>r.atRoundOne).filter(r=>k==='all'||r.end===k);
    return [k,{n:rr.length,wins:describe(rr.map(r=>r.wins)),craftRates:mix(rr,r=>r.flags),
      enhanceRates:rr.length?[1,2,3].map(lv=>sampleMean(rr.map(x=>Number(x.priority.enh>=lv)))):null,
      retainedMean:Object.fromEntries(walletMetrics.map((key,i)=>[key,sampleMean(rr.map(r=>r.kept[i]))])),
      grossMean:Object.fromEntries(walletMetrics.map((key,i)=>[key,sampleMean(rr.map(r=>r.gross[i]))]))}];
  }));
  const byLossWins=Object.fromEntries([0,1,2].map(n=>{
    const rr=rows.map(r=>r.atRoundOne).filter(r=>r.end==='wipe'&&r.wins===n);
    return [n,{n:rr.length,rates:mix(rr,r=>r.flags)}];
  }));
  const milestone = deep ? Object.fromEntries(targetWins.map(k=>{
    const section=rows.flatMap(r=>r.milestone.filter(x=>x.key===k));
    return [k,{n:section.length,measuredAtSettledWins:describe(section.map(x=>x.actualWins)),ePlusOrHigher:sampleMean(section.map(x=>Number(x.rank!=='E'))),
      atExactTargetUsingLastSettledTownStock:{wins:describe(section.map(x=>x.exactTown?.actualWins??x.actualWins)),
        totalMedian:percentile(section.map(x=>{const chosen=(x.actualWins===k?x.states:x.exactTown?.states??x.states)[0].counts;return Object.values(chosen).reduce((a,b)=>a+b,0);}),.5)},
      expectedGross:Object.fromEntries(walletMetrics.map((key,i)=>[key,sampleMean(section.map(r=>r.gross[i]))])),
      beforePurchase:vec(section,walletMetrics,x=>[x.gold,...x.supply]),
      purchaseOrders:Object.fromEntries(['weaponFirst','protectionFirst'].map((id,i)=>[id,{
        gear:Object.fromEntries([...kinds,'total'].map(key=>[key,describe(section.map(x=>key==='total'?
          Object.values(x.states[i].counts).reduce((a,b)=>a+b,0):x.states[i].counts[key]))])),
        surplus:vec(section,walletMetrics,x=>x.states[i].surplus)
      }])),
      priorities:Object.fromEntries(priorities.map(key=>{
        const rr=section.map(x=>x.byPriority[key]), blocked={};
        for(const x of rr)for(const [operation,why] of Object.entries(x.blocked))add((blocked[operation]??={}),why);
        return [key,{weapon:sampleMean(rr.map(x=>x.madeSword)),plus1:sampleMean(rr.map(x=>Number(x.enh>=1))),plus2:sampleMean(rr.map(x=>Number(x.enh>=2))),
          plus3:sampleMean(rr.map(x=>Number(x.enh>=3))),job:sampleMean(rr.map(x=>x.job)),
          katana:sampleMean(rr.map(x=>x.katana)),brew:sampleMean(rr.map(x=>x.brew)),blocked,
          surplus:vec(rr,walletMetrics,x=>x.surplus)}];
      }))
    }];
  })):undefined;
  const firstCraft=Object.fromEntries(metrics.map((key,i)=>{
    const all=rows.map(row=>row.achieved[i]);
    return [key,{finished:all.filter(Boolean).length,
      winsP50:percentile(all.map(x=>x?.[0]??Infinity),.5),winsP90:percentile(all.map(x=>x?.[0]??Infinity),.9),
      tripsP50:percentile(all.map(x=>x?.[1]??Infinity),.5),tripsP90:percentile(all.map(x=>x?.[1]??Infinity),.9)}];
  }));
  return {firstReturn:grouped,firstWipeByPriorWins:byLossWins,firstCraft,
    beforeWell:{n:rows.filter(r=>r.wellReady).length,
      craftRates:mix(rows,r=>r.wellReady?.flags),
      stock:vec(rows.filter(r=>r.wellReady),walletMetrics,r=>r.wellReady.stock),
      enhanceRates:[1,2,3].map(lv=>sampleMean(rows.map(r=>Number((r.wellReady?.priority.enh??0)>=lv))))},
    checkpoints:Object.fromEntries(['atWell','atGram'].map(key=>{const rr=rows.filter(r=>r[key]);return [key,{n:rr.length,
      wins:describe(rr.map(r=>r[key].wins)),trips:describe(rr.map(r=>r[key].round)),
      affordableAtDeparture:mix(rr,r=>r[key].flags)}];})),
    firstEplus:{n:rows.filter(r=>r.firstEPlus).length,wins:describe(rows.flatMap(r=>r.firstEPlus?[r.firstEPlus[0]]:[])),
      trips:describe(rows.flatMap(r=>r.firstEPlus?[r.firstEPlus[1]]:[]))},milestone};
}
const cases=[
  ['current0',false,0,'none',true],['currentEssence',false,0,'essence',30],['currentStone',false,0,'stone',30],
  ['draft0',true,0,'none',true],['draft30',true,.3,'none',true],['draft70',true,.7,'none',true],
  ['draft70Essence',true,.7,'essence',30],['draft70Stone',true,.7,'stone',30],
  ['draft70Armor75',true,.7,'none',true,{armorRate:.75}],
  ['draft70GrassWeapon70',true,.7,'none',false,{grassWeaponRate:.7}],
  ['draft70Grass90',true,.7,'none',false,{policy:{...first,grassBattle:.90}}],
  ['draft70Grass99',true,.7,'none',false,{policy:{...first,grassBattle:.99}}],
  ['draft70ContinueDirectly',true,.7,'none',false,{chain:true,policy:{...first,featherOffer:0}}],
  ['draft70FeatherAtWell',true,.7,'none',false,{featherFromWell:true,policy:{...first,featherOffer:0}}]
];
const results={samples,encounterSamples,baseModel:first,gearTargets:Object.fromEntries([...benchmarks].map(([b,sets])=>[b?'draft':'current',sets[0].map(r=>r.id)])),
  initial:{gold:initial.gold,items:initial.items,jobs:initial.party.map(m=>m.job)},gathering,cost,scenarios:{}};
const only=process.argv.find(x=>x.startsWith('--case='))?.slice(7);
for(const [id,draft,ratio,study,deep,options] of cases) {
  if(only&&only!==id)continue;
  const config={draft,ratio,study,...options};
  const rows=Array.from({length:samples},(_,i)=>play(config,i,deep));
  const summary=summarize(rows,deep);
  if(id==='draft70Armor75')for(const v of Object.values(summary.milestone)){delete v.priorities;delete v.expectedGross;}
  if(id.endsWith('Essence')||id.endsWith('Stone'))for(const [k,v] of Object.entries(summary.milestone)) {
    if(!['10','30'].includes(k)) delete summary.milestone[k];
    else {delete v.purchaseOrders; delete v.expectedGross; delete v.beforePurchase;
      v.priorities=Object.fromEntries(Object.entries(v.priorities).filter(([key])=>key==='weapon-job-brewSTR'))
    }
  }
  results.scenarios[id]={config,...summary};
  console.error(id,results.scenarios[id].firstReturn.all.craftRates);
}
function compact(output) {
  return {...output, scenarios:Object.fromEntries(Object.entries(output.scenarios).map(([id,s])=>{
    const m=s.milestone && Object.fromEntries(Object.entries(s.milestone).map(([k,v])=>[k,{
      n:v.n,ePlusOrHigher:v.ePlusOrHigher,measuredAtSettledWins:v.measuredAtSettledWins,
      atExactTargetUsingLastSettledTownStock:v.atExactTargetUsingLastSettledTownStock,
      purchaseOrders:v.purchaseOrders&&Object.fromEntries(Object.entries(v.purchaseOrders).map(([key,p])=>
        [key,{gear:p.gear,surplusP50:Object.fromEntries(Object.entries(p.surplus).map(([name,x])=>[name,x.p50]))}])),
      priorities:v.priorities&&Object.fromEntries(Object.entries(v.priorities).map(([key,p])=>{
        const {surplus,...scalars}=p;
        return [key,scalars];
      })),
    }]));
        const core=['current0','draft0','draft30','draft70'].includes(id);
    const firstReturn=Object.fromEntries(Object.entries(s.firstReturn).map(([key,row])=>{
      const {grossMean,retainedMean,...rates}=row;
      return [key,core?{...rates,...(key==='normal'?{grossMean,retainedMean}:{})}:rates];
    }));
    return [id,{...s,firstReturn,firstWipeByPriorWins:core?s.firstWipeByPriorWins:undefined,milestone:m}];
  }))};
}
if(process.argv.includes('--write')){
  assert.ok(!only,'--case cannot overwrite the committed multi-case result');
  writeFileSync(new URL('economy-results.json',dir),JSON.stringify(compact(results))+'\n');
} else console.log(JSON.stringify(results));
