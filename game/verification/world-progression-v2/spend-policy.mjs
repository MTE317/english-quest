import { gearDef } from '../../js/character.js';
import { actionOptions } from '../../js/battle.js';
import { brew, canBrew, dismantle, enhance, enhanceQuote, enchant, facilityUpgrade } from '../../js/workshop.js';
import { enchantCost } from '../../js/enchantment-roll.js';
import { ENCHANT_POWDER_ID, enchantPowderCost, stonePayment, availableStones, dismantleFragment } from '../../js/workshop-materials.js';
import { conversionPreview, convertMaterials } from '../../js/essences.js';

/** Optional player spending scenario, not a change to live rules or prices. */
export function convertForBuilding(data,game){
  for(const group of conversionPreview(data,game)){
    const protectedRaw=group.sources.some(x=>data.materials.get(x.id)?.rank>=7)?2:0;
    const count=Math.max(0,Math.floor((group.total-protectedRaw)/data.essences.conversionCount));
    if(count)convertMaterials(data,game,{essenceId:group.id,count});
  }
}

/** Pick a learnable stone that an equipped main/offhand actually needs. */
export function chooseTrainingStone(data,game,stages){
  const missing=new Map(stages.map(s=>[s.id,0]));
  for(const member of game.party)for(const gear of [member.equip.weapon,member.equip.offhand]){
    if(!gear||gear.enh>=(gearDef(data,gear).star>=5?5:3))continue;
    const quote=enhanceQuote(data,game,gear);
    if(!quote?.unlocked||!missing.has(quote.stone.id))continue;
    const {stone}=quote;
    const shortage=Math.max(0,stone.count-availableStones(game,stone));
    missing.set(stone.id,missing.get(stone.id)+shortage);
  }
  return [...stages].reverse().sort((a,b)=>missing.get(b.id)-missing.get(a.id))[0];
}

const boostIds=/^buff_(str|mag|def|res|spd|crt)_[1-4]$/;
const delta=(before,after)=>Object.fromEntries([...new Set([...Object.keys(before),...Object.keys(after)])]
  .map(id=>[id,(after[id]??0)-(before[id]??0)]).filter(([,n])=>n));
const commonGear=new Set(['normal','common','uncommon']);

