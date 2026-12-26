import {applyEnemyConcepts} from './enemy-concepts.js';
import { enemyTacticsSitesV7, enemyTacticsActionsV7 } from './enemy-tactics-map5.js?v=1';
import { enemyTacticsSitesV6, enemyTacticsActionsV6 } from './enemy-tactics-map4.js?v=1';
import { enemyTacticsSitesV5, enemyTacticsActionsV5 } from './enemy-tactics-map3.js?v=1';
import { enemyTacticsSitesV4, enemyTacticsActionsV4 } from './enemy-tactics-map2.js?v=1';
import { enemyTacticsSitesV3, enemyTacticsActionsV3 } from './enemy-tactics-map1-complete.js?v=1';
import { enemyTacticsSitesV2, enemyTacticsActionsV2 } from './enemy-tactics-map1-woods-road-hill.js?v=1';
// MAP1第1弾。設計原本 #526 / #522 / #520。戦闘生成後の行動テーブルだけを置換する。
export const currentEnemyTacticsRevision = 8;
export const enemyTacticsSitesV1 = {
  "map1_grassland": [
    "slime",
    "nut_squirrel",
    "map1_carabus",
    "map1_lepus",
    "pollen_bug",
    "snow_hare",
    "map1_bounty_almiraj"
  ],
  "map1_well": [
    "slime",
    "cave_rat",
    "cave_bat",
    "map1_carabus",
    "m01_001",
    "eq3_lamp_bug",
    "map1_well_keeper"
  ]
};
export const enemyTacticsActionsV1 = {
  slime: [
    {"id":"basic","name":"体当たり","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.9,"weight":100,"mp":0,"cooldown":0},
  ],
  nut_squirrel: [
    {"id":"basic","name":"ひっかき","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.85,"weight":72,"mp":0,"cooldown":0},
    {"id":"nuts","name":"木の実投げ","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.46,"weight":28,"mp":1,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map1_carabus: [
    {"id":"basic","name":"小角突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.9,"weight":65,"mp":0,"cooldown":0},
    {"id":"cover","name":"殻かばい","kind":"cover","type":"physical","targets":"otherEnemy","weight":35,"mp":1,"cooldown":1,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map1_carabus"],"uncoveredTarget":true},"effect":{"intercepts":1}},
  ],
  map1_lepus: [
    {"id":"basic","name":"跳ね蹴り","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":100,"mp":0,"cooldown":0},
  ],
  pollen_bug: [
    {"id":"basic","name":"花羽の風","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.75,"weight":72,"mp":0,"cooldown":0},
    {"id":"pollen","name":"しびれ花粉","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.52,"weight":28,"mp":2,"cooldown":2,"ailments":[{"id":"paralysis","rate":0.24}],"when":{"targetLacks":"paralysis"}},
  ],
  snow_hare: [
    {"id":"basic","name":"冷たい息","kind":"attack","type":"magic","element":"ice","targets":2,"power":0.49,"weight":67,"mp":0,"cooldown":0},
    {"id":"snowball","name":"雪玉蹴り","kind":"attack","type":"physical","element":"ice","targets":1,"power":1.02,"weight":33,"mp":2,"cooldown":1},
  ],
  cave_rat: [
    {"id":"basic","name":"かみつき","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":70,"mp":0,"cooldown":0},
    {"id":"pounce","name":"飛びかかり","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.15,"weight":30,"mp":2,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":60}},
  ],
  cave_bat: [
    {"id":"basic","name":"反響波","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.52,"weight":59,"mp":0,"cooldown":0},
    {"id":"blind","name":"目くらましの羽音","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.6,"weight":18,"mp":2,"cooldown":1,"ailments":[{"id":"blind","rate":0.3}],"when":{"targetLacks":"blind"}},
    {"id":"heal","name":"洞鳴きの癒し","kind":"heal","type":"magic","element":"wind","targets":"otherEnemy","weight":23,"mp":3,"cooldown":2,"selector":"lowestHpRatio","when":{"targetHpAtMost":60},"effect":{"maxHpRate":0.2},"maxUses":2},
  ],
  m01_001: [
    {"id":"basic","name":"毒牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.92,"weight":50,"mp":0,"cooldown":0,"ailments":[{"id":"poison","rate":0.32}]},
    {"id":"web","name":"張り糸","kind":"attack","type":"physical","element":"blunt","targets":3,"power":0.38,"weight":23,"mp":2,"cooldown":1,"ailments":[{"id":"bind","rate":0.2}],"when":{"minPlayerTargets":2}},
    {"id":"follow","name":"追毒の牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":27,"mp":2,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHasAny":["poison","toxic"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["poison","toxic"],"multiplier":1.4}}},
  ],
  eq3_lamp_bug: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":0.82,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"火粉","kind":"attack","type":"magic","element":"fire","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"burn","rate":0.4}],"when":{"targetLacks":"burn"}},
  ],
  map1_well_keeper: [
    {"id":"basic","name":"石盾打ち","kind":"attack","type":"physical","element":"blunt","power":0.9,"weight":60,"mp":0,"cooldown":0,"targets":1},
    {"id":"splash","name":"井戸水はね","kind":"attack","type":"magic","element":"water","power":0.85,"weight":25,"mp":2,"cooldown":1,"targets":3,"when":{"minPlayerTargets":2}},
    {"id":"strike","name":"井戸底の一撃","kind":"charge","type":"physical","element":"blunt","power":1.6,"weight":15,"mp":4,"cooldown":2,"targets":1,"when":{"fromRound":2},"selector":"lowestHpRatio","showTarget":true},
    {"id":"torrent","name":"水脈の奔流","kind":"charge","type":"magic","element":"water","power":0.75,"weight":0,"mp":4,"cooldown":2,"targets":"all","when":{"fromRound":2,"selfHpAtMost":70},"priority":1,"maxUses":1,"showTarget":true},
  ],
  map1_bounty_almiraj: [
    {"id":"basic","name":"角で突く","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":55,"mp":0,"cooldown":0},
    {"id":"horn","name":"鋭角突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.27,"weight":30,"mp":2,"cooldown":1},
    {"id":"defend","name":"身構え","kind":"buff","type":"physical","targets":"self","weight":15,"mp":2,"cooldown":2,"stat":"def","rate":0.22,"turns":2,"when":{"unbuffedStat":"def"}},
  ],
};

// All historical tables are still the provenance of the published tactics.
const tables=[
  [enemyTacticsSitesV1,enemyTacticsActionsV1],
  [enemyTacticsSitesV2,enemyTacticsActionsV2],
  [enemyTacticsSitesV3,enemyTacticsActionsV3],
  [enemyTacticsSitesV4,enemyTacticsActionsV4],
  [enemyTacticsSitesV5,enemyTacticsActionsV5],
  [enemyTacticsSitesV6,enemyTacticsActionsV6],
  [enemyTacticsSitesV7,enemyTacticsActionsV7],
];
const actionsFor=(row,id)=>row[1][id]??enemyTacticsActionsV1[id]??enemyTacticsActionsV2[id];
// Use only IDs actually assigned by the reviewed site tables. Later
// reviewed definitions take precedence; explicit site scopes stay intact.
const currentSpeciesActions=new Map();
for(const row of tables) for(const ids of Object.values(row[0])) for(const id of ids) {
  const actions=actionsFor(row,id);
  if(actions) currentSpeciesActions.set(id,actions);
}

export function applyEnemyTacticsForRun(run, enemies) {
  const revision=run.enemyTacticsRevision;
  if (!Number.isInteger(revision) || revision < 1 || revision > currentEnemyTacticsRevision) return;
  const id=run.dungeonId;
  const row=tables.slice(0,revision).find(([sites])=>sites[id]);
  const current=revision===currentEnemyTacticsRevision;
  if (!row&&!current) return; // only historical comparison uses the old scope.
  for (const enemy of enemies) {
    if (enemy.skillProfile?.version!==2) continue;
    // Promoted bounty variants have their own authored v4 profile.
    if (run.worldEncounterRevision === 'world-enemy-v4' && enemy.bounty && ['wandering_armor','thunderbird'].includes(enemy.monsterId)) continue;
    const local=row?.[0][id]?.includes(enemy.monsterId);
    const authored=local?actionsFor(row,enemy.monsterId):current?currentSpeciesActions.get(enemy.monsterId):null;
    if (!authored) continue;
    const skills=authored.map((action,i)=>{
      const a=structuredClone(action);
      return {...a,id:enemy.monsterId+'_'+a.id,basic:i===0,magic:a.type==='magic',
        ...(a.kind==='heal'?{rate:a.rate??a.effect?.maxHpRate}:{}),
        ...(a.kind==='buff'?{stat:a.stat??a.effect?.stat,rate:a.rate??a.effect?.rate,turns:a.turns??a.effect?.duration}:{})};
    });
    const phases=skills.find(s=>s.basic)?.phaseThresholds;
    enemy.skillProfile={...enemy.skillProfile,skills,...(phases?{redesignPhaseThresholds:phases}:{})};
  }
  applyEnemyConcepts(run,enemies);
}
