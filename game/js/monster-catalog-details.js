import { enemyHitPointsLabel, fixedEnemySkillHitPoints } from './enemy-skill-accuracy.js';
import {applyLevelRelativePlaytestBalance,applyLevelRelativeFieldPlaytestBalance,applyLevelRelativeStar1PlaytestBalance} from './level-relative-playtest-balance.js?v=level-relative-playtest-5-star1-1';
import {applyEnemyBehaviors} from './enemy-redesign-runtime.js?v=enemy-redesign-runtime-3';
import { fieldEnemyHpRate } from './encounter.js?v=collection-xp-d-1';
import { knownMonsterAffinities, observedMonsterActions } from './monster-knowledge.js?v=enemy-redesign-runtime-1';
import { MONSTER_UNLOCK_THRESHOLDS } from './monster-catalog.js?v=enemy-category-icons-1';
import { catalogSpecialActions } from './enemy-redesign-special.js?v=monster-disclosure-1';
import { makeEnemy, enemyStatusTier } from './battle.js?v=collection-xp-d-1';
import { activeWorldEnemyCombatRules, applyScopedBossBasicAttacks } from './dungeon.js?v=level-relative-playtest-5-star1-1';
import { applyEnemyTacticsForRun } from './enemy-tactics-rollout.js?v=season-calendar-1';
import { pinEnemyStatPreview, encounterStatsForRun } from './encounter-stat-preview.js?v=enemy-redesign-runtime-3';

// Existing saves only know monster IDs, not the site of each encounter.
// Do not present discovered locations as historical encounters.
export function catalogSites(data, game, monster, dungeonId) {
  const recorded=game.catalog?.encounterSites?.[monster.id] ?? {};
  const hasHistory=Object.keys(recorded).length>0;
  const discovered=new Set([...(game.worldJourney?.seen??[]),...(game.worldJourney?.visited??[])]);
  return matchingSites(data,monster,recorded,n=>dungeonId ? n.id===dungeonId :
    Object.hasOwn(recorded,n.id)||(!hasHistory&&(discovered.has(n.key)||game.cleared?.[n.id]>0)));
}

// 素材の候補には遭遇地点に加えて発見済みの地点も含める。購入・討伐条件は表示側で判定する。
export function knownHabitatSites(data,game,monster) {
  const recorded=game.catalog?.encounterSites?.[monster.id] ?? {};
  const seen=new Set(game.worldJourney?.seen??[]);
  return matchingSites(data,monster,recorded,n=>Object.hasOwn(recorded,n.id)||seen.has(n.key));
}

function matchingSites(data,monster,recorded,include) {
  return (data.worldRoutes?.nodes??[]).filter(n=>!n.pending && include(n) &&
    (n.habitat??[]).some(h=>h.id===monster.id))
    .map(n=>({id:n.id,name:data.dungeons.get(n.id)?.name??n.name??n.id,
      star:data.dungeons.get(n.id)?.rank??n.rank, observed:Object.hasOwn(recorded,n.id),
      floors:recorded[n.id]??[]}))
    .sort((a,b)=>a.star-b.star);
}

