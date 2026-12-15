import { monsterLurePatternWeight } from './alchemy-v2.js?v=player-support-1';
import { usesAffixV2 } from './affix-rulebook-v2.js?v=status-after-mnd-1';
// 出てくる敵を決める（ダンジョンと階から）。
import { makeEnemy } from './battle.js?v=player-support-1';
import { affixSum } from './character.js?v=job-change-auto-equipment-2';
import { memberMods } from './growth.js?v=job-arena-1';
import { rollMonsterElite } from './monster-stats.js?v=fixed-monsters-1';

/** そのダンジョンにふだん出るモンスター */
export function monsterPool(data, dungeonId, season, { legacy = false } = {}) {
  const world = data.worldRoutes?.nodes.find(node => node.id === dungeonId);
  if (world) return world.pool.map(id => data.monsters.get(id)).filter(m => m && (m.season === 'all' || m.season === season));
  const intro = !legacy && data.balance.dungeon?.intro_routes?.[dungeonId];
  if (intro) {
    const ids = intro.formations.flat().filter(id => id !== data.dungeons.get(dungeonId)?.bossId)
      .map(id => id === '$season' ? intro.seasonal[season] : id);
    return [...new Set(ids)].map(id => data.monsters.get(id)).filter(Boolean);
  }
  const pool = [...data.monsters.values()].filter((m) => m.dungeons.includes(dungeonId));
  const seasonal = pool.filter((m) => m.role === 'season' && m.season === season);
  const removed = new Set(seasonal.flatMap((m) => (m.replaces ?? '').split('|')));
  return [...pool.filter((m) => m.role === 'normal' && !removed.has(m.id)), ...seasonal];
}

/** 地域の常連と珍しい敵を分ける。候補を消さず、すべての種に遭遇できる重みを残す。 */
export function encounterWeights(data, dungeonId, season, { quests = [], legacy = false } = {}) {
  const pool = monsterPool(data, dungeonId, season, { legacy });
  const world = data.worldRoutes?.nodes.find(node => node.id === dungeonId);
  if (world) return pool.map(monster => ({monster,
    weight:(world.weights?.[monster.id] ?? 1) * (monster.season === season ? data.worldRoutes.seasonalWeightMultiplier ?? 1 : 1),common:true}));
  const config = data.balance.encounters ?? {};
  const count = Math.min(pool.length, Math.max(1, Math.floor(config.common_count ?? pool.length)));
  const seasonal = pool.filter((m) => m.role === 'season');
  const seasonalCount = Math.min(count, seasonal.length, Math.max(0, Math.floor(
    data.dungeons.get(dungeonId)?.kind === '季節の地'
      ? (config.seasonal_dungeon_common_count ?? seasonal.length)
      : (config.seasonal_common_count ?? seasonal.length),
  )));
  // CSV の地域内での順を保つことで、訪れるたびに常連が入れ替わらない。
  const common = [...pool.filter((m) => m.role === 'normal').slice(0, count - seasonalCount), ...seasonal.slice(0, seasonalCount)];
  const commonIds = new Set(common.map((m) => m.id));
  for (const m of pool) if (commonIds.size < count) commonIds.add(m.id);
  const rareCount = pool.length - commonIds.size;
  const share = rareCount ? Math.min(1, Math.max(0, config.common_share ?? commonIds.size / Math.max(1, pool.length))) : 1;
  return pool.map((monster) => {
    const principal = commonIds.has(monster.id);
    let weight = principal ? share / commonIds.size : (1 - share) / rareCount;
    const wanted = quests.some((q) => q.type === 'hunt' && q.targetMode !== 'dungeon'
      && q.progress < q.count && q.target === monster.id);
    if (wanted) weight *= Math.max(1, config.quest_target_weight ?? 1);
    return { monster, weight, common: principal };
  });
}

function weightedMonster(choices, rng, seen, repeatWeight) {
  const weights = choices.map((entry) => entry.weight * (seen.has(entry.monster.id) ? repeatWeight : 1));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!(total > 0)) return choices[Math.min(choices.length - 1, Math.floor(rng() * choices.length))].monster;
  let draw = rng() * total;
  for (let i = 0; i < choices.length; i++) if ((draw -= weights[i]) < 0) return choices[i].monster;
  return choices.at(-1).monster;
}

