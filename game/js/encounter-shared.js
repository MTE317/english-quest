import { explorationPatternWeight } from './exploration-effects.js';
import { monsterLurePatternWeight } from './alchemy-v2.js?v=step9-save-1';
export function drawWeighted(entries, rng, weight) {
  if (!entries.length) throw new Error('有効な敵編成がありません');
  let pick = rng() * entries.reduce((sum,entry)=>sum+weight(entry),0);
  return entries.find(entry=>(pick-=weight(entry))<0) ?? entries.at(-1);
}

export function distinguishNames(enemies) {
  // 同じ名前が並ぶときは A・B… をつける
  const names = {};
  for (const e of enemies) names[e.name] = (names[e.name] ?? 0) + 1;
  const idx = {};
  for (const e of enemies) {
    if (names[e.name] > 1) { idx[e.name] = (idx[e.name] ?? 0) + 1; e.name = `${e.name}${'ABCDEFGH'[idx[e.name] - 1]}`; }
  }
  return enemies;
}


// Compare species and multiplicities, not IDs or display order of patterns.
export const formationKey = ids => JSON.stringify([...ids].sort());

export function chooseAuthoredFormation(formation,rng,data,monsterLure,avoidKey) {
  const weight=p=>p.weight*(monsterLure?(data.materialCleanupVersion===2?explorationPatternWeight(data,monsterLure,p):monsterLurePatternWeight(data,monsterLure,p)):1);
  let patterns=formation.patterns;
  let counts=Object.entries(formation.counts);
  if (avoidKey) {
    const alternatives=patterns.filter(p=>formationKey(p.enemies)!==avoidKey && weight(p)>0 && formation.counts[p.count]>0);
    if (alternatives.length) {
      // Condition the original two-stage distribution on a different composition.
      counts=counts.map(([count,w])=>{
        const total=rows=>rows.filter(p=>p.count===Number(count)).reduce((sum,p)=>sum+weight(p),0);
        const all=total(patterns);
        return [count,all>0?w*total(alternatives)/all:0];
      }).filter(([,w])=>w>0);
      patterns=alternatives;
    }
  }
  const count=Number(drawWeighted(counts,rng,([,w])=>w)[0]);
  return drawWeighted(patterns.filter(p=>p.count===count),rng,weight);
}
