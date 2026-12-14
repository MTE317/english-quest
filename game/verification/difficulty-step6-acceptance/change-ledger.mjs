import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {measureSupply} from '../monster-materials-v2/supply.mjs';
import {worldDataForRun} from '../../js/world-journey.js';
import {makeEnemy} from '../../js/battle.js';

const data=await loadLiveData();
const archive={1:1,2:1,3:3,4:1,5:2,6:2,7:2};
const published=data.encounterStatPreview.active;
const makeRun=enemyStatRevisions=>worldDataForRun(data,{
  worldLayout:'map1',worldEncounterRevision:data.worldRoutes.encounterRevision,enemyStatRevisions,
});
const before=makeRun(archive), after=makeRun(published);
const sites=new Map(), profiles=new Map();
for(const {id,star,foes,bountyFoes} of measureSupply(data)){
  if(!sites.has(id))sites.set(id,{id,star,ids:new Set()});
  for(const enemy of new Set([...Object.keys(foes),...Object.keys(bountyFoes)])){
    sites.get(id).ids.add(enemy);
    const key=`${star}:${enemy}`;
    if(!profiles.has(key))profiles.set(key,{enemy,star,sites:new Set()});
    profiles.get(key).sites.add(id);
  }
}
assert.equal(sites.size,45);
const fields=['lv','hp','str','mag','def','res','spd','mp'];
const sample=(d,id,site)=>{
  const e=makeEnemy(d,id,{dungeonId:site});
  return [e.baseStats?.level??e.lv,e.baseStats?.hp??e.maxHp,e.str,e.mag,e.def,e.res,e.spd,e.baseStats?.mp??e.maxMp];
};
const rows=[...profiles.values()].sort((a,b)=>a.star-b.star||a.enemy.localeCompare(b.enemy)).map(p=>{
  const [site]=p.sites;
  const from=sample(before,p.enemy,site), to=sample(after,p.enemy,site);
  assert.equal(from[0],to[0],p.enemy);
  for(const id of p.sites){
    assert.deepEqual(sample(before,p.enemy,id),from,p.enemy);
    assert.deepEqual(sample(after,p.enemy,id),to,p.enemy);
  }
  return {...p,from,to,changed:fields.filter((_,i)=>from[i]!==to[i])};
});
const quote=value=>'"'+String(value??'').replaceAll('"','""')+'"';
const csv=(url,lines)=>writeFileSync(new URL(url,import.meta.url),lines.map(r=>r.map(quote).join(',')).join('\n')+'\n');
csv('enemy-ledger.csv',[
  ['star','enemyId','enemyName','sites','changedFields',...fields.map(f=>f+'_before'),...fields.map(f=>f+'_after')],
  ...rows.map(p=>[p.star,p.enemy,data.monsters.get(p.enemy)?.name,[...p.sites].sort().join('|'),p.changed.join('|'),...p.from,...p.to]),
]);
const changed=new Set(rows.filter(p=>p.changed.length).map(p=>`${p.star}:${p.enemy}`));
csv('site-ledger.csv',[
  ['star','siteId','siteName','placements','directStatDecision','changedEnemyIds'],
  ...[...sites.values()].sort((a,b)=>a.star-b.star||a.id.localeCompare(b.id)).map(s=>{
    const affected=[...s.ids].filter(e=>changed.has(`${s.star}:${e}`)).sort();
    const name=data.worldRoutes.nodes.find(n=>n.id===s.id)?.name??'';
    return [s.star,s.id,name,s.ids.size,affected.length?'changed':'retained',affected.join('|')];
  }),
]);
console.log({sites:sites.size,profiles:rows.length,changes:changed.size,before:archive,after:published});
