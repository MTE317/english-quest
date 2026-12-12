import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame, defaultPartySpecs} from '../../js/game-state.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {readGearMaster} from './gear-master.mjs';
import {createStage7} from './runtime.mjs';
import {equipStage7Common,equipStage7Progression,stage7EquipmentCoverage,stage7EffectFixtureSupport} from './gear-runtime.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const compact='game/verification/combat-stage7/gear-runtime.test.mjs';
// Explicit per-ID evidence: don't propagate a representative case to sibling IDs or attributes.
const gearEvidence={
  sword_t2:{checks:['base','rarity','enhancement','storage'],ref:'#523'},
  light_head_t2:{checks:['base','rarity','enhancement'],ref:'#523'},
  dr1_guard_sword:{checks:['fixed DEF+3','enhancement'],ref:'#523'},
  greatsword_t2:{checks:['enhancement changes outgoing damage'],ref:'#523',battle:'direct'},
  small_shield_t1:{checks:['offhand equip; incompatible replacement rejected'],ref:'#523'},
  cr1_ring:{checks:['fixed NORMAL_DMG and prepared STR change outgoing damage'],ref:'#530',battle:'direct'},
  ring_t2:{checks:['base STR; present in controlled accessory runs'],ref:'#530',battle:'control-only'},
  craft_resist_elem_res_slash:{checks:['fixed ELEM_RES:slash changes incoming damage; prepared roll/negative control compared'],ref:'#536',battle:'direct'},
};
const effectEvidence={
  DEF:{checks:['fixed +3 unchanged by +10'],ref:'#523',runtime:'gear-effect'},
  STR:{checks:['prepared addition exactly once; changes outgoing damage'],ref:'#530',runtime:'battle'},
  NORMAL_DMG:{checks:['fixed +6%; changes outgoing damage at equal STR'],ref:'#530',runtime:'battle'},
  'ELEM_RES:slash':{checks:['fixed +8%, negative modifier, prepared normal roll; actual incoming hit in both formula arms'],ref:'#536',runtime:'battle'},
};
const attach=(entry)=>entry?{...entry,file:compact}:null;
const stats=(rows,tag)=>rows.reduce((out,row)=>{const key=tag(row);out[key]=(out[key]??0)+1;return out;},{});
const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;

export async function createGearCoverageLedger({sourceCommit,live,design=readGearMaster(root)}) {
  assert(/^[0-9a-f]{40}$/.test(sourceCommit),'Pin an exact source commit');
  const original=createNewGame(live,defaultPartySpecs(live));
  const template=createStage7(live,original,{verification:true});
  const actorFor=(row,session)=>session.game.party.find(m=>m.job===(row.slot==='shield'?'knight':'warrior'));
  const slotFor=row=>({shield:'offhand',accessory:'accessory1'})[row.slot]??row.slot;
  function run(row,progression){
    const session={...template,data:{...template.data},game:structuredClone(template.game)};
    const actor=actorFor(row,session),slot=slotFor(row), old=actor.equip[slot], next=session.game.nextUid;
    // Use the real starting build; don't bypass offhand/weight eligibility to make a probe pass.
    const coverage=stage7EquipmentCoverage(session.data,row,actor);
    if(coverage.length)return {result:'adapter-rejected',reasons:coverage};
    let fixture;
    try {
      fixture=progression?equipStage7Progression(session,actor,slot,row,{rarity:'rare',enhancement:5})
        :equipStage7Common(session,actor,slot,row);
    } catch(error) {
      return {result:'fixture-rejected',reasons:[error.message]};
    }
    assert.equal(actor.equip[slot],fixture.gear);
    assert.equal(fixture.gear.uid,next);
    assert.equal(session.game.nextUid,next+1);
    if(old)assert.deepEqual(session.game.storage.gear.find(g=>g.uid===old.uid),old);
    assert(equipmentWeight(session.data,actor)?.ok);
    assert(!live.equipment.has(fixture.gear.id));
    assert(!template.data.equipment.has(fixture.gear.id));
    return {result:'equip-only',rarity:fixture.gear.rarity,enhancement:fixture.gear.enh};
  }
  const equipment=design.equipment.map(row=>({id:row.id,slot:row.slot,star:row.star,name:row.name,
    source:row.source,designPoolCandidate:row.poolCandidate,designFixed:row.fixedEffects.map(e=>({id:e.id,amount:e.amount})),
    liveBaseIdExists:live.equipment.has(row.id),common:run(row,false),rarePlus5:run(row,true),
    individualEvidence:attach(gearEvidence[row.id]),designLootAndSaveVerified:false})).sort(byId);
  const allEffects=design.effectIds.filter(row=>row.in507).map(row=>{
    const rule=live.affixV2.registry.get(row.id);
    return {id:row.id,family:row.family,designLedgerLinked:row.linked,
      liveRegistry:!rule?'absent':rule.supported?'registered-supported':'registered-unconnected',
      currentRule:rule?{unit:rule.unit,min:rule.min,max:rule.max,common:rule.common,fixedOnly:rule.fixedOnly}:null,
      fixtureAllowlist:stage7EffectFixtureSupport(live,row.id),
      individualEvidence:attach(effectEvidence[row.id]),designRangeWeightStackingVerified:false};
  }).sort(byId);
  const families=design.affixFamilies.map(row=>{
    const children=allEffects.filter(item=>item.family===row.id);
    return {id:row.id,designIds:children.map(item=>item.id),
      verifiedEffectIds:children.filter(item=>item.individualEvidence).map(item=>item.id),
      designFamilyFullyVerified:false};
  }).sort(byId);
  const exact=(rows,n)=>{assert.equal(rows.length,n);assert.equal(new Set(rows.map(x=>x.id)).size,n);};
  exact(equipment,758);exact(families,56);exact(allEffects,181);
  for(const id of Object.keys(gearEvidence))assert(equipment.some(r=>r.id===id),id);
  for(const id of Object.keys(effectEvidence))assert(allEffects.some(r=>r.id===id),id);
  return {schemaVersion:1,sourceCommit,method:{
    equipment:'Real isolated equip using unmodified initial warrior/knight; fixed-only, no runtime combat unless claimed by individualEvidence.',
    affix:'Compare live registry/verification intake against design IDs. Individual evidence is a reviewed exact-ID test mapping, not a count of method calls.',
    scope:'No source-save or real drop test; no claim that #507 ranges, weights, essence or stack caps are implemented.'},
    summary:{equipment:equipment.length,affixFamilies:families.length,effectIds:allEffects.length,
      equipmentCommon:stats(equipment,e=>e.common.result),equipmentRarePlus5:stats(equipment,e=>e.rarePlus5.result),
      equipmentWithIndividualEvidence:equipment.filter(r=>r.individualEvidence).length,
      equipmentWithDirectBattleEvidence:equipment.filter(r=>r.individualEvidence?.battle==='direct').length,
      effectRegistry:stats(allEffects,e=>e.liveRegistry),
      effectWithIndividualEvidence:allEffects.filter(r=>r.individualEvidence).length,
      effectWithDirectBattleEvidence:allEffects.filter(r=>r.individualEvidence?.runtime==='battle').length,
      affixFamiliesWithAnyIndividualEvidence:families.filter(r=>r.verifiedEffectIds.length).length},
    equipment,affixFamilies:families,effects:allEffects};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const sourceCommit=process.argv[2]??execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  const ledger=await createGearCoverageLedger({sourceCommit,live:await loadLiveData()});
  console.log(JSON.stringify(ledger));
}
