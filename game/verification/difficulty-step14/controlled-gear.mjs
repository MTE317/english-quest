// Actual native rolls equip into an explicitly controlled fixture. Rolls here
// are NOT counted as natural drops or given to a progression party.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {readSnapshots,standalone} from '../difficulty-step5/replay.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {formations} from '../star-winrate/measure.mjs';
import {rollBattleLoot} from '../../js/loot.js';
import {canEquip,gearDef,equipFromStorage,equipmentAttackPreview,computeStats,gearFixedEffects} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {encounterStatsForRun,pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {startRun} from '../../js/dungeon.js';
import {rngFor} from '../../../sim/balance.mjs';

const [file,out,starValue,saltValue='14051']=process.argv.slice(2);
const star=Number(starValue), salt=Number(saltValue);
assert(file&&out&&[1,2,3,4,5,6,7].includes(star)&&Number.isSafeInteger(salt));
const live=await loadLiveData(), pin={};pinEnemyStatPreview(live,pin);
const data=encounterStatsForRun(live,pin);
const memory=new Map(), g=createNewGame(data,defaultPartySpecs(data));
const session=new GameSession({storage:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}});
session.startNew(g);startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:salt});
const p=readSnapshots(file).filter(s=>s.star===star&&s.source?.kind==='natural-town'&&!s.diary&&s.composition==='balanced')
 .sort((a,b)=>b.stage.localeCompare(a.stage)||a.seedIndex-b.seedIndex)[0];
assert(p,'no natural party template');
const nodes=live.worldRoutes.nodes.filter(n=>n.rank===star&&!n.pending);
const sources=nodes.map(node=>[node,formations(data,node,2,salt)]).filter(([,pool])=>pool.normal.length);
const source=sources.find(([s])=>s.id===p.siteId)??sources[0];
assert(source);const [site,pool]=source;
const rng=rngFor(seedFor('eq14-minted',salt,star)), kit={};
const cat=d=>d.slot==='weapon'?d.kind:d.slot==='shield'?'shield':d.slot==='accessory'?d.kind:d.slot;
function keep(x){
 const d=gearDef(data,x);
 assert.equal(d.star,star,d.id);
 const k=d.unique?'named':x.rarity;
 if(!['common','uncommon','rare','legendary','named','artifact','origin'].includes(k))return;
 const rows=(kit[cat(d)]??={});
 const group=(rows[k]??=[]);
 if(group.length<24&&!group.some(e=>e.id===x.id))group.push(x);
}
for(let i=0;i<1200;i++){
 const [s,f]=sources[i%sources.length], row=f.normal[i%f.normal.length];
 rollBattleLoot(data,g,s.id,row.floor,row.foes,rng,{ruleSnapshot:session.run}).gear.forEach(keep);
}
for(const s of nodes){
 const r=formations(data,s,1,salt);
 for(const x of [...r.midboss,...r.boss,...r.bounty])for(let i=0;i<8;i++)
   rollBattleLoot(data,g,s.id,x.floor,x.foes,rng,{ruleSnapshot:session.run}).gear.forEach(keep);
}
const watched=new Set(['weapon','offhand','head','body','arm','cloak','accessory1','accessory2']);
const deltaKeys=['hp','mp','str','dex','mag','mnd','def','res','spd','luk'];
const describe=(m,slot)=>{
 const x=m.equip[slot];if(!x)return null;
 const d=gearDef(data,x),st=computeStats(data,m),a=equipmentAttackPreview(data,m,st);
 return {id:x.id,quality:x.rarity,name:d.name,star:d.star,enh:x.enh??0,element:x.dropLineupElement??d.addedElement??null,
   fixed:gearFixedEffects(data,x,d,m),affixes:x.affixes??{},stats:{...Object.fromEntries(deltaKeys.map(k=>[k,st[k]])),normal:a.normal,weapon:a.weaponBase,heal:a.heal,spell:a.spell},weight:equipmentWeight(data,m).total};
};
const boss=sources.find(([,z])=>z.boss.length||z.midboss.length);
const contexts=[[site,'normal',pool.normal[0]],...(boss?[[boss[0],boss[1].boss.length?'boss':'midboss',boss[1].boss[0]??boss[1].midboss[0]]]:[])];
const rows=[], tested=new Set();
for(const [i,m] of p.game.party.entries())for(const [slot,old] of Object.entries(m.equip)){
 if(!old||!watched.has(slot)||tested.has(slot))continue;
 const category=cat(gearDef(data,old)),options=kit[category]??{};
 const legal=(xs)=>xs?.find(g=>canEquip(data,m,slot,g).ok);
 const poolBase=legal(options.common);
 if(!poolBase)continue;
 const build=gear=>{
  const game=structuredClone(p.game), member=game.party[i];
  const x={...structuredClone(gear),uid:game.nextUid++};
  game.storage.gear.push(x);
  equipFromStorage(data,game,member,slot,x.uid);
  assert.equal(member.equip[slot].uid,x.uid);
  assert.equal(game.gold,p.game.gold);
  return {...p,game};
 };
 const base=build(poolBase), a=describe(base.game.party[i],slot);
 let pairs=0;
 for(const q of ['uncommon','rare','legendary','artifact','origin','named']){
  const bGear=legal(options[q]);
  if(!bGear)continue;
  const alt=build(bGear), b=describe(alt.game.party[i],slot), combat=[];
  // Same if the exact definition was available; otherwise a same-category
  // rarity-conditioned alternative (cannot isolate rarity from the specific item).
  for(const [n,role,f] of contexts){
   const seed=seedFor('eq14-controlled',salt,star,i,slot,role);
   const x=standalone(data,base,n,f,role,seed,80),y=standalone(data,alt,n,f,role,seed,80);
   assert.deepEqual(x.enemyIds,y.enemyIds);
   const battle=r=>Object.fromEntries(['outcome','questions','rounds','hpSpent','mpSpent','knockouts'].map(k=>[k,r[k]]));
   combat.push({role,site:n.id,seed,old:battle(x),new:battle(y)});
  }
  rows.push({slot,category,job:m.job,member:i,quality:q,stage:p.stage,partySeed:p.partySeed,old:a,new:b,combat});pairs++;
 }
 if(pairs)tested.add(slot);
}
writeFileSync(out,JSON.stringify({scope:'controlled: native rolls inserted one at a time into natural snapshot; NOT a campaign',star,salt,rows},null,2)+'\n');
console.log(star,rows.length,tested.size);
