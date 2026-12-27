// Reproducible organic campaign: real game session, discovery, battle, reward,
// settlement, earned AP, purchased consumables and stock-only gear operations.
// No level, gear, unlock or material injection. Policy is deterministic and
// imperfect, not an optimal playthrough. No optional arena/job changes.
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,existsSync,renameSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {worldEntries,worldDataForRun} from '../../js/world-journey.js';
import {discoveryCandidates} from '../../js/world-discovery.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown,returnItems} from '../../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {installAdventureRewardsV4} from '../../js/adventure-rewards-v4.js';
import {gearDef,canEquip,equipFromStorage,maxHp,equipmentRequiredLevel} from '../../js/character.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill} from '../../js/growth.js';
import {enhanceQuote,enhance,dismantle} from '../../js/workshop.js';
import {buyItem,itemShopStock,sellGear} from '../../js/town.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {buyGuildHabitat,habitatPrice,hasGuildHabitat} from '../../js/guild-habitat.js';
import {habitatRewardState,claimHabitatReward} from '../../js/guild-habitat-rewards.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {runBattle,seedFor,useInterBattleItems,emptyCost} from '../difficulty-step5/replay-combat.mjs';
import {rngFor,prepareNextBattle} from '../../../sim/balance.mjs';
const d=await loadLiveData();
d.balance.loot_refresh.adventureV4={enabled:true};
installAdventureRewardsV4(d);
const accuracy=Number(process.argv[2]??1), seedTag=process.argv[3]??'a';
const limit=Number(process.env.MAX_TRIPS??220), checkpoint=process.env.CHECKPOINT;
// Set ADVANCE_POLICY_AFTER to reproduce the exploratory run's initial conservative routing.
const adaptAt=Number(process.env.ADVANCE_POLICY_AFTER??0);
assert(accuracy>0&&accuracy<=1&&Number.isInteger(limit)&&limit>0&&Number.isInteger(adaptAt)&&adaptAt>=0);
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const session=new GameSession({storage:new Storage(),now:()=>1700000000000});
let trip=0,losses={},cooldowns={},last={},totals={battles:0,wins:0,defeats:0,retreats:0,clears:0,questions:0,correct:0,lootGold:0,shop:0,enhance:0,effects:0,habitat:0,claims:0,sales:0,gearLoot:0,dismantled:0,enhancements:0,paidEffects:0,materialLoot:{},materialSpend:{},materialDelta:{},itemUse:{},effectCounts:{}};
if(checkpoint&&existsSync(checkpoint)){const saved=JSON.parse(readFileSync(checkpoint,'utf8'));assert.equal(saved.accuracy,accuracy);assert.equal(saved.seedTag,seedTag);({trip,losses,cooldowns,last,totals}=saved);session.startNew(saved.game);}
else session.startNew(createNewGame(d,defaultPartySpecs(d)));
const add=(o,k,n)=>{o[k]=(o[k]??0)+n;};
const inc=(k,n)=>{totals[k]+=n;};
const diff=(before,after)=>{const result={};for(const k of new Set([...Object.keys(before),...Object.keys(after)])){const n=(after[k]??0)-(before[k]??0);if(n)result[k]=n;}return result;};
const materials=()=>({...session.game.storage.materials});
function recordSpend(before,after){for(const [k,n] of Object.entries(diff(before,after)))if(n<0)add(totals.materialSpend,k,-n);}
const pref={warrior:['attack','self_buff','passive'],knight:['ally_buff','party_buff','attack','passive'],thief:['attack','status','debuff','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],bard:['party_buff','ally_buff','cure','attack','passive'],black_mage:['attack','passive','debuff']};
function train(m){
 const p=pref[m.job]??['attack','heal','passive'];
 const priority=s=>s.isFinal?100:(p.includes(s.kind)?p.indexOf(s.kind)*5:30)+Math.min(4,s.stage??0);
 const skills=jobSkills(d,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
 for(let i=0;i<500;i++){const learn=skills.find(s=>!learnBlock(d,m,s));if(learn){learnAndEquipSkill(d,m,learn.id);continue;}const upgrade=skills.find(s=>!upgradeSkillBlock(d,m,s));if(upgrade){upgradeSkill(d,m,upgrade.id);continue;}break;}
}
const order=['weapon','body','offhand','head','arm','cloak','accessory1','accessory2'];
const preferredKind={warrior:'sword',knight:'spear',thief:'dagger',white_mage:'staff',bard:'instrument',black_mage:'tome'};
const rank=gear=>gear?gearDef(d,gear).star:0;
function score(m,slot,gear){
 if(!gear)return 0;
 const def=gearDef(d,gear),ri=Math.max(0,RARITY_FIRST_IDS.indexOf(gear.rarity));
 // Preserve starting weapon family so the learned loadout stays usable.
 if(slot==='weapon'&&def.kind!==preferredKind[m.job])return -Infinity;
 if(slot==='offhand'&&def.slot!=='shield')return -Infinity;
 const value=rank(gear)*100+ri*7+(gear.enh??0)*4;
 const bonus=Object.entries(gear.affixes??{}).reduce((n,[key,v])=>n+(['STR','MAG','MND','DEX','HP','DEF','RES','SPD','MP','CRT'].includes(key)?1:0)*Math.sqrt(Math.abs(Number(v)||0)),0);
 return value+bonus;
}
function equip(g){
 // Stock-only deterministic greedy policy. All mutations use the public transaction.
 // Lower-ranked armor may be swapped out if it frees weight for a weapon later.
 for(const slot of order){
  for(const m of [...g.party].sort((a,b)=>score(a,slot,a.equip[slot])-score(b,slot,b.equip[slot]))){
   const cur=m.equip[slot], baseline=score(m,slot,cur);
   const candidates=g.storage.gear.filter(gear=>score(m,slot,gear)>baseline&&equipmentRequiredLevel(gearDef(d,gear),d)<=m.lv)
    .sort((a,b)=>score(m,slot,b)-score(m,slot,a)||String(a.uid).localeCompare(String(b.uid)));
   const pick=candidates.find(gear=>canEquip(d,m,slot,gear).ok);
   if(pick)equipFromStorage(d,g,m,slot,pick.uid);
  }
 }
}
function clearBag(g,star,rng){
 // Keep the best two future/alternative pieces per slot-kind-weight band.
 const groups=new Map();
 for(const gear of g.storage.gear){
  const def=gearDef(d,gear),key=[def.slot,def.kind,def.weightClass??def.armorType??def.armorWeight??'',def.star].join('/');
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(gear);
 }
 const kept=new Set();
 for(const group of groups.values()){
  group.sort((a,b)=>RARITY_FIRST_IDS.indexOf(b.rarity)-RARITY_FIRST_IDS.indexOf(a.rarity)||(b.enh??0)-(a.enh??0)||String(a.uid).localeCompare(String(b.uid)));
  const def=gearDef(d,group[0]);
  const useful=def.slot!=='weapon'||Object.values(preferredKind).includes(def.kind);
  for(const gear of group.slice(0,useful&&rank(group[0])>=Math.max(1,star-1)?1:0))kept.add(gear.uid);
 }
 for(const gear of [...g.storage.gear]){
  if(kept.has(gear.uid))continue;
  if(g.gold<Math.max(1500,star*1000)&&rng()<.6){const old=g.gold;sellGear(d,g,gear.uid);inc('sales',g.gold-old);}
  else {dismantle(d,g,gear,rng);inc('dismantled',1);}
 }
}
function enhanceGear(g,star,rng){
 // Work in two rounds, prioritizing weapons, then armor. Reserve half the gold
 // for consumables; stop at +3 early and +5 from star 5. Materials never borrowed.
 const desired=star>=5?5:3, reserve=Math.max(1000,Math.round(g.gold*.5));
 for(let pass=0;pass<2;pass++)for(const slot of ['weapon','body','head','arm','offhand','accessory1','accessory2','cloak']){
  for(const m of g.party){
   const gear=m.equip[slot];if(!gear||rank(gear)<Math.max(1,star-1)||(gear.enh??0)>=desired)continue;
   const q=enhanceQuote(d,g,gear);if(!q?.unlocked||g.gold-q.price<reserve||q.mana?.missing)continue;
   const before={...g.storage.materials},gold=g.gold;
   try{enhance(d,g,gear,rng);inc('enhancements',1);inc('enhance',gold-g.gold);recordSpend(before,g.storage.materials);}
   catch(e){if(!/足り|不足|必要|上限/.test(e.message))throw e;}
  }
 }
}
function supplies(g,star){
 const stock=itemShopStock(d,g), budget=Math.floor(g.gold*.30);let spent=0;
 const targets=star<=2?{potion:4,ether:1,revive_salts:2,antidote:2,numb_remedy:1,wake_herb:1,throat_drop:1}
 :star<=5?{hi_potion:8,ether:4,hi_revive_salts:3,panacea:1,antidote:2}
 :star<=8?{x_potion:8,hi_ether:4,hi_revive_salts:4,panacea:2}
 :{elixir:8,x_ether:4,life_drop:4,panacea:3};
 for(const [id,want] of Object.entries(targets)){
  const price=stock.find(x=>x.item.id===id)?.price;if(!price)continue;
  const n=Math.min(want-(g.items[id]??0),Math.floor((budget-spent)/price));
  if(n<=0)continue;
  try{const old=g.gold;buyItem(d,g,id,n);spent+=old-g.gold;}catch(e){if(!/持てない|足りない/.test(e.message))throw e;}
 }
 inc('shop',spent);
}
function claimBooks(g){
 const rows=habitatRewardState(d,g).rows.filter(r=>r.complete&&!r.claimed);
 for(const r of rows){
  const old=g.gold;
  const awards=claimHabitatReward(d,g,r.key);inc('claims',g.gold-old);
  for(const a of awards)if(a.id!=='gold')add(totals.materialLoot,a.id,a.count);
 }
}
function siteChoice(g){
 const accessible=g.worldJourney.stones.flatMap(stone=>worldEntries(d,g,stone).map(node=>({stone,node})));
 const level=Math.min(...g.party.map(m=>m.lv)),avg=g.party.reduce((n,m)=>n+m.lv,0)/g.party.length;
 const equippedMin=Math.min(...g.party.map(m=>rank(m.equip.weapon)));
 const maxClear=Math.max(0,...accessible.filter(x=>g.cleared?.[x.node.id]>0).map(x=>x.node.rank));
 const rankCap=Math.max(1,Math.min(12,trip<adaptAt?Math.floor(level/10)+1:12,maxClear+1,equippedMin+1));
 const eligible=accessible.filter(({node})=>node.rank<=rankCap);
 assert(eligible.length);
 const viable=eligible.filter(({node})=>node.level<=avg+3&&!(cooldowns[node.id]>trip));
 const pool=viable.length?viable:eligible.filter(({node})=>!(cooldowns[node.id]>trip));
 const candidates=pool.length?pool:eligible;
 const points=({node})=>{
  const fresh=!(g.cleared?.[node.id]>0),main=d.worldDiscovery.kindByKey[node.key]==='main';
  const paths=discoveryCandidates(d,g,node,{bossDefeated:true}).filter(c=>c.conditions);
  const frontier=paths.some(c=>c.kind==='main'||c.kind==='region');
  const boss=Boolean(node.bossId||Object.keys(node.fixedBattles??{}).length);
  const powerPenalty=Math.max(0,node.level-avg+1)*28+(boss?Math.max(0,node.level+4-avg)*70:0)+(node.battles>=4&&avg<node.level+2?40:0);
  const defeated=losses[node.id]??0;
  // Chase visible main discovery rather than farm higher-star side routes indefinitely.
  return node.rank*100+(fresh&&main?75:0)+(frontier?110:0)+(fresh?20:0)
   -(trip>=adaptAt?Math.max(0,avg-node.level)*12:0)
   -powerPenalty-Math.min(6,defeated)*12-(last[node.id]===trip-1?8:0)-(boss&&!frontier&&!fresh?45:0);
 };
 return candidates.sort((a,b)=>points(b)-points(a)||(trip<adaptAt?a.node.level-b.node.level:b.node.level-a.node.level)||a.node.id.localeCompare(b.node.id))[0];
}
function selection(g,node){
 const ctx=adventureContextV4(d,g,node.id), desired=[];
 const weakest=[...g.party].sort((a,b)=>score(a,'weapon',a.equip.weapon)-score(b,'weapon',b.equip.weapon)||a.lv-b.lv)[0],kind=preferredKind[weakest.job];
 const tough=!(g.cleared?.[node.id]>0)&&(node.level>=Math.min(...g.party.map(m=>m.lv))||losses[node.id]>0);
 if(tough)desired.push({key:'offense',target:'physical'});
 if(kind&&(rank(weakest.equip.weapon)<node.rank||RARITY_FIRST_IDS.indexOf(weakest.equip.weapon?.rarity??'common')<2))desired.push({key:'precise',target:{category:'weapon',kind}});
 else desired.push({key:'search',target:{category:'weapon'}});
 if(g.cleared?.[node.id]>0)desired.push({key:'rarity'});
 desired.push({key:'enchant',target:weakest.job==='black_mage'?'MAG':weakest.job==='white_mage'?'MND':weakest.job==='thief'?'DEX':'STR'});
 let chosen=[],quote=quoteAdventureEffectsV4(g,ctx,[]);
 for(const entry of desired){
  if(chosen.length===3)break;
  try{
   const q=quoteAdventureEffectsV4(g,ctx,[...chosen,entry]);
   if(q.gold>g.gold*.18||Object.values(q.materials).some(x=>x<0))continue;
   // Reserve two magic essences/mana where possible for paid enhancements.
   if(Object.entries(q.materials).some(([id,n])=>id.startsWith('mana_star_')&&(g.storage.materials[id]??0)-n<1))continue;
   chosen.push(entry);quote=q;
  }catch(e){if(!/不足|がない|ありません|指定|対象|消費|候補/.test(e.message))throw e;}
 }
 return {chosen,quote};
}
function persist(){if(checkpoint){const tmp=`${checkpoint}.tmp`;writeFileSync(tmp,JSON.stringify({accuracy,seedTag,trip,losses,cooldowns,last,totals,game:session.game}));renameSync(tmp,checkpoint);}}
function status(){
 const g=session.game;const reached=Math.max(0,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank));
 return {reached,lvs:g.party.map(m=>m.lv),gold:g.gold,weapon:g.party.map(m=>({star:rank(m.equip.weapon),rarity:m.equip.weapon?.rarity,enh:m.equip.weapon?.enh})),materials:materials(),discovered:g.worldJourney.seen.length,regions:g.worldJourney.stones.length};
}
for(;trip<limit;){
 const g=session.game,rng=rngFor(seedFor('campaign-policy',seedTag,trip));
 const firstGold=g.gold, firstMat=materials();
 g.party.forEach(train);equip(g);
 const {stone,node}=siteChoice(g);const star=node.rank;
 clearBag(g,star,rng);enhanceGear(g,star,rng);supplies(g,star);recoverTownParty(d,g);
 // Buy dungeon info only with modest exposure to preserve the shop budget.
 const book=habitatPrice(d,node.id);
 if(book&&!hasGuildHabitat(g,node.id)&&book<=g.gold*.15){buyGuildHabitat(d,g,node.id);inc('habitat',book);}
 claimBooks(g);
 const {chosen,quote}=selection(g,node);const before=materials();
 const seed=seedFor('campaign-battle',seedTag,trip,node.id);
 startRun(d,session,{dungeonId:node.id,stoneId:'00',worldStoneId:stone,seed,adventureSelection:chosen,adventureQuote:quote});
 inc('effects',quote.gold);inc('paidEffects',chosen.length);recordSpend(before,materials());for(const e of chosen)add(totals.effectCounts,e.key,1);
 let q=0,correct=0,won=0,battles=0,outcome='incomplete',lootGold=0,used={},maxBattle=0;
 while(session.run){
  if(session.run.state==='cleared'){returnToTown(d,session);outcome='clear';inc('clears',1);break;}
  if(session.run.state==='loot'){flushPendingLoot(d,session);continue;}
  if(session.run.state==='return_point'){continueRun(session);continue;}
  if(session.run.state==='bounty_choice'){chooseWorldBounty(d,session,'skip',session.run.bountyEncounter.instanceId);continue;}
  assert.equal(session.run.state,'ready');
  if(battles&&!session.run.battle){
   const prior={...session.game.items},cost=emptyCost();
   if(session.game.party.some(m=>m.hp<maxHp(d,m)*.55||m.persist?.length))autoRecover(d,session.game,{maxSteps:8,useItems:false});
   useInterBattleItems(d,session.game,'standard',cost,maxHp);prepareNextBattle(d,session.game);
   for(const [id,n] of Object.entries(diff(prior,session.game.items)))if(n<0)add(used,id,-n);
   // Return feather when only two members are standing or the whole party has
   // dangerously low HP. This is an actual paid inventory item, not free escape.
   if(session.game.party.filter(m=>m.hp>0).length<=2&&returnItems(d,session.game,session.run).includes('return_feather')){
    returnToTown(d,session,'return_feather');add(used,'return_feather',1);outcome='retreat';inc('retreats',1);break;
   }
  }
  if(!session.run.battle)startNextBattle(d,session);
  if(session.run.state==='bounty_choice')continue;
  const battle=session.run.battle,bd=worldDataForRun(d,session.run);
  assert(battle);
  const battleSeed=seedFor(seed,battles,battle.enemies.map(e=>e.monsterId).join(','));
  const result=runBattle(bd,session.game,battle,battleSeed,accuracy,'standard',{maxQuestions:180});
  q+=result.questions;correct+=result.correct;battles++;maxBattle=Math.max(maxBattle,result.questions);inc('battles',1);inc('questions',result.questions);inc('correct',result.correct);
  for(const [id,n] of Object.entries(result.itemCounts))add(used,id,n);
  if(result.outcome==='timeout'){
   // Do not fabricate a native loss. A verification watchdog aborts this run
   // and reports the unresolved state rather than awarding or settling loot.
   console.log(JSON.stringify({type:'blocked',trip,site:node.id,star,accuracy,reason:'battle question watchdog',q,correct,battles,won,...status()}));
   process.exit(2);
  }
  const settlement=afterBattle(d,session);
  if(result.outcome!=='win'){outcome=result.outcome;inc('defeats',1);break;}
  assert.equal(settlement.result,'win');inc('wins',1);won++;
  const loot=settlement.loot;
  if(loot){inc('lootGold',loot.gold);lootGold+=loot.gold;inc('gearLoot',loot.gear.length);for(const {id,count} of loot.materials)add(totals.materialLoot,id,count);}
  if(session.run?.pendingLoot?.length)flushPendingLoot(d,session);
 }
 assert.equal(session.run,null);
 for(const [id,n] of Object.entries(used))add(totals.itemUse,id,n);
 if(outcome!=='clear'){losses[node.id]=(losses[node.id]??0)+1;cooldowns[node.id]=trip+Math.min(8,2+losses[node.id]);}
 else losses[node.id]=0;
 last[node.id]=trip;
 const matDelta=diff(firstMat,materials());for(const [id,n] of Object.entries(matDelta))add(totals.materialDelta,id,n);
 trip++;
 const s=status();
 console.log(JSON.stringify({type:'trip',trip,accuracy,site:node.id,star,outcome,q,correct,battles,won,maxBattle,lootGold,spentEffects:quote.gold,effects:chosen.map(e=>e.key),goldDelta:s.gold-firstGold,itemUse:used,materialDelta:matDelta,...s}));
 persist();
 if(s.reached===12)break;
}
console.log(JSON.stringify({type:'summary',accuracy,seedTag,trip,...status(),totals,complete:status().reached===12}));
