export function encounterMonsters(game, enemies) {
  const catalog = (game.catalog ??= {});
  catalog.gear ??= [];
  catalog.monsters = [...new Set([...(catalog.monsters ?? []), ...enemies.map((enemy) => enemy.monsterId).filter(Boolean)])];
  const sightings = (catalog.sightings ??= {});
  for (const enemy of enemies) if (enemy.rare && !enemy.rareCounted) {
    const seen=catalog.rareEncounters??={};
    seen[enemy.monsterId]=(seen[enemy.monsterId]??0)+1;
    enemy.rareCounted=true;
  }
  for (const enemy of enemies) if (enemy.monsterId && Number.isFinite(enemy.maxHp) && !sightings[enemy.monsterId]) {
    sightings[enemy.monsterId] = {
      lv: enemy.baseStats?.level ?? enemy.lv, hp: enemy.baseStats?.hp ?? enemy.maxHp, mp: enemy.baseStats?.mp ?? enemy.maxMp,
      ...Object.fromEntries(['str','mag','def','res','spd'].map(key => [key, enemy.baseStats?.[key] ?? enemy[key]])),
    };
  }
}

/** HP0の個体を数える。勝利時は石化による行動不能も討伐に含む。 */
export function recordMonsterDefeats(game, enemies, {won=false}={}) {
  const defeats = ((game.catalog ??= {}).defeats ??= {});
  for (const enemy of enemies) if (enemy.monsterId && (enemy.hp <= 0 || (won && enemy.statuses?.petrify))) {
    if (enemy.fled) {
      const escaped=game.catalog.rareEscapes??={};
      escaped[enemy.monsterId]=(escaped[enemy.monsterId]??0)+1;
      continue;
    }
    defeats[enemy.monsterId] = (defeats[enemy.monsterId] ?? 0) + 1;
  }
}

export function learnMonsterElements(game, enemy, elements, scanned = false) {
  if (!enemy.monsterId || (!scanned && !elements.length)) return;
  if (!game.catalog?.monsters?.includes(enemy.monsterId)) encounterMonsters(game, [enemy]);
  const discoveries = (game.catalog.affinities ??= {});
  const entry = (discoveries[enemy.monsterId] ??= { elements: [], scanned: false });
  entry.elements = [...new Set([...entry.elements, ...elements.filter((id) => id)])];
  entry.scanned ||= scanned;
}

/** 調査でHPを図鑑に記録する。通常攻撃での属性判明とは分ける。 */
export function learnMonsterHp(game, enemy) {
  if (!enemy.monsterId) return;
  encounterMonsters(game, [enemy]);
  const discoveries = (game.catalog.affinities ??= {});
  const entry = (discoveries[enemy.monsterId] ??= { elements: [], scanned: false });
  entry.hp = true;
}

export function learnMonsterStates(game, enemy) {
  if(!enemy.monsterId)return;
  encounterMonsters(game,[enemy]);
  const entries=(game.catalog.affinities??={});
  const found=(entries[enemy.monsterId]??={elements:[],scanned:false});
  found.statuses=true;
}
function affinityDiscovery(game, enemy) {
  const entry = game?.catalog?.affinities?.[enemy.monsterId ?? enemy.id];
  return { known: new Set(entry?.elements), scanned: Boolean(entry?.scanned || enemy.revealed) };
}

export function knownMonsterAffinities(game, enemy) {
  const { known, scanned } = affinityDiscovery(game, enemy);
  if (scanned) {
    for (const id of [...(enemy.strongWeak ?? []), ...enemy.weak]) known.add(id);
  }
  return known;
}

/** 敵データのうち、戦闘で確認した相性だけを図鑑に出す。 */
export function monsterKnowledge(data, game, enemy) {
  const { known, scanned } = affinityDiscovery(game, enemy);
  const weak = [];
  const resist = [];
  const normal = [];
  for (const [id, element] of data.elements) {
    if (enemy.strongWeak?.includes(id)) {
      if (known.has(id) || scanned) weak.push('★' + element.name);
    } else if (enemy.weak.includes(id)) {
      if (known.has(id) || scanned) weak.push(element.name);
    } else if (known.has(id)) {
      if (enemy.immune?.includes(id)) resist.push('×' + element.name);
      else (enemy.resist.includes(id) ? resist : normal).push(element.name);
    }
  }
  return { weak, resist, normal, scanned };
}

export function hitEffectiveness(multiplier) {
  if (multiplier > 1 + 1e-9) return 'weak';
  if (multiplier < 1 - 1e-9) return 'resist';
  return 'normal';
}

/** 実行した行動の公開情報だけを保存する。技の抽選条件や倍率は記録しない。 */
export function learnMonsterAction(game, enemy, skill) {
  if (!enemy.monsterId || !skill?.name) return;
  if (!game.catalog?.monsters?.includes(enemy.monsterId)) encounterMonsters(game, [enemy]);
  const attack = ['attack', 'charge'].includes(skill.kind);
  const action = {
    name: skill.name, kind: skill.kind, basic: Boolean(skill.basic),
    ...(attack ? { magic: Boolean(skill.magic), element: Array.isArray(skill.element) ? [...skill.element] : skill.element ?? 'none' } : {}),
    targets: skill.targets ?? skill.target ?? (skill.sweep ? 'all' : attack ? 1 : null),
    ...(skill.stat ? { stat: skill.stat } : {}),
    ailments: [...new Set([...(skill.ailments ?? []).map(a => a.id), skill.status].filter(Boolean))]
      .sort().map(id => ({ id })),
  };
  const actions = ((game.catalog.observedActions ??= {})[enemy.monsterId] ??= []);
  const key = JSON.stringify(action);
  if (!actions.some(known => JSON.stringify(known) === key)) actions.push(action);
}

/** 討伐数・技マスターではなく、実際の観測記録を参照する。 */
export function observedMonsterActions(game, monster) {
  return game.catalog?.observedActions?.[monster.monsterId ?? monster.id] ?? [];
}
