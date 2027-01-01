import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {counterFixture,TARGETS} from '../verification/star13-readiness/counter-build.mjs';
import {carrySummary} from '../js/item-carry.js';
import {magicStoneRecipeUnlockStar} from '../js/magic-stone-unlocks.js';
const gear=JSON.parse(readFileSync(new URL('../verification/star13-readiness/step3-gear.json',import.meta.url)));
test('counter fixtures preserve carry, level, legal equipment and actual recipe gates',{timeout:240000},async()=>{
 const d=await loadPublicGameData();
 for(const site of Object.keys(TARGETS)){
  const node=d.worldRoutes.nodes.find(n=>n.id===site),star=node.rank;
  const arms=['upper','weak','status','stones','combined'];
  for(const arm of arms){
   const {fixture,changes,stones}=counterFixture(d,node,arm,gear);
   assert.equal(carrySummary(d,fixture.supplies.items).total,19);
   assert(fixture.game.party.every(m=>m.lv===star*10&&m.ap>=0&&m.ap<=250*star));
   assert(changes.filter(x=>x.reason==='upper').length<=6);
   if(['upper','combined'].includes(arm))assert(changes.some(x=>x.reason==='upper'));
   for(const s of stones.filter(x=>x.item)){
    assert.equal(magicStoneRecipeUnlockStar(d.magicStoneRecipesV1.get(s.item)),s.unlock);
    assert(s.unlock<=star&&!s.circular&&!s.future);
   }
  }
 }
 const node=d.worldRoutes.nodes.find(n=>n.id==='map1_old_road');
 const f=counterFixture(d,node,'futureRace',gear);
 assert(f.stones.some(x=>x.future&&x.kind==='race'&&x.unlock>node.rank));
});