export function catalogEnemyProfiles(data, monster, site) {
  if(!site) return [];
  const pin={}; pinEnemyStatPreview(data,pin);
  const live=encounterStatsForRun(data,pin);
  const rules=activeWorldEnemyCombatRules(live);
  const rows=(live.dungeonFloors??[]).filter(r=>r.dungeonId===site.id &&
    r.worldFixedEncounter?.enemies?.includes(monster.id));
  const floors=[...new Set([...site.floors,...rows.map(r=>r.floor)])];
  if(!floors.length) floors.push(1);
  const profiles=[];
  for(const floor of floors) {
    const fixed=rows.find(r=>r.floor===floor)?.worldFixedEncounter;
    const enemy=makeEnemy(live,monster.id,{dungeonId:site.id,lv:monster.fixedStats?.level??1,
      boss:fixed?.boss===monster.id||monster.isBoss,formationSize:fixed?.enemies?.length??1});
    if(monster.role==='bounty'||live.monsterMaterialDrops?.drops.get(monster.id)?.role==='bounty') {
      enemy.bounty=true;
      // Optional bounty encounters use boss:false even when the fixed monster
      // master has isBoss. Match the two newly reviewed ★1 bounty placements.
      if(site.star===1&&rules.levelRelativePlaytestRevision===5&&
         ['map1_bounty_almiraj','map1_bounty_oberon'].includes(monster.id))enemy.boss=false;
    }
    if (!fixed && !enemy.boss && !enemy.bounty) {
      enemy.hp = enemy.maxHp = Math.max(1, Math.round(enemy.maxHp * fieldEnemyHpRate(live, site.star)));
    }
    const run={...rules,enemyProfileRevision:pin.enemyProfileRevision,enemyBehaviorRevision:pin.enemyBehaviorRevision,enemyBossRevision:pin.enemyBossRevision,enemyBossReleaseIds:pin.enemyBossReleaseIds,enemyIndividualReleaseIds:pin.enemyIndividualReleaseIds,dungeonId:site.id,floor};
    const roster=fixed?.enemies?.length&&!enemy.bounty?fixed.enemies.map(id=>id===monster.id?enemy:makeEnemy(live,id,{dungeonId:site.id,boss:(fixed.bosses??[fixed.boss]).includes(id),formationSize:fixed.enemies.length})):[enemy];
    applyEnemyTacticsForRun(run,roster);
    applyEnemyBehaviors(run,roster,site.star);
    applyScopedBossBasicAttacks(run,roster);
    applyLevelRelativePlaytestBalance(run,roster);
    if(fixed)applyLevelRelativeFieldPlaytestBalance(run,roster);
    applyLevelRelativeStar1PlaytestBalance(live,run,roster,enemy.bounty?'bounty':fixed?'fixed':'field');
    const skills=enemy.skillProfile?.skills??[];
    const key=JSON.stringify([skills,enemy.redesignSpecial?.phase2Profile?.skills,catalogSpecialActions(enemy)]);
    const old=profiles.find(p=>p.key===key);
    if(old) old.floors.push(floor);
    else profiles.push({key,enemy,skills,floors:[floor]});
  }
  return profiles;
}

const kinds={strongPrepare:'予告',attack:'攻撃',charge:'溜め攻撃',heal:'回復',buff:'強化',debuff:'弱体化',cover:'かばう',barrier:'障壁',resource:'資源操作',escape:'逃走',reflect:'反射',special:'特殊行動',cleanse:'状態異常解除',speedDisrupt:'弱体化'};
const targets={all:'全体',self:'自身',otherEnemy:'敵側の味方1体',ally:'敵側の味方1体',enemySide:'敵側1体'};
export function catalogAction(data, skill) {
  const attack=['attack','charge'].includes(skill.kind);
  const raw=skill.targets??skill.target??(skill.sweep?'all':attack?1:null);
  const target=typeof raw==='number' ? (raw===0?'':raw===1?'単体':`最大${raw}体`) : targets[raw]??'';
  const element=attack ? (Array.isArray(skill.element)?skill.element:String(skill.element??'none').split('|'))
    .map(id=>id==='none'?'無属性':data.elements.get(id)?.name??id).join('・') : '';
  const statuses=[...new Set([...(skill.ailments??[]).map(a=>a.id),skill.status].filter(Boolean))]
    .map(id=>data.statusEffects?.get(id)?.name??(id==='statdown'?'弱体':id));
  const stats={str:'攻撃力',mag:'魔力',def:'防御力',res:'魔法防御',spd:'素早さ'};
  const statName=stats[skill.stat];
  const statEffect=statName && ['buff','debuff'].includes(skill.kind) ? statName+(skill.kind==='buff'?'上昇':'低下') : '';
  const accuracy=enemyHitPointsLabel(skill.accuracyPoints);
  const conditional=enemyHitPointsLabel(skill.observedConditionalHitPoints);
  const down=stats[skill.targetDebuffStat??skill.targetDebuff?.stat];
  const effect=[statEffect,down ? down+'低下' : '',
    skill.kind==='speedDisrupt'?'次の巡に行動が遅くなる':'',attack&&!skill.magic&&accuracy?'命中補正'+accuracy:'',
    attack&&!skill.magic&&conditional?'条件付き命中補正'+conditional:''].filter(Boolean).join('・');
  return {name:skill.name, basic:!!skill.basic, type:attack?(skill.legacyMagicRate>0?(skill.legacyMagicRate>=1?'魔法':'物理・魔法'):skill.magic?'魔法':'物理'):'',
    kind:kinds[skill.kind]??'特殊行動',target,element,statuses,effect};
}

