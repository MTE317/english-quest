// Conditional successful-clear economy, not combat or natural progression.
// One town state per site/seed/arm. Each clear is actually settled by the
// released expedition API; only the battle outcome is injected. Never use on player saves.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {startRun,startNextBattle,chooseWorldBounty,continueRun,afterBattle,flushPendingLoot,returnToTown} from '../../js/dungeon.js';
import {LOOT_SEARCH_KEY,lootSearchAvailable,lootSearchCost} from '../../js/loot-search.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {maxHp,maxMp} from '../../js/character.js';
import {sellPrice} from '../../js/town.js';
import {seedFor} from '../step2-simulation/replay-combat.mjs';
import {gearDistribution,coverage,craftPotential,skillPotential,restockQuote,diff,add,sum} from './model.mjs';

const d=await loadPublicGameData(), root=fileURLToPath(new URL('../../../',import.meta.url));
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const checkoutSHA=git('rev-parse','HEAD'),sha=process.env.BASELINE_SHA??checkoutSHA;
const productionPaths=['data','game/js','sim','game/verification/difficulty-design','game/verification/step2-simulation'];
assert.equal(git('status','--porcelain','--',...productionPaths),'','dirty production dependencies');
const engineTrees=Object.fromEntries(productionPaths.map(p=>{const tree=git('rev-parse',sha+':'+p);assert.equal(tree,git('rev-parse','HEAD:'+p),`baseline engine tree differs: ${p}`);return[p,tree];}));
const runnerSHA=createHash('sha256').update(readFileSync(new URL('./run.mjs',import.meta.url))).update(readFileSync(new URL('./model.mjs',import.meta.url))).digest('hex');
const positive=(value,name)=>{const n=Number(value);assert(Number.isSafeInteger(n)&&n>0,name);return n;};
const stars=process.argv.slice(2).map(n=>positive(n,'star'));
assert(stars.every(n=>n<=12),'star range');
const trials=positive(process.env.TRIALS??1,'trials'), salt=positive(process.env.SEED??625802,'seed');
const checkpoints=(process.env.CHECKPOINTS??'5,10,20').split(',').map(n=>positive(n,'checkpoint'));
assert.equal(new Set(checkpoints).size,checkpoints.length,'duplicate checkpoint');
const modes=(process.env.MODES??'none,loot-search').split(',');assert(modes.every(m=>['none','loot-search'].includes(m)));
const bounty=process.env.BOUNTY??'skip';assert(['skip','challenge'].includes(bounty));
const computeAdvanced=process.env.SNAPSHOT_ANALYSIS!=='0';
const sites=d.worldRoutes.nodes.filter(n=>!n.pending&&(!stars.length||stars.includes(n.rank))&&(!process.env.SITE||n.id===process.env.SITE));
assert(sites.length,'no sites');
const routeMode=process.env.ROUTE??'single';assert(['single','rotate'].includes(routeMode));
assert(routeMode==='single'||!process.env.SITE,'ROTATE uses full star band');
const series=routeMode==='single'?sites.map(site=>({id:site.id,rank:site.rank,route:[site]})):
  [...new Set(sites.map(site=>site.rank))].map(rank=>({id:`star${rank}-rotation`,rank,route:sites.filter(site=>site.rank===rank)}));
