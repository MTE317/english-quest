// Supply-only exact distribution for MAP1-14, separate from the combat/economy models.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read = name => JSON.parse(readFileSync(new URL('../../../data/' + name, import.meta.url)));
const route = read('world_enemy_redesign.json').nodes.map1_valley;
const unlocks = read('legacy/recipe_unlocks.json').sitesByStar;
const materials = new Map(read('monster_material_drops_v2.json').monsters.map(([id,role,star]) => [id,{role,star}]));
const floors = route.sections.flatMap(section => section.floorNumbers.map(floor => ({floor,formation:section.formation})));
assert.deepEqual(floors.map(({floor})=>floor), [1,2,3,4,5,6,7,8]);
assert.equal(route.rank, 3);
assert.deepEqual(Object.keys(unlocks).filter(star=>unlocks[star].includes('map1_valley')), ['2']);
function simulate(star, gatherStar, wins, gatherRate, needCommon, needGather) {
  const add = (map, key, p) => map.set(key, (map.get(key) ?? 0) + p);
  let joint = new Map([['0|0',1]]), commonMean = 0, enemiesMean = 0;
  for (const {formation} of floors.slice(0,wins)) {
    const weights = Object.entries(formation.counts);
    const total = weights.reduce((s,[,w])=>s+w,0);
    const commonDist = new Map();
    for (const [count,cw] of weights) {
      const patterns = formation.patterns.filter(p=>p.count === +count);
      const sum = patterns.reduce((s,p)=>s+p.weight,0);
      for (const pattern of patterns) {
        assert.equal(Object.keys(pattern.seasonal_variants).length,0);
        const w = cw/total * pattern.weight/sum;
        enemiesMean += +count*w;
        let n = [1];
        for (const id of pattern.enemies) {
          const {role, star:sourceStar} = materials.get(id);
          const p = sourceStar !== star ? 0 : {normal:.8,strong:.9}[role];
          assert.ok(Number.isFinite(p));
          commonMean += w*p;
          const next = Array(n.length+1).fill(0);
          n.forEach((x,i)=>{next[i]+=x*(1-p);next[i+1]+=x*p;});
          n = next;
        }
        n.forEach((x,i)=>add(commonDist,i,x*w));
      }
    }
    const next = new Map();
    const eligibleRate = gatherStar === star ? gatherRate : 0;
    for (const [key, p] of joint) {
      const [c,g] = key.split('|').map(Number);
      for (const [k,q] of commonDist) {
        const capped = Math.min(needCommon, c+k);
        add(next, capped+'|'+g,p*q*(1-eligibleRate));
        add(next,capped+'|'+Math.min(needGather,g+1),p*q*eligibleRate);
      }
    }
    assert.ok(Math.abs([...next.values()].reduce((a,b)=>a+b,0)-1)<1e-12);
    joint = next;
  }
  return {wins,materialStar:star,gatherStar,needCommon,needGather,
    enemiesMean:+enemiesMean.toFixed(3),commonMean:+commonMean.toFixed(4),gatherMean:+(wins*gatherRate).toFixed(2),
    pairChancePct:+(100*(joint.get(needCommon+'|'+needGather)??0)).toFixed(4)};
}
console.log(JSON.stringify([3,8].flatMap(wins=>[2,3].flatMap(gatherStar=>[2,3].flatMap(star=>
  [[2,1],[3,2]].map(([c,g])=>simulate(star,gatherStar,wins,.6,c,g))))),null,2));
