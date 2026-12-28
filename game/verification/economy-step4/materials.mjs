// Independent, public-data transaction probes. No writes to production files.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {formations, fixture, profiles} from '../star-winrate/measure.mjs';
import {createNewGame, defaultPartySpecs} from '../../js/game-state.js';
import {gearDef, makeGear} from '../../js/character.js';
import {rollBattleLoot} from '../../js/loot.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {enhanceQuote, enhance, dismantle, enchant, reroll, enchantDefinition, enchantFamilies, canBrew, brew} from '../legacy-adventure-v3/workshop.js';
import {starStoneId, starStonePlan, ENCHANT_POWDER_ID} from '../../js/workshop-materials.js';
import {alchemyCategory} from '../../js/alchemy-v2.js';
import {itemShopStock, sellGear} from '../../js/town.js';
import {essenceExchangeCost,exchangeMixedEssences} from '../legacy-town/essence-exchange.js';
import {rngFor} from '../../../sim/balance.mjs';

const data=await loadLiveData(), N=2000, seeds=12, horizon=40;
const dir=process.argv[2]??'.';
const rich=100_000_000;
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const local=(game)=>{game.gold=rich;game.storage.materials={};return game;};
const avg=(rows,k)=> rows.reduce((a,r)=>a+r[k],0)/rows.length;
const q=(xs,p)=> [...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1];
const add=(dict,id,n)=>dict[id]=(dict[id]??0)+n;
const delta=(before,after)=>Object.fromEntries([...new Set([...Object.keys(before),...Object.keys(after)])].sort()
  .map(id=>[id,(after[id]??0)-(before[id]??0)]).filter(([,n])=>n!==0));
const checkpoint=(game)=>({gold:game.gold, stock:{...game.storage.materials}});
function enhanceTo(game,gear,target){
  const direct=starStoneId(gearDef(data,gear).star), before=checkpoint(game);
  for(let i=0;i<target;i++){
    const quote=enhanceQuote(data,game,gear);
    if(!quote?.unlocked){assert.equal(quote?.reason,'強化で上がる性能がありません。');return null;}
    assert.equal(quote.odds,1);
    assert.equal(quote.stone.id,direct);
    assert.equal(quote.basicMaterials,null);
    enhance(data,game,gear,()=>{throw Error('公開版の強化は確定で乱数を消費しない');});
    assert.equal(gear.enh,i+1);
  }
  return {gold:before.gold-game.gold,stones:(before.stock[direct]??0)-(game.storage.materials[direct]??0)};
}
function availability(recipe,game){
  const state=structuredClone(game); let calls=0;
  while(canBrew(data,state,recipe)&&calls<100){ brew(data,state,recipe); calls++; }
  const item=data.items.get(recipe.result), before=checkpoint(game);
  return {calls,units:(state.items[item.id]??0)-(game.items[item.id]??0),gold:before.gold-state.gold,
    consumed:delta(state.storage.materials,before.stock)};
}

