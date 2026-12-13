// Verification only: same browser data and economy quotes; no production settings writes.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {rngFor} from '../../../sim/balance.mjs';
import {makeEncounter} from '../../js/encounter.js';
import {makeEnemy} from '../../js/battle.js';
import {activeWorldEnemyCombatRules, expeditionFee} from '../../js/dungeon.js';
import {pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
import {worldDataForRun} from '../../js/world-journey.js';
import {createNewGame, defaultPartySpecs} from '../../js/game-state.js';
import {dropRefreshRole, rollOrdinaryBattleGear} from '../../js/drop-refresh.js';
import {goldForEnemy} from '../../js/loot.js';
import {snapshotRewardProfile} from '../../js/monster-rewards.js';
import {buyItem, itemShopStock, sellGear, sellPrice} from '../../js/town.js';
import {sellGearMany, bulkSellQuote, bulkSellTargets} from '../../js/bulk-gear-selling.js';
import {sellStack, stackSellPrice} from '../../js/shop-selling.js';
import {enhanceQuote, enhance, dismantle, availableAlchemyRecipes} from '../../js/workshop.js';
import {enchantCost} from '../../js/enchantment-roll.js';
import {roundEquipmentGold} from '../../js/gold.js';
import {goldJobUnlockFee} from '../../js/temple.js';
import {jobChangeFee} from '../../js/growth.js';
import {habitatPrice} from '../../js/guild-habitat.js';

export const GOLD_CANDIDATES = {
  current: {battleMultiplier:1.2, lateEnhanceMultiplier:1},
  income: {battleMultiplier:1.08, lateEnhanceMultiplier:1},
  fees: {battleMultiplier:1.2, lateEnhanceMultiplier:.85},
};
const stars = [1,2,3,4,5,6,7];
const add = (into, tx) => { into.g += tx; into.n++; };
const bucket = () => ({g:0,n:0});
const sum = xs => xs.reduce((a,b)=>a+b,0);
const round = x => Math.round(x*100)/100;
const stats = ({g,n}) => ({n, total:g, mean:n ? round(g/n):null});
const ranges = arr => arr.length ? [Math.min(...arr), Math.max(...arr)] : null;
const createGame = data => createNewGame(data,defaultPartySpecs(data));

function withBattleGold(data, battleGoldMultiplier) {
  return {...data,balance:{...data.balance,loot:{...data.balance.loot,battle_gold_multiplier:battleGoldMultiplier}}};
}
// It is important to change the workshop input in the enhance call only. Changing
// workshopIncomeByStar in the game globally also changes both enchanting fees.
export function enhanceCandidateGold(data, gear, mode) {
  const def=data.equipment.get(gear.id), pricing=data.balance.equipment_economy;
  const multiplier=def.star>=4&&def.star<=7 ? GOLD_CANDIDATES[mode].lateEnhanceMultiplier : 1;
  const slot=def.slot==='weapon' ? 1:pricing.enhance.nonWeaponGoldMultiplier;
  return roundEquipmentGold(pricing.workshopIncomeByStar[def.star-1]*pricing.enhance.goldIncomeRatios[gear.enh]*slot*multiplier);
}

export async function auditGold({samples=64, gearSamples=256}={}) {
  const loaded=await loadLiveData();
  const run={worldVersion:loaded.worldRoutes.version,worldLayout:loaded.worldRoutes.layout,worldEncounterRevision:loaded.worldRoutes.encounterRevision,...activeWorldEnemyCombatRules(loaded)};
  pinEnemyStatPreview(loaded,run);
  const data=worldDataForRun(loaded,run);
  const opening=createGame(data);
  assert.equal(data.balance.loot.battle_gold_multiplier,GOLD_CANDIDATES.current.battleMultiplier);
  assert(data.balance.loot_refresh.active, 'public gear drops must be enabled');
  const sites = data.worldRoutes.nodes.filter(n=>!n.pending&&stars.includes(n.rank));
  const income=withBattleGold(data,GOLD_CANDIDATES.income.battleMultiplier);
  const shop=itemShopStock(data, opening).map(({item,price})=>({id:item.id,name:item.name,price,sale:stackSellPrice(data,'item',item.id)}));
  const recipes=availableAlchemyRecipes(data, opening).map(r=>({id:r.id,result:r.result,star:data.items.get(r.result)?.alchemyV2?.star,
    family:data.items.get(r.result)?.alchemyV2?.family,cost:r.gold,qty:Number(r.qty),materials:r.materials}));
  const jobs=data.jobs.map(j=>({id:j.id,name:j.name,tier:j.tier,unlock:goldJobUnlockFee(data,j.id),changeOnce:jobChangeFee(data,{visitedJobs:[]},j.id),
    revisit:jobChangeFee(data,{visitedJobs:[j.id]},j.id)}));
  assert.equal(jobs.length,50);
  const materialPrices=[...data.materials.values()].map(m=>({id:m.id,name:m.name,kind:m.kind,star:m.rank,
    sale:stackSellPrice(data,'material',m.id)}));
  const fees=sites.map(n=>({id:n.id,name:n.name,star:n.rank,depart:expeditionFee(data,data.dungeons.get(n.id)),habitat:habitatPrice(data,n.id)}));

  // Execution checks: round-tripping an item doesn't create G; a disposed
  // UID cannot be sold and dismantled. These are separate copied saves.
  const buyer=createGame(data), row=shop.find(x=>(buyer.items[x.id]??0)<10);
  assert(row&&buyer.gold>=row.price);
  const initial=buyer.gold;
  assert.equal(buyItem(data,buyer,row.id,1),1);
  assert.equal(buyer.gold,initial-row.price);
  assert.equal(sellStack(data,buyer,'item',row.id),row.sale);
  assert.equal(buyer.gold,initial-row.price+row.sale);
  assert(row.sale<=row.price);
  const gearExample=rollOrdinaryBattleGear(data,buyer,1,rngFor(81),()=>1)[0];
  buyer.storage.gear.push(gearExample);
  assert(gearExample&&Number.isFinite(gearExample.uid));
  const filter={stars:[1],rarities:[gearExample.rarity]};
  const seller=structuredClone(buyer), recycler=structuredClone(buyer);
  const quote=bulkSellQuote(data,bulkSellTargets(data,seller,filter));
  assert.equal(quote.count,1);
  sellGearMany(data,seller,filter,quote);
  assert.equal(seller.gold,buyer.gold+quote.total);
  assert.deepEqual(seller.storage.materials,buyer.storage.materials);
  assert.throws(()=>dismantle(data,seller,gearExample));
  const recycled=recycler.storage.gear.find(g=>g.uid===gearExample.uid);
  dismantle(data,recycler,recycled);
  assert.equal(recycler.gold,buyer.gold);
  assert.throws(()=>sellGear(data,recycler,gearExample.uid));

  const details=stars.map(star=>{
    const battleA=bucket(),battleB=bucket(),gearSales=bucket(), roles={}, bounty=[]; 
    const starSites=sites.filter(n=>n.rank===star);
    const locations=starSites.map((n,ni)=>{
      const route=data.dungeonFloors.filter(r=>r.dungeonId===n.id);
      const localA=bucket(),localB=bucket();
      for(const [si,{id:season}] of data.seasons.entries()) for(let sample=0;sample<samples;sample++){
        const rng=rngFor(star*1e6+ni*1e4+si*samples+sample);
        const goldRng=rngFor(star*2e6+ni*1e4+si*samples+sample);
        let eliteCount=0;
        for(const row of route) for(let k=0;k<row.battles;k++){
          const enemies=makeEncounter(data,n.id,row.floor,rng,{season,elites:true,
            maxElites:Math.max(0,(data.monsterElites?.maxPerExpedition??data.balance.dungeon?.elite_max_per_run??100)-eliteCount),
            boss:row.lastBattleIsBoss&&k===row.battles-1,rowOverride:row});
          eliteCount+=enemies.filter(e=>e.eliteId).length;
          const gs=enemies.map(e=>{
            const u=goldRng();
            const role=dropRefreshRole(data,e);
            const seasonal=data.monsterMaterialDrops?.drops.get(e.monsterId)?.role==='seasonal';
            const r=roles[role==='normal'&&seasonal?'seasonal':role]??={a:bucket(),b:bucket()};
            const a=goldForEnemy(data,n.id,e,()=>u,route), b=goldForEnemy(income,n.id,e,()=>u,route);
            add(r.a,a);add(r.b,b);return [a,b];
          });
          const a=sum(gs.map(g=>g[0])),b=sum(gs.map(g=>g[1]));
          add(battleA,a);add(battleB,b);add(localA,a);add(localB,b);
        }
      }
      for(const b of n.bounties??[]){
        const e=makeEnemy(data,b.id,{dungeonId:n.id});
        e.bounty=true;
        const fixedBonus=snapshotRewardProfile(data,b.id)?.gold??b.rewardGold??0;
        bounty.push({id:b.id,site:n.id,fixedBonus,base:goldForEnemy(data,n.id,e,()=>.5,route),
          incomeAlternative:goldForEnemy(income,n.id,e,()=>.5,route)});
      }
      return {id:n.id,name:n.name,current:stats(localA),incomeAlternative:stats(localB)};
    });
    const gearGame=createGame(data), gearRng=rngFor(943786+star);
    let firstWeapon, firstOther;
    for(let i=0;i<gearSamples;i++){
      const gears=rollOrdinaryBattleGear(data,gearGame,star,gearRng,()=>1);
      add(gearSales,sum(gears.map(g=>sellPrice(data,g))));
      firstWeapon??=gears.find(g=>data.equipment.get(g.id)?.slot==='weapon');
      firstOther??=gears.find(g=>data.equipment.get(g.id)?.slot==='body');
    }
    assert(firstWeapon&&firstOther);
    const enhancement=[firstWeapon,firstOther].map(gear=>{
      const def=data.equipment.get(gear.id);
      const steps=Array.from({length:10},(_,enh)=>{
        const target={...gear,enh};
        const q=enhanceQuote(data,gearGame,target);
        assert(q?.price,gear.id+':'+enh);
        const current=enhanceCandidateGold(data,target,'current');
        assert.equal(q.price,current);
        assert.equal(enhanceCandidateGold(data,target,'income'),current);
        return {from:enh,to:enh+1,current,candidate:enhanceCandidateGold(data,target,'fees'),stone:q?.stone,allowed:q.unlocked};
      });
      return {slot:def.slot,id:gear.id,steps, totals:[3,5,7,10].map(level=>({level,
        current:sum(steps.slice(0,level).map(s=>s.current)),candidate:sum(steps.slice(0,level).map(s=>s.candidate))}))};
    });
    const def=data.equipment.get(firstWeapon.id), full=enchantCost(data,def,'full'), value=enchantCost(data,def,'value');
    return {star,current:stats(battleA),incomeAlternative:stats(battleB),
      roles:Object.fromEntries(Object.entries(roles).map(([k,r])=>[k,{current:stats(r.a),incomeAlternative:stats(r.b)}])),
      bounty,bountyBonusRange:ranges(bounty.map(b=>b.fixedBonus)),locations,
      sellAllOrdinaryGear:stats(gearSales),enhancement,enchant:{full,value}};
  });
  assert.equal(sites.length,45);
  return {base:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(), opening:{gold:opening.gold,items:opening.items},
    options:{samplesPerSeasonPerSite:samples, ordinaryGearRollsPerStar:gearSamples},candidates:GOLD_CANDIDATES,details,shop,recipes,jobs,fees,materialPrices};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=await auditGold();
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
}
