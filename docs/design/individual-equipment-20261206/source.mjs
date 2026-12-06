// Read-only snapshot of the exact game data consumed by this design.
import {DUNGEON_GEAR_PROFILES} from '../../../game/js/gear-drop-rules.js';
import {loadData} from '../../../sim/balance.mjs';
import {uniqueCandidates,candidates} from '../../../game/js/enchantment-roll.js';
import {monsterLootSummary} from '../../../game/js/monster-rewards.js';
import {starterGearIds} from '../../../game/js/character.js';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const d=loadData({worldLayout:'map5'});
const vals=v=>v instanceof Map?[...v.values()]:v;
const out={};
for(const k of ['equipment','recipes','materials','monsters','dungeons','dungeonFloors','worldRoutes','weaponTypes','equipmentTiers','rarityTable','jobs','jobWeaponApt','jobShieldApt','shieldTypes','essences','essenceDefs','rewardProfiles','facilityRanks','facilityEffects','economy','elements','monsterTypes','statusEffects','enchantGrades','basicJobRules','balance','monsterElites'])out[k]=vals(d[k]);
out.runtimeDungeonProfiles=DUNGEON_GEAR_PROFILES;
out.equipmentTiers=[...d.equipmentTiers].map(([star,t])=>({star,...t}));
out.loot=Object.fromEntries([...d.monsters.values()].map(m=>[m.id,monsterLootSummary(d,m)]));
out.candidates=Object.fromEntries(['weapon','shield','head','body','arm','cloak','accessory'].map(s=>[s,candidates(d,s)]));
out.uniqueCandidates=Object.fromEntries([...d.equipment.values()].filter(g=>g.unique||g.recipeId).map(g=>[g.id,uniqueCandidates(d,g)]));
out.starters=Object.fromEntries(d.jobs.map(j=>[j.id,starterGearIds(d,j.id)]));
const hashes={};
function walk(p){for(const x of readdirSync(new URL('../../../'+p,import.meta.url),{withFileTypes:true})){const q=p+'/'+x.name;if(x.isDirectory())walk(q);else if(/\.(csv|json|js|mjs)$/.test(q))hashes[q]=createHash('sha256').update(readFileSync(new URL('../../../'+q,import.meta.url))).digest('hex');}}
walk('data');walk('game/js');walk('sim');
for(const p of ['docs/design/equipment-balance-20261206/proposal.json','docs/design/dex-job-rebalance/proposal.json','docs/design/loot-economy-20261206/proposal.json'])hashes[p]=createHash('sha256').update(readFileSync(new URL('../../../'+p,import.meta.url))).digest('hex');
writeFileSync(new URL('./results/source.json',import.meta.url),JSON.stringify(out)+'\n');
writeFileSync(new URL('./results/input-hashes.json',import.meta.url),JSON.stringify(hashes,null,2)+'\n');
console.log(`Read ${out.equipment.length} equipment definitions; ${Object.keys(hashes).length} hashed inputs.`);