const stars=[];
for(let star=1;star<=7;star++){
  const sites=data.worldRoutes.nodes.filter(node=>data.dungeons.get(node.id)?.rank===star)
    .map(node=>({node,pools:formations(data,node,20,399+star)}));
  const testGame=fresh();
  const pools=Object.fromEntries(['normal','strong','midboss','boss','bounty'].map(role=>[role,sites.filter(s=>s.pools[role].length)]));
  const sample=(rng,role,lootRng=rng)=>{
    const site=pools[role][Math.floor(rng()*pools[role].length)], pool=site.pools[role];
    const {foes,floor}=pool[Math.floor(rng()*pool.length)];
    return rollBattleLoot(data,testGame,site.node.id,floor,foes,lootRng);
  };
  const equips=dropRefreshPool(data,star).flatMap(x=>x.defs);
  const direct=starStoneId(star);
  const representatives={};
  for(const slot of ['weapon','head','body','arm','shield','cloak','accessory']){
    const d=equips.find(e=>e.slot===slot);
    if(d)representatives[slot]=d;
  }
  const enhancement=[];
  for(const target of [3,5,7,10]){
    const rows={};
    for(const [slot,def] of Object.entries(representatives)){
      const game=local(fresh());game.storage.materials[direct]=rich;
      rows[slot]=enhanceTo(game,makeGear(game,def.id),target);
    }
    // #609 S2 legal loadout. Cost is for an equally-equipped fresh +0 set,
    // not an assumption that every slot can be filled under each weight cap.
    const {game}=fixture(data,profiles.find(p=>p.star===star&&p.stage===2),{supplies:'starter'});
    const partyGear=game.party.flatMap(m=>Object.values(m.equip).filter(Boolean));
    const totals={totalSlots:partyGear.length,upgradeable:0,fullGold:0,fullStones:0,mainGold:0,mainStones:0};
    for(const piece of partyGear){
      const individual=local(fresh());individual.storage.materials[direct]=rich;
      const pay=enhanceTo(individual,{...piece,enh:0,enhancePaidStarStones:{}},target);
      if(!pay)continue;
      totals.upgradeable++;totals.fullGold+=pay.gold;totals.fullStones+=pay.stones;
      if(game.party.some(m=>m.equip.weapon===piece)){totals.mainGold+=pay.gold;totals.mainStones+=pay.stones;}
    }
    enhancement.push({target,rows,...totals});
  }
  const sampleNormal=rngFor(124019+star);
  const rareSword=(()=>{
    for(let attempt=0;attempt<10000;attempt++){
      const {gear}=sample(sampleNormal,'normal');
      const sword=gear.find(g=>g.rarity==='rare'&&gearDef(data,g).kind==='sword');
      if(sword)return sword;
    }
    throw Error('希少剣が見つからない ★'+star);
  })();
  const salvage=['common','uncommon','rare','epic','legendary','artifact','origin'].map(rarity=>{
    const game=local(fresh()), piece={...rareSword,rarity,enh:0};
    game.storage.gear=[piece];dismantle(data,game,piece);
    const stones=game.storage.materials[direct]??0;
    assert.equal(game.storage.materials[ENCHANT_POWDER_ID]??0,0);
    assert.equal(game.storage.gear.length,0);
    const sales=local(fresh());sales.storage.gear=[piece];sellGear(data,sales,piece.uid);
    // Separate counterfactual for the same item: sold OR dismantled.
    return {rarity,stones,saleGold:sales.gold-rich};
  });
  const lowerStone={};
  if(star>=2){
    const native=local(fresh()), probe=makeGear(native,representatives.weapon.id);
    const quote=enhanceQuote(data,native,probe);
    for(let from=1;from<star;from++){
      const id=starStoneId(from);
      native.storage.materials={[id]:rich};
      const expected=starStonePlan(native,quote.stone).payment;
      assert.equal(expected[id],quote.stone.count*quote.stone.lowerRatio**(star-from));
      enhance(data,native,probe,()=>{throw Error('Unexpected randomness');},{expectedStonePayment:expected});
      assert.equal(native.storage.materials[id],rich-expected[id]);
      lowerStone[from]=expected[id]/quote.stone.count;probe.enh=0;
    }
  }
  const grade=Math.ceil(star/2);
  const essenceId='essence_v2_beast_dragon_'+grade;
  const matrix=[];
  for(const guide of [null,essenceId]){
    const game=local(fresh());
    game.storage.materials={enchant_powder:rich,[essenceId]:rich};
    const definition=enchantDefinition(data,rareSword);
    if(guide)assert(enchantFamilies(data,definition,data.materials.get(guide)).length);
    const roll=rngFor(star*8113+7171), gear=structuredClone(rareSword);
    let useful=0,good=0,best=0,firstUseful;
    const before=checkpoint(game);
    for(let i=0;i<N;i++){
      enchant(data,game,gear,guide,roll);
      assert.equal(Object.keys(gear.affixes).length,2);
      if(('STR' in gear.affixes)){
        firstUseful??=structuredClone(gear);useful++;
        if(gear.affixPositions.STR>=.8)good++;
        if(gear.affixPositions.STR>=.97)best++;
      }
    }
    assert(useful>0);
    const fee=(before.gold-game.gold)/N, powder=(rich-game.storage.materials.enchant_powder)/N;
    const beforeValue=checkpoint(game);
    // Numeric min/max are not guessed from display rounding. Keep the selected
    // type and measure positions using the public single-value reroll handler.
    const valrng=rngFor(star*612123), rolls={practical:0,high:0};
    for(let i=0;i<N;i++){
      reroll(data,game,firstUseful,'STR',valrng);
      rolls.practical+=Number(firstUseful.affixPositions.STR>=.8);
      rolls.high+=Number(firstUseful.affixPositions.STR>=.97);
    }
    const vfee=(beforeValue.gold-game.gold)/N,
      vpowder=(beforeValue.stock.enchant_powder-game.storage.materials.enchant_powder)/N;
    const pair=(hit,valueHit)=> {
      const fullCount=N/useful, valueCount=(1-hit/useful)*N/valueHit;
      return {gold:fullCount*fee+valueCount*vfee,powder:fullCount*powder+valueCount*vpowder,essence:guide?fullCount:0};
    };
    matrix.push({guide,affixes:2,sample:N,full:{fee,powder,essence:Number(Boolean(guide)),str:useful,
      top20PercentileStr:good,top3PercentileStr:best},value:{fee:vfee,powder:vpowder,...rolls},
      expected:{fullToStr:N/useful,fullToTopStr:best?N/best:null,
        fromNoStrToGoodStr:pair(good,rolls.practical),fromNoStrToTopStr:pair(best,rolls.high)}});
  }
  // Valid recipe catalog, with actual input arrays kept for reviewers.
  const recipes=data.alchemyRecipes.filter(r=>data.items.get(r.result)?.alchemyV2?.star===star);
  const repr=recipes.filter(r=>['attack_single_fire','attack_aoe_fire','buff_mnd','debuff_res','search','search_precise',
    'reward_mana','reward_gold','reward_essence','reward_stone','reward_powder','bounty_lure','monster_lure','sres_lock','return_feather'].some(key=>r.result===key+'_'+star||r.result===key));
  const assay=[];
  for(const [role,available] of Object.entries(pools)){
    if(!available.length)continue;
    const rows=[], p=rngFor(24003+star), rng=rngFor(39139+star);
    for(let i=0;i<240;i++){
      const l=sample(p,role,rng), mats=Object.fromEntries(l.materials.map(m=>[m.id,m.count]));
      const sums=kind=>l.materials.filter(m=>data.materials.get(m.id)?.kind===kind).reduce((a,m)=>a+m.count,0);
      rows.push({gold:l.gold,gear:l.gear.length,mana:mats['mana_star_'+star]??0,essence:sums('essence'),
        powder:mats[ENCHANT_POWDER_ID]??0,directStone:mats[direct]??0,
        salvage:l.gear.reduce((a,g)=>a+(data.balance.equipment_economy.starStones.salvage[g.rarity]??0),0),
        sale:l.gear.reduce((a,g)=>{const game={party:[],gold:0,storage:{gear:[g]}};sellGear(data,game,g.uid);return a+game.gold;},0)});
    }
    assay.push({role,sites:available.length,wins:rows.length,...Object.fromEntries(Object.keys(rows[0]).map(k=>[k,avg(rows,k)]))});
  }
  // All-win supply ceiling (distinct from natural campaign). At checkpoints each
  // recipe gets its own clone: quotas intentionally cannot be added together.
  const brewTrials=[];
  for(let s=0;s<seeds;s++){
    const bank=fresh();bank.gold=0;bank.items={};bank.storage.materials={};
    const selector=rngFor(star*130557+s*1231), draws=rngFor(star*71519+s*4271);
    for(let win=1;win<=horizon;win++){
      const l=sample(selector,'normal',draws);bank.gold+=l.gold;
      for(const m of l.materials)add(bank.storage.materials,m.id,m.count);
      if(![10,20,40].includes(win))continue;
      // Compare one valid representative purchase with and without same-grade
      // exchanges, in separate clones. Avoid consuming a unique source twice.
      for(const r of repr){
        const target=r.materials.split('|').map(str=>str.split(':')[0]).find(id=>id.startsWith('essence_v2_')&&!id.startsWith('essence_v2_any_'));
        const directResult=availability(r,bank);
        const exchangeBank=structuredClone(bank);
        let exchangePaid=0;
        if(target){
          const costs=essenceExchangeCost(data);
          while(exchangePaid<costs*10){
            const sources=[];
            let need=costs;
            for(const [id,n] of Object.entries(exchangeBank.storage.materials)){
              const def=data.essenceDefs.get(id);
              if(!need||n<=0||id===target||def?.essenceGradeVersion!==2||def.essenceStage!==grade)continue;
              const count=Math.min(need,n);need-=count;sources.push({id,count});
            }
            if(need)break;
            exchangeMixedEssences(data,exchangeBank,{sources,targetId:target});exchangePaid+=costs;
          }
        }
        brewTrials.push({s,win,id:r.result,direct:directResult,afterExchange:availability(r,exchangeBank),exchangePaid});
      }
    }
  }
  const brewCaps=[];
  for(const r of repr)for(const wins of [10,20,40]){
    const row=brewTrials.filter(x=>x.win===wins&&x.id===r.result);
    const stats=key=>({atLeastOne:row.filter(x=>x[key].calls>0).length,medianUnits:q(row.map(x=>x[key].units),.5),p90Units:q(row.map(x=>x[key].units),.9)});
    brewCaps.push({id:r.result,wins,seeds,raw:stats('direct'),withEssenceExchange:stats('afterExchange')});
  }
  stars.push({star,assay,enhancement,salvage,lowerStone,enchants:{item:rareSword.id,matrix},
    recipes:recipes.map(r=>({id:r.result,category:alchemyCategory(data.items.get(r.result)),bundles:Number(r.qty),
      gold:r.gold,materials:r.materials})),brewCaps});
}
const csv=(name,rows)=>{
  const keys=[...new Set(rows.flatMap(Object.keys))];
  const cell=x=>typeof x==='number'?(Number.isInteger(x)?x:x.toFixed(4)):JSON.stringify(x??'');
  writeFileSync(join(dir,name),keys.join(',')+'\n'+rows.map(r=>keys.map(k=>cell(r[k])).join(',')).join('\n')+'\n');
};
csv('materials-flow.csv',stars.flatMap(s=>s.assay.map(x=>({star:s.star,...x}))));
csv('materials-enhance.csv',stars.flatMap(s=>s.enhancement.map(({rows,...x})=>({star:s.star,...x,
  ...Object.fromEntries(Object.entries(rows).flatMap(([k,p])=>[[k+'Gold',p?.gold],[k+'Stones',p?.stones]])),
  ...Object.fromEntries(Object.entries(s.lowerStone).map(([k,n])=>['stonesFromStar'+k+'PerDirect',n]))}))));
