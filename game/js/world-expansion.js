// 季節廃止後の地図に追加。旧45地点の素材・制作・過去の遠征用マスターは再構成しない。
import { installWorldData } from './world-journey.js?v=enemy-redesign-runtime-3';
import { registerNamedDrops } from './drop-refresh-named.js?v=gear12-1';
import { currentMonsterRole } from './enemy-placement-role.js';
import { levelBand } from './encounter-stat-preview.js?v=enemy-redesign-runtime-3';
import { essenceGrade, essenceGradeId } from './essence-grades.js?v=essence-refresh-1';

function addProfiles(data,id,role,profiles,essenceFamily) {
  const preview = data.encounterStatPreview;
  for (const [star, profile] of Object.entries(profiles)) {
    const {actionCount, ...stats} = profile;
    const key = star + ':' + preview.active[star];
    const rows = preview.revisions.get(key);
    const [min,max] = levelBand(Number(star),role);
    if (!rows || rows.has(id) || !preview.combat.has(key)
        || (essenceFamily && !data.essenceDefs.has(essenceGradeId(essenceFamily,essenceGrade(star))))
        || !['level','hp','mp','str','mag','def','res','spd'].every(k => Number.isSafeInteger(stats[k]) && stats[k] > 0)
        || stats.level < min || stats.level > max || ![1,2,3,4].includes(actionCount)) {
      throw Error('追加地域の配置能力が不正です：' + id + ' ★' + star);
    }
    // 新IDだけを追加。再登場する既存個体は同じ★の現行値を共有する。
    rows.set(id, Object.freeze(stats));
    preview.combat.get(key).actions.set(id,actionCount);
  }
}

function addMonster(data, id, cfg, icon) {
  const {name, types, role, tactic, weak, resist, strongWeak, immune, statusAffinity,
    actions, profiles, baseExp, baseAp, essenceFamily} = cfg;
  const rank = Number(Object.keys(profiles)[0]);
  const elements = [...weak, ...resist, ...strongWeak, ...immune];
  if (data.monsters.has(id) || !['normal','strong','midboss','boss','bounty'].includes(role)
      || ![baseExp,baseAp].every(v => Number.isSafeInteger(v) && v > 0)
      || new Set(elements).size !== elements.length || elements.some(e => !data.elements.has(e))
      || !actions.length || actions[0].mp !== 0 || actions.some(a => (a.element && !data.elements.has(a.element))
        || a.ailments?.some(s => !data.statusEffects.has(s.id) || !(s.rate >= 0 && s.rate <= 1)))) {
    throw Error('追加地域の敵設定が不正です：' + id);
  }
  addProfiles(data,id,role,profiles,essenceFamily);
  const preview = data.encounterStatPreview;
  const fixedStats = preview.revisions.get(rank + ':' + preview.active[rank]).get(id);
  const skills = actions.map((a,i) => ({...a, id:id+'_'+a.id, basic:i===0, magic:a.type==='magic',
    ...(a.kind==='heal' ? {rate:a.rate ?? a.effect?.maxHpRate} : {}),
    ...(a.ailments?.length ? {status:a.ailments[0].id,statusRate:a.ailments[0].rate} : {})}));
  // 魔法しか持たない追加地域のボスにも、沈黙中は単体の基本攻撃を残す。
  // 明示された代替技と、物理行動を持つ個体の抽選は維持する。
  if ((role === 'boss' || role === 'midboss') && skills.every(s => s.magic)) {
    skills[0].silenceFallback ??= {id:'strike',name:'体当たり',kind:'attack',element:'blunt',power:0.75,targets:1,mp:0};
  }
  if (skills.some(a => a.kind === 'heal' && !(a.rate > 0 && a.rate <= 1))) {
    throw Error('追加地域の回復率が不正です：' + id);
  }
  if (role === 'midboss' || role === 'strong') data.rewardProfiles[id] = {role};
  data.monsters.set(id, {id,name,rank,role,types,weak,resist,strongWeak,immune,statusAffinity,
    baseExp,baseAp,essenceFamily,fixedStats,dungeons:[],season:'all',isBoss:role==='boss'||role==='midboss',
    icon,hpMul:1,atkMul:1,defMul:1,resMul:1,spdMul:1,attackElement:skills[0].element,
    magicRate:skills[0].magic ? 1 : 0,status:null,statusRate:0,tactics:null,
    skillProfile:{version:2,level:fixedStats.level,role:tactic,skills}});
}

