import { monsterUnlocks, MONSTER_UNLOCK_THRESHOLDS } from '../monster-catalog.js?v=job-arena-1';
import { enemyAffinityGroups } from '../monster-catalog-details.js?v=enemy-affinities-1';

// Same defeat gates as the town bestiary. A scan can reveal affinities
// or HP early, but never reveals the enemy's skill list ahead of its gate.
export function battleEnemyDetail(data, game, enemy) {
  const id=enemy.monsterId??enemy.id;
  const count=game.catalog?.defeats?.[id]??0;
  const monster=enemy.rare ? enemy : data.monsters.get(id);
  const known=monster?monsterUnlocks(monster,count,game.catalog?.affinities?.[id]):{};
  const t=MONSTER_UNLOCK_THRESHOLDS;
  const basic=count>=t.types && Boolean(monster);
  const skills=count>=t.elements && Boolean(monster);
  const {groups,statusGroups}=enemyAffinityGroups(data,game,enemy,known);
  const source=enemy.rare ? [{name:'逃走',kind:'escape'},{name:'特殊行動',kind:'special'}] : enemy.skillProfile?.skills?.length?enemy.skillProfile.skills:
    [{name:'通常攻撃',kind:'attack',basic:true,element:enemy.attackElement}];
  const actions=basic?source.filter(s=>skills||s.basic).map(s=>{
    const isAttack=s.kind==='attack'||s.kind==='charge';
    const ids=Array.isArray(s.element)?s.element:String(s.element??'none').split('|');
    const attribute=isAttack?ids.map(key=>key==='none'?'無属性':data.elements.get(key)?.name??key).join('・'):'—';
    return {name:s.name,basic:!!s.basic,attribute};
  }):[];
  return {count, hp:!!known.hp, mp:!!known.stats, types:!!known.types, allAffinities:!!known.elements,
    groups, statusGroups, statuses:!!known.statuses, basic, skills, actions,
    thresholds:{hp:t.hp,mp:t.stats,types:t.types,affinities:t.elements,statuses:t.statuses,basic:t.types,skills:t.elements}};
}
