import { hasPublishedDifficultyPlacement } from './world-difficulty.js?v=collection-xp-d-1';
import { fixedBossIds } from './world-fixed-bosses.js';
import { usesAffixV2 } from './affix-rulebook-v2.js?v=alchemy-loot-1';
// 出てくる敵を決める（ダンジョンと階から）。
import { makeEnemy } from './battle.js?v=collection-xp-d-1';
import { affixSum } from './character.js?v=collection-xp-d-1';
import { memberMods } from './growth.js?v=collection-xp-d-1';

import { drawWeighted, distinguishNames, chooseAuthoredFormation } from './encounter-shared.js?v=exploration-3';
import { monsterPool as legacyMonsterPool, encounterWeights as legacyEncounterWeights,
  legacyPlanBounty, legacyPlanWorldBounty, legacyMakeWorldBountyOffer, legacyMakeEncounter } from './encounter-legacy.js?v=collection-xp-d-1';
export { bossEscorts } from './encounter-legacy.js?v=collection-xp-d-1';

export function monsterPool(data,dungeonId,season,options={}) {
  if (!data.currentBattleOnly) return legacyMonsterPool(data,dungeonId,season,options);
  const node=data.worldRoutes.nodes.find(n=>n.id===dungeonId);
  if (!node) throw Error('現行地点がありません：'+dungeonId);
  return node.pool.map(id=>data.monsters.get(id));
}
// This summary API is used by historical comparisons; public battle
// selection below always uses the authored formation weights.
export function encounterWeights(data,dungeonId,season,options={}) {
  if(!data.currentBattleOnly)return legacyEncounterWeights(data,dungeonId,season,options);
  const node=data.worldRoutes.nodes.find(n=>n.id===dungeonId);
  return monsterPool(data,dungeonId,season,options).map(monster=>({monster,weight:node.weights?.[monster.id]??1,common:true}));
}
export function bountyProbability(data, game, dungeonId, accepted, lure = false, baseOverride = null) {
  const rules = data.balance.dungeon ?? {};
  const base = baseOverride ?? data.dropTables.get(dungeonId)?.bountyChance ?? 0;
  const passive = Math.min(.10, Math.max(0, ...(game.party ?? []).map(member => memberMods(data, member).bounty_chance ?? 0)));
  const gear = (game.party ?? []).some(member => (!usesAffixV2(data,game.affixRulesGeneration??0)||member.hp>0) && affixSum(member, 'BOUNTY_CHANCE', data, {includeFixed:false}) > 0) ? .05 : 0;
  const item = typeof lure==='number'?lure/100:lure ? (data.items.get('bounty_lure')?.value ?? 0) / 100 : 0;
  return Math.min(rules.bounty_chance_cap ?? .8,
    Math.max(0, (accepted ? rules.bounty_quest_chance ?? .4 : base) + passive + gear + item));
}

export function planBounty(data,game,dungeonId,rng,options={}) {
  if(data.currentBattleOnly)throw Error('現行の賞金首はワールド地点から抽選します。');
  return legacyPlanBounty(data,game,dungeonId,rng,options,bountyProbability);
}
export function planWorldBounty(data,game,node,rng,{lure=false,presented=[],target}={}) {
  if(!data.currentBattleOnly)return legacyPlanWorldBounty(data,game,node,rng,{lure,presented},bountyProbability);
  if(!Array.isArray(node.bounties))throw Error('賞金首の配置が不正です：'+node.id);
  // 探索の対象指定で候補だけを絞る。出現判定と再提示の制限は通常どおり。
  if(target!==undefined&&(!lure||node.bounties.length<2||!node.bounties.some(b=>b.id===target)))
    throw Error('賞金首探索の対象が不正です。');
  const options=node.bounties.filter(b=>!presented.includes(b.id)&&(target===undefined||b.id===target));
  if(!options.length||rng()>=bountyProbability(data,game,node.id,false,lure,data.worldRoutes.bountyChance))return null;
  const option=options.length===1?options[0]:options[Math.floor(rng()*options.length)];
  return {...structuredClone(option),monsterId:option.id,floor:option.floors[Math.floor(rng()*option.floors.length)],battle:0,optional:true};
}

