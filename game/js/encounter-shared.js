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


export function chooseAuthoredFormation(formation,rng,data,monsterLure) {
  const count=Number(drawWeighted(Object.entries(formation.counts),rng,([,weight])=>weight)[0]);
  return drawWeighted(formation.patterns.filter(p=>p.count===count),rng,p=>p.weight*(monsterLure?(data.materialCleanupVersion===2?explorationPatternWeight(data,monsterLure,p):monsterLurePatternWeight(data,monsterLure,p)):1));
}
