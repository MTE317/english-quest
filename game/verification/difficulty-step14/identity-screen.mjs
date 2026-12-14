// Scan live normal-drop catalog at equal common quality, no enchants/upgrades.
// This deliberately reports *numeric* candidates, not universal obsolescence.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {dropRefreshPool,dropRefreshBrandWeight} from '../../js/drop-refresh.js';
import {gearDef,gearFixedEffects,equipmentPerformance,makeGear} from '../../js/character.js';
import {weaponHands} from '../../js/dual-wield.js';
import {INTRO_EQUIPMENT_V1,introTrialRow} from '../../js/intro-equipment-trial.js';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const target=process.argv[2];assert(target,'output JSON is required');
const d=await loadLiveData();
const version=d.dropRefreshRoleIdentityVersion??0;
const state={nextUid:0};
const plain={equipmentRulesGeneration:1};
const norm=o=>Object.fromEntries(Object.entries(o??{}).sort(([a],[b])=>a.localeCompare(b,'en')));
const report=[];
for(let star=1;star<=7;star++){
 const groups=dropRefreshPool(d,star,version);
 let brands=0,eligible=0,matched=0;
 const skipped=new Set(),results=[];
 for(const group of groups){
  const items=[];
  for(const base of group.defs){
   brands++;
   // Use the live generation marker on routes where the refresh is enabled.
   const trial=introTrialRow(d,base.id);
   if(!trial){skipped.add(base.id);continue;}
   const gear=makeGear(state,base.id,{rarity:'common',effectSchema:2,armorRulesGeneration:base.armorStatus?1:undefined});
   Object.assign(gear,{dropRefresh:true,dropRarityGeneration:1,dropRarityFill:0,
     dropRarityEnhance:d.balance.loot_refresh.rarityFirst.enhanceGapPerLevel,
     dropRarityStarOneBase:d.balance.loot_refresh.rarityFirst.starOneWeaponBase,
     introEquipmentTrial:INTRO_EQUIPMENT_V1});
   const def=gearDef(d,gear);
   const core=norm(equipmentPerformance(d,plain,gear,undefined,{includeAptitude:false}).base);
   const effects=norm(gearFixedEffects(d,gear,def,plain));
   const safe=Object.keys(effects).every(k=>/^(HP|MP|STR|DEX|MAG|MND|DEF|RES|SPD|LUK|HIT|EVA|CRT|WEAPON_SKILL_DMG|MAGIC_DMG|HEAL_POWER|MP_SAVE|PHYS_CUT|MAGIC_CUT|ELEM_RES:[a-z]+|VS_STATUS:[a-z_]+)$/.test(k));
   const profile=JSON.stringify([def.slot,def.kind,trial.weight,trial.hands??weaponHands(d,def,1),def.addedElement??null,
       safe?Object.keys(effects):effects]);
   // Stable purchase/drop access differences are retained as a reason not to delete.
   items.push({id:def.id,name:def.name,profile,core,effects,weight:dropRefreshBrandWeight(d,base,version)});
   eligible++;
  }
  for(const a of items)for(const b of items){
   if(a.id===b.id||a.profile!==b.profile)continue;
   matched++;
   const keys=new Set([...Object.keys(a.core),...Object.keys(b.core)]);
   const delta=Object.fromEntries([...keys].map(k=>[k,(a.core[k]??0)-(b.core[k]??0)]));
   const fixedDelta=Object.fromEntries(Object.keys(a.effects).map(k=>[k,a.effects[k]-b.effects[k]]));
   const v=[...Object.values(delta),...Object.values(fixedDelta)];
   if(v.every(x=>x>=0)&&v.some(x=>x>0))results.push({kind:group.kind,a:a.id,b:b.id,aName:a.name,bName:b.name,delta,fixedDelta,
                      equalAccessWeight:a.weight===b.weight,profile:JSON.parse(a.profile)});
  }
 }
 report.push({star,brands,eligible,skipped:[...skipped],orderedEqualProfiles:matched,numericCandidates:results});
}
writeFileSync(target,JSON.stringify({scope:'public refreshed-route common pool +0 only; same category, weight, hands, attribute and fixed-effect types; fixed effects compared only where monotonic or identical; not proof at all rolls',version,report},null,2)+'\n');