export function floorRow(data, dungeonId, floor) {
  const row = data.dungeonFloors.find((r) => r.dungeonId === dungeonId && r.floor === floor);
  if (!row) throw new Error(`dungeon_floors.csv に ${dungeonId} の ${floor}階がない`);
  return row;
}

export function makeWorldBountyOffer(data,dungeonId,row,option,season,rng) {
  if(!data.currentBattleOnly)return legacyMakeWorldBountyOffer(data,dungeonId,row,option,season,rng);
  if(!row.worldEncounter?.formation)throw Error('賞金首の出現区間が不正です');
  const key=data.worldRoutes.nodes.find(n=>n.id===dungeonId)?.key;
  const size=Number(drawWeighted(Object.entries(option.escortCounts),rng,([,weight])=>weight)[0]);
  const candidates=data.worldEnemyRedesign?.bountyEscorts[[key,option.id,row.floor,'all',size].join('|')];
  if(!candidates?.length)throw Error('賞金首の御供編成がありません: '+key);
  const escorts=[...drawWeighted(candidates,rng,x=>x[1])[0]];
  const main={...makeEnemy(data,option.id,{dungeonId}),bounty:true,boss:false,bountyUniqueMaterial:option.material};
  const displayOrder=escorts.map((_,i)=>i+1);displayOrder.splice(Math.floor(escorts.length/2),0,0);
  return {escortCount:escorts.length,escortMonsterIds:escorts,displayOrder,escortRuleVersion:'world-enemy-v2',
    enemies:distinguishNames([main,...escorts.map(id=>makeEnemy(data,id,{dungeonId}))])};
}

// 公開配置版はHPをマスターに統合済み。旧遠征の固定済み版だけ従来補正を保持。
export function fieldEnemyHpRate(data, star) {
  return !hasPublishedDifficultyPlacement(data,star) && data.worldEnemyRedesign && star >= 5 && star <= 7 ? 0.92 : 1;
}

export function makeEncounter(data,dungeonId,floor,rng,options={}) {
  const row=options.rowOverride??floorRow(data,dungeonId,floor);
  if(!data.currentBattleOnly)return legacyMakeEncounter(data,dungeonId,floor,rng,{...options,rowOverride:row,
    // The legacy function distinguishes an explicitly supplied route row.
    legacyRowOverride:options.rowOverride??null});
  const node=data.worldRoutes.nodes.find(n=>n.id===dungeonId);
  if(!node||row.dungeonId!==dungeonId||row.floor!==floor)throw Error('現行地点の戦闘番号が不正です：'+dungeonId);
  // The authored floor is authoritative; never infer a boss or recreate an
  // encounter from a previous source template, even in the debug view.
  const fixed=row.worldFixedEncounter;
  if(fixed) {
    const bosses=fixedBossIds(fixed);
    return distinguishNames(fixed.enemies.map(id=>{
      const enemy=makeEnemy(data,id,{dungeonId,boss:bosses.includes(id),formationSize:fixed.enemies.length});
      enemy.formationDisplayOrder=fixed.displayOrder?.indexOf(id);
      return enemy;
    }));
  }
  const formation=row.worldEncounter?.formation;
  if(!formation||options.boss)throw Error('現行の戦闘編成がありません：'+dungeonId+' '+floor);
  const chosen=chooseAuthoredFormation(formation,rng,data,options.monsterLure,options.avoidFormation);
  const hp=fieldEnemyHpRate(data,node.rank);
  const enemies=distinguishNames(chosen.enemies.map(id=>{
    const enemy=makeEnemy(data,id,{dungeonId,formationSize:chosen.enemies.length});
    if(hp!==1)enemy.hp=enemy.maxHp=Math.max(1,Math.round(enemy.maxHp*hp));
    return enemy;
  }));
  enemies[0].formationId=chosen.id;
  return enemies;
}
