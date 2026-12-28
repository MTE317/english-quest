import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {ADVENTURE_DESIGN_V4 as design} from '../../js/adventure-design-v4-data.js';
import {affixV4Active,affixV4Candidates,sampleAffixV4,groupAffixForStatusV4,skillProcRatesV4} from '../../js/affix-design-v4.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {gearDef,makeGear,gearEffects,affixSum,computeStats} from '../../js/character.js';
import {equipmentEffectRows} from '../../js/equipment-picker-model.js';
import {enchantCatalogRows,enchantCatalogRanges} from '../../js/enchant-catalog.js';
import {allyElementMultiplier,allyStatusChance,createBattle} from '../../js/battle.js';
const d=await loadLiveData();
assert.ok(affixV4Active(d));assert.ok(d.balance.loot_refresh.active);
const game=createNewGame(d,defaultPartySpecs(d)),m=game.party[0];m.lv=120;
const slots={accessory:'accessory1',shield:'offhand',weapon:'weapon',body:'body',head:'head',arm:'arm',cloak:'cloak'};
const stats={HP:'hp',MP:'mp',STR:'str',DEX:'dex',MAG:'mag',DEF:'def',RES:'res',SPD:'spd',LUK:'luk',MND:'mnd',CRT:'crit',EVA:'evasion',ALL_STATUS_RES:'statusResist'};
const rows=enchantCatalogRows(d);
const defCache=new Map();
for(let star=1;star<=12;star++){
 const defs=dropRefreshPool(d,star).flatMap(r=>r.defs);
 defCache.set(star,defs.map(def=>[def,new Set(affixV4Candidates(def).map(row=>row.id))]));
}
for(const row of rows){
 const {id,family}=row,target=id.split(':')[1];
 const eligible=[];for(let star=1;star<=12;star++){
  const list=defCache.get(star).filter(([,ids])=>ids.has(id)).map(([def])=>def);
  if(list.length)eligible.push(star);
 }
 const def=defCache.get(1).find(([def,ids])=>ids.has(id))?.[0];
 assert.ok(def,id);
 assert.ok(d.affixV2.registry.get(id)?.supported || ['STATUS_RES','VS_STATUS'].includes(family),id);
 const value=sampleAffixV4(def,id,'origin',()=>0.999);
 const base=makeGear(game,def.id,{rarity:'origin',effectSchema:2,affixGeneration:2,affixContext:{designVersion:4},affixes:{},affixOrigins:{}});
 const slot=slots[def.slot];assert.ok(slot,def.id);
 m.equip={[slot]:base};
 const key=id==='ALL_STATUS_RES'?'STATUS_RES':id;
 const before=gearEffects(base,gearDef(d,base),d,m)[key]??0;
 const beforeStats=stats[id]?computeStats(d,m)[stats[id]]:null;
 const b=createBattle(d,game,{enemies:[],seed:1});
 const beforeElement=family==='ELEM_RES'?allyElementMultiplier(d,game,b,0,target):null;
 const status=family==='STATUS_RES'?design.statusGroups[target][0]:null;
 const beforeStatus=status?allyStatusChance(d,game,b,0,status,.5,{statusResist:0}):null;
 base.affixes[id]=value;base.affixOrigins[id]='common';
 const display=equipmentEffectRows(d,m,base).find(r=>r.key===id&&r.group==='共通付与');
 const actual=gearEffects(base,gearDef(d,base),d,m)[key]??0;
 assert.ok(display,id);
 assert.equal(actual-before,display.value,id);
 assert.ok(Number.isFinite(display.value),id);
 const derived=stats[id]?computeStats(d,m)[stats[id]]:null;
 const views=enchantCatalogRanges(d,row,1);
 assert.ok(views.every(r=>r.values.every(v=>v.amount)));
 let probe='reader-only',result={value:actual-before};
 if(stats[id]){probe='computeStats';result={before:beforeStats,after:derived};}
 if(family==='ELEM_RES'){probe='allyElementMultiplier';result={before:beforeElement,after:allyElementMultiplier(d,game,b,0,target)};}
 if(status){probe='allyStatusChance';result={status,before:beforeStatus,after:allyStatusChance(d,game,b,0,status,.5,{statusResist:0})};}
 if(family==='VS_STATUS'){probe='grouped-affix-reader';result={status:design.statusGroups[target][0],value:affixSum(m,'VS_STATUS:'+design.statusGroups[target][0],d)};}
 if(family==='STATUS_ON_HIT'){probe='pre-resistance-proc-rate';result={rates:skillProcRatesV4(def.slot==='weapon'?[base]:[],def.slot==='accessory'?[base]:[])};}
 console.log(JSON.stringify({id,family,eligibleStars:eligible,def:def.id,raw:value,display:display.amount,probe,result}));
}
