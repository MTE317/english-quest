// Diagnostic only: one real town checkpoint, independent cloned alternatives.
// Keep actual stock and costs; do not alter the natural campaign state.
import {readFile} from 'node:fs/promises';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {equipRecommended,canEquip} from '../../js/character.js';
import {enhanceQuote,enhance} from '../../js/workshop.js';
import {availableStones} from '../../js/workshop-materials.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {rngFor} from '../../../sim/balance.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
const data=await loadLiveData(),r=JSON.parse(await readFile(process.argv[2],'utf8'));
const original=JSON.parse(Object.fromEntries(r.gameStorage)['englishQuest.save.v5']).game;
const target=Number(process.argv[3]??r.star-1);
const summarize=x=>({uid:x.uid,id:x.id,star:data.equipment.get(x.id).star,kind:data.equipment.get(x.id).kind,rarity:x.rarity,enh:x.enh});
const stock=(g,prefix)=>Object.entries(g.storage.materials).filter(([k])=>k.startsWith(prefix)).reduce((a,[,v])=>a+v,0);
const costs=(g,before)=>({gold:before.gold-g.gold,mana:stock(before,'mana_star_')-stock(g,'mana_star_'),stone:stock(before,'enhancement_stone_star_')-stock(g,'enhancement_stone_star_')});
const results=[];
for(let i=0;i<original.party.length;i++){
  const m=original.party[i],old=summarize(m.equip.weapon);if(old.star>=target)continue;
  const candidates=original.storage.gear.filter(x=>{const d=data.equipment.get(x.id);return d.slot==='weapon'&&d.star===target&&canEquip(data,m,'weapon',x).ok;});
  const base=structuredClone(original);equipRecommended(data,base,base.party[i]);const noInvestment=summarize(base.party[i].equip.weapon);
  const ordered=candidates.sort((a,b)=>RARITY_FIRST_IDS.indexOf(b.rarity)-RARITY_FIRST_IDS.indexOf(a.rarity)||b.enh-a.enh).slice(0,6);
  const trials=[];
  for(const x of ordered){const alt=structuredClone(original),gear=alt.storage.gear.find(g=>g.uid===x.uid);const initial=summarize(gear);let attempts=0,selected=summarize(alt.party[i].equip.weapon);
    while(gear.enh<5&&attempts<10){const q=enhanceQuote(data,alt,gear);if(!q?.unlocked||alt.gold<q.price||availableStones(alt,q.stone)<q.stone.count||q.mana?.missing)break;
      enhance(data,alt,gear,rngFor(seedFor(317,'step8-counterfactual',i,x.uid,attempts++)));equipRecommended(data,alt,alt.party[i]);selected=summarize(alt.party[i].equip.weapon);
      if(selected.uid===x.uid)break;
      // Remove/re-equip actions above may move the candidate and other gear;
      // the same object remains in the cloned state.
    }
    trials.push({initial,enhanced:summarize(gear),selected,attempts,spend:costs(alt,original),adopted:selected.uid===x.uid});
  }
  results.push({job:m.job,lv:m.lv,old,noInvestment,legalCandidateCount:candidates.length,trials});
}
console.log(JSON.stringify({star:r.star,stageRuns:r.row?.runs??0,seed:r.config.seed,condition:r.config,target,originalGold:original.gold,originalMana:stock(original,'mana_star_'),originalStone:stock(original,'enhancement_stone_star_'),results},null,2));