const initialStorage=()=>new MemoryStorage();
function fixture(n){
  const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
  assert.equal(g.storage.gear.length,0);assert.equal(sum(g.storage.materials),0);
  // Assumed reached site, independent from previous stars. Level is a synthetic
  // starting condition, not awarded EXP. No free materials, gear or extra G.
  for(const m of g.party){m.lv=n.rank*10-5;m.hp=maxHp(d,m);m.mp=maxMp(d,m);}
  g.worldJourney.stones=d.worldRoutes.stones.map(s=>s.id);
  g.worldJourney.seen=d.worldRoutes.nodes.filter(x=>!x.pending).map(x=>x.key);
  // A reached-star farmer has access to recipes at that ★. Neither discovery
  // nor this fixture counts as a real natural-progression observation.
  g.magicStoneRecipeProgress={star:n.rank,pendingFrom:null};
  return g;
}
const report=row=>console.log(JSON.stringify(row));
for(const band of series)for(let trial=0;trial<trials;trial++)for(const mode of modes){
  const session=new GameSession({storage:initialStorage(),now:()=>1700000000000});
  assert(session.startNew(fixture(band)));
  const initialGold=session.game.gold,initialUids=new Set(session.game.party.flatMap(m=>Object.values(m.equip).filter(Boolean).map(g=>g.uid)));
  const totals={battles:0,bountyBattles:0,lootSearchUses:0,lootSearchUnavailable:0,departureGold:0,experience:0,ap:0,grossEarnedGold:0,materialsEarned:{},materialsSpent:{}};
  const seed0=seedFor('economy-repeat-v1',salt,band.id,trial),visits={};
  for(let trip=1;trip<=Math.max(...checkpoints);trip++){
    const site=band.route[(trip-1)%band.route.length];
    const seed=seedFor(seed0,trip),g=session.game;
    add(visits,{[site.id]:1});
    const oldGold=g.gold,oldMats={...g.storage.materials};
    const ctx=adventureContextV4(d,g,site.id);
    const selection=[];
    if(mode==='loot-search'){
      if(lootSearchAvailable(oldMats)>=lootSearchCost(site.rank)){selection.push({key:LOOT_SEARCH_KEY});totals.lootSearchUses++;}
      else totals.lootSearchUnavailable++;
    }
    const quote=quoteAdventureEffectsV4(g,ctx,selection),worldStone=d.worldRoutes.stones.find(s=>s.region===(site.region??1));
    assert(worldStone,site.id);
    startRun(d,session,{dungeonId:site.id,worldStoneId:worldStone.id,stoneId:'00',seed,adventureSelection:selection,adventureQuote:quote});
    const afterDeparture={...session.game.storage.materials},departureGold=oldGold-session.game.gold;
    totals.departureGold+=departureGold;add(totals.materialsSpent,diff(afterDeparture,oldMats));
    let steps=0;
    while(session.run){
      if(++steps>400)throw Error(site.id+' settlement watchdog');
      if(session.run.state==='cleared'){returnToTown(d,session);break;}
      if(session.run.state==='bounty_choice'){chooseWorldBounty(d,session,bounty,session.run.bountyEncounter.instanceId);continue;}
      if(session.run.state==='return_point'){continueRun(session);continue;}
      if(session.run.pendingLoot?.length){flushPendingLoot(d,session);continue;}
      if(!session.run.battle)startNextBattle(d,session);
      const b=session.run.battle;if(!b)continue;
      totals.bountyBattles+=Number(b.enemies.some(e=>e.bounty));
      b.enemies.forEach(e=>e.hp=0);b.result='win';
      const result=afterBattle(d,session);totals.battles++;
      totals.experience+=result.growth.reduce((n,m)=>n+m.xp,0);
      totals.ap+=result.growth.reduce((n,m)=>n+m.ap,0);
    }
    assert.equal(session.game.cleared?.[site.id]??0,visits[site.id],site.id+' clear count');
    assert(!session.run,'return failed');
    totals.grossEarnedGold+=session.game.gold-oldGold+departureGold;
    add(totals.materialsEarned,diff(afterDeparture,session.game.storage.materials));
    assert.equal(session.game.gold-initialGold,totals.grossEarnedGold-totals.departureGold);
    const materialBalance=diff({},session.game.storage.materials);
    for(const [id,count] of Object.entries(materialBalance))assert.equal(count,(totals.materialsEarned[id]??0)-(totals.materialsSpent[id]??0),id);
    for(const [id,count] of Object.entries(totals.materialsEarned))assert.equal(materialBalance[id]??0,count-(totals.materialsSpent[id]??0),id);
    if(!checkpoints.includes(trip))continue;
    const game=session.game,stock=game.storage.gear;
    const distribution=gearDistribution(d,stock),netGold=game.gold-initialGold,restock=restockQuote(d,game,site.rank);
    report({kind:'conditional-repeat',baselineSHA:sha,checkoutSHA,engineTrees,runnerSHA,routeMode,site:band.id,siteVisits:{...visits},star:site.rank,trial,seed0,mode,bounty,trip,seed,startingLevel:site.rank*10-5,initialGold,
      level:game.party.map(m=>m.lv),apBalance:game.party.map(m=>m.ap),...totals,materialsBalance:materialBalance,
      materialsEarnedCount:sum(totals.materialsEarned),materialsSpentCount:sum(totals.materialsSpent),materialsBalanceCount:sum(materialBalance),
      gold:game.gold,netGold,restock,fullRestocksAffordable:restock.price>0?Math.floor(game.gold/restock.price):null,
      gearDistribution:distribution,inventorySaleQuote:stock.reduce((n,x)=>n+sellPrice(d,x),0),
      ...(computeAdvanced?{coverage:coverage(d,game,site.rank,initialUids),craft:craftPotential(d,game),skills:skillPotential(d,game)}:{})});
  }
}