csv('materials-disassembly.csv',stars.flatMap(s=>s.salvage.map(x=>({star:s.star,...x}))));
csv('materials-enchant.csv',stars.flatMap(s=>s.enchants.matrix.map(x=>({star:s.star,item:s.enchants.item,
  guide:x.guide,slots:x.affixes,rolls:x.sample,fullGold:x.full.fee,fullPowder:x.full.powder,fullEssence:x.full.essence,
  strHits:x.full.str,goodStrHits:x.full.top20PercentileStr,highStrHits:x.full.top3PercentileStr,valueGold:x.value.fee,
  valuePowder:x.value.powder,valueGoodHits:x.value.practical,valueHighHits:x.value.high,fullToStr:x.expected.fullToStr,
  fullToHighStr:x.expected.fullToTopStr,goodG:x.expected.fromNoStrToGoodStr.gold,goodPowder:x.expected.fromNoStrToGoodStr.powder,
  goodEssence:x.expected.fromNoStrToGoodStr.essence,highG:x.expected.fromNoStrToTopStr.gold,
  highPowder:x.expected.fromNoStrToTopStr.powder,highEssence:x.expected.fromNoStrToTopStr.essence}))));
csv('materials-recipes.csv',stars.flatMap(s=>s.recipes.map(x=>({star:s.star,...x}))));
csv('materials-brewing.csv',stars.flatMap(s=>s.brewCaps.map(x=>({star:s.star,id:x.id,wins:x.wins,seeds:x.seeds,
  rawAffordable:x.raw.atLeastOne,rawMedianUnits:x.raw.medianUnits,rawP90Units:x.raw.p90Units,
  exchangeAffordable:x.withEssenceExchange.atLeastOne,exchangeMedianUnits:x.withEssenceExchange.medianUnits,
  exchangeP90Units:x.withEssenceExchange.p90Units}))));
csv('materials-shop.csv',itemShopStock(data,fresh()).map(({item,price})=>({id:item.id,name:item.name,effect:item.effect,value:item.value,price})));

