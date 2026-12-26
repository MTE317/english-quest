// MAP1の実出現編成・戦闘報酬関数を用いた成功遠征の収支。勝率や所要時間ではない。
import { buildGameData } from '../../js/gamedata.js';
import { loadRaw, measureSupply } from '../monster-materials-v2/supply.mjs';
import { MemoryStorage, readJson, seededRng } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { GameSession } from '../../js/save.js';
import { afterBattle, chooseWorldBounty, startNextBattle, startRun } from '../../js/dungeon.js';
import { rollBattleLoot } from '../../js/loot.js';
import { aptitudeGrade, canEquip, gearDef } from '../../js/character.js';
import { dropRefreshPool, dropRefreshNamed } from '../../js/drop-refresh.js';
import { sellPrice } from '../../js/town.js';
import { bulkDismantleYield } from '../../js/workshop.js';

const sampleCount=Number(process.argv[2]??600);
if (!Number.isSafeInteger(sampleCount) || sampleCount<10) throw Error('試行は10以上');
const raw={...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
raw.balance.loot_refresh.active=true;
const data=buildGameData(raw);
const party=createNewGame(data,defaultPartySpecs(data)).party;
const grass='map1_grassland';
const rounds=[1,3,5,10];
const mean=(a,n)=>Number((a/n).toFixed(3));
const quantile=(a,p)=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length*p)-1];

function formations(dungeonId,n,seg=3) {
  const result=[];
  for(let i=0;i<n;i++){
    const s=new GameSession({storage:new MemoryStorage()});
    s.startNew(createNewGame(data,defaultPartySpecs(data)));
    // 井戸を既知にする。開始時の属性と戦闘処理は本編のまま。
    if (dungeonId==='map1_well') s.game.worldJourney.visited.push('02');
    if (dungeonId==='map2_sluice_ruins') s.game.worldJourney.stones.push('map_stone_2');
    startRun(data,s,{dungeonId,stoneId:'00',...(dungeonId==='map2_sluice_ruins'?{worldStoneId:'map_stone_2'}:{}),seed:(Math.imul(i+1,0x45d9f3b)>>>0),quizState:{asked:0}});
    const run=[];
    for(let j=0;j<seg;j++) {
      startNextBattle(data,s);
      if(s.run.state==='bounty_choice') chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
      run.push({floor:s.run.floor,enemies:s.run.battle.enemies});
      s.run.battle.enemies.forEach(e=>{e.hp=0;});
      s.run.battle.result='win';
      afterBattle(data,s);
    }
    result.push(run);
  }
  return result;
}
const snapshot={
  monsterMaterialDropVersion:data.monsterMaterialDrops.version,
  armorRulesGeneration:1,affixRulesGeneration:2,
};
const templates=formations(grass,160);
const wellTemplates=formations('map1_well',60);
const sumBy=(base,vals)=>{for(const [key,value] of Object.entries(vals))base[key]=(base[key]??0)+value;};
const snapshotTotals=Object.fromEntries(rounds.map(n=>[n,{}]));
const coverageTimes=[], equipTimes=[];
const incenseTallies=[{},{}];
const maxTrips=120;
const slots={weapon:['weapon'],shield:['offhand'],head:['head'],body:['body'],arm:['arm'],cloak:['cloak'],accessory:['accessory1','accessory2']};
const coverage = masks => {
  // dp counts only equips that can go to different members.
  let available=1n;
  for(const choices of masks) {
    const old=available;
    for(let taken=0;taken<64;taken++) if ((old>>(BigInt(taken)))&1n) {
      for(let j=0;j<6;j++) if ((choices&(1<<j))&&!(taken&(1<<j))) available|=1n<<BigInt(taken|(1<<j));
    }
    if ((available>>63n)&1n) return true;
  }
  return false;
};
const gearCache=new Map();
function meta(item){
  if(!gearCache.has(item.id)) {
    const def=gearDef(data,item);
    let h=0, able=false;
    for(let i=0;i<party.length;i++){
      const possible=(slots[def.slot]??[]).some(slot=>canEquip(data,party[i],slot,item).ok);
      able ||= possible;
      if(possible&&def.slot==='weapon'&&['S','A','B'].includes(aptitudeGrade(data,party[i].job,def))) h|=1<<i;
    }
    gearCache.set(item.id,{def,h,able});
  }
  return gearCache.get(item.id);
}
function loots(dungeonId,floors,rng,incense) {
  const game={party:[]};
  const cfg=incense?{...snapshot,dropIncense:data.items.get('drop_incense_sword_1').dropIncense}:snapshot;
  const route=data.dungeonFloors.filter(f=>f.dungeonId===dungeonId);
  return floors.map(({floor,enemies})=>rollBattleLoot(data,game,dungeonId,floor,enemies,rng,{ruleSnapshot:cfg,route}));
}

