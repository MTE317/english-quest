import assert from 'node:assert/strict';
import {createReadStream,mkdirSync,writeFileSync} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {baseStat,canEquip,computeStats,gearDef,gearFixedEffects} from '../../js/character.js';
import {capacity,ensureLoadout,learnedSkillLevel,skillMaxLevel,skillWeaponBlock,usedCapacity} from '../../js/growth.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {allyStatusSusceptibilities} from '../../js/status-susceptibility.js';
import {allyElementMultiplier} from '../../js/battle.js';

export async function* readRows(file){
  let stream=createReadStream(file);
  if(file.endsWith('.gz'))stream=stream.pipe(createGunzip());
  for await(const line of createInterface({input:stream}))if(line.trim())yield JSON.parse(line);
}
const stats=['hp','mp','str','dex','mag','mnd','def','res','spd','luk'];
const physical=new Set(['slash','pierce','blunt']);
const rarity=['common','uncommon','rare','epic','legendary','artifact','origin'];
const uniq=ids=>new Set(ids).size===ids.length;
const count=n=>Number.isSafeInteger(n)&&n>=0;
const sum=n=>Array.isArray(n)?n.reduce((a,b)=>a+b,0):n;

export function describeSnapshot(data,s){
  assert.ok(Number.isSafeInteger(s.star)&&s.star>=1&&s.star<=7);
  assert.match(s.stage,/^S[0-4]$/);
  const game=structuredClone(s.game);
  assert.equal(game.party?.length,6,'six-person party required');
  assert.ok(uniq(game.party.map(m=>m.id))&&count(game.gold));
  assert.ok([...Object.values(game.items??{}),...Object.values(game.storage.materials)].every(count),'invalid inventory quantities');
  const items=[...game.storage.gear,...game.party.flatMap(m=>Object.values(m.equip))].filter(Boolean);
  assert.ok(items.every(g=>count(g.uid)&&g.uid>0&&count(g.enh)),'invalid gear UID or enhancement');
  assert.ok(uniq(items.map(g=>g.uid)),'duplicate item UID between storage and slots');
  const stand={round:1,partyBuffs:{},allies:game.party.map(m=>({
    statuses:Object.fromEntries((m.persist??[]).map(id=>[id,{}])),buffs:{},masterEffects:{},
  }))};
  const party=game.party.map((m,i)=>{
    assert.ok(m.visitedJobs.includes(m.job)&&count(m.ap)&&count(m.xp)&&m.lv>0);
    assert.ok(uniq(m.learned),'duplicate learned skill');
    const learned=m.learned.map(id=>{
      const sk=data.skills.get(id);
      assert.ok(sk,'unknown skill '+id);
      assert.ok(sk.job==='common'||m.visitedJobs.includes(sk.job),'unvisited source job '+id);
      const level=learnedSkillLevel(m,sk);
      assert.ok(level>0&&level<=skillMaxLevel(sk));
      return {id,name:sk.name,job:sk.job,kind:sk.isFinal?'ultimate':sk.kind,level};
    });
    const initial=structuredClone(m.loadout), loadout=ensureLoadout(data,m);
    assert.deepEqual(loadout,initial,'native loadout normalization altered fixture');
    const weight=equipmentWeight(data,m);
    assert.equal(weight?.ok,true,'native weight rule failed');
    const gear=Object.entries(m.equip).flatMap(([slot,row])=>{
      if(!row)return [];
      const def=gearDef(data,row);
      assert.ok(canEquip(data,m,slot,row).ok,'illegal equipment '+row.id);
      return [{uid:row.uid,id:row.id,name:def.name,slot,star:def.star??def.rank??1,rarity:row.rarity,
        enhance:row.enh,fixed:gearFixedEffects(data,row,def,m),affixes:row.affixes??{},
        affixSchema:row.effectSchema??row.affixGeneration??null}];
    });
    return {id:m.id,job:m.job,jobsVisited:m.visitedJobs,lv:m.lv,xp:m.xp,ap:m.ap,hp:m.hp,mp:m.mp,
      base:Object.fromEntries(stats.map(k=>[k,baseStat(data,m,k)])),attributes:computeStats(data,m),
      gear,weight,capacity:capacity(data,m),used:usedCapacity(data,m),learned,loadout,
      inherited:learned.filter(sk=>sk.job!=='common'&&sk.job!==m.job),
      currentlyBlocked:[...loadout.actions,...[loadout.ultimate].flat().filter(Boolean)].flatMap(id=>{
        const reason=skillWeaponBlock(data,m,data.skills.get(id));
        return reason?[{id,reason}]:[];
      }),
      status:allyStatusSusceptibilities(data,game,i),elements:Object.fromEntries([...data.elements.keys()].map(el=>[
        el,allyElementMultiplier(data,game,stand,i,el,!physical.has(el)),
      ])),
    };
  });
  const {game:raw,...origin}=s, equipment=party.flatMap(m=>m.gear);
  const {apEarned,apSpent}=s.metrics??{}, startingAp=s.metrics?.apStarting??s.metrics?.startingAp;
  const ap={earned:apEarned??null,spent:apSpent??null,remaining:party.map(m=>m.ap),initial:startingAp??null};
  const apReconciled=[apEarned,apSpent,startingAp].every(x=>count(sum(x)));
  if(apReconciled)assert.equal(sum(apEarned)+sum(startingAp)-sum(apSpent),sum(ap.remaining),'snapshot AP balance mismatch');
  return {...origin,ap,apReconciled,gold:game.gold,stock:game.storage.materials,items:game.items,party,
    equipmentCount:equipment.length,sameStar:equipment.filter(g=>g.star===s.star).length,
    sameStarWeapon:equipment.filter(g=>g.star===s.star&&g.slot==='weapon').length,
    enhanced:equipment.filter(g=>g.enhance>0).length,
    rarityScore:equipment.reduce((a,g)=>a+Math.max(0,rarity.indexOf(g.rarity)),0),bankedGearCount:game.storage.gear.length,
  };
}
const q=val=>val==null?'':'"'+String(typeof val==='object'?JSON.stringify(val):val).replaceAll('"','""')+'"';
const csv=rows=>[Object.keys(rows[0]),...rows.map(x=>Object.values(x))].map(r=>r.map(q).join(',')).join('\n')+'\n';
export function coverage(rows){
  return Array.from({length:35},(_,i)=>{
    const star=1+Math.floor(i/5),stage='S'+i%5,cell=rows.filter(x=>x.star===star&&x.stage===stage);
    const natural=cell.filter(x=>!x.source?.synthetic);
    const standard=natural.filter(x=>!x.diary&&x.composition==='balanced'&&x.profile==='standard');
    return {star,stage,standardNaturalStates:standard.length,standardIndependentSeeds:new Set(standard.map(x=>x.partySeed)).size,
      totalStates:cell.length,naturalStates:natural.length,measured:standard.length>0,
      sources:[...new Set(cell.map(x=>x.source?.kind??'unspecified'))]};
  });
}
async function main(){
  const [out,...files]=process.argv.slice(2);
  assert.ok(out&&files.length,'usage: ledger.mjs OUTPUT_DIR SNAPSHOTS.jsonl[.gz] ...');
  mkdirSync(out,{recursive:true});
  const d=await loadLiveData(),rows=[];
  for(const path of files)for await(const s of readRows(path))rows.push(describeSnapshot(d,s));
  assert.ok(rows.length,'no saved states');
  writeFileSync(join(out,'party-details.jsonl'),rows.map(x=>JSON.stringify(x)).join('\n')+'\n');
  writeFileSync(join(out,'party-coverage.csv'),csv(coverage(rows)));
  writeFileSync(join(out,'party-ledger.csv'),csv(rows.map(x=>({
    star:x.star,stage:x.stage,seed:x.partySeed,profile:x.profile,composition:x.composition,diary:x.diary,source:x.source,
    metrics:x.metrics,level:x.party.map(m=>m.lv),jobs:x.party.map(m=>m.job),ap:x.ap,gold:x.gold,
    equipment:x.equipmentCount,sameStar:x.sameStar,sameStarWeapon:x.sameStarWeapon,enhanced:x.enhanced,
    rarityScore:x.rarityScore,bankedGear:x.bankedGearCount,loadout:x.party.map(m=>m.loadout),
    blocked:x.party.map(m=>m.currentlyBlocked),weight:x.party.map(m=>m.weight.total+'/'+m.weight.cap),
  }))));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
