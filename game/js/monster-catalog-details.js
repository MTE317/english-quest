import { fieldEnemyHpRate } from './encounter.js?v=ultimate-rarity-2';
import { makeEnemy } from './battle.js?v=ultimate-rarity-2';
import { activeWorldEnemyCombatRules, applyScopedBossBasicAttacks } from './dungeon.js?v=region-warps-1';
import { applyEnemyTacticsForRun } from './enemy-tactics-rollout.js?v=season-calendar-1';
import { pinEnemyStatPreview, encounterStatsForRun } from './encounter-stat-preview.js';

// Existing saves only know monster IDs, not the site of each encounter.
// Do not present discovered locations as historical encounters.
export function catalogSites(data, game, monster, dungeonId) {
  const recorded=game.catalog?.encounterSites?.[monster.id] ?? {};
  const discovered=new Set([...(game.worldJourney?.seen??[]),...(game.worldJourney?.visited??[])]);
  return (data.worldRoutes?.nodes??[]).filter(n=>!n.pending &&
    (n.habitat??[]).some(h=>h.id===monster.id) &&
    (dungeonId ? n.id===dungeonId : Object.hasOwn(recorded,n.id) ||
      (!Object.keys(recorded).length && (discovered.has(n.key)||game.cleared?.[n.id]>0))))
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
      boss:fixed?.boss===monster.id||monster.isBoss});
    if(monster.role==='bounty'||live.monsterMaterialDrops?.drops.get(monster.id)?.role==='bounty') enemy.bounty=true;
    if (!fixed && !enemy.boss && !enemy.bounty) {
      enemy.hp = enemy.maxHp = Math.max(1, Math.round(enemy.maxHp * fieldEnemyHpRate(live, site.star)));
    }
    const run={...rules,dungeonId:site.id,floor};
    applyEnemyTacticsForRun(run,[enemy]);
    applyScopedBossBasicAttacks(run,[enemy]);
    const skills=enemy.skillProfile?.skills??[];
    const key=JSON.stringify(skills);
    const old=profiles.find(p=>p.key===key);
    if(old) old.floors.push(floor);
    else profiles.push({key,enemy,skills,floors:[floor]});
  }
  return profiles;
}

const kinds={attack:'攻撃',charge:'溜め攻撃',heal:'回復',buff:'強化',debuff:'弱体化',cover:'かばう',barrier:'障壁',resource:'資源操作'};
const targets={all:'全体',self:'自身',otherEnemy:'敵側の味方1体',ally:'敵側の味方1体'};
export function catalogAction(data, skill) {
  const attack=['attack','charge'].includes(skill.kind);
  const raw=skill.targets??skill.target??(skill.sweep?'all':attack?1:null);
  const target=typeof raw==='number' ? (raw===1?'単体':`最大${raw}体`) : targets[raw]??'';
  const element=attack ? (Array.isArray(skill.element)?skill.element:String(skill.element??'none').split('|'))
    .map(id=>data.elements.get(id)?.name??(id==='none'?'無属性':id)).join('・') : '';
  const statuses=[...new Set([...(skill.ailments??[]).map(a=>a.id),skill.status].filter(Boolean))]
    .map(id=>data.statusEffects.get(id)?.name??id);
  return {name:skill.name, basic:!!skill.basic, type:attack?(skill.legacyMagicRate>0?(skill.legacyMagicRate>=1?'魔法':'物理・魔法'):skill.magic?'魔法':'物理'):'',
    kind:kinds[skill.kind]??'特殊行動',target,element,statuses};
}

export function catalogAffinityGroups(entries) {
  const result=[];
  for(const [symbol,label] of [['★','大弱点'],['◎','弱点'],['△','耐性'],['×','無効']]){
    const names=entries.filter(e=>e.symbol===symbol).map(e=>e.name);
    if(names.length)result.push({symbol,label,names});
  }
  const normal=entries.filter(e=>e.symbol==='〇'||e.symbol==='○').length;
  if(normal)result.push({symbol:'〇',label:'通常',names:[],summary:normal===entries.length?'すべて通常':'その他：通常'});
  return result;
}
