import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from './live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {craftAccess} from '../../js/craft-access.js';
import {equipmentPerformance,makeGear} from '../../js/character.js';
import {RARITY_FIRST,RARITY_FIRST_IDS} from '../../js/rarity-first.js';

const d=await loadLiveData(), g=createNewGame(d,defaultPartySpecs(d));
const rule=d.balance.loot_refresh.rarityFirst;
const cases=['sword','staff','heavy:body','light:body','shield','cloak','ring','necklace'];
const build=(star,kind,tier,enh)=>{
 const def=dropRefreshPool(d,star).find(row=>row.kind===kind)?.defs[0];
 assert(def,JSON.stringify({star,kind}));
 const r=craftAccess(d,def)?.recipe, identity=d.dropRefreshFixedIdentity?.get(def.id);
 const gear=makeGear(g,def.id,{rarity:RARITY_FIRST_IDS[tier],enh,armorRulesGeneration:def.armorStatus ? 1:undefined});
 Object.assign(gear,{dropRefresh:true,dropRarityGeneration:RARITY_FIRST,dropRarityFill:rule.gapFill[tier],
  dropRarityEnhance:rule.enhanceGapPerLevel,dropRarityStarOneBase:rule.starOneWeaponBase,
  ...(r?.weaponBase!=null?{craftWeaponBase:r.weaponBase}:{}),
  ...(def.dropBaseMultiplier!=null?{dropBaseMultiplier:def.dropBaseMultiplier}:{}),
  craftFixedEffects:{...identity,...r?.fixedEffects}});
 return {def,grade:RARITY_FIRST_IDS[tier],enh,p:equipmentPerformance(d,g.party[0],gear,undefined,{includeAptitude:false})};
};
const lines=['prev_star,kind,prev_id,prev_rarity,prev_enh,next_id,next_rarity,next_enh,base_field,prev_base,next_base,marginal_prev_minus_next,prev_fixed,next_fixed'];
for(let star=1;star<=6;star++)for(const kind of cases)for(const [ti,en] of [[2,3],[4,3],[6,0],[6,3]]){
 const a=build(star,kind,ti,en),b=build(star+1,kind,0,0);
 const keys=[...new Set([...Object.keys(a.p.base),...Object.keys(b.p.base)])];
 for(const k of keys){
  const valA=a.p.base[k]??0,valB=b.p.base[k]??0;
  lines.push([star,kind,a.def.id,a.grade,a.enh,b.def.id,b.grade,b.enh,k,valA,valB,valA-valB,
   Object.entries(a.p.fixed).map(kv=>kv.join('=')).join('|'),Object.entries(b.p.fixed).map(kv=>kv.join('=')).join('|')]
   .map(x=>'"'+String(x).replaceAll('"','""')+'"').join(','));
 }
}
writeFileSync(new URL('acquisition-longevity.csv',import.meta.url),lines.join('\n')+'\n');
console.log(lines.length-1,'stat comparisons using the live item calculator, excludes random affixes');
