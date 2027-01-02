// Conditional successful-expedition supply/economy audit. Verification only.
// Uses actual entry, encounter, settlement and town reward functions. Combat
// outcomes are forced wins; no win-rate, question count or natural progression
// claims follow from these records. Each site starts with an empty material
// inventory. Site/recipe discovery is a labelled synthetic fixture.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {once} from 'node:events';
import {parseArgs} from 'node:util';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown} from '../../js/dungeon.js';
import {worldEntries} from '../../js/world-journey.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {visibleEquipmentRecipes, planCraftLootSearchPayment,setEquipmentCraftTarget,targetMaterialRequirements,quoteEquipmentCraft} from '../../js/crafting-recipes-v1.js';
import {CRAFT_DROP_ROWS} from '../../js/crafting-loot-v1-data.js';
import {stackSellStock,sellStack} from '../../js/shop-selling.js';

const FLAGS={fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true,craftingNoQualityV1:true};
const CK=[1,3,5,10,20];
const {values:v}=parseArgs({options:{
  trials:{type:'string',default:'4'}, trips:{type:'string',default:'20'}, offset:{type:'string',default:'0'},
  salt:{type:'string',default:'20270102'}, arms:{type:'string',default:'none,search'}, out:{type:'string'},
  traceEnemies:{type:'boolean',default:false}, representative:{type:'boolean',default:false}, site:{type:'string'}, target:{type:'string',default:'ordinary'}, stars:{type:'string',default:'1,2,3,4,5,6,7,8,9,10,11,12'}, shard:{type:'string',default:'0/1'}, bounty:{type:'string',default:'challenge'},
}});
const opts={trials:Number(v.trials),trips:Number(v.trips),offset:Number(v.offset),salt:Number(v.salt),arms:v.arms.split(','),site:v.site??null,stars:v.stars.split(',').map(Number),shard:v.shard.split('/').map(Number),bounty:v.bounty,target:v.target,representative:v.representative,traceEnemies:v.traceEnemies,candidateCost:globalThis.__CRAFT_STEP10_SEARCH_COST_HYPOTHESIS??null};
assert(Number.isSafeInteger(opts.trials)&&opts.trials>0&&Number.isSafeInteger(opts.trips)&&opts.trips>0&&Number.isSafeInteger(opts.offset)&&opts.offset>=0);
assert(opts.arms.every(a=>['none','search'].includes(a))&&opts.stars.every(n=>Number.isInteger(n)&&n>=1&&n<=12));
assert(opts.shard.length===2&&opts.shard[1]>=1&&opts.shard[0]>=0&&opts.shard[0]<opts.shard[1]);
assert(['challenge','skip'].includes(opts.bounty));
assert(['ordinary','protected'].includes(opts.target));
const d=await loadLiveData(FLAGS);
assert.equal(d.fixedEquipmentCatalog.size,1499);
assert.equal(d.magicStoneRecipesV1.complete,true);
const all=d.worldRoutes.nodes.filter(n=>!n.pending);
assert.equal(all.length,123);
const candidates=all.filter(n=>opts.stars.includes(n.rank)&&(!opts.site||n.id===opts.site));
const sites=(opts.representative?opts.stars.map(star=>candidates.find(n=>n.rank===star)).filter(Boolean):candidates).filter((n,i)=>i%opts.shard[1]===opts.shard[0]);
assert(sites.length);
const output=v.out?createWriteStream(v.out):process.stdout;
const emit=async row=>{if(!output.write(JSON.stringify(row)+'\n'))await once(output,'drain');};
const seed=(...parts)=>createHash('sha256').update(JSON.stringify([opts.salt,...parts])).digest().readUInt32LE(0);
const sum=o=>Object.values(o).reduce((a,b)=>a+b,0);
const same=(a,b)=>assert.deepEqual(Object.fromEntries(Object.entries(a).filter(([,n])=>n).sort()),Object.fromEntries(Object.entries(b).filter(([,n])=>n).sort()));
const add=(a,b)=>{for(const [id,n] of Object.entries(b))a[id]=(a[id]??0)+n;return a;};
const knownAt=(node)=>new Set(CRAFT_DROP_ROWS.filter(r=>r[1]===node.rank&&node.habitat?.some(h=>h.id===r[0])).flatMap(r=>[r[2],r[3]]));
function selectTarget(g,node) {
  const local=knownAt(node);
  let best;
  for (const recipe of visibleEquipmentRecipes(d,g)) {
    if(recipe.star!==node.rank||recipe.model.bossUnique)continue;
    for (const route of recipe.routes) {
      if(route.type==='advance')continue;
      for(const option of route.options){
        const localRare=option.ingredients.some(m=>local.has(m.id)&&/^(craft_rare_|ms_unique_|ms_imprint_|ms_catalyst_)/.test(m.id));
        const score=option.ingredients.reduce((s,{id,qty})=>s+(local.has(id)?qty:0),0)/option.ingredients.reduce((s,m)=>s+m.qty,0);
        const choice={itemId:recipe.id,routeId:route.id,optionId:option.id};
        const protectionPriority=opts.target==='protected'&&localRare?1:0;
        if(!best||protectionPriority>best.protectionPriority||(protectionPriority===best.protectionPriority&&(score>best.score||(score===best.score&&route.gold<best.gold))))best={choice,score,gold:route.gold,protectionPriority};
      }
    }
  }
  assert(best,'no target choice for '+node.id);
  return best;
}
function fixture(node) {
  const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
  // These grants establish a site-specific conditional fixture only. No
  // synthetic materials, levels, gear or income. Keep the exact initial G.
  g.worldJourney.stones=d.worldRoutes.stones.map(s=>s.id);
  g.worldJourney.seen=all.map(n=>n.key);
  g.magicStoneRecipeProgress={star:node.rank,pendingFrom:null};
  g.storage.materials={};
  const gold=g.gold;
  const target=selectTarget(g,node);
  setEquipmentCraftTarget(d,g,target.choice);
  assert.equal(sum(g.storage.materials),0);
  return {g,gold,target};
}
function sellScenario(g) {
  // An actual stack sale on a disposable copy only. Keep 4 per sellable
  // material plus the selected recipe's requirements. No gear resale since
  // ordinary direct gear drops are abolished; no sold stock is counted as
  // remaining crafting material in this scenario.
  const copy=structuredClone(g),req=targetMaterialRequirements(d,copy),before=copy.gold,sold={};
  for(const row of stackSellStock(d,copy)) {
    if(row.kind!=='material')continue;
    const qty=Math.max(0,row.count-4-(req[row.id]??0));
    if(!qty)continue;
    sellStack(d,copy,'material',row.id,qty);sold[row.id]=qty;
  }
  return {revenue:copy.gold-before,sold,stock:copy.storage.materials};
}
const fee=d.worldRoutes.expeditionFee;
let battlesTotal=0,total=0;
await emit({kind:'meta',sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),mode:'forced-win native settlement',sites:sites.length,totalSites:all.length,flags:FLAGS,options:opts,checkpoints:CK,fee,initialStock:0,notes:['Site & recipe progress granted synthetically; starter party, no purchased or consumed battle supplies.','All generated battles forced win; challenge encountered bounties by default; site-specific repetition, no travel route natural progression.','Actual expedition & settlement APIs; first-clear rewards included once.','Search uses only actual earned surplus, 4/6 baseline + one target; no crafting takes place in these streams.','Sale is a separate disposable checkpoint copy retaining 4 per sellable material plus target; sale proceeds never added to main stream.']});
for(const node of sites) {
  for(let t=opts.offset;t<opts.offset+opts.trials;t++)for(const arm of opts.arms){
    const {g,gold:initialGold,target}=fixture(node);
    const session=new GameSession({storage:new MemoryStorage(),now:()=>1700000000000});
    assert(session.startNew(g));
    let cumulativeGold=0,cumulativeGoldCost=0,cumulativeSearch=0,cumulativeBattles=0,cumulativeXp=0,cumulativeAp=0;
    const grossStock={},costStock={};
    const stone=d.worldRoutes.stones.find(s=>s.region===(node.region??1));
    assert(stone&&worldEntries(d,session.game,stone.id).some(n=>n.id===node.id),'fixture missing '+node.id);
    for(let trip=1;trip<=opts.trips;trip++){
      const start=Date.now();
      const beforeStock={...session.game.storage.materials},beforeGold=session.game.gold;
      const searchPlan=planCraftLootSearchPayment(d,session.game,node.rank);
      const search=arm==='search'&&searchPlan.available>=searchPlan.cost;
      const selection=search?[{key:'loot_search'}]:[];
      const quote=quoteAdventureEffectsV4(session.game,adventureContextV4(d,session.game,node.id),selection);
      const tripSeed=seed(node.id,t,trip);
      startRun(d,session,{dungeonId:node.id,worldStoneId:stone.id,stoneId:'00',seed:tripSeed,quizState:{},adventureSelection:selection,adventureQuote:quote,itemCarrySelection:{}});
      assert.equal(session.run.craftingNoQualityV1,true);
      const goldCost=beforeGold-session.game.gold,costs={...quote.materials};
      assert.equal(goldCost,fee+quote.gold);
      if(search){
        assert.equal(sum(costs),searchPlan.cost);
        for(const row of searchPlan.details)if(costs[row.id]){
          assert(beforeStock[row.id]-costs[row.id]>=row.base+row.target,'search reserve violation');
        }
      }else assert.equal(sum(costs),0);
      const enemyCounts={}; let battleCount=0,ap=0,bounty=0,rare=0,pack=null,grossGold=0,xp=0;
      for(let guard=0;session.run;guard++){
        assert(guard<400,'route guard '+node.id);
        const run=session.run;
        if(run.state==='cleared'){
          pack={...run.backpack.materials};grossGold=run.earned.gold;xp=run.earned.xp;
          assert.equal(run.backpack.gear.length,0,'obsolete direct gear reward');
          returnToTown(d,session);break;
        }
        if(run.state==='bounty_choice'){
          bounty+=Number(opts.bounty==='challenge');
          chooseWorldBounty(d,session,opts.bounty,run.bountyEncounter.instanceId);continue;
        }
        if(run.state==='return_point'){continueRun(session);continue;}
        if(run.pendingLoot?.length){flushPendingLoot(d,session);continue;}
        if(!run.battle)startNextBattle(d,session);
        if(!session.run?.battle)continue;
        const b=session.run.battle;
        if(opts.traceEnemies)for(const e of b.enemies){const id=e.monsterId??e.baseId??e.id;enemyCounts[id]=(enemyCounts[id]??0)+1;}
        rare+=b.enemies.filter(e=>e.rare).length;
        b.enemies.forEach(e=>e.hp=0);b.result='win';
        const result=afterBattle(d,session);
        ap+=result.growth.reduce((s,r)=>s+r.ap,0);battleCount++;
      }
      assert(pack&&session.run===null,'return failed');
      const afterStock={...session.game.storage.materials};
      const expected=add({...beforeStock},pack);
      for(const [id,n] of Object.entries(costs))expected[id]=(expected[id]??0)-n;
      same(afterStock,expected);
      assert.equal(session.game.gold,beforeGold-goldCost+grossGold);
      cumulativeGold+=grossGold;cumulativeGoldCost+=goldCost;cumulativeSearch+=Number(search);cumulativeBattles+=battleCount;cumulativeXp+=xp;cumulativeAp+=ap;
      battlesTotal+=battleCount;total++;add(grossStock,pack);add(costStock,costs);
      const q=quoteEquipmentCraft(d,session.game,target.choice);
      const row={kind:'trip',site:node.id,star:node.rank,trial:t,seed:tripSeed,arm,targetPolicy:opts.target,trip,materials:pack,costs,stock:afterStock,gold:grossGold,goldCost,balance:session.game.gold,search,target:target.choice,targetAffordable:q.affordable,xp,ap,battles:battleCount,bounty,rare,...(opts.traceEnemies?{enemyCounts}:{}),levels:session.game.party.map(m=>m.lv),ms:Date.now()-start};
      await emit(row);
      if(CK.includes(trip)||trip===opts.trips){
        const sale=sellScenario(session.game);
        await emit({kind:'checkpoint',site:node.id,star:node.rank,trial:t,arm,targetPolicy:opts.target,trip,initialGold,gold:cumulativeGold,goldCost:cumulativeGoldCost,balance:session.game.gold,searchUses:cumulativeSearch,battles:cumulativeBattles,xp:cumulativeXp,ap:cumulativeAp,grossStock:{...grossStock},costStock:{...costStock},stock:afterStock,target:target.choice,targetReq:targetMaterialRequirements(d,session.game),targetLocalCoverage:target.score,targetAffordable:q.affordable,targetCost:q.gold,sale,levels:session.game.party.map(m=>m.lv)});
      }
    }
  }
}
await emit({kind:'done',totalTrips:total,totalBattles:battlesTotal,sites:sites.length});
if(v.out){output.end();await once(output,'finish');}