export function spendOnBuild(data,game,rng,{reserve,seenReforges,preferRank7Brew=false,salvagePolicy='warehouse'}){
  const protectedGold=Math.max(0,reserve), entryGold=game.gold;
  const budget=Math.floor(Math.max(0,game.gold-protectedGold)*.25);
  const events=[],blocked={}, byOp={}, stoneRefusals={};
  const canPay=price=>Number.isSafeInteger(price)&&price>=0&&game.gold-price>=protectedGold&&entryGold-game.gold+price<=budget;
  const decline=(op,why)=>{const key=op+':'+why;blocked[key]=(blocked[key]??0)+1;};
  const apply=(op,id,fn)=>{
    const gold=game.gold,before={...game.storage.materials};
    const outcome=fn(), paid=gold-game.gold;
    byOp[op]=(byOp[op]??0)+paid;
    events.push({op,id,paid,materials:delta(before,game.storage.materials),outcome});
  };

  // Keep equal/higher-tier pieces for the build. Discard at most eight
  // expendable non-unique pieces per visit after real gear assignment.
  const worn=game.party.flatMap(m=>Object.values(m.equip).filter(Boolean));
  const highest=Math.max(...worn.map(g=>gearDef(data,g).star),1);
  const salvage=game.storage.gear.filter(g=>commonGear.has(g.rarity)&&!g.crafted&&g.enh===0&&
    gearDef(data,g).star<=highest-2);
  // Try a different ordering of the same expendable pieces; do not
  // dismantle worn, same-tier or valuable gear, or change any yields.
  if(salvagePolicy==='needed'){
    const demand=new Map();
    for(const gear of game.party.flatMap(m=>[m.equip.weapon,m.equip.offhand]).filter(Boolean)){
      if(gear.enh>=(gearDef(data,gear).star>=5?5:3))continue;
      const quote=enhanceQuote(data,game,gear);
      if(quote?.unlocked)demand.set(quote.stone.id,(demand.get(quote.stone.id)??0)+quote.stone.count);
    }
    const value=gear=>{
      const stage=dismantleFragment(data,gear);
      return Math.max(0,(demand.get(stage.id)??0)-availableStones(game,stage));
    };
    for(let i=0;i<8&&salvage.length;i++){
      salvage.sort((a,b)=>value(b)-value(a)||a.uid-b.uid);
      const gear=salvage.shift();
      apply('salvage',gear.uid,()=>dismantle(data,game,gear));
    }
  }else for(const gear of salvage.slice(0,8))apply('salvage',gear.uid,()=>dismantle(data,game,gear));

  // One additional alchemy-facility investment when allowed. It competes for
  // the same discretionary budget as the actual consumables and reworking.
  const nextAlchemy=(game.facilities.alchemy??1)+1;
  const alchemyRank=data.facilityRanks.find(r=>Number(r.rank)===nextAlchemy);
  if(nextAlchemy<=7&&alchemyRank){
    if(canPay(Number(alchemyRank.invest_cost))){
      try {apply('alchemyFacility',nextAlchemy,()=>facilityUpgrade(data,game,'alchemy'));}
      catch(e){decline('alchemyFacility',e.message);}
    }else decline('alchemyFacility','budget');
  }

  const brewOne=(rank7Only=false)=>{
    const buffs=data.alchemyRecipes.filter(row=>boostIds.test(row.result)&&
    Number(row.workshop_rank)<=(game.facilities.alchemy??1)&&(game.items[row.result]??0)<2&&(!rank7Only||Number(row.workshop_rank)===7))
    .sort((a,b)=>Number(b.workshop_rank)-Number(a.workshop_rank)||a.id.localeCompare(b.id));
    const offer=buffs.find(row=>canPay(Number(row.gold))&&canBrew(data,game,row));
    if(offer){apply('brew',offer.result,()=>brew(data,game,offer));return true;}
    if(buffs.length)decline('brew',buffs.some(r=>canPay(Number(r.gold)))?'materials':'budget');
    return false;
  };
  const prioritized=preferRank7Brew&&brewOne(true);

  const prime=game.party.flatMap(m=>[m.equip.weapon,m.equip.offhand]).filter(Boolean)
    .sort((a,b)=>gearDef(data,b).star-gearDef(data,a).star||a.enh-b.enh||a.uid-b.uid);
  const qCandidates=prime.filter(g=>g.enh<(gearDef(data,g).star>=5?5:3));
  for(const gear of qCandidates.slice(0,4)){
    const quote=enhanceQuote(data,game,gear);
    if(!quote?.unlocked){decline('enhance','facility');continue;}
    if(!canPay(quote.price)){decline('enhance','budget');continue;}
    try {stonePayment(game,quote.stone);}
    catch(e){decline('enhance','stones');stoneRefusals[quote.stone.id]=(stoneRefusals[quote.stone.id]??0)+1;continue;}
    apply('enhance',gear.uid,()=>enhance(data,game,gear,rng));
  }

  // Rework each useful equipped item at most once. Don't draw effects before
  // choosing or bypass the powder/G cost. A refusal stays a refusal.
  const reforge=prime.find(g=>gearDef(data,g).star>=2&&!commonGear.has(g.rarity)&&!seenReforges.has(g.uid));
  if(reforge){
    const price=enchantCost(data,gearDef(data,reforge));
    if(!canPay(price))decline('enchant','budget');
    else if((game.storage.materials[ENCHANT_POWDER_ID]??0)<enchantPowderCost(data))decline('enchant','powder');
    else{
      try{apply('enchant',reforge.uid,()=>enchant(data,game,reforge,null,rng));seenReforges.add(reforge.uid);}
      catch(e){decline('enchant',e.message);}
    }
  }
  if(!prioritized)brewOne();
  return {events,blocked,byOp,budget,stoneRefusals};
}

/** One available party buff before attacking a boss, provided nobody is down. */
export function availableBossBuff(data,game,b){
  if(b.round!==1||!b.enemies.some(e=>e.boss||e.bounty)||game.party.some(m=>m.hp<=0))return null;
  const options=actionOptions(data,game,b,b.turn.i);
  const best=options.items.filter(o=>!o.reason&&boostIds.test(o.item.id))
    .sort((a,z)=>z.item.value-a.item.value||a.item.id.localeCompare(z.item.id))[0];
  return best?{type:'item',itemId:best.item.id,target:0}:null;
}
