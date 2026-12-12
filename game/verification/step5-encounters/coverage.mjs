import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {floorRow,makeEncounter,makeWorldBountyOffer} from '../../js/encounter.js';
import {loadLiveData} from '../difficulty-design/live-data.mjs';

const read = name => JSON.parse(readFileSync(new URL('../../../docs/design/'+name,import.meta.url),'utf8'));
export const proposed = read('enemy-affinity-20261212/proposed-affinity.json').enemies;
export const sections = Array.from({length:5},(_,i) => read(
  `formation-tactics-20261212/map${i+1}-formation-design.json`).sections).flat();
const keys = ['weak','resist','strongWeak','immune'];
const seasons = ['spring','summer','autumn','winter'];

// Only STEP 5. No #529 action profile, monster level, rewards or public flags.
export function step5Data(base, {affinity = false, formation = false} = {}) {
  if(!affinity && !formation)return base;
  const monsters=new Map(base.monsters);
  if(affinity) for(const [id,row] of Object.entries(proposed)){
    assert(monsters.has(id),id);
    const statuses=Object.keys(row.status);
    assert.equal(statuses.length,20,id);
    assert(statuses.every(status=>base.statusEffects.has(status)),id);
    const all=keys.flatMap(k=>row[k]);
    assert.equal(new Set(all).size,all.length,id);
    monsters.set(id,{...monsters.get(id), ...Object.fromEntries(keys.map(k=>[k,structuredClone(row[k])])),
      statusAffinity:structuredClone(row.status)});
  }
  const proposals=new Map(sections.flatMap(section=>section.floors.map(n=>[`${section.site}:${n}`,section])));
  const adopted=new Set();
  const dungeonFloors=formation?base.dungeonFloors.map(row=>{
    const key=`${row.dungeonId}:${row.floor}`, section=proposals.get(key);
    if(!section)return row;
    assert.equal(row.worldEncounter?.id,section.section,key);
    assert(row.worldEncounter.formation,key);
    adopted.add(key);
    return {...row,worldEncounter:{...row.worldEncounter,
      formation:{...row.worldEncounter.formation,counts:structuredClone(section.next.counts),patterns:structuredClone(section.next.patterns)}}};
  }):base.dungeonFloors;
  if(formation)assert.equal(adopted.size,proposals.size);
  return {...base,monsters,dungeonFloors};
}

function pick(entries,index,weight){
  assert(index>=0 && index<entries.length);
  const weights=entries.map(weight);
  assert(weights.every(n=>Number.isFinite(n)&&n>0));
  return (weights.slice(0,index).reduce((a,b)=>a+b,0)+weights[index]/2)/weights.reduce((a,b)=>a+b,0);
}

export function draw(base, site, floor, id, season, replace) {
  const formation=floorRow(base,site,floor).worldEncounter.formation;
  const pattern=formation.patterns.find(p=>p.id===id);
  assert(pattern,`${site}:${floor}:${id}`);
  const counts=Object.entries(formation.counts), sameSize=formation.patterns.filter(p=>p.count===pattern.count);
  const trial=[pick(counts,counts.findIndex(([s])=>Number(s)===pattern.count),x=>x[1]),
    pick(sameSize,sameSize.indexOf(pattern),x=>x.weight)];
  if(pattern.seasonal_variants[season])trial.push(replace?0:1-Number.EPSILON);
  const enemies=makeEncounter(base,site,floor,()=>{
    assert(trial.length,`unexpected draw: ${site}:${floor}:${id}`);
    return trial.shift();
  },{season});
  assert.equal(trial.length,0,`unused draw: ${site}:${floor}:${id}`);
  return enemies;
}

function checkAffinity(enemies){
  for (const enemy of enemies){
    const p=proposed[enemy.monsterId];
    assert(p,enemy.monsterId);
    for(const k of keys)assert.deepEqual(enemy[k],p[k],`${enemy.monsterId}:${k}`);
    assert.deepEqual(enemy.statusAffinity,p.status,enemy.monsterId);
  }
}

