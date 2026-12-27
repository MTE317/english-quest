// Reproducible organic campaign: real game session, discovery, battle, reward,
// settlement, earned AP, purchased consumables and stock-only gear operations.
// No level, gear, unlock or material injection. Policy is deterministic and
// imperfect, not an optimal playthrough. Optional job changes are performed
// by the separate native job probe before resuming the saved campaign.
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,existsSync,renameSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {worldEntries,worldDataForRun} from '../../js/world-journey.js';
import {discoveryCandidates} from '../../js/world-discovery.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown,returnItems,isBossBattle,updateAdventureCombatV4} from '../../js/dungeon.js';
import {adventureBand,adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {installAdventureRewardsV4} from '../../js/adventure-rewards-v4.js';
import {gearDef,canEquip,equipFromStorage,equipRecommended,maxHp,equipmentRequiredLevel} from '../../js/character.js';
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
const d=await loadLiveData({adventureV4:false});
d.balance.loot_refresh.adventureV4={enabled:true};
installAdventureRewardsV4(d);
const accuracy=Number(process.argv[2]??1), seedTag=process.argv[3]??'a';
const limit=Number(process.env.MAX_TRIPS??220), checkpoint=process.env.CHECKPOINT;
// Set ADVANCE_POLICY_AFTER to reproduce the exploratory run's initial conservative routing.
const adaptAt=Number(process.env.ADVANCE_POLICY_AFTER??0);
// Experimental spending policy: hold enough band-matching mana for two
// adventure slots, rather than letting enhancements exhaust the balance.
const policy=process.env.CAMPAIGN_POLICY??'baseline';
const tactics=process.env.CAMPAIGN_TACTICS??'standard';
assert(['baseline','reserve'].includes(policy)&&['standard','adaptive','prepared','scout'].includes(tactics));
const prepared=['prepared','scout'].includes(tactics);
const scout=tactics==='scout';
// Optional repeated scouting until the next-star weapon coverage is adequate.
// Default one trip retains the earlier verification policy.
const scoutLimit=Number(process.env.CAMPAIGN_SCOUT_LIMIT??1);
assert(Number.isSafeInteger(scoutLimit)&&scoutLimit>=1&&scoutLimit<=8);
const needsScout=(g,star)=>scout&&(totals.scoutsByStar?.[star]??0)<scoutLimit&&
  (scoutLimit===1||g.party.filter(m=>rank(m.equip.weapon)>=star).length<5);
const advancedTactics=tactics!=='standard';
// Stock-only faster heuristic for the long-running progression check. Prefer
// a farm at the highest cleared star, postpone advancing until its gear can
// be equipped, and avoid spending on low-value farming expeditions.
const progression=process.env.CAMPAIGN_PROGRESSION==='1';
const recommendationEvery=Number(process.env.CAMPAIGN_RECOMMEND_EVERY??1);
const earlyAdvanceMargin=Number(process.env.CAMPAIGN_EARLY_ADVANCE_MARGIN??0);
const repeatClearedRank=process.env.CAMPAIGN_REPEAT_CLEARED_RANK==='1';
assert(Number.isSafeInteger(earlyAdvanceMargin)&&earlyAdvanceMargin>=0&&earlyAdvanceMargin<=5);
assert(Number.isSafeInteger(recommendationEvery)&&recommendationEvery>=1);
const manaBands=[[1,2],[3,4],[5,8],[9,12]];
function preservesAdventureMana(g,star,payment){
 const band=adventureBand(star),[lo,hi]=manaBands[band],reserve=band===0?3:5;
 const ids=Array.from({length:hi-lo+1},(_,i)=>'mana_star_'+(lo+i));
 const used=ids.reduce((n,id)=>n+(payment?.[id]??0),0);
 const stock=ids.reduce((n,id)=>n+(g.storage.materials[id]??0),0);
 return used===0||stock-used>=reserve;
}
assert(accuracy>0&&accuracy<=1&&Number.isInteger(limit)&&limit>0&&Number.isInteger(adaptAt)&&adaptAt>=0);
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const session=new GameSession({storage:new Storage(),now:()=>1700000000000});
let trip=0,losses={},cooldowns={},last={},jobProbe=null,totals={battles:0,wins:0,defeats:0,retreats:0,clears:0,questions:0,correct:0,lootGold:0,shop:0,enhance:0,effects:0,habitat:0,claims:0,sales:0,gearLoot:0,dismantled:0,enhancements:0,paidEffects:0,materialLoot:{},materialSpend:{},materialDelta:{},itemUse:{},effectCounts:{}};
if(checkpoint&&existsSync(checkpoint)){const saved=JSON.parse(readFileSync(checkpoint,'utf8'));assert.equal(saved.accuracy,accuracy);assert.equal(saved.seedTag,seedTag);({trip,losses,cooldowns,last,totals}=saved);jobProbe=saved.jobProbe??null;session.startNew(saved.game);}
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
// A legitimate job probe can change the equipped weapon family. Keep that
// family legal for subsequent stock-only equipment policy and skill loadout.
for(const m of session.game.party)if(!preferredKind[m.job]&&m.equip.weapon)preferredKind[m.job]=gearDef(d,m.equip.weapon).kind;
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
 if(prepared&&trip%recommendationEvery===0){
  const maxClear=Math.max(1,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank));
  const targetStar=Math.min(12,maxClear+1);
  const armorWeight=m=>['body','head','arm'].reduce((n,slot)=>n+rank(m.equip[slot])*(slot==='body'?3:1),0);
  // The actual player-facing recommendation considers legal weight swaps,
  // role stats, passive/skill availability and the target-star gear gap.
  for(const m of [...g.party].sort((a,b)=>armorWeight(a)-armorWeight(b))){
   equipRecommended(d,g,m,{targetStar});
   if(m.equip.weapon)preferredKind[m.job]=gearDef(d,m.equip.weapon).kind;
  }
  return;
 }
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
  const useful=prepared||def.slot!=='weapon'||Object.values(preferredKind).includes(def.kind);
  for(const gear of group.slice(0,useful&&rank(group[0])>=Math.max(1,star-1)?1:0))kept.add(gear.uid);
 }
 for(const gear of [...g.storage.gear]){
  if(kept.has(gear.uid))continue;
  if(g.gold<(prepared?Math.max(5000,star*2300):Math.max(1500,star*1000))&&rng()<.6){const old=g.gold;sellGear(d,g,gear.uid);inc('sales',g.gold-old);}
  else {dismantle(d,g,gear,rng);inc('dismantled',1);}
 }
}
function enhanceGear(g,star,rng){
 // Work in two rounds, prioritizing weapons, then armor. Reserve half the gold
 // for consumables; stop at +3 early and +5 from star 5. Materials never borrowed.
 const desired=star>=5?5:3, reserve=prepared?Math.max(3500,Math.round(g.gold*.72)):Math.max(1000,Math.round(g.gold*.5));
 for(let pass=0;pass<2;pass++)for(const slot of ['weapon','body','head','arm','offhand','accessory1','accessory2','cloak']){
  for(const m of g.party){
   const gear=m.equip[slot];if(!gear||rank(gear)<Math.max(1,star-1)||(gear.enh??0)>=desired||(prepared&&!['weapon','body'].includes(slot)))continue;
   const q=enhanceQuote(d,g,gear);if(!q?.unlocked||g.gold-q.price<reserve||q.mana?.missing)continue;
   if(policy==='reserve'&&!preservesAdventureMana(g,star,q.mana?.payment))continue;
   const before={...g.storage.materials},gold=g.gold;
   try{enhance(d,g,gear,rng);inc('enhancements',1);inc('enhance',gold-g.gold);recordSpend(before,g.storage.materials);}
   catch(e){if(!/足り|不足|必要|上限/.test(e.message))throw e;}
  }
 }
}
function supplies(g,star){
 const stock=itemShopStock(d,g), budget=Math.floor(g.gold*(prepared&&star>=3?.45:.30));let spent=0;
 const targets=prepared&&star>=3&&star<=5?{ether:3,potion:5,revive_salts:2,hi_potion:4,hi_revive_salts:1,panacea:1}:star<=2?{potion:4,ether:1,revive_salts:2,antidote:2,numb_remedy:1,wake_herb:1,throat_drop:1}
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
 const weaponRanks=g.party.map(m=>rank(m.equip.weapon)).sort((a,b)=>a-b);
 const naturalRankCap=Math.max(1,Math.min(12,trip<adaptAt?Math.floor(level/10)+1:12,maxClear+1,
  (progression?weaponRanks[1]:equippedMin)+1,progression?Math.floor((level+(weaponRanks[1]>=maxClear?earlyAdvanceMargin:0))/10)+1:12));
 // A previously cleared rank is legitimate repeatable content. Do not stall
 // below its equipment requirement solely because the party has not equipped
 // its dropped gear yet. The one-star weapon limit still applies.
 const rankCap=repeatClearedRank?Math.max(naturalRankCap,Math.min(maxClear,weaponRanks[1]+1)):naturalRankCap;
 const eligible=accessible.filter(({node})=>node.rank<=rankCap);
 assert(eligible.length);
 const viable=eligible.filter(({node})=>node.level<=avg+3&&!(cooldowns[node.id]>trip));
 const pool=viable.length?viable:eligible.filter(({node})=>!(cooldowns[node.id]>trip));
 let candidates=pool.length?pool:eligible;
 if(advancedTactics){
  // Rebuild a small reserve on a known successful route after expensive
  // defeats, rather than repeatedly attempting frontier bosses while broke.
  const affordableFarm=eligible.filter(x=>(g.cleared?.[x.node.id]??0)>0&&!(cooldowns[x.node.id]>trip));
  const threshold=needsScout(g,maxClear+1)?Math.max(9500,(maxClear+1)*2300):prepared?Math.max(5000,(maxClear+1)*2300):Math.max(2800,maxClear*1300);
  if(g.gold<threshold&&affordableFarm.length)candidates=affordableFarm;
  else if(progression&&rankCap<=maxClear&&affordableFarm.length)candidates=affordableFarm;
  else if(scout&&g.gold>=threshold){
   // Once the budget is ready, actually attempt the next visible rank.
   // Otherwise the long frontier penalty can trap the policy in safe farms.
   const higher=viable.filter(x=>x.node.rank===maxClear+1);
   if(higher.length)candidates=higher;
  }
 }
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
   -(prepared?node.battles*32+Object.keys(node.fixedBattles??{}).length*38:0)
   -powerPenalty-Math.min(6,defeated)*(advancedTactics?55:12)-(last[node.id]===trip-1?8:0)-(boss&&!frontier&&!fresh?45:0);
 };
 if(progression&&candidates.some(x=>g.cleared?.[x.node.id]>0)&&
  !candidates.some(x=>x.node.rank>maxClear)){
  const known=candidates.filter(x=>g.cleared?.[x.node.id]>0);
  // Keep exploring uncompleted frontier nodes if an actual discovery is
  // needed, rather than trapping play in a previously cleared side route.
  const frontier=candidates.filter(({node})=>!(g.cleared?.[node.id]>0)&&
   discoveryCandidates(d,g,node,{bossDefeated:true}).some(c=>c.conditions&&(c.kind==='main'||c.kind==='region')));
  if(rankCap>maxClear&&frontier.length&&g.gold>=Math.max(7000,maxClear*2300))candidates=frontier;
  else if(known.length){const top=Math.max(...known.map(x=>x.node.rank));candidates=known.filter(x=>x.node.rank===top);}
 }
 return candidates.sort((a,b)=>points(b)-points(a)||(trip<adaptAt?a.node.level-b.node.level:b.node.level-a.node.level)||a.node.id.localeCompare(b.node.id))[0];
}
function selection(g,node){
 const ctx=adventureContextV4(d,g,node.id), desired=[];
 if(progression&&g.cleared?.[node.id]>0&&g.gold<Math.max(12000,node.rank*2800))
  return {chosen:[],quote:quoteAdventureEffectsV4(g,ctx,[])};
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
   // Keep one of each applicable resource for paid enhancements where possible.
   if(policy==='baseline'&&Object.entries(q.materials).some(([id,n])=>id.startsWith('mana_star_')&&(g.storage.materials[id]??0)-n<1))continue;
   chosen.push(entry);quote=q;
  }catch(e){if(!/不足|がない|ありません|指定|対象|消費|候補/.test(e.message))throw e;}
 }
 return {chosen,quote};
}
// After three battles, offensive effects expire. Use the native field
// quote/payment transaction to buy combat support *before a known boss*.
// Never use unbanked combat reward G as the budget.
function refreshBossEffect(){
 const g=session.game,run=session.run;
 if(!advancedTactics||run.battle||!isBossBattle(d,run))return 0;
 if(Object.values(run.incense??{}).some(x=>x.battles>0&&x.key.startsWith('odmg:')))return 0;
 const slot=['combat','combat2','combat3'].find(k=>!run.adventureLockedSlotsV4?.includes(k)&&!(run.incense?.[k]?.battles>0));
 if(!slot)return 0;
 const entry={key:'offense',target:'physical'};
 let quote;
 try{quote=quoteAdventureEffectsV4(g,adventureContextV4(d,g,run.dungeonId),[entry]);}
 catch(e){if(/不足/.test(e.message))return 0;throw e;}
 const savedGold=Math.max(0,run.snapshot.gold-(run.adventurePaidV4?.gold??0));
 if(quote.gold>Math.min(g.gold,savedGold)*.30)return 0;
 const before=materials();
 updateAdventureCombatV4(d,session,slot,entry,quote);
 inc('effects',quote.gold);inc('paidEffects',1);recordSpend(before,materials());add(totals.effectCounts,'offense_refresh',1);
 return quote.gold;
}
function persist(){if(checkpoint){const tmp=`${checkpoint}.tmp`;writeFileSync(tmp,JSON.stringify({accuracy,seedTag,trip,losses,cooldowns,last,totals,jobProbe,game:session.game}));renameSync(tmp,checkpoint);}}
function status(){
 const g=session.game;const reached=Math.max(0,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank));
 return {reached,lvs:g.party.map(m=>m.lv),gold:g.gold,weapon:g.party.map(m=>({star:rank(m.equip.weapon),rarity:m.equip.weapon?.rarity,enh:m.equip.weapon?.enh})),materials:materials(),discovered:g.worldJourney.seen.length,regions:g.worldJourney.stones.length};
}
for(;trip<limit;){
 const g=session.game,rng=rngFor(seedFor('campaign-policy',seedTag,trip));
 const firstGold=g.gold, firstMat=materials();
 g.party.forEach(train);equip(g);
 const {stone,node}=siteChoice(g);const star=node.rank;
 clearBag(g,star,rng);
 const clearedStar=Math.max(0,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank));
 let scoutPlan=star>clearedStar&&needsScout(g,star);
 if(scoutPlan&&!(g.items.return_feather>0)){
  const price=itemShopStock(d,g).find(x=>x.item.id==='return_feather')?.price;
  if(!price||g.gold-price<2500)scoutPlan=false;
  else{const old=g.gold;buyItem(d,g,'return_feather',1);inc('shop',old-g.gold);add(totals,'featherSpend',old-g.gold);}
 }
 enhanceGear(g,star,rng);supplies(g,star);recoverTownParty(d,g);
 // Buy dungeon info only with modest exposure to preserve the shop budget.
 const book=habitatPrice(d,node.id);
 if(book&&!hasGuildHabitat(g,node.id)&&book<=g.gold*.15){buyGuildHabitat(d,g,node.id);inc('habitat',book);}
 claimBooks(g);
 const {chosen,quote}=selection(g,node);const before=materials();
 const seed=seedFor('campaign-battle',seedTag,trip,node.id);
 startRun(d,session,{dungeonId:node.id,stoneId:'00',worldStoneId:stone,seed,adventureSelection:chosen,adventureQuote:quote});
 inc('effects',quote.gold);inc('paidEffects',chosen.length);recordSpend(before,materials());for(const e of chosen)add(totals.effectCounts,e.key,1);
 let q=0,correct=0,won=0,battles=0,outcome='incomplete',lootGold=0,used={},maxBattle=0,fieldGold=0,diagnostics=[];
 while(session.run){
  if(session.run.state==='cleared'){returnToTown(d,session);outcome='clear';inc('clears',1);break;}
  if(session.run.state==='loot'){flushPendingLoot(d,session);continue;}
  if(session.run.state==='return_point'){continueRun(session);continue;}
  if(session.run.state==='bounty_choice'){chooseWorldBounty(d,session,'skip',session.run.bountyEncounter.instanceId);continue;}
  assert.equal(session.run.state,'ready');
  // A planned scouting expedition legitimately banks earned higher-star gear
  // before a frontier boss using a purchased return feather. Bounded per star;
  // do not label this as a clear or grant any unlock.
  if(scoutPlan&&!session.run.battle&&won>=2&&
    session.run.backpack?.gear?.some(item=>rank(item)>=star)&&returnItems(d,session.game,session.run).includes('return_feather')){
   returnToTown(d,session,'return_feather');add(used,'return_feather',1);outcome='scout';inc('retreats',1);
   add(totals,'scouts',1);add(totals.scoutsByStar??={},star,1);break;
  }
  if(battles&&!session.run.battle){
   const prior={...session.game.items},cost=emptyCost();
   const boss=isBossBattle(d,session.run);
   if(advancedTactics&&boss)autoRecover(d,session.game,{maxSteps:12,useItems:true});
   else if(tactics==='standard'&&session.game.party.some(m=>m.hp<maxHp(d,m)*.55||m.persist?.length))autoRecover(d,session.game,{maxSteps:8,useItems:false});
   useInterBattleItems(d,session.game,'standard',cost,maxHp);prepareNextBattle(d,session.game);
   for(const [id,n] of Object.entries(diff(prior,session.game.items)))if(n<0)add(used,id,-n);
   // Return feather when only two members are standing or the whole party has
   // dangerously low HP. This is an actual paid inventory item, not free escape.
   if(session.game.party.filter(m=>m.hp>0).length<=2&&returnItems(d,session.game,session.run).includes('return_feather')){
    returnToTown(d,session,'return_feather');add(used,'return_feather',1);outcome='retreat';inc('retreats',1);break;
   }
  }
  if(!session.run.battle){fieldGold+=refreshBossEffect();startNextBattle(d,session);}
  if(session.run.state==='bounty_choice')continue;
  const battle=session.run.battle,bd=worldDataForRun(d,session.run);
  assert(battle);
  const battleSeed=seedFor(seed,battles,battle.enemies.map(e=>e.monsterId).join(','));
  const result=runBattle(bd,session.game,battle,battleSeed,accuracy,'standard',{maxQuestions:180,...(advancedTactics?{priorityDiagnostic:{guardOnVisibleWarning:true}}:{})});
  if(advancedTactics)diagnostics.push({boss:battle.enemies.some(e=>e.boss),outcome:result.outcome,questions:result.questions,hpBefore:result.hpBefore,hpMax:result.hpMax,mpBefore:result.mpBefore,mpMax:result.mpMax,endingKnockouts:result.endingKnockouts});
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
 if(outcome!=='clear'&&outcome!=='scout'){losses[node.id]=(losses[node.id]??0)+1;cooldowns[node.id]=trip+Math.min(8,2+losses[node.id]);}
 else if(outcome==='clear')losses[node.id]=0;
 last[node.id]=trip;
 const matDelta=diff(firstMat,materials());for(const [id,n] of Object.entries(matDelta))add(totals.materialDelta,id,n);
 trip++;
 const s=status();
 console.log(JSON.stringify({type:'trip',trip,accuracy,policy,tactics,progression,recommendationEvery,earlyAdvanceMargin,repeatClearedRank,site:node.id,star,outcome,q,correct,battles,won,maxBattle,lootGold,spentEffects:quote.gold+fieldGold,fieldGold,effects:[...chosen.map(e=>e.key),...(fieldGold?['offense_refresh']:[])],...(advancedTactics?{diagnostics}:{}),goldDelta:s.gold-firstGold,itemUse:used,materialDelta:matDelta,...s}));
 persist();
 if(s.reached===12)break;
}
console.log(JSON.stringify({type:'summary',accuracy,seedTag,policy,tactics,trip,...status(),totals,complete:status().reached===12}));
