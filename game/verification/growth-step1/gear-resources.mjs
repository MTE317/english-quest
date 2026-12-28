// Verification only; no writes to runtime data.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,formations,profiles} from '../star-winrate/measure.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {gearDef,makeGear} from '../../js/character.js';
import {definitionWeight} from '../../js/equipment-weight.js';
import {canCraft,enhanceQuote} from '../legacy-adventure-v3/workshop.js';
import {enchantCost} from '../../js/enchantment-roll.js';
import {enchantPowderCost,starStoneId} from '../../js/workshop-materials.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {rollBattleLoot} from '../../js/loot.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {rngFor} from '../../../sim/balance.mjs';

const d=await loadLiveData();
const tries=Number(process.argv[2]??48), horizon=Number(process.argv[3]??250);
assert(Number.isInteger(tries)&&tries>0&&Number.isInteger(horizon)&&horizon>0);
const qs=(xs,p)=>xs.sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]??null;
const pct=(xs)=>({completion:xs.filter(x=>x<=horizon).length,median:qs([...xs],.5)<=horizon?qs([...xs],.5):null,p90:qs([...xs],.90)<=horizon?qs([...xs],.90):null});
const dropRank=g=>RARITY_FIRST_IDS.indexOf(g.rarity);
const group=(def)=>[def.slot,def.slot==='weapon'?def.kind:def.armorWeight??'',definitionWeight(d,def)].join(':');
const result=[];
const check=[10,30,50,100,150,200,250].filter(x=>x<=horizon);
for(let star=1;star<=7;star++){
  const scenes=d.worldRoutes.nodes.filter(x=>d.dungeons.get(x.id)?.rank===star)
    .map(node=>({node,pool:formations(d,node,20,31).normal})).filter(x=>x.pool.length);
  assert(scenes.length>0,'missing normal encounters at '+star);
  const rows=profiles.filter(p=>p.star===star).map(p=>{
    const {game}=fixture(d,p,{supplies:'starter'});
    const items=game.party.flatMap(m=>Object.values(m.equip).filter(Boolean));
    const gear=items.map(g=>({g,def:gearDef(d,g)}));
    let gold=0,stones=0,fullGold=0,fullPowder=0,numericFullGold=0,numericFullPowder=0,rerollItems=0;
    const slots={}, groups={};
    for(const {g,def} of gear) {
      assert.equal(canCraft(d,game,def),false);
      slots[def.slot]=(slots[def.slot]??0)+1;
      (groups[group(def)]??=[]).push(Math.max(0,dropRank(g)));
      if(dropRank(g)>0){
        rerollItems++; fullGold+=enchantCost(d,def);
        fullPowder+=enchantPowderCost(d);
        if(Object.keys(g.affixPositions??{}).length){
          numericFullGold+=enchantCost(d,def,'value');numericFullPowder+=enchantPowderCost(d,'value');
        }
      }
      for(let enh=0;enh<g.enh;enh++){
        const quote=enhanceQuote(d,game,{...g,enh});
        assert(quote?.unlocked&&quote.odds===1&&quote.stone.star===def.star&&quote.basicMaterials===null,def.id);
        gold+=quote.price;stones+=quote.stone.count;
      }
    }
    return {stage:p.id,gearStar:star===1&&p.stage===0?0:Math.max(1,star+p.offset),items:items.length,slots,groups,
      enhancement:{gold,stones},oneFullRerollPerEligiblePiece:{items:rerollItems,gold:fullGold,powder:fullPowder,optionalEssence:rerollItems},
      oneNumericRerollPerEligiblePiece:{gold:numericFullGold,powder:numericFullPowder},times:[],gearTimes:[],checkpoints:{}};
  });
  const counts=d.balance.equipment_economy.starStones.salvage;
  for(let seed=1;seed<=tries;seed++){
    const rng=rngFor(seed+star*100000),game=createNewGame(d,defaultPartySpecs(d)),stock={};
    let goods=0,gold=0,stoneDrops=0,powder=0,mana=0,salvage=0;
    const first=rows.slice(1).map(()=>({gear:horizon+1,paid:horizon+1}));
    for(let win=1;win<=horizon;win++){
      const {node,pool}=scenes[Math.floor(rng()*scenes.length)];
      const e=pool[Math.floor(rng()*pool.length)];
      const loot=rollBattleLoot(d,game,node.id,e.floor,e.foes,rng);
      gold+=loot.gold;
      for(const {id,count} of loot.materials){
        if(id==='enchant_powder')powder+=count;
        if(id==='mana_star_'+star)mana+=count;
        if(id===starStoneId(star))stoneDrops+=count;
      }
      for(const g of loot.gear){
        const def=gearDef(d,g);
        assert.equal(def.star,star);
        goods++;salvage+=counts[g.rarity]??1;
        const key=group(def),rarity=Math.max(0,dropRank(g)),freq=(stock[key]??=Array(7).fill(0));freq[rarity]++;
      }
      rows.slice(1).forEach((r,i)=>{
        let reserved=0,n=0;
        for(const [key,goals] of Object.entries(r.groups)){
          const f=[...(stock[key]??Array(7).fill(0))];
          for(const min of [...goals].sort((a,b)=>b-a)){
            const j=f.findIndex((count,ri)=>count>0&&ri>=min);
            if(j<0)continue;
            f[j]--;n++;reserved+=counts[RARITY_FIRST_IDS[j]];
          }
        }
        const availableStones=salvage-reserved+stoneDrops;
        if(n===r.items){
          if(first[i].gear>horizon)first[i].gear=win;
          if(first[i].paid>horizon&&availableStones>=r.enhancement.stones&&gold>=r.enhancement.gold)first[i].paid=win;
        }
        if(check.includes(win)){
          const pack=(r.checkpoints[win]??=[]);
          pack.push({match:n,extraGear:goods-n,gold,goldAfterEnhancement:gold-r.enhancement.gold,
            stonesIfSalvageRemainder:availableStones,stonesAfterEnhancement:availableStones-r.enhancement.stones,powder,mana});
        }
      });
    }
    rows.slice(1).forEach((r,i)=>{r.gearTimes.push(first[i].gear);r.times.push(first[i].paid);});
  }
  for(const r of rows){
    delete r.groups;
    const {times,gearTimes}=r;delete r.times;delete r.gearTimes;
    if(r.stage!=='S0'){
      r.earliestMatchingDrops=pct(gearTimes);
      r.earliestMatchingDropsAndEnhancementBudget=pct(times);
      for(const [win,pack] of Object.entries(r.checkpoints))r.checkpoints[win]=Object.fromEntries(Object.keys(pack[0]).map(k=>[k,qs(pack.map(x=>x[k]),.5)]));
    }
  }
  // #609's chosen six-person fixture has no legal shield after its
  // weapon/body choices. Quote a lightweight alternative without imposing it.
  const shieldGame=createNewGame(d,defaultPartySpecs(d));
  const shields=dropRefreshPool(d,star).flatMap(x=>x.defs).filter(def=>def.slot==='shield'&&!def.unique)
    .sort((a,b)=>definitionWeight(d,a)-definitionWeight(d,b)||a.id.localeCompare(b.id));
  const shield=shields.find(def=>enhanceQuote(d,shieldGame,makeGear(shieldGame,def.id))?.unlocked);
  assert(shield,'missing shield at star '+star);
  const probe=makeGear(shieldGame,shield.id);
  const shieldAlternative={id:shield.id,name:shield.name,weight:definitionWeight(d,shield),stages:{}};
  let shieldGold=0,shieldStones=0;
  for(let enh=0;enh<10;enh++){
    const q=enhanceQuote(d,shieldGame,{...probe,enh});
    assert(q?.unlocked&&q.odds===1&&q.stone.star===star);
    shieldGold+=q.price;shieldStones+=q.stone.count;
    if([3,5,7,10].includes(enh+1))shieldAlternative.stages[enh+1]={gold:shieldGold,stones:shieldStones};
  }
  result.push({star,siteCount:scenes.length,shieldAlternative,stages:rows});
}
console.log(JSON.stringify({tries,horizon,baseline:'51196570cb205a8b6d15b8ed0c2e9c4c9be2ce3a',method:'unconditional normal victories, equip drop by group/weight and rarity-or-higher, raw receipts and best-case residual salvage',result},null,2));
