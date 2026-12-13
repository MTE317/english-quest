import { monsterUnlocks, MONSTER_UNLOCK_THRESHOLDS } from '../monster-catalog.js?v=catalog-unlocks-5-1';
import { knownMonsterAffinities } from '../monster-knowledge.js?v=battle-affinity-preview-1';

// Same 1/2 defeat gates as the town bestiary. A scan can reveal affinities
// or HP early, but never reveals the enemy's skill list ahead of its gate.
export function battleEnemyDetail(data, game, enemy) {
  const id=enemy.monsterId??enemy.id;
  const count=game.catalog?.defeats?.[id]??0;
  const monster=data.monsters.get(id);
  const known=monster?monsterUnlocks(monster,count,game.catalog?.affinities?.[id]):{};
  const t=MONSTER_UNLOCK_THRESHOLDS;
  const basic=count>=t.types && Boolean(monster);
  const skills=count>=t.elements && Boolean(monster);
  const discovered=knownMonsterAffinities(game,{...enemy,weak:enemy.weak??[]});
  const groups={strongWeak:[],weak:[],resist:[],immune:[],normal:[]};
  for(const [key,element] of data.elements) {
    if(!known.elements&&!discovered.has(key))continue;
    const type=enemy.immune?.includes(key)?'immune':enemy.strongWeak?.includes(key)?'strongWeak':
      enemy.weak?.includes(key)?'weak':enemy.resist?.includes(key)?'resist':'normal';
    groups[type].push(element.name);
  }
  const source=enemy.skillProfile?.skills?.length?enemy.skillProfile.skills:
    [{name:'通常攻撃',kind:'attack',basic:true,element:enemy.attackElement}];
  const actions=basic?source.filter(s=>skills||s.basic).map(s=>{
    const isAttack=s.kind==='attack'||s.kind==='charge';
    const ids=Array.isArray(s.element)?s.element:String(s.element??'none').split('|');
    const attribute=isAttack?ids.map(key=>key==='none'?'無属性':data.elements.get(key)?.name??key).join('・'):'—';
    return {name:s.name,basic:!!s.basic,attribute};
  }):[];
  return {count, hp:!!known.hp, mp:!!known.stats, types:!!known.types, allAffinities:!!known.elements,
    groups, basic, skills, actions,
    thresholds:{hp:t.hp,mp:t.stats,types:t.types,affinities:t.elements,basic:t.types,skills:t.elements}};
}