export function verifyGrid(base) {
  const trial=step5Data(base,{affinity:true,formation:true});
  const count={sites:new Set(sections.map(s=>s.site)).size,sections:sections.length,
    floors:0,basePatterns:sections.reduce((n,s)=>n+s.next.patterns.length,0),ordinary:0,
    seasonal:0,fixed:0,bounty:0,bountyIds:new Set(),affinityMonsters:new Set(),distinctNewPatterns:new Set()};
  for(const s of sections)for(const floor of s.floors){
    count.floors++;
    const liveIds=new Set(floorRow(base,s.site,floor).worldEncounter.formation.patterns.map(p=>p.id));
    for(const pattern of s.next.patterns) for(const season of seasons){
      assert.equal(pattern.enemies.length,pattern.count);
      const label=`${s.site}:${floor}:${pattern.id}:${season}`;
      const drawBase=draw(trial,s.site,floor,pattern.id,season,false);
      assert.equal(drawBase[0].formationId,pattern.id,label);
      assert.equal(drawBase[0].seasonalVariant,undefined,label);
      assert.deepEqual(drawBase.map(e=>e.monsterId),pattern.enemies,label);
      checkAffinity(drawBase);drawBase.forEach(e=>count.affinityMonsters.add(e.monsterId));
      if(!liveIds.has(pattern.id))count.distinctNewPatterns.add(`${s.site}:${s.section}:${pattern.id}`);
      count.ordinary++;
      const variant=pattern.seasonal_variants[season];
      if(!variant)continue;
      const expected=[...pattern.enemies];
      assert.equal(expected[variant.slot],variant.from,label);
      assert(seasons.includes(season),label);
      assert(variant.chance>0 && variant.chance<1,label);
      expected[variant.slot]=variant.to;
      const drawVariant=draw(trial,s.site,floor,pattern.id,season,true);
      assert.equal(drawVariant[0].seasonalVariant,variant.to,label);
      assert.deepEqual(drawVariant.map(e=>e.monsterId),expected,label);
      checkAffinity(drawVariant);drawVariant.forEach(e=>count.affinityMonsters.add(e.monsterId));
      count.seasonal++;
    }
  }
  for(const row of base.dungeonFloors.filter(r=>r.worldFixedEncounter)){
    const run=data=>makeEncounter(data,row.dungeonId,row.floor,()=>{throw Error('fixed used RNG');},{boss:true,season:'winter'});
    const live=run(base), candidate=run(trial);
    const boundary=e=>[e.monsterId,e.boss,e.lv,e.hp,e.maxHp,e.str,e.mag,e.formationDisplayOrder,e.skillProfile];
    assert.deepEqual(candidate.map(boundary),live.map(boundary),`${row.dungeonId}:${row.floor}`);
    checkAffinity(candidate);candidate.forEach(e=>count.affinityMonsters.add(e.monsterId));
    count.fixed++;
  }
  for(const node of base.worldRoutes.nodes) for(const option of node.bounties??[])
    for(const floor of option.floors) for(const season of seasons){
      const sizes=Object.entries(option.escortCounts);
      for(const [index,[size]] of sizes.entries()){
        const run=data=>{
          const rolls=[pick(sizes,index,x=>x[1]),.51];
          return makeWorldBountyOffer(data,node.id,floorRow(data,node.id,floor),option,season,()=>{
            assert(rolls.length,option.id);
            return rolls.shift();
          });
        };
        const live=run(base), next=run(trial);
        const descriptors=x=>[x.escortCount,x.escortMonsterIds,x.displayOrder,x.escortRuleVersion];
        assert.deepEqual(descriptors(next),descriptors(live),option.id);
        assert.equal(next.enemies.length,Number(size)+1,option.id);
        assert.equal(next.enemies[0].monsterId,option.id);
        assert(next.enemies[0].bounty&&!next.enemies[0].boss,option.id);
        checkAffinity(next.enemies);
        next.enemies.forEach(e=>count.affinityMonsters.add(e.monsterId));
        count.bounty++;
        count.bountyIds.add(option.id);
      }
    }
  return {...count,affinityMonsters:count.affinityMonsters.size,distinctNewPatterns:count.distinctNewPatterns.size,
    bountyIds:count.bountyIds.size};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(verifyGrid(await loadLiveData()),null,2));
