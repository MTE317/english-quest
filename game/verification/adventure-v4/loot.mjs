// Native reward draws for every public dungeon. Victory-conditioned, not a combat playthrough.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeEncounter} from '../../js/encounter.js';
import {rollBattleLoot} from '../../js/loot.js';
import {definitionForInstance} from '../../js/individual-equipment.js';
import {activeDungeonLootGeneration} from '../../js/dungeon-loot-profile.js';
import {crystalDropSnapshot} from '../../js/rarity-items.js';
import {NAMED_DROP_GENERATION} from '../../js/drop-refresh-named.js';
import {MND_AFFIX_GENERATION,ON_HIT_AFFIX_GENERATION} from '../../js/affix-rulebook-v2.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {installAdventureRewardsV4} from '../../js/adventure-rewards-v4.js';
import {adventureContextV4,quoteAdventureEffectsV4,payAdventureEffectsV4,starLuckCrystalId,adventureBand} from '../../js/adventure-effects-v4.js';
import {bulkDismantleYield} from '../../js/workshop.js';
import {ADVENTURE_DESIGN_V4} from '../../js/adventure-design-v4-data.js';
import {essenceGrade,essenceGradeId} from '../../js/essence-grades.js';
import {rngFor} from '../../../sim/balance.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
const base=liveStats(await loadLiveData({adventureV4:false})), d=liveStats(await loadLiveData({adventureV4:false}));
d.balance.loot_refresh.adventureV4={enabled:true};installAdventureRewardsV4(d);
const config=base.balance.loot_refresh;
const snapshot={worldVersion:d.worldRoutes.version,dropRarityGeneration:1,dropLineupGeneration:d.dropRefreshRoleIdentityVersion,
 namedDropGeneration:NAMED_DROP_GENERATION,dungeonLootGeneration:activeDungeonLootGeneration(base),
 mndAffixGeneration:MND_AFFIX_GENERATION,onHitAffixGeneration:ON_HIT_AFFIX_GENERATION,ordinaryRarityWeights:[...config.rarityFirst.ordinaryWeights],
 rarityCrystalDrops:crystalDropSnapshot(base),introRouteVersion:1,layoutVersion:2,cloakAccessoryTrial:1};
const precise={key:'precise',target:{category:'weapon',kind:'sword'}}, enchant={key:'enchant',target:'STR'}, rarity={key:'rarity'};
const modes={old:[],free:[],focus:[precise,enchant],full:[precise,enchant,rarity],essence:[{key:'essence_gain'}]};
const samples=Number(process.env.SAMPLES??24);
const add=(o,k,n)=>{o[k]=(o[k]??0)+n;};
const nodes=d.worldRoutes.nodes.filter(n=>!n.pending&&(!process.argv.slice(2).length||process.argv.slice(2).map(Number).includes(n.rank)));
for(const node of nodes){
 const star=node.rank, crystal=starLuckCrystalId(star), grade=essenceGrade(star), rows=d.dungeonFloors.filter(x=>x.dungeonId===node.id).sort((a,b)=>a.floor-b.floor);
 const context=adventureContextV4(d,{cleared:{[node.id]:1}},node.id);
 const materials=Object.fromEntries(Object.keys(ADVENTURE_DESIGN_V4.essenceNames).map(f=>[essenceGradeId(f,grade),100]));
 for(let s=1;s<=12;s++) materials['mana_star_'+s]=100;
 materials[crystal]=100;
 const rich={gold:1e9,storage:{materials}};
 const targetEssences=ADVENTURE_DESIGN_V4.targets.STR.essences.map(f=>essenceGradeId(f,grade));
 for(const [mode,selection] of Object.entries(modes)){
  const game=createNewGame(mode==='old'?base:d,defaultPartySpecs(d));
  const quote=quoteAdventureEffectsV4(rich,context,selection);
  const paid=payAdventureEffectsV4(rich,context,selection,quote); // actual debit; rich fixture only measures costs
  assert.equal(rich.gold-paid.game.gold,quote.gold);
  const snap=mode==='old'?snapshot:{...snapshot,affixDesignVersion:4,adventureSiteV4:node.id,adventureEffectsV4:quote.slots};
  const totals={gear:0,common:0,sword:0,match:0,high:0,matchHigh:0,matchLegend:0,success:0,successLegend:0,gold:0,mana:0,essence:0,crystals:0,salvageCrystals:0,materials:{},ranks:{},battles:0};
  for(let i=0;i<samples;i++){
   const encounterRng=rngFor(seedFor('v4-reward',node.id,i)), lootRng=rngFor(seedFor('v4-reward-loot',node.id,i)), salvageRng=rngFor(seedFor('v4-salvage',node.id,i));
   const bag=[], runMaterials={};let yes=false,legend=false,runGold=0;
   for(const row of rows)for(let j=0;j<row.battles;j++){
    const foes=makeEncounter(d,node.id,row.floor,encounterRng,{boss:Boolean(row.lastBattleIsBoss&&j===row.battles-1)});
    const data=mode==='old'?base:d;
    const loot=rollBattleLoot(data,game,node.id,row.floor,foes,lootRng,{ruleSnapshot:snap,route:rows});
    totals.battles++;totals.gold+=loot.gold;runGold+=loot.gold;
    for(const {id,count} of loot.materials){
     add(totals.materials,id,count);add(runMaterials,id,count);
     if(id.startsWith('mana_star_'))totals.mana+=count;
     if(data.essenceDefs.has(id))totals.essence+=count;
     if(id===crystal)totals.crystals+=count;
    }
    for(const gear of loot.gear){
     totals.gear++;
     const def=definitionForInstance(data,gear);
     if(def.unique)continue;
     totals.common++;add(totals.ranks,gear.rarity,1);
     const high=RARITY_FIRST_IDS.indexOf(gear.rarity)>=3;
     if(high)totals.high++;
     let keep=false;
     if(def.slot==='weapon'&&def.kind==='sword'){
      totals.sword++;
      if(Object.hasOwn(gear.affixes,'STR')){
       totals.match++;
       if(high){totals.matchHigh++;yes=true;keep=true;}
       if(RARITY_FIRST_IDS.indexOf(gear.rarity)>=4){totals.matchLegend++;legend=true;}
      }
     }
     if(!keep)bag.push(gear);
    }
   }
   if(yes)totals.success++;
   if(legend)totals.successLegend++;
   if(mode!=='old')for(const roll of (bulkDismantleYield(d,bag).crystalRolls??[]))if(salvageRng()<roll.chance){totals.salvageCrystals++;add(runMaterials,roll.id,1);}
   if(process.env.RUN_ROWS==='1'&&mode!=='old')console.error(JSON.stringify({site:node.id,star,mode,i,yes,legend,gold:runGold,materials:runMaterials}));
  }
  console.log(JSON.stringify({site:node.id,star,theme:ADVENTURE_DESIGN_V4.sites[node.id][2],mode,samples,quote:{gold:quote.gold,materials:quote.materials},targetEssences,crystal,...totals}));
 }
}