function eliteFor(data, rank, rng) {
  if (rng() >= (data.balance.dungeon?.elite_rate ?? 0.08)) return null;
  const allowed = data.elitePrefixes.filter((p) => p.minStar <= rank && p.appearRate > 0);
  let draw = rng() * allowed.reduce((sum, p) => sum + p.appearRate, 0);
  return allowed.find((p) => (draw -= p.appearRate) < 0)?.id ?? null;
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

export function planBounty(data, game, dungeonId, rng, { lure = false } = {}) {
  if (data.balance.dungeon?.intro_routes?.[dungeonId]) return null;
  const pool = [...data.monsters.values()].filter((m) => m.role === 'bounty' && m.dungeons.includes(dungeonId));
  if (!pool.length) return null;
  const active = pool.filter((m) => (game.quests ?? []).some((q) => q.type === 'bounty' && q.target === m.id && q.progress < q.count));
  const options = active.length ? active : pool;
  if (rng() >= bountyProbability(data, game, dungeonId, active.length > 0, lure)) return null;
  const floors = data.dungeonFloors.filter((row) => row.dungeonId === dungeonId && row.battles > Number(row.lastBattleIsBoss));
  if (!floors.length) return null;
  const row = floors[Math.floor(rng() * floors.length)];
  return { monsterId: options[Math.floor(rng() * options.length)].id, floor: row.floor,
    battle: Math.floor(rng() * (row.battles - Number(row.lastBattleIsBoss))) };
}

/** ワールドの地点に入るとき、賞金首を1体出すか決める。出る戦闘はボス戦以外から選ぶ。 */
export function planWorldBounty(data, game, node, rng, { lure = false, presented = [] } = {}) {
  if (data.worldRoutes.legacyMap1Encounter) return null; // #257導入前のMAP1には賞金首なし。
  if (node.bounties) {
    const options=node.bounties.filter(b=>!presented.includes(b.id));
    if (!options.length || rng()>=bountyProbability(data,game,node.id,false,lure,data.worldRoutes.bountyChance)) return null;
    const option=options.length===1 ? options[0] : options[Math.floor(rng()*options.length)];
    return {...structuredClone(option),monsterId:option.id,floor:option.floors[Math.floor(rng()*option.floors.length)],battle:0,optional:true};
  }
  const pool = [...data.monsters.values()].filter((m) => m.role === 'bounty' && m.dungeons.includes(node.id));
  if (!pool.length) return null;
  const chance = bountyProbability(data, game, node.id, false, lure, data.worldRoutes?.bountyChance ?? 0);
  if (rng() >= chance) return null;
  const battles = Math.max(1, (node.battles ?? 3) - (node.bossId ? 1 : 0));
  return { monsterId: pool[Math.floor(rng() * pool.length)].id, floor: 1, battle: Math.floor(rng() * battles) };
}

export function floorRow(data, dungeonId, floor) {
  const row = data.dungeonFloors.find((r) => r.dungeonId === dungeonId && r.floor === floor);
  if (!row) throw new Error(`dungeon_floors.csv に ${dungeonId} の ${floor}階がない`);
  return row;
}

/** ボス戦でボスと一緒に出る敵の数（balance.json の dungeon.boss_battle「boss + 1」） */
export function bossEscorts(data) {
  const m = /boss\s*\+\s*(\d+)/.exec(String(data.balance.dungeon?.boss_battle ?? ''));
  return m ? Number(m[1]) : 0;
}

/**
 * 1回の戦闘の敵
 * @param rng () => 0〜1 の乱数
 * @param boss true ならボス戦（ボス＋ふだんの敵）
 */
function drawWeighted(entries, rng, weight) {
  if (!entries.length) throw new Error('有効な敵編成がありません');
  let pick = rng() * entries.reduce((sum,entry)=>sum+weight(entry),0);
  return entries.find(entry=>(pick-=weight(entry))<0) ?? entries.at(-1);
}

const ACTION_CONTROL = new Set(['sleep','paralysis','confusion','petrify','petrify_start','stun','fear','freeze']);

function enemyTags(data,id) {
  const m = data.monsters.get(id);
  const skills=m.skillProfile?.skills ?? [];
  const statuses=[m.status,...skills.map(s=>s.status)].filter(Boolean);
  return {healer:m.tactics==='heal' || skills.some(s=>s.kind==='heal'),
    status:statuses.length>0,control:statuses.some(id=>ACTION_CONTROL.has(id) || id.startsWith('petrif'))};
}

export function makeWorldBountyOffer(data, dungeonId, row, option, season, rng) {
  const profile=row.worldEncounter;
  const authored=profile?.formation;
  if (!profile?.pool?.length) throw new Error('賞金首の出現区間が不正です');
  const size=Number(drawWeighted(Object.entries(option.escortCounts),rng,([,weight])=>weight)[0]);
  if(data.worldEnemyRedesign){
    const key=data.worldRoutes.nodes.find(n=>n.id===dungeonId)?.key;
    const candidates=data.worldEnemyRedesign.bountyEscorts[[key,option.id,row.floor,data.seasonCalendarRetired?'all':season,size].join('|')];
    if(!candidates?.length)throw Error('賞金首の御供編成がありません: '+key);
    const escorts=[...drawWeighted(candidates,rng,x=>x[1])[0]];
    const main={...makeEnemy(data,option.id,{dungeonId}),bounty:true,boss:false,bountyUniqueMaterial:option.material};
    const displayOrder=escorts.map((_,i)=>i+1);displayOrder.splice(Math.floor(escorts.length/2),0,0);
    return {escortCount:escorts.length,escortMonsterIds:escorts,displayOrder,...(data.seasonCalendarRetired?{}:{season}),escortRuleVersion:'world-enemy-v2',enemies:distinguishNames([main,...escorts.map(id=>makeEnemy(data,id,{dungeonId}))])};
  }
  const strong=new Set(authored?.strong);
  const low=new Set(authored?.lowSupport ?? profile.pool);
  const own=enemyTags(data,option.id);
  const pool=profile.pool.filter(id=>{
    const m=data.monsters.get(id);
    return m.role!=='bounty'&&!m.isBoss&&!strong.has(id)&&(m.season==='all'||m.season===season)
      &&!(own.healer&&enemyTags(data,id).healer);
  }).map(id=>({id,weight:data.monsters.get(id).season===season ? (data.worldRoutes.seasonalWeightMultiplier ?? 3):1,
    ...enemyTags(data,id)}));
  const candidates=[];
  function collect(ids, weight, healers, control, status, lows) {
    if (ids.length===size) {
      if (size<3 || lows>=2) candidates.push({ids,weight});
      return;
    }
    for (const m of pool) {
      if (ids.filter(id=>id===m.id).length>=2 || healers+Number(m.healer)>1
        || control+Number(m.control)>1 || status+Number(m.status)>2) continue;
      collect([...ids,m.id],weight*m.weight,healers+Number(m.healer),control+Number(m.control),status+Number(m.status),lows+Number(low.has(m.id)));
    }
  }
  collect([],1,Number(own.healer),Number(own.control),Number(own.status),0);
  const escorts=drawWeighted(candidates,rng,x=>x.weight).ids;
  const main={...makeEnemy(data,option.id,{dungeonId}),bounty:true,boss:false,bountyUniqueMaterial:option.material};
  const displayOrder=escorts.map((_,i)=>i+1);
  displayOrder.splice(Math.floor(escorts.length/2),0,0);
  return {escortCount:escorts.length,escortMonsterIds:escorts,displayOrder,season,escortRuleVersion:'local-section-season-v1',
    enemies:distinguishNames([main,...escorts.map(id=>makeEnemy(data,id,{dungeonId}))])};
}

function scaleEnemy(enemy, scale) {
  if (!scale) return enemy;
  enemy.hp = enemy.maxHp = Math.max(1, Math.round(enemy.maxHp * (scale.hp ?? 1)));
  enemy.str = Math.round(enemy.str * (scale.power ?? 1) * 100) / 100;
  enemy.mag = Math.round(enemy.mag * (scale.magicPower ?? scale.power ?? 1) * 100) / 100;
  if (scale.mp != null) enemy.mp = enemy.maxMp = Math.round(enemy.maxMp * scale.mp);
  if (scale.sweepEvery != null) enemy.sweepEvery = scale.sweepEvery;
  if (scale.enragedSweep) enemy.enragedSweep = { ...scale.enragedSweep };
  if (scale.sweepUses != null) {
    const sweep = enemy.skillProfile?.skills.find(skill => skill.sweep);
    if (sweep) sweep.maxUses = scale.sweepUses;
  }
  return enemy;
}

function authoredEncounter(data,dungeonId,formation,rng,{season,elites,maxElites,scale,monsterLure}) {
  const count=Number(drawWeighted(Object.entries(formation.counts),rng,([,weight])=>weight)[0]);
  const chosen=drawWeighted(formation.patterns.filter(p=>p.count===count),rng,p=>p.weight*(monsterLure?monsterLurePatternWeight(data,monsterLure,p):1));
  const ids=[...chosen.enemies];
  const variant=data.seasonCalendarRetired ? null : chosen.seasonal_variants[season];
  const seasonalVariant=variant && rng()<variant.chance ? variant.to : null;
  if (seasonalVariant) ids[variant.slot]=seasonalVariant;
  const strong=new Set(formation.strong), low=new Set(formation.lowSupport);
  const strongCount=ids.filter(id=>strong.has(id)).length,lowCount=ids.filter(id=>low.has(id)).length;
  let eliteIndex=-1;
  if (elites && maxElites>0) {
    const candidates=ids.map((id,i)=>({id,i})).filter(({id})=>data.monsters.get(id)?.eliteEligible);
    for (let i=candidates.length-1;i>0;i--) {
      const j=Math.floor(rng()*(i+1));
      [candidates[i],candidates[j]]=[candidates[j],candidates[i]];
    }
    for (const {id,i} of candidates) {
      if (!rollMonsterElite(data,id,rng)) continue;
      if (strongCount+Number(!strong.has(id))>1 || (count>=4 && lowCount-Number(low.has(id))<2)) continue;
      eliteIndex=i;
      break;
    }
  }
  const enemies=distinguishNames(ids.map((id,i)=>scaleEnemy(
    makeEnemy(data,id,{dungeonId,eliteId:i===eliteIndex?'elite':null}), scale)));
  enemies[0].formationId=chosen.id;
  if (seasonalVariant) enemies[0].seasonalVariant=seasonalVariant;
  return enemies;
}

export function makeEncounter(data, dungeonId, floor, rng, {
  boss = false, season, bountyId, elites = false, quests = [], maxElites = Infinity, rowOverride = null, monsterLure=null,
} = {}) {
  const row = rowOverride ?? floorRow(data, dungeonId, floor);
  const world = data.worldRoutes?.nodes.find(node => node.id === dungeonId);
  if (world) {
    const redesigned=Boolean(data.worldEnemyRedesign);
    const tuning = world.fixedBattles && !redesigned ? data.balance.world_combat : null;
    const ordinaryScale = tuning?.ordinary?.[world.region ?? 1];
    if (boss && row.worldFixedEncounter) {
      const fixed = row.worldFixedEncounter;
      const scale = redesigned ? null : tuning?.bosses?.[fixed.boss] ?? row.worldCombatScale;
      return distinguishNames(fixed.enemies.map(id => {
        const enemy = makeEnemy(data, id, { dungeonId, boss: id === fixed.boss });
        enemy.formationDisplayOrder = fixed.displayOrder?.indexOf(id);
        return id === fixed.boss ? scaleEnemy(enemy, scale) : enemy;
      }));
    }
    if (!boss && row.worldEncounter?.formation) {
      return authoredEncounter(data, dungeonId, row.worldEncounter.formation, rng, {season, elites, maxElites, monsterLure, scale: redesigned ? null : ordinaryScale ?? row.worldCombatScale});
    }
    const profile = row.worldEncounter ?? world;
    const count = boss ? 1 : Math.min(5, profile.counts[0] + Math.floor(rng() * (profile.counts[1] - profile.counts[0] + 1)));
    const choices = encounterWeights(data,dungeonId,season).filter(choice => profile.pool.includes(choice.monster.id)
      && (boss || count !== profile.counts[1] || profile.maxCountLevel == null
        || choice.monster.fixedStats?.level <= profile.maxCountLevel))
      .map(choice => ({ ...choice, weight: (profile.weights?.[choice.monster.id] ?? 1)
        * (choice.monster.season === season ? data.worldRoutes.seasonalWeightMultiplier ?? 1 : 1) }));
    if (!boss && !choices.length) throw new Error(`${dungeonId} に今の季節に出るモンスターがいない`);
    const solo = new Set(profile.soloMonsters ?? []);
    const healer = id => data.monsters.get(id).skillProfile?.skills.some(s => s.kind === 'heal');
    const ids = [];
    if (boss) ids.push(world.bossId);
    else for (let i=0;i<count;i++) {
      const healerCount = ids.filter(healer).length;
      const available = choices.filter(c => (!i || !solo.has(c.monster.id))
        && (healerCount < (data.worldRoutes.maxHealersPerBattle ?? Infinity) || !healer(c.monster.id)));
      if (!available.length) break;
      const id = weightedMonster(available,rng,new Set(ids),1).id;
      ids.push(id);
      if (solo.has(id)) break;
    }
    let eliteCount = 0;
    const eliteLimit = Math.min(maxElites, data.monsterElites?.maxPerBattle ?? 0);
    const enemies = ids.map(id => {
      const eliteId = elites && !boss && eliteCount < eliteLimit ? rollMonsterElite(data, id, rng) : null;
      const enemy = makeEnemy(data, id, { dungeonId, boss, eliteId });
      if (enemy.eliteId) eliteCount++;
      return scaleEnemy(enemy, row.worldCombatScale ?? (!boss ? ordinaryScale : null));
    });
    return distinguishNames(enemies);
  }
  // 保存済みの旧経路には introEncounter がないため、更新前の抽選を維持する。
  const intro = rowOverride ? rowOverride.introEncounter : data.balance.dungeon?.intro_routes?.[dungeonId];
  if (intro) {
    // 平原は各戦で1〜3体を抽選する。期待値は従来の1→2→3体と同じ。
    const ids = dungeonId === 'windward_plain'
      ? intro.formations[Math.floor(rng() * intro.formations.length)]
      : intro.formations[floor - 1];
    const enemies = ids.map(id => {
      const monsterId = id === '$season' ? intro.seasonal[season] : id;
      const enemy = makeEnemy(data, monsterId, { lv: row.enemyLevel, dungeonId, boss });
      if (!enemy.statsVersion) {
        enemy.maxHp = Math.max(1, Math.floor(enemy.maxHp * (boss ? intro.boss_hp_mul : intro.hp_mul)));
        enemy.hp = enemy.maxHp;
      }
      return enemy;
    });
    return distinguishNames(enemies);
  }
  const choices = encounterWeights(data, dungeonId, season, { quests, legacy: true });
  if (!choices.length) throw new Error(`${dungeonId} に出るモンスターがいない`);
  const enemies = [];
  if (boss) {
    const dg = data.dungeons.get(dungeonId);
    enemies.push(makeEnemy(data, dg.bossId, { lv: row.enemyLevel, dungeonId, boss: true }));
  }
  const escorts = rowOverride ? rowOverride.bossEscorts : data.balance.dungeon?.new_route_boss_escorts?.[dungeonId];
  const requestedCount = boss ? (Number.isInteger(escorts) ? escorts : bossEscorts(data)) : row.enemiesPerBattle;
  const count = Math.min(requestedCount, 5 - Number(boss) - Number(boss && Boolean(bountyId)));
  const rank = data.dungeons.get(dungeonId).rank;
  const config = data.balance.dungeon ?? {};
  const eliteLimit = Math.max(0, Math.min(maxElites, data.monsterElites?.maxPerBattle ?? config.elite_max_per_battle ?? count));
  const seen = new Set();
  let eliteCount = 0;
  for (let k = 0; k < count; k++) {
    const m = weightedMonster(choices, rng, seen, Math.max(0, data.balance.encounters?.repeat_weight ?? 1));
    seen.add(m.id);
    // ボス・賞金首と冠付きが重なって難度が跳ねることを避ける。
    const canElite = elites && !boss && !bountyId && (m.fixedStats || rank >= (config.elite_min_star ?? 1)) && eliteCount < eliteLimit;
    const eliteId = canElite ? (m.fixedStats ? rollMonsterElite(data, m.id, rng) : eliteFor(data, rank, rng)) : null;
    if (eliteId) eliteCount += 1;
    enemies.push(makeEnemy(data, m.id, { lv: row.enemyLevel, dungeonId, eliteId }));
  }
  if (bountyId) {
    const enemy = makeEnemy(data, bountyId, { lv: row.enemyLevel, dungeonId, boss: true });
    if (boss) enemies.push({ ...enemy, bounty: true });
    else enemies[0] = { ...enemy, bounty: true };
  }
  return distinguishNames(enemies);
}

function distinguishNames(enemies) {
  // 同じ名前が並ぶときは A・B… をつける
  const names = {};
  for (const e of enemies) names[e.name] = (names[e.name] ?? 0) + 1;
  const idx = {};
  for (const e of enemies) {
    if (names[e.name] > 1) { idx[e.name] = (idx[e.name] ?? 0) + 1; e.name = `${e.name}${'ABCDEFGH'[idx[e.name] - 1]}`; }
  }
  return enemies;
}


/** 深層地域の開放条件。現行の依頼・踏破済みデータも経路を開く。 */
export function dungeonRouteUnlocked(data, game, dungeon) {
  const cleared = game.cleared ?? {};
  if (dungeon.kind !== '深層' || dungeon.rank <= 3 || cleared[dungeon.id]) return true;
  if (game.quests?.some((quest) => quest.dungeonId === dungeon.id || quest.destinationIds?.includes(dungeon.id)
    || data.monsters.get(quest.target)?.dungeons.includes(dungeon.id))) return true;
  const previousRegionEnd = Math.floor((dungeon.rank - 1) / 3) * 3;
  return [...data.dungeons.values()].some((entry) => entry.kind === '標準' && entry.rank >= previousRegionEnd && cleared[entry.id] > 0);
}