function inspect(rows) {
  const gear=rows.flatMap(l=>l.gear);
  const mana=rows.flatMap(l=>l.materials).filter(m=>m.id==='mana_star_1').reduce((a,m)=>a+m.count,0);
  const g={gear:gear.length, weapon:0, armor:0, other:0, equippedByAnyone:0, sellAllG:0, sellOnlyUnsuitableG:0,
    fragmentsAll:Object.values(bulkDismantleYield(data,gear).fragments).reduce((a,b)=>a+b,0),mana,battleG:rows.reduce((a,row)=>a+row.gold,0)};
  const masks=[];
  let swords=0, iron=0, ironHigh=0, gram=0;
  for (const item of gear) {
    const {def,h,able}=meta(item);
    g[def.slot==='weapon'?'weapon':['head','body','arm'].includes(def.slot)?'armor':'other']++;
    if(able)g.equippedByAnyone++;
    const sale=sellPrice(data,item);
    g.sellAllG+=sale;
    if(!able)g.sellOnlyUnsuitableG+=sale;
    if(def.slot==='weapon')masks.push(h);
    if(def.kind==='sword'&&def.slot==='weapon')swords++;
    if(def.id==='sword_t2'){iron++; if(Object.keys(item.affixes).length>=5)ironHigh++;}
    if(def.id==='u_well_maul')gram++;
  }
  return {g,masks,swords,iron,ironHigh,gram};
}
for(let s=0;s<sampleCount;s++){
  const rng=seededRng(Math.imul(s+11,2654435761));
  let count=0, exact=0, apt=0;
  const aggregate={}, masks=[];
  for(let r=1;r<=maxTrips;r++){
    const chosen=templates[Math.floor(rng()*templates.length)];
    const a=inspect(loots(grass,chosen,rng,false));
    if(r===1){
      const b=inspect(loots(grass,chosen,seededRng(Math.imul(s+999,2246822519)),true));
      [a,b].forEach((x,i)=>sumBy(incenseTallies[i],{swords:Number(x.swords>0),iron:Number(x.iron>0),iron5plus:Number(x.ironHigh>0),gears:x.g.gear,earnedMana:x.g.mana}));
    }
    sumBy(aggregate,a.g);
    if(rounds.includes(r))sumBy(snapshotTotals[r],{...aggregate,noGear:Number(!aggregate.gear)});
    count+=a.masks.length;
    if(!exact&&count>=6)exact=r;
    if(!apt){masks.push(...a.masks.filter(Boolean)); if (coverage(masks))apt=r;}
    if(r>=10&&exact&&apt)break;
  }
  equipTimes.push(exact||maxTrips+1);
  coverageTimes.push(apt||maxTrips+1);
}
const well={}, sluice={};
const sluiceTemplates=formations('map2_sluice_ruins',60,5);
for(let s=0;s<sampleCount;s++){
  const a=inspect(loots('map1_well',wellTemplates[s%wellTemplates.length],seededRng(Math.imul(s+31,1597334677)),false));
  sumBy(well,{...a.g,gram:a.gram});
  const fight=loots('map2_sluice_ruins',sluiceTemplates[s%sluiceTemplates.length],seededRng(Math.imul(s+911,1597334677)),false);
  const items=fight.flatMap(row=>row.gear);
  sumBy(sluice,{gear:items.length,weapon:items.filter(item=>gearDef(data,item).slot==='weapon').length,
    noGear:Number(!items.length),mana2:fight.flatMap(row=>row.materials).filter(m=>m.id==='mana_star_2').reduce((x,y)=>x+y.count,0),
    gold:fight.reduce((x,y)=>x+y.gold,0)});
}
const supply=measureSupply(data);
const grassSupply=supply.find(x=>x.id===grass&&x.season==='spring')??supply.find(x=>x.id===grass);
const blade=dropRefreshPool(data,1).find(x=>x.category==='weapon'&&x.kind==='sword');
const slots5plus=data.map1Crafting.affixQuality.slotWeights.slice(5).reduce((a,b)=>a+b,0)/100;
const awardWeighted=x=>Number((x/100).toFixed(4));
console.log(JSON.stringify({
  sampleCount,seededFormations:{grass:templates.length,well:wellTemplates.length},firstSeason:grassSupply.season,grassScheduledFights:grassSupply.battles,
  meanEnemyCount:mean(templates.flat().reduce((x,b)=>x+b.enemies.length,0),templates.length),
  party:party.map(x=>x.job),usefulWeapon:'装備可能で適性B以上。6人に別々に割り当てる',
  grass:Object.fromEntries(Object.entries(snapshotTotals).map(([r,obj])=>[r,Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,mean(v,sampleCount)]))])),
  travelForSix:{anyWeapon:{p50:quantile(equipTimes,.5),p90:quantile(equipTimes,.9)},gradeB:{p50:quantile(coverageTimes,.5),p90:quantile(coverageTimes,.9)},notCompletedWithin120:coverageTimes.filter(n=>n>maxTrips).length},
  swordIncense:incenseTallies.map((obj,i)=>({used:Boolean(i),manaSpent:i*10,
    ...Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,mean(v,sampleCount)]))})),
  conditionalPool:{swordNames:blade.defs.length,swordWithout:awardWeighted(blade.weight),
    swordWith:mean(blade.weight*10,100+blade.weight*9),slots5plus,
    ironAnd5SlotsWithout:awardWeighted(blade.weight)*slots5plus/blade.defs.length,
    ironAnd5SlotsWith:blade.weight*10/(100+blade.weight*9)*slots5plus/blade.defs.length},
  well:Object.fromEntries(Object.entries(well).map(([k,v])=>[k,mean(v,sampleCount)])),
  sluiceFirstFiveForcedWins:Object.fromEntries(Object.entries(sluice).map(([k,v])=>[k,mean(v,sampleCount)])),
  gramCandidates:dropRefreshNamed(data,'map1_well_keeper',1).map(x=>x.def.id),
},null,2));
