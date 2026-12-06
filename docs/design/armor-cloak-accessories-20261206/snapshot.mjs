import {writeFileSync} from 'node:fs';
import {loadData} from '../../../sim/balance.mjs';
import {uniqueCandidates} from '../../../game/js/enchantment-roll.js';
import {monsterLootSummary} from '../../../game/js/monster-rewards.js';
import {starterGearIds} from '../../../game/js/character.js';
import {gearDropProfile,STRONG_RARITY_WEIGHTS} from '../../../game/js/gear-drop-rules.js';

const d = loadData({worldLayout:'map5'});
const nodes = d.worldRoutes.nodes.filter(n => !n.pending);
const byId = xs => Object.fromEntries(xs.map(x => [x.id,x]));
const targets = [...d.equipment.values()].filter(e => ['head','body','arm','cloak','accessory'].includes(e.slot));
const monsters = [...new Set(nodes.flatMap(n => n.habitat.map(h => h.id)))];
const snapshot = {
  stagedSlots:Object.fromEntries(targets.map(e=>{const v=d.individualEquipment.definitions.get(e.id);return [e.id,v?{fixed:v.intrinsicEffects,pool:v.uniquePool,blocked:!!v.affixV2Unavailable}:null]})),
  targets, recipes:d.recipes, starters:Object.fromEntries(d.jobs.map(j => [j.id,starterGearIds(d,j.id)])),
  candidates:Object.fromEntries(targets.filter(e => e.unique || e.recipeId).map(e => [e.id,uniqueCandidates(d,e)])),
  materials:Object.fromEntries(d.materials), tiers:Object.fromEntries(d.equipmentTiers),
  sources:Object.fromEntries(monsters.map(id => [id,monsterLootSummary(d,d.monsters.get(id))])),
  monsters:byId(monsters.map(id => d.monsters.get(id))), conversions:{...d.essences.conversions,...d.affixV2.conversions},
  nodes:nodes.map(n=>({id:n.id,map:n.region??1,star:d.dungeons.get(n.id).rank,battles:n.battles,habitat:n.habitat,bounties:n.bounties,name:n.name,profile:gearDropProfile(n.id)})),
  effects:Object.fromEntries([...d.affixV2.registry].map(([id,r])=>[id,{supported:r.supported,unit:r.unit,min:r.min,max:r.max,cap:r.cap}])),
  families:d.affixV2.families, jobArmor:Object.fromEntries(d.jobArmorApt), ranks:d.facilityRanks,
  rarity:d.rarityTable, strongRarity:STRONG_RARITY_WEIGHTS, economy:Object.fromEntries(d.economy)
};
writeFileSync(process.argv[2],JSON.stringify(snapshot));
