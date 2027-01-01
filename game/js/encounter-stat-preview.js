import {STAR13_ROUTE_BALANCE_REVISION} from './star13-route-balance.js';
import {pinEnemyBehaviorRelease} from './enemy-redesign-runtime.js?v=enemy-redesign-runtime-3';
// Encounter base stats by destination star, enabled through balance.json.
// Keep archived revisions immutable and available to saves already using them.
const statKeys = ['level','hp','str','mag','def','res','spd','mp'];
export function levelBand(star, role) {
  const end=star*10;
  if (role==='regionalBoss'||role==='optionalBoss'||role==='boss') return [end,end];
  if (role==='midboss') return [end-3,end-1];
  if (role==='bounty'||role==='strong') return [end-2,end];
  return [end-9,end-3];
}

export function installEncounterStatPreview(data, config) {
  if (config == null) return data;
  if (!Array.isArray(config) || !config.length) throw Error('敵能力の試遊設定が不正です');
  const revisions=new Map(), active={};
  for (const {star,revision,profiles,enabled} of config) {
    if (!Number.isInteger(star)||star<1||star>12||!Number.isSafeInteger(revision)||revision<1
      || !profiles || typeof profiles!=='object'||Array.isArray(profiles)||!Object.keys(profiles).length
      || typeof enabled!=='boolean'||revisions.has(star+':'+revision)|| (enabled&&active[star]))
      throw Error('敵能力の試遊版が不正です');
    const rows=new Map();
    for (const [id,stats] of Object.entries(profiles)) {
      const m=data.monsters.get(id), role=data.monsterMaterialDrops?.drops.get(id)?.role;
      const [min,max]=levelBand(star,role??m?.role);
      if(!m?.fixedStats||!stats||Object.keys(stats).length!==statKeys.length
        ||statKeys.some(k=>!Number.isSafeInteger(stats[k])||stats[k]<1)
        ||stats.level<min||stats.level>max)
        throw Error(`★${star}の敵能力が不正です：${id}`);
      rows.set(id,Object.freeze({...stats}));
    }
    revisions.set(star+':'+revision,rows);
    if(enabled)active[star]=revision;
  }
  data.encounterStatPreview={revisions,active:Object.freeze(active)};
  return data;
}

export function pinEnemyStatPreview(data,run) {
  // 装備差は敵能力版と独立。旧遠征には出発当時の★1〜3のルールを残す。
  if (data.encounterStatPreview?.combat) run.gearGapVersion = 1;
  if (data.currentBattleOnly && data.fixedEquipmentPublicRelease) {
    run.enemyProfileRevision=1;
    run.star13RouteBalanceRevision=STAR13_ROUTE_BALANCE_REVISION;
    // 技・反応の版は基礎能力の版とは独立。進行中の遠征は旧版を維持する。
    run.enemyBehaviorRevision=1;
    pinEnemyBehaviorRelease(run);
  }
  const active=data.encounterStatPreview?.active;
  if (active && Object.keys(active).length) run.enemyStatRevisions={...active};
}

// A v5 expedition may reach a site published after departure, even at a ★
// already pinned. Only that site's missing-placement case adopts a new version;
// previously accessible sites and materialized boss/bounty/battle snapshots stay fixed.
export function pinEnemyStatsForSite(data, run, node) {
  if (!node || run.worldVersion !== 2 || !data.encounterStatPreview || !(node.region >= 6)) return;
  const { active, revisions } = data.encounterStatPreview;
  const star = node.rank, revision = active[star];
  if (!revision) return;
  run.enemyStatRevisions ??= {};
  if (star >= 8 && run.enemyStatRevisions[star] == null) {
    run.enemyStatRevisions[star] = revision;
  }
  const pinned = run.enemyStatSiteRevisions?.[node.id] ?? run.enemyStatRevisions[star];
  const rows = revisions.get(star + ':' + pinned);
  if (pinned != null && !rows) throw Error(`この遠征を再開するには★${star}の敵能力試遊版${pinned}が必要です`);
  if (node.habitat?.some(({id}) => !rows?.has(id))) {
    const current = revisions.get(star + ':' + revision);
    if (node.habitat.some(({id}) => !current?.has(id))) throw Error(`配置能力が不足しています：${node.id}`);
    (run.enemyStatSiteRevisions ??= {})[node.id] = revision;
  }
}

export function encounterStatsForRun(data, run) {
  data = { ...data, gearGapVersion: run?.gearGapVersion, enemyProfileRevision:run?.enemyProfileRevision, star13RouteBalanceRevision:run?.star13RouteBalanceRevision };
  if (!run?.enemyStatRevisions) return data.encounterStatPreview ? {...data,encounterStatsByStar:undefined, encounterCombatByStar:undefined} : data;
  const tables=new Map(), combat=new Map();
  const selected = {...run.enemyStatRevisions};
  const siteRevision = run.enemyStatSiteRevisions?.[run.dungeonId];
  if (siteRevision != null) {
    const node = data.worldRoutes?.nodes.find(n => n.id === run.dungeonId);
    if (node) selected[node.rank] = siteRevision;
  }
  for(const [star,rev] of Object.entries(selected)) {
    const rows=data.encounterStatPreview?.revisions.get(star+':'+rev);
    if (!rows) throw Error(`この遠征を再開するには★${star}の敵能力試遊版${rev}が必要です`);
    tables.set(Number(star),rows);
    const rules=data.encounterStatPreview.combat?.get(star+':'+rev);
    if (rules) combat.set(Number(star),rules);
  }
  return {...data, encounterStatsByStar:tables, encounterCombatByStar:combat};
}
