// Synthetic legal equipment fixtures, not earned natural-progress parties.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,profiles} from '../star-winrate/measure.mjs';
import {baseStat,computeStats,gearDef} from '../../js/character.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {equipmentWeight} from '../../js/equipment-weight.js';

const data=await loadLiveData();
const stats=['hp','mp','str','dex','mag','mnd','def','res','spd','luk'];
const empty=createNewGame(data,defaultPartySpecs(data));
const fixtures=new Map();
const reference=(star,quality=0,enh=0)=> {
  const key=[star,quality,enh].join(':');
  if (!fixtures.has(key)) {
    const p=profiles.find(p=>p.star===star && p.stage===2);
    fixtures.set(key,fixture(data,{...p,offset:0,ap:0,enh:[enh],rarities:[[quality,100]]},{supplies:'starter'}).game);
  }
  return fixtures.get(key);
};
const lines=[];
function row(label,star,lv,member){
  member={...member,lv};
  const noGear={...member,equip:{},loadout:null};
  const raw=Object.fromEntries(stats.map(key=>[key,baseStat(data,noGear,key)]));
  const out=computeStats(data,member);
  lines.push({label,star,lv,job:member.job,raw,withGear:Object.fromEntries(stats.map(key=>[key,out[key]])),
    attack:out.attack, gear:Object.fromEntries(Object.entries(member.equip??{}).filter(([,g])=>g)
       .map(([slot,g])=>[slot,[g.id,gearDef(data,g).star,g.rarity,g.enh]])), weight:equipmentWeight(data,member)});
}
for(let star=1;star<=12;star++){
  const from=(star-1)*10+1;
  for(const lv of [from,from+4,from+9]){
    if(star>7){
      for(const m of empty.party)row('future_without_equipment',star,lv,{...m,equip:{}});
      continue;
    }
    for(const m of reference(star).party)row('same_star_common_0',star,lv,m);
    if(star>1)for(const m of reference(star-1).party)row('prior_star_common_0',star,lv,m);
    for(const m of reference(star,0,5).party)row('same_star_common_5',star,lv,m);
    for(const m of reference(star,2).party)row('same_star_rare_0',star,lv,m);
  }
}
process.stdout.write(JSON.stringify({kind:'synthetic ability-only; no battle results',lines},null,2)+'\n');
