// B-7 native battle matrix on fixed, synthetic legal equipment. Magic stones
// for stock mode are crafted by actual quote/transaction from successful-settlement
// inventory; independently allocated per star, never called naturally acquired.
import assert from 'node:assert/strict';
import {appendFileSync,readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp,computeStats,gearDef,equipRecommended,equipmentRequiredLevel,canEquip} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill,capacity,usedCapacity} from '../../js/growth.js';
import {mintFixedEquipmentBatch,isFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {makeEncounter,makeWorldBountyOffer,floorRow} from '../../js/encounter.js';
import {createBattle} from '../../js/battle.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../../js/dungeon.js';
import {applyEnemyTacticsForRun} from '../../js/enemy-tactics-rollout.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot,magicStoneProgressStar,validateMagicStoneLoadout,equippedMagicStones} from '../../js/magic-stone-state.js';
import {magicStoneCatalog as catalog,magicStoneCapacity} from '../../js/magic-stone-catalog.js';
import {magicStoneContext} from '../../js/magic-stone-town.js';
import {quoteMagicStoneCraft,planMagicStoneCommand} from '../../js/magic-stone-transactions.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {rngFor} from '../../../sim/balance.mjs';

const d=await loadLiveData({fixedEquipmentPublicRelease:true});
assert(d.currentBattleOnly&&d.fixedEquipmentPublicRelease&&d.fixedEquipmentCatalog);
const stars=process.argv.slice(2).map(Number), draws=+(process.env.DRAWS??1),salt=+(process.env.SALT??33002),out=process.env.OUT;
const revised=process.env.NEW==='1',accuracies=(process.env.ACCURACIES??'1,.9,.8').split(',').map(Number);
const modes=(process.env.MODES??'none,stock').split(',');
const stock=process.env.STOCK?readFileSync(process.env.STOCK,'utf8').trim().split('\n').map(JSON.parse):[];
const pref={warrior:['attack','self_buff','passive'],knight:['ally_buff','party_buff','attack','passive'],thief:['attack','status','debuff','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],bard:['party_buff','ally_buff','cure','attack','passive'],black_mage:['attack','passive','debuff']};
function train(m){const p=pref[m.job]??['attack','heal','passive'];const priority=s=>s.isFinal?100:(p.includes(s.kind)?p.indexOf(s.kind)*5:30)+Math.min(4,s.stage??0);
 const skills=jobSkills(d,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
 for(let i=0;i<500;i++){const learn=skills.find(s=>!learnBlock(d,m,s));if(learn){learnAndEquipSkill(d,m,learn.id);continue;}const upgrade=skills.find(s=>!upgradeSkillBlock(d,m,s));if(upgrade){upgradeSkill(d,m,upgrade.id);continue;}break;}
 const max=capacity(d,m),used=usedCapacity(d,m);assert(used.actions<=max.actions&&used.passives<=max.passives);
}
function base(star){const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
 g.worldJourney.stones=d.worldRoutes.stones.filter(s=>s.entries?.every(k=>(d.worldRoutes.nodes.find(n=>n.key===k)?.rank??1)<=star)).map(s=>s.id);
 g.worldJourney.seen=d.worldRoutes.nodes.filter(n=>n.rank<=star&&!n.pending).map(n=>n.key);
 assert.equal(magicStoneProgressStar(d,g),star);
 for(const m of g.party){m.lv=star===12?120:star*10-5;m.ap=star*250;train(m);
  g.storage.gear=mintFixedEquipmentBatch(d.fixedEquipmentCatalog,g,d.fixedEquipmentCatalog.atStar(star).flatMap(x=>Array.from({length:x.category==='accessory'?2:1},()=>({id:x.id,quality:1}))));
  equipRecommended(d,g,m,{targetStar:star});assert(m.equip.weapon);assert(equipmentWeight(d,m).ok);
  for(const [s,x] of Object.entries(m.equip))if(x)assert(isFixedEquipmentGear(x)&&canEquip(d,m,s,x).ok);
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 }g.storage.gear=[];g.magicStoneV1=emptyMagicStoneState();return g;
}
const primary=[['atk_weapon_skill','atk_normal','atk_crit','proc_bleed','support_mp'],['proc_taunt','support_shield','support_buff','support_mp','atk_normal'],['proc_poison','status_rate','atk_normal','atk_weak','support_mp'],['support_heal','support_mp','support_shield','support_buff','atk_magic'],['support_buff','support_heal','support_mp','support_shield','atk_magic'],['atk_magic','support_mp','atk_res_pierce','elem_fire','support_buff']];
const catalogRows=d.worldRoutes.nodes.filter(n=>!n.pending);
const sumStock=(star)=>{
 const mats={};let gold=0,ids=new Set(),trips=0;
 // First successful trip per main dungeon and then one repeated trip at same star.
 for(const r of stock){const n=catalogRows.find(x=>x.id===r.site);if(!n||d.worldDiscovery.kindByKey[n.key]!=='main'||r.star>star||r.trial!==0||(!r.first&&r.star!==star))continue;
  for(const [k,v] of Object.entries(r.materials))mats[k]=(mats[k]??0)+v;
  gold+=r.saleScenarios?.['0.7']?.netGold??r.earnedGold;
  for(const id of r.enemyIds.flat())ids.add(id);trips++;
 }
 return {mats,gold:Math.max(0,gold),ids:[...ids],trips};
};
function withStock(original,star,mode){
 let g=structuredClone(original);const supply=sumStock(star);
 g.storage.materials=structuredClone(supply.mats);g.gold=supply.gold;g.catalog??={};g.catalog.monsters=[...new Set([...(g.catalog.monsters??[]),...supply.ids])];
 const paid=[];
 if(mode==='stock'&&stock.length===0)throw Error('Stock mode requires actual settlement rows');
 if(mode==='upper-pair'||mode==='upper-five'){
  assert(star===12&&revised);g.storage.materials={};g.gold=10000000;
 }
 if(mode!=='none')for(let i=0;i<g.party.length;i++){
  const level=g.party[i].lv,cap=magicStoneCapacity(revised?level:star);
  let room=cap,used=new Set();
  for(let s=0;s<(revised?5:4)&&room>0;s++){
   let chosen=null;
   const group=catalog.weaponGroup(gearDef(d,g.party[i].equip.weapon).kind);
   const effects=[...primary[i],...catalog.listEffects().filter(x=>!x.group_specific).map(x=>x.id)];
   const ranks=mode==='upper-five'?['low']:mode==='upper-pair'?(s===0?['high']:['mid']):['high','mid','low'];
   outer:for(const eid of effects){if(used.has(eid))continue;const def=catalog.effect(eid);if(!def)continue;
    for(const rank of ranks){
     const item=catalog.item(['gem',def.group_specific?group:'all',eid,rank].join('_'));if(!item||item.cost>room)continue;
     if(!revised&&item.unlockStar>star)continue;
     const ctx=magicStoneContext(d,g),recipe=ctx.recipes.get(item.itemId);if(!recipe)continue;
     for(let j=0;j<recipe.options.length;j++){
      let draft=structuredClone(g);
      if(mode.startsWith('upper'))for(const m of recipe.options[j])draft.storage.materials[m.id]=(draft.storage.materials[m.id]??0)+m.qty;
      let q;try{q=quoteMagicStoneCraft(draft,magicStoneContext(d,draft),{itemId:item.itemId,recipeIndex:j,qty:1});}catch{continue;}
      if(!q.affordable)continue;
      const rev=draft.magicStoneV1.revision;
      try{
       const made=planMagicStoneCommand(draft,magicStoneContext(d,draft),{type:'craft',itemId:item.itemId,recipeIndex:j,qty:1,requestId:'b7-craft-'+rev,expectedRevision:rev});
       const uid=made.result.uids[0],memberId=made.nextGame.party[i].id;
       const eq=planMagicStoneCommand(made.nextGame,magicStoneContext(d,made.nextGame),{type:'equip',uid,memberId,slotIndex:s,requestId:'b7-equip-'+(rev+1),expectedRevision:rev+1});
       g=eq.nextGame;chosen=item;paid.push({member:i,itemId:item.itemId,paid:q});break outer;
      }catch(e){if(!/容量|重複|排他|武器/.test(e.message))throw e;}
     }
    }
   }
   if(!chosen)break;room-=chosen.cost;used.add(chosen.effectId);
  }
 }
 for(const m of g.party){
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  const group=catalog.weaponGroup(gearDef(d,m.equip.weapon).kind);
  validateMagicStoneLoadout(equippedMagicStones(g,m.id),{...(revised?{level:m.lv}:{star,knownRaces:magicStoneContext(d,g).knownRaces}),group});
 }
 return {g,paid,supply:{trips:supply.trips,startingGold:supply.gold,startingMaterials:supply.mats,endingGold:g.gold,endingMaterials:g.storage.materials}};
}
const roles=['normal','strong','midboss','boss','bounty'];
function roleOf(es){return roles[Math.max(...es.map(e=>roles.indexOf(currentEncounterRole(d,e))))];}
function cells(star){
 const rows=[],ns=catalogRows.filter(n=>n.rank===star).sort((a,b)=>a.id.localeCompare(b.id));
 for(const n of ns)for(const row of d.dungeonFloors.filter(x=>x.dungeonId===n.id)){
  if(row.worldFixedEncounter||row.worldEncounter?.formation)for(let i=0;i<draws;i++){
   const seed=seedFor('magic-b7',salt,n.id,row.floor,i),es=makeEncounter(d,n.id,row.floor,rngFor(seed));rows.push({n,row,seed,es,role:roleOf(es),i});}
  for(const b of (n.bounties??[]).filter(x=>x.floors[0]===row.floor))for(let i=0;i<draws;i++){
   const seed=seedFor('magic-b7',salt,n.id,b.id,i),es=makeWorldBountyOffer(d,n.id,row,b,'all',rngFor(seed)).enemies;rows.push({n,row,seed,es,role:roleOf(es),i});}
 }
 return ['normal','boss','bounty'].flatMap(role=>Array.from({length:draws},(_,i)=>rows.find(r=>r.role===role&&r.i===i)).filter(Boolean));
}
function write(row){if(out)appendFileSync(out,JSON.stringify(row)+'\n');else console.log(JSON.stringify(row));}
const frozen=process.env.FIXTURE_INPUT?new Map(readFileSync(process.env.FIXTURE_INPUT,'utf8').trim().split('\n').map(x=>JSON.parse(x)).map(x=>[x.star,x.game])):null;
for(const star of stars){
 const original=frozen?.get(star)??base(star);
 if(process.env.FIXTURE_OUT)appendFileSync(process.env.FIXTURE_OUT,JSON.stringify({star,game:original})+'\n');
 if(process.env.FIXTURE_ONLY==='1')continue;
 for(const mode of modes){if(mode.startsWith('upper')&&star!==12)continue;const {g,paid,supply}=withStock(original,star,mode);
  write({kind:'fixture',star,mode,revised,paid,supply,gear:g.party.map(m=>({lv:m.lv,job:m.job,equip:m.equip,stones:equippedMagicStones(g,m.id)}))});
  for(const c of cells(star))for(const accuracy of accuracies){
   const team=structuredClone(g),enemies=structuredClone(c.es),ctx={...activeWorldEnemyCombatRules(d),dungeonId:c.n.id,floor:c.row.floor};
   applyEnemyTacticsForRun(ctx,enemies);applyScopedBossBasicAttacks(ctx,enemies);
   const b=createBattle(d,team,{enemies,seed:c.seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(d,team)??null,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(team)});
   let incoming=0,outgoing=0;const r=runBattle(d,team,b,c.seed,accuracy,'standard',{maxQuestions:300,onHit:e=>{if(e.target.side==='ally')incoming+=e.damage??0;else if(e.source?.side==='ally')outgoing+=e.damage??0;}});
   write({kind:'battle',star,mode,revised,role:c.role,site:c.n.id,floor:c.row.floor,seed:c.seed,accuracy,enemies:c.es.map(e=>e.monsterId),crafted:paid.length,incoming,outgoing,...r});
  }
 }
}
