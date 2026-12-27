// Maximum same-status Origin weapon + two accessories, actual enemy affinity
// and boss multiplier. No skill-authored application chance included.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {skillProcRatesV4,affixV4Range} from '../../js/affix-design-v4.js';
import {enemyStatusChance} from '../../js/battle.js';
import {ADVENTURE_DESIGN_V4 as design} from '../../js/adventure-design-v4-data.js';
const d=await loadLiveData({adventureV4:false});
for(const id of Object.keys(design.procCaps)){
 const gear=slot=>{
  const {range,scale}=affixV4Range({star:12,slot},'STATUS_ON_HIT:'+id,'origin');
  return {affixes:{['STATUS_ON_HIT:'+id]:Math.round(range[1]*scale*10)/10}};
 };
 const rate=skillProcRatesV4([gear('weapon')],[gear('accessory'),gear('accessory')])[0][1];
 const control=['skip_until_hit','skip_once','skip_chance','petrify','random_target','charm'].includes(d.statusEffects.get(id).kind);
 const tiers=['△','〇','◎','★','×'];
 console.log(JSON.stringify({id,rate,normal:Object.fromEntries(tiers.map(t=>[t,enemyStatusChance(d,{statusAffinity:{[id]:t}},1,id,rate,control)])),
   boss:Object.fromEntries(tiers.map(t=>[t,enemyStatusChance(d,{statusAffinity:{[id]:t},boss:true},1,id,rate,control)]))}));
}
