import assert from 'node:assert/strict';
import {createReadStream,writeFileSync} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {gearDef,equipmentAttackPreview} from '../../js/character.js';
import {enhanceQuote,enhance,dismantle} from '../../js/workshop.js';
import {availableStones} from '../../js/workshop-materials.js';
import {rngFor} from '../../../sim/balance.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
const [snap,out]=process.argv.slice(2);
assert(snap&&out,'usage: salvage-first.mjs SNAPSHOTS.jsonl.gz OUT.json');
const data=await loadLiveData(),rows=[];
const input=createInterface({input:createReadStream(snap).pipe(createGunzip())});
for await(const line of input){
 const p=JSON.parse(line);
 if(p.diary||p.composition!=='balanced'||p.stage==='S0') continue;
 const index=p.game.party.findIndex(m=>m.equip.weapon&&!m.equip.weapon.starterIssued&&
  gearDef(data,m.equip.weapon).star===p.star&&(m.equip.weapon.enh??0)<3);
 if(index<0)continue;
 const trial=allowSalvage=>{
  const game=structuredClone(p.game);game.gold=p.goldSpendable;
  const m=game.party[index],weapon=m.equip.weapon;
  const before=equipmentAttackPreview(data,m);
  const start=weapon.enh;
  const rng=rngFor(seedFor('salvage9',p.partySeed,p.star,p.stage,weapon.uid));
  const breakdown=[];
  const known=new Set(game.party.flatMap(m=>Object.values(m.equip??{}).filter(Boolean).map(g=>{const d=gearDef(data,g);return [d.slot,d.kind??d.armorWeight??''].join(':');})));
  // Keep a copy per slot/style and also protect non-common, enhanced, fixed, starter,
  // equipped or locked pieces. No gold is credited for salvaged pieces.
  const pool=game.storage.gear.filter(g=>{
   const d=gearDef(data,g);
   if(g.starterIssued||g.locked||g.rarity!=='common'||(g.enh??0)!==0||d.unique||g.dropLineupName||
     d.star!==p.star||Object.keys(g.affixes??{}).length||Object.keys(d.intrinsicEffects??{}).length)return false;
   const role=[d.slot,d.kind??d.armorWeight??''].join(':');
   if(!known.has(role)){known.add(role);return false;}
   return true;
  }).sort((a,b)=>a.uid-b.uid);
  let why='';
  for(let n=0;n<3&&weapon.enh<3;n++){
   const q=enhanceQuote(data,game,weapon);
   if(!q?.unlocked){why='no-growth-or-workshop-cap';break;}
   if(game.gold<q.price+600){why='reserve-one-ether';break;}
   while(allowSalvage&&availableStones(game,q.stone)<q.stone.count&&pool.length&&breakdown.length<8){
    const g=pool.shift(),previous=game.gold;
    dismantle(data,game,g);assert.equal(game.gold,previous);
    breakdown.push(g.uid);
   }
   if(availableStones(game,q.stone)<q.stone.count){why='stones';break;}
   enhance(data,game,weapon,rng);
  }
  assert.equal(weapon.uid,p.game.party[index].equip.weapon.uid);
  return {start,end:weapon.enh,why,paid:p.goldSpendable-game.gold,dismantled:breakdown.length,
   normal:equipmentAttackPreview(data,m).normal-before.normal};
 };
 rows.push({site:p.siteId,star:p.star,stage:p.stage,profile:p.profile,partySeed:p.partySeed,
  weapon:p.game.party[index].equip.weapon.id,sourceSha:p.source.campaignCommit,before:trial(false),after:trial(true)});
}
assert(rows.length);
writeFileSync(out,JSON.stringify(rows,null,2)+'\n'); console.log({rows:rows.length});
