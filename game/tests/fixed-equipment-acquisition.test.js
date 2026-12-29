import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildFixedEquipmentCatalog,FIXED_EQUIPMENT_SCHEMA,FIXED_EQUIPMENT_FILES} from '../js/fixed-equipment.js';
import {fixedVictoryRole,fixedDropSite,fixedVictoryEquipmentDescriptors} from '../js/fixed-equipment-acquisition.js';
const catalog=buildFixedEquipmentCatalog(await Promise.all(FIXED_EQUIPMENT_FILES.map(async p=>JSON.parse(await readFile(new URL('../../data/'+p,import.meta.url),'utf8')))));
const seeded=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
test('highest defeated enemy role: drops once per victory; next star +0; rare extras independent',()=>{
  assert.equal(fixedVictoryRole(['normal','midboss','strong','boss','bounty']),'bounty');
  assert.equal(fixedVictoryRole([]),null);
  for(let star=1;star<=12;star++){
    const run={fixedEquipmentSchema:FIXED_EQUIPMENT_SCHEMA,fixedEquipmentDropSite:fixedDropSite(star,'x','weapon'),adventureSiteV4:'x',
      adventureEffectsV4:[{key:'quantity'},{key:'quality'},{key:'precise',target:{category:'weapon',kind:'sword'}}]};
    const roll=seeded(star), ordinary=fixedVictoryEquipmentDescriptors(catalog,run,'x',star,'boss',roll);
    assert.equal(ordinary.length,3);
    assert.deepEqual(ordinary,fixedVictoryEquipmentDescriptors(catalog,{...run,adventureEffectsV4:[]},'x',star,'boss',seeded(star)));
    const legacy={...run,fixedEquipmentDropSite:{star,siteId:'x',category:'weapon'},adventureEffectsV4:[]};
    assert.equal(fixedVictoryEquipmentDescriptors(catalog,legacy,'x',star,'boss',roll).length,5);
    for(const g of ordinary){
      const s=catalog.get(g.id).star;assert.ok(s===star||s===star+1);if(s!==star)assert.equal(g.quality,0);
    }
    const rare=fixedVictoryEquipmentDescriptors(catalog,run,'x',star,'boss',seeded(star),{rareEquipment:true});
    assert.deepEqual(rare.slice(0,ordinary.length),ordinary);assert.equal(rare.length,ordinary.length+3);
    assert.ok(rare.slice(-3).every(g=>catalog.get(g.id).star===star));
    assert.throws(()=>fixedVictoryEquipmentDescriptors(catalog,run,'wrong',star,'boss',roll),/スナップショット/);
  }
});
test('battle and clear jewels have separate thresholds across all 123 sites',async()=>{
  const {rollBattleMaterialA,rollClearMaterialA,jewelId}=await import('../js/material-economy-a.js');
  const {MATERIAL_A_SITES:sites}=await import('../js/material-economy-a-data.js');
  const opts={fixedEquipment:true,magicRng:()=>.99};
  for(const [site,{star,jewel}] of Object.entries(sites)){
    const rate=jewel==='bounty'?.5:.3,id=jewelId(jewel);
    for(const m of [1,.65,.25]){
      const clear=p=>rollClearMaterialA(site,star,false,()=>p,undefined,m,opts);
      assert.equal(clear(rate*m-1e-7)[id],1);
      assert.equal(clear(rate*m)[id],undefined);
      for(const [role,q] of Object.entries({normal:.1,strong:.2,midboss:.3,boss:.45,bounty:.3})){
        const battle=p=>rollBattleMaterialA(site,star,[{role,types:[]}],()=>p,{...opts,multiplier:m});
        assert.equal(battle(q*m-1e-7)[id],role==='bounty'&&jewel==='bounty'?undefined:1);
        assert.equal(battle(q*m)[id],undefined);
        assert.ok(!Object.keys({...clear(0),...battle(0)}).some(k=>/^(exploration_crystal_|star_luck_)/.test(k)));
      }
    }
  }
  assert.equal(sites.map4_meltcrystal_cavern.jewel,'ward:wind');
  assert.equal(sites.map13_lost_ruins.jewel,'ward:water');
});