export function installRegion(data, config, region) {
  // 旧装備や旧制作を再現する比較用データには追加地域の戦利品が存在しない。
  if (!config || !data.introEquipmentTrial?.publicRelease || !data.balance.loot_refresh?.active) return data;
  const {entryStone,entries,nodes,enemies,bountyEscorts,namedItems} = config;
  const routes = data.worldRoutes;
  if (!nodes.length || nodes.some(n=>n.region !== region) || !routes.stones.some(s => s.id === entryStone && s.region === region && !s.entries.length)) {
    throw Error('追加地域の転移石が不正です');
  }
  // ★8〜10は氷原、★11〜12はユグドラから登場。既存の★別配置版は変更しない。
  const preview = data.encounterStatPreview;
  const active = {...preview.active};
  for (const star of new Set(nodes.map(node=>node.rank))) {
    if (active[star]) continue;
    if (![8,9,10,11,12].includes(star)) throw Error('追加地域の★設定が不正です');
    active[star] = 1;
    preview.revisions.set(star+':1', new Map());
    preview.combat.set(star+':1', {actions:new Map()});
  }
  preview.active = Object.freeze(active);
  for (const [id,profiles] of Object.entries(config.guestProfiles ?? {})) {
    const guest = data.monsters.get(id);
    const role=currentMonsterRole(data,id);
    if (!guest || !['normal','strong'].includes(role)) throw Error('再登場する敵が不正です：' + id);
    addProfiles(data,id,role,profiles);
  }
  for (const [id,cfg] of Object.entries(enemies)) addMonster(data,id,cfg,config.icon ?? '❄️');
  for (const node of nodes) {
    for (const b of node.bounties) {
      data.monsters.get(b.id).dungeons.push(node.id);
      data.rewardProfiles[b.id] = {role:'bounty',referenceId:b.referenceId,experienceMultiplier:3,
        apMultiplier:3,gold:b.rewardGold,fame:0,extras:[]};
    }
    for (const section of node.sections) {
      const {counts,patterns} = section.formation;
      if (patterns.some(p => p.enemies.length !== p.count || !(p.weight > 0)
          || !counts[p.count] || p.enemies.some(id => !section.pool.includes(id)))
          || Object.values(counts).reduce((a,b)=>a+b,0) !== 100
          || Object.entries(counts).some(([count,total]) =>
            patterns.filter(p=>p.count===Number(count)).reduce((sum,p)=>sum+p.weight,0) !== total)) {
        throw Error('追加地域の編成が不正です：' + section.id);
      }
    }
  }
  const stones = routes.stones.map(s => s.id === entryStone ? {...s,entries} : s);
  stones.push(...(config.newStones ?? []));
  installWorldData(data,{...routes,stones,nodes}, {append:true});
  for (const node of data.worldRoutes.nodes.filter(n => n.region === region)) {
    delete data.dungeons.get(node.id).days;
    const rows = preview.revisions.get(node.rank + ':' + preview.active[node.rank]);
    for (const {id} of node.habitat) {
      if (!rows?.has(id)) throw Error('追加地域の配置能力が未登録です：' + id);
    }
    data.worldEnemyRedesign.nodes[node.id] = node;
  }
  Object.assign(data.worldEnemyRedesign.bountyEscorts,bountyEscorts);
  // 通常敵・強敵は通常装備とは別枠。ボスと賞金首の固有品は既存の役割別抽選を通す。
  for (const [key,target] of registerNamedDrops(data,namedItems)) {
    if (target.role === 'normal' || target.role === 'strong') data.extraNamedDrops.set(key,target);
  }
  const rows = data.introEquipmentTrial.rows;
  for (const [, , template, id, name, fixed] of namedItems) {
    const base = rows.get(template);
    if (!base || rows.has(id)) throw Error('追加地域の装備原型が不正です：' + id);
    rows.set(id,{...base,name,fixed});
  }
  return data;
}