// The five-kill completion threshold is shared with the unique-drop reveal.
// Before completion this function reads only the existing observation record.
export function catalogMonsterActions(data, game, monster, profiles=[]) {
  const observed=observedMonsterActions(game,monster);
  if((game.catalog?.defeats?.[monster.id]??0)<MONSTER_UNLOCK_THRESHOLDS.drops)return observed;
  const entries=[...observed];
  const add=(enemy,skill)=>entries.push({...skill,accuracyPoints:fixedEnemySkillHitPoints(enemy,skill)});
  if(monster.isRare) {
    const action={
      heal:['傷を癒やした！','heal'],eva:['身をひるがえした！','buff'],
      swap:['守りを切り替えた！','buff'],spd:['勢いをつけた！','buff'],
      def:['守りを固めた！','buff'],res:['守りを固めた！','buff'],
    }[monster.act?.[0]];
    if(action)add(monster,{name:action[0],kind:action[1],targets:'self'});
    add(monster,{name:'逃げ出した！',kind:'escape',targets:'self'});
  } else {
    if(!profiles.length) {
      const enemy=makeEnemy(data,monster.id,{lv:monster.fixedStats?.level??1,boss:monster.isBoss});
      profiles=[{enemy,skills:enemy.skillProfile?.skills??[]}];
    }
    const addSkill=(enemy,skill)=>{
      const variants=[skill,...Object.values(skill.phaseVariants??{}).map(v=>({...skill,...v}))];
      for(const variant of variants) {
        add(enemy,variant);
        if(variant.alternatingBasic)add(enemy,{...variant,...variant.alternatingBasic});
        if(variant.basic&&variant.magic&&variant.silenceFallback)add(enemy,{
          ...variant,...variant.silenceFallback,type:'physical',magic:false,
          status:undefined,statusRate:undefined,ailments:undefined,
        });
      }
    };
    for(const {enemy,skills} of profiles) {
      for(const skill of [...skills,...(enemy.redesignSpecial?.phase2Profile?.skills??[])])addSkill(enemy,skill);
      for(const skill of catalogSpecialActions(enemy))add(enemy,skill);
      if(!skills.length)add(enemy,{name:'通常攻撃',kind:'attack',basic:true,
        magic:enemy.magicRate>=1,legacyMagicRate:enemy.magicRate,element:enemy.attackElement,targets:1,status:enemy.status});
    }
  }
  // Match displayed facts, preserving an observed conditional hit modifier
  // instead of duplicating a master row. Genuine target/element variants remain.
  const seen=new Set();
  return entries.filter(skill=>{
    const a=catalogAction(data,{...skill,observedConditionalHitPoints:undefined});
    a.statuses.sort();
    const key=JSON.stringify(a);
    if(seen.has(key))return false;
    seen.add(key);
    return true;
  });
}

const AFFINITY_TIERS = [
  ['strongWeak','★','大弱点'], ['weak','◎','弱点'], ['resist','△','耐性'],
  ['immune','×','無効'], ['normal','〇','通常'],
];

const emptyGroups = () => Object.fromEntries(AFFINITY_TIERS.map(([key]) => [key, []]));
const statusKeys = new Map(AFFINITY_TIERS.map(([key,symbol]) => [symbol,key]));

// 部分判明の間は確認した属性だけを返す。無属性は相性判定の対象外。
export function enemyAffinityGroups(data, game, enemy, known) {
  const groups = emptyGroups();
  const visible = known.elements ? data.elements : knownMonsterAffinities(game, enemy);
  for (const [id, element] of data.elements) {
    if (id === 'none' || !visible.has(id)) continue;
    const key = enemy.immune?.includes(id) ? 'immune' : enemy.strongWeak?.includes(id) ? 'strongWeak'
      : enemy.weak?.includes(id) ? 'weak' : enemy.resist?.includes(id) ? 'resist' : 'normal';
    groups[key].push(element.name);
  }
  const statusGroups = emptyGroups();
  if (known.statuses) {
    for (const [id, status] of data.statusEffects ?? []) {
      const symbol = enemyStatusTier(data, enemy, id);
      statusGroups[statusKeys.get(symbol) ?? 'normal'].push(status.name);
    }
  }
  return {groups, statusGroups};
}

export function catalogAffinityGroups(groups, complete) {
  const rows = [];
  for (const [key, symbol, label] of AFFINITY_TIERS) {
    const names = groups[key];
    if (!names.length) continue;
    if (key === 'normal' && complete) {
      rows.push({key, symbol, label, names:[rows.length ? 'その他' : 'すべて']});
    } else {
      rows.push({key, symbol, label, names});
    }
  }
  return rows;
}
