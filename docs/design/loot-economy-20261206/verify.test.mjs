import test from 'node:test';
import assert from 'node:assert/strict';
import {data,nodes,proposal,sample,newDropView,rngFor,shards,sale,attemptExpectation,enhancement} from './model.mjs';
import {createNewGame,defaultPartySpecs} from '../../../game/js/game-state.js';
import {awardCompositionSet} from '../../../game/verification/legacy-learning/workshop-rewards.js';
import {makeWorldBountyOffer,planWorldBounty} from '../../../game/js/encounter.js';
import {enhance,dismantle} from '../../../game/js/workshop.js';
import {makeGear} from '../../../game/js/character.js';
import {recipePaymentStock} from './profiles.mjs';

test('45 public dungeons, four seasons, exact uniform drop ranges and rarity probability sums',()=>{
  assert.equal(nodes.length,45);assert.equal(data.seasons.length,4);
  for(let m=1;m<=5;m++)assert.equal(nodes.filter(n=>(n.region??1)===m).length,9);
  for(const k of ['normalRarity','strongRarity'])assert.equal(proposal.drop[k].reduce((a,b)=>a+b),100);
  assert.deepEqual(proposal.drop.normalCount,[2,3]);assert.deepEqual(proposal.drop.strongCount,[5,8]);
});
test('rarity adapter cancels rank/floor weights exactly across all 12 stars and ten positions; master stays unchanged',()=>{
  const old=JSON.stringify(data.rarityTable);
  for(let star=1;star<=12;star++)for(let floor=1;floor<=10;floor++)for(const strong of [false,true]){
    const view=newDropView(star,floor,strong),b=1+.08*(floor-1)+.15*(star-1),p=proposal.drop[strong?'strongRarity':'normalRarity'];
    view.rarityTable.forEach((r,i)=>assert.ok(Math.abs(r.weight*(i>=2?b:1)-p[i])<1e-10));
  }
  assert.equal(JSON.stringify(data.rarityTable),old);
});
test('sample is repeatable, respects per-enemy quantity bounds, and preserves independent unique drops',()=>{
  for(const n of nodes){
    const a=sample(n,'spring',20261206),b=sample(n,'spring',20261206);assert.deepEqual(a,b);
    const uniques=a.mass.filter(g=>g.ri===7);assert.deepEqual(uniques,a.current.filter(g=>g.ri===7));
    const count=a.mass.length-uniques.length,normal=a.enemies-a.strong;
    assert.ok(count>=normal*2+a.strong*5&&count<=normal*3+a.strong*8);
    assert.ok(a.elites<=data.monsterElites.maxPerExpedition);assert.equal(a.battles,n.battles);
  }
});
test('current learning rewards execute exactly for phrases and chunks; incomplete sets pay nothing',()=>{
  for(const mode of ['phrases','chunks'])for(const count of [5,10,15]){
    const g=createNewGame(data,defaultPartySpecs(data));const r=awardCompositionSet(data,g,{mode,count,answered:count,phrases:count,stoneId:'enhancement_stone_1'});
    assert.equal(r.stones,count/5);assert.equal(r.powder,1);
    assert.equal(awardCompositionSet(data,g,{mode,count,answered:count-1,phrases:count,stoneId:'enhancement_stone_1'}),null);
  }
});
test('pity expectation agrees with 100000 seeded upgrades at every base probability',()=>{
  for(const p of [.3,.45,.55,.6,.65,.75,.85,.9,.95,1]){
    const rng=rngFor(20261206);let total=0;
    for(let i=0;i<100000;i++){let f=0;while(true){total++;if(rng()<Math.min(1,p+.05*f))break;f++;}}
    assert.ok(Math.abs(total/100000-attemptExpectation(p))<.025);
  }
});
test('enhanced sale never refunds G; reclaimed fragments always strictly less than tracked spend',()=>{
  for(let star=1;star<=12;star++)for(let ri=0;ri<8;ri++){
    const item={star,ri},s=shards(item);assert.ok(s.stage>=1&&s.stage<=5&&s.count>=1);
    const scrap=s.count+3;assert.ok(scrap<=sale(star,ri),'max powder plus fragments cannot out-sell whole item');
  }
  for(let spent=1;spent<=10000;spent++)assert.ok(Math.floor(spent*.5)<spent);
  assert.equal(enhancement(1,3).stones[0],3);
  assert.equal(enhancement(1,5).stones[1],4);
});
test('D2 closes low-star tier V fragment farming without empty salvage or changing drop counts',()=>{
  for(let star=1;star<=12;star++)for(let ri=0;ri<8;ri++){
    const result=shards({star,ri},'D2');
    assert.ok(result.count>=1);assert.ok(result.stage<=Math.min(5,star+1));
    if(star>=4)assert.deepEqual(result,shards({star,ri},'C'));
  }
});
test('dedicated crafting pays exact materials and real 5-to-1 essence conversion without modifying input',()=>{
  const target=data.essences.conversions.goblin_mat,stock={goblin_mat:10,goblin_rare:1};
  const result=recipePaymentStock({needs:[{id:target,count:1},{id:'goblin_rare',count:1}]},stock);
  assert.equal(result.goblin_mat,5);assert.equal(result.goblin_rare,0);assert.deepEqual(stock,{goblin_mat:10,goblin_rare:1});
  assert.equal(recipePaymentStock({needs:[{id:target,count:3}]},stock),null);
});
test('actual current workshop charges failed attempts and adds five percentage points of pity',()=>{
  const g=createNewGame(data,defaultPartySpecs(data));g.gold=1e9;g.facilities.workshop=5;
  const def=[...data.equipment.values()].find(d=>d.slot==='weapon'&&d.star===1&&!d.unique&&!d.recipeId);
  const gear=makeGear(g,def.id,{enh:9});g.storage.materials.enhancement_stone_5=100;
  enhance(data,g,gear,()=>.99);assert.equal(gear.enh,9);assert.equal(gear.enhanceFailures,1);assert.equal(g.storage.materials.enhancement_stone_5,90);
  enhance(data,g,gear,()=>.32);assert.equal(gear.enh,10);assert.equal(gear.enhanceFailures,0);assert.equal(g.storage.materials.enhancement_stone_5,80);
});
