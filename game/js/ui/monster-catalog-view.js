import { makeRare, rareSpecies } from '../rare-species.js';
import { rareRewards, crystalRows } from '../rare-rewards.js';
import { essenceConversionTarget } from '../essences.js?v=ultimate-rarity-2';
import { monsterLootSummary, publicMonsterReward } from '../monster-rewards.js?v=ultimate-rarity-2';
import { el, render } from '../dom.js?v=skill-growth-2';
import { catalogMonsters, monsterUnlocks, MONSTER_UNLOCK_THRESHOLDS } from '../monster-catalog.js?v=job-arena-1';
import { dropRefreshMonsterInfo } from './drop-refresh-catalog.js?v=equipment-catalog-1';
import { catalogSites, catalogEnemyProfiles, catalogAction, enemyAffinityGroups } from '../monster-catalog-details.js?v=enemy-affinities-1';
import { levelBasedEnemyXp, usesLevelBasedExpeditionXp } from '../expedition-experience.js';
import { expeditionBattleAp } from '../battle.js?v=enemy-affinities-1';
import { affinityView } from './enemy-affinity-view.js';
import { monsterSpriteUrl } from './enemy-sprite.js?v=job-arena-2';

const waiting = (count, threshold) => `未解放（討伐 ${count}/${threshold}）`;

function catalogPortrait(monster, size = 48) {
  const portrait = el('span', { class: 'shop-item-icon monster-catalog-icon', 'aria-hidden': 'true' });
  const src = monster ? monsterSpriteUrl(monster.id) : undefined;
  if (!src) portrait.textContent = '？';
  else portrait.append(el('img', {
    src, alt: '', width: size, height: size, decoding: 'async', loading: 'lazy',
    onerror: () => { portrait.textContent = '？'; },
  }));
  return portrait;
}

function revealedEssenceDrops(data,game,monster,loot=null) {
  if (monster.arenaOnly || !game.catalog?.monsters?.includes(monster.id) ||
      !monsterUnlocks(monster,game.catalog?.defeats?.[monster.id]??0,game.catalog?.affinities?.[monster.id]).drops) return [];
  const materials=data.balance?.loot_refresh?.active===true
    ? catalogSites(data,game,monster).flatMap(site=>dropRefreshMonsterInfo(data,game,monster,site.id)?.rewards.flatMap(r=>r.materials)??[])
    : (loot??monsterLootSummary(data,monster)).materials;
  return [...new Set(materials.map(({id})=>id))].flatMap(id=>{
    const material=data.materials.get(id);
    if (material?.kind === 'essence') return [{ essence: material }];
    const target=material?.kind==='common' ? essenceConversionTarget(data,id):null;
    const essence=data.essenceDefs?.get(target);
    return essence ? [{material,essence}]:[];
  });
}
export function revealedMonsterEssenceIds(data,game,monster) {
  return new Set(revealedEssenceDrops(data,game,monster).map(({essence})=>essence.id));
}

const section=(label,...children)=>el('section',{class:'catalog-section'},el('h3',{},label),children);
const note=value=>el('p',{class:'small muted catalog-note'},value);
const rate=value=>value==null?'—':(Math.round(value*1000)/10)+'%';
const pairs=items=>el('dl',{class:'catalog-pairs'},items.map(([label,value])=>el('div',{},el('dt',{},label),el('dd',{},value))));
const dropRows=items=>items.length?el('ul',{class:'catalog-drop-list'},items.map(({name,detail,chance})=>
  el('li',{},el('span',{},name,detail?el('small',{class:'muted'},detail):null),el('strong',{},rate(chance))))):note('なし');
function actionRows(data,skills) {
  return skills.length?el('ul',{class:'catalog-action-list'},skills.map(skill=>{
    const a=catalogAction(data,skill);
    return el('li',{},el('strong',{},a.name),el('span',{class:'catalog-action-meta'},
      [a.basic?'通常攻撃':a.kind,a.type,a.element,a.target].filter(Boolean).join('・')),
      a.statuses.length?el('small',{},a.statuses.join('・')+'付与'):null);
  })):note('技の詳細記録なし');
}

function rareDetail(data,game,monster) {
  const id=monster.id, book=game.catalog, count=book.defeats?.[id]??0;
  const known=monsterUnlocks(monster,count,book.affinities?.[id]);
  const {groups,statusGroups}=enemyAffinityGroups(data,game,{...monster,monsterId:id},known);
  const locked=key=>note(waiting(count,MONSTER_UNLOCK_THRESHOLDS[key]));
  const visits=Object.keys(book.encounterSites?.[id]??{}).flatMap(site=>{
    const e=makeRare(site);
    if (e?.monsterId!==id) return [];
    const {weights,ap}=rareRewards(e.star);
    const prize=e.rare.reward==='ap' ? note('対象の仲間ごとに ＋'+ap+' AP') :
      e.rare.reward==='crystal' ? [note('独立に2回抽選（重複あり）'),dropRows(crystalRows(data,e.star))] :
      [note('同★の共通装備を3点。各枠エピック以上。'),
        dropRows(['エピック','レジェンダリー','アーティファクト','オリジン']
          .map((name,i)=>({name,chance:weights[i+3]/100})))];
    return [section('★'+e.star+' '+data.dungeons.get(site).name,
      known.hp ? pairs([['Lv',e.lv],['HP',e.hp]]) : locked('hp'),
      known.stats ? pairs([['MP',e.mp],['攻撃',e.str],['魔力',e.mag],['防御',e.def],['魔防',e.res],['素早さ',e.spd]]) : locked('stats'),
      el('h4',{},'討伐報酬'),known.drops?prize:locked('drops'))];
  });
  return [
    el('header',{},catalogPortrait(monster,64),el('div',{},el('h2',{},monster.name),
      note(known.types?'希少種・'+(data.monsterTypes.get(monster.type)?.name??monster.type):'希少種'))),
    el('div',{class:'catalog-detail-body'},
      section('遭遇記録',pairs([['遭遇',book.rareEncounters?.[id]??0],['討伐',count],['逃走',book.rareEscapes?.[id]??0]]),
        note('逃走は敵が逃げた回数です。報酬は倒して戦闘に勝つと獲得できます。')),
      visits,
      section('属性相性',affinityView(data,groups,known.elements,'element'),known.elements?null:locked('elements')),
      section('状態異常相性',known.statuses?affinityView(data,statusGroups,true,'status'):locked('statuses')))
  ];
}

export function monsterCatalogDetail(data, game, monster, {showKind=true, dungeonId} = {}) {
  if (!game.catalog?.monsters?.includes(monster.id)) return [];
  if (rareSpecies.some(m=>m.id===monster.id)) return rareDetail(data,game,monster);
  const count = game.catalog?.defeats?.[monster.id] ?? 0;
  const known = monsterUnlocks(monster, count, game.catalog?.affinities?.[monster.id]);
  const threshold = MONSTER_UNLOCK_THRESHOLDS;
  const locked=key=>note(waiting(count,threshold[key]));
  const sites=catalogSites(data,game,monster,dungeonId);
  const body=el('div',{class:'catalog-detail-body'});
  const fallback=monster.fixedStats?{...monster.fixedStats,lv:monster.fixedStats.level}:game.catalog?.sightings?.[monster.id];
  function draw(site) {
    const profiles=(count>=1||known.hp)&&site?catalogEnemyProfiles(data,monster,site):[];
    const enemy=profiles[0]?.enemy;
    const {groups,statusGroups}=enemyAffinityGroups(data,game,enemy??{...monster,boss:monster.isBoss},known);
    const reward=publicMonsterReward(data,monster);
    const byLevel = site && usesLevelBasedExpeditionXp(data, site.id);
    // 旧記録で遭遇地点が不明な場合も、現行遠征の戦闘APは敵の区分から分かる。
    const useEncounterAp = site ? byLevel : data.balance.rewards.level_based_xp &&
      data.worldRoutes?.version === 2 && !data.worldRoutes.legacyMap1Encounter;
    const battleAp = !monster.arenaOnly && useEncounterAp
      ? expeditionBattleAp(data, [enemy ?? {monsterId:monster.id, boss:monster.isBoss, bounty:monster.role==='bounty'}])
      : null;
    const exp=enemy&&byLevel
      ? Math.round(levelBasedEnemyXp(data,enemy,site.id,{game})) : reward?.exp;
    const sample=enemy?{lv:enemy.lv,hp:enemy.maxHp,mp:enemy.maxMp,str:enemy.str,mag:enemy.mag,def:enemy.def,res:enemy.res,spd:enemy.spd}:fallback;
    const baseSkill=profiles[0]?.skills??monster.skillProfile?.skills??[];
    const normal=baseSkill.filter(s=>s.basic);
    const fallbackAction={name:'通常攻撃',kind:'attack',basic:true,magic:false,legacyMagicRate:monster.magicRate,element:monster.attackElement,targets:1,status:monster.status};
    // No authored profile: show only the known base attribute, not invented skill names.
    const actions=profiles.some(p=>p.skills.length)?profiles.map(p=>({...p,skills:p.skills.length?p.skills:[fallbackAction]})):[{skills:baseSkill.length?baseSkill:[fallbackAction],floors:[]}];
    const stat=(key,label)=>[label,known.stats?(Number.isFinite(sample?.[key])?Math.round(sample[key]):'—'):waiting(count,threshold.stats)];
    const basic=pairs([['HP',known.hp?(sample?.hp??'—'):waiting(count,threshold.hp)],
      ...[['mp','MP'],['str','攻撃'],['mag','魔力'],['def','防御'],['res','魔防'],['spd','素早さ']].map(([key,label])=>stat(key,label))]);
    const dropInfo=known.drops&&site?dropRefreshMonsterInfo(data,game,monster,site.id):null;
    const refresh=data.balance?.loot_refresh?.active===true;
    const loot=known.drops&&!refresh?monsterLootSummary(data,monster,dungeonId):null;
    const rr=dropInfo?.rewards?.find(r=>r.star===site?.star);
    const materialRows=(rr?.materials??loot?.materials??[]).map(m=>({name:data.materials.get(m.id)?.name??m.id,
      detail:m.max>1?'×'+(m.min===m.max?m.min:m.min+'〜'+m.max):null,chance:m.chance}));
    const namedRows=(rr?.named??[]).map(n=>({name:n.name,detail:rr.rareMinimum?'レア以上':null,chance:n.rate}));
    if(loot)for(const id of loot.unique??[])if(data.equipment.has(id))namedRows.push({name:data.equipment.get(id).name});
    const rewardMissing=refresh&&!rr;
    render(body,
      section('基本情報',pairs([['★・Lv',count>=1?(site?'★'+site.star+' ／ ': '')+'Lv '+(sample?.lv??'—'):waiting(count,1)],
        ['種族',known.types?monster.types.map(id=>data.monsterTypes.get(id)?.name??id).join('・'):waiting(count,threshold.types)]]),
        site&&count>=1?note(site.name+(site.observed?'':'（参考情報・この地点の遭遇記録なし）')):null,
        !site?note(monster.arenaOnly?'闘技場':'地点記録なし・基礎値の参考表示'):null),
      section('基礎能力',basic,note('通常個体の基礎値。強敵補正・戦闘中の変化を除く。')),
      section('攻撃・使用する技',count<1?note(waiting(count,1)):actions.map((p,i)=>el('div',{},
        actions.length>1?note('行動パターン '+(i+1)):null,
        actionRows(data,p.skills.filter(s=>count>=2||s.basic)))),
        count===1?note('その他の技：'+waiting(count,2)):null,
        count>=1&&!normal.length?note('旧行動データの通常攻撃属性を表示。'):null),
      section('属性相性',affinityView(data,groups,known.elements,'element'),known.elements?null:locked('elements')),
      section('状態異常相性',known.statuses?affinityView(data,statusGroups,true,'status'):locked('statuses')),
      monster.arenaOnly ? section('討伐報酬', note('初回勝利によるジョブ解放のみ')) : section('討伐報酬',
        !known.stats ? locked('stats') : exp != null || reward || battleAp != null
          ? pairs([['基礎経験値', exp ?? '—'], battleAp != null ? ['戦闘AP', battleAp] : ['基礎AP', reward?.ap ?? '—']])
          : note('基礎報酬の記録なし'),
        known.stats && battleAp != null ? note('APは敵の中で最も高い区分を1戦につき1回付与。戦闘不能・石化中の仲間は対象外です。') : null,
        known.stats && (exp != null || reward) ? note('実際の獲得量は戦闘条件により変動。') : null),
      section('ドロップアイテム',monster.arenaOnly?note('なし'):!known.drops?locked('drops'):rewardMissing?note('地点別のドロップは未確認です。'):dropRows(materialRows),
        known.drops&&rr?note('敵1体あたりの基礎ドロップ率。'):null),
      section('固有装備',monster.arenaOnly?note('なし'):!known.drops?locked('drops'):rewardMissing?note('地点別の固有装備は未確認です。'):dropRows(namedRows)),
      known.drops&&!refresh&&loot?section('通常素材の変換先',revealedEssenceDrops(data,game,monster,loot).filter(r=>r.material).map(({material,essence})=>note(material.name+' → '+essence.name))):null
    );
  }
  draw(sites[0]);
  return [
    el('header',{},catalogPortrait(monster,64),el('div',{},el('h2',{},monster.name),
      el('p',{class:'small muted'},'討伐 '+count+'体'+(showKind&&monster.isBoss?'・ボス':'')))),
    el('div',{class:'catalog-progress'},el('progress',{max:5,value:Math.min(5,count),'aria-label':'討伐による図鑑解放進捗'}),
      el('span',{},'討伐解放 '+Math.min(5,count)+'/5')),
    count>=1&&sites.length>1?el('label',{class:'catalog-site-picker'},'出現地点・★',
      el('select',{class:'select',onchange:e=>draw(sites.find(s=>s.id===e.target.value))},
        sites.map(s=>el('option',{value:s.id},'★'+s.star+' '+s.name+(s.observed?'':'（参考）'))))):null,
    body
  ];
}

export function monsterCatalogView(data, game, state) {
  const enabled=data.worldRoutes?.encounterRevision==='world-enemy-v4' && data.balance?.loot_refresh?.rarityFirst?.enabled;
  const rare=enabled && state.rare;
  const monsters = rare ? rareSpecies : catalogMonsters(data);
  const encountered = new Set(game.catalog?.monsters ?? []);
  // Build options and matches from disclosed drops only, never unencountered monsters.
  const discoveredEssences=new Map(monsters.filter(m=>!rare && encountered.has(m.id)).map(m=>[m.id,revealedMonsterEssenceIds(data,game,m)]));
  const essenceOptions=[...new Set([...discoveredEssences.values()].flatMap(ids=>[...ids]))]
    .map(id=>data.essenceDefs?.get(id)??data.materials.get(id)).filter(Boolean).sort((a,b)=>a.essenceStage-b.essenceStage||a.name.localeCompare(b.name,'ja'));
  if(!essenceOptions.some(e=>e.id===state.essence))state.essence='';
  const visible=state.essence ? monsters.filter(m=>discoveredEssences.get(m.id)?.has(state.essence)):monsters;
  const selected = visible.find(m => m.id === state.selected && encountered.has(m.id))
    ?? visible.find(m => encountered.has(m.id));
  state.selected = selected?.id ?? null;
  const grid = el('div', { class: 'shop-grid monster-catalog-grid', role: 'group', 'aria-label': 'モンスター一覧' });
  const panel = el('section', { class: 'shop-detail', 'aria-label': 'モンスターの詳細' });
  const buttons = new Map();
  function select(monster) {
    state.selected = monster.id;
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === monster.id));
    render(panel, monsterCatalogDetail(data, game, monster));
  }
  render(grid, visible.map(monster => {
    const seen = encountered.has(monster.id);
    const button = el('button', {
      type: 'button', class: 'shop-slot', disabled: !seen,
      'aria-pressed': String(selected?.id === monster.id),
      'aria-label': seen ? `${monster.name}・討伐${game.catalog?.defeats?.[monster.id] ?? 0}体` : '未発見のモンスター',
      onclick: () => select(monster),
    }, catalogPortrait(seen ? monster : null),
    el('span', { class: 'shop-slot-name' }, seen ? monster.name : '未発見'));
    buttons.set(monster.id, button);
    return button;
  }));
  if (selected) select(selected);
  else render(panel, el('p', { class: 'muted' }, 'ダンジョンで出会ったモンスターの情報がここに記録されます。'));
  const output=el('section', { class: 'monster-catalog' },
    enabled ? el('div',{class:'catalog-switch',role:'group','aria-label':'図鑑の種類'},
      ['モンスター','希少種'].map((text,i)=>el('button',{type:'button','aria-pressed':String(Boolean(rare)===Boolean(i)),
        onclick:()=>{
          if (Boolean(i)===Boolean(rare)) return;
          state.rare=Boolean(i);state.selected=null;state.essence='';
          const next=monsterCatalogView(data,game,state);
          output.replaceWith(next);
          next.querySelector('.catalog-switch [aria-pressed="true"]')?.focus();
        }},text))) : null,
    essenceOptions.length ? el('label',{class:'small'},'判明したエッセンスで絞る',
      el('select',{class:'select',onchange:event=>{
        state.essence=event.target.value;const value=state.essence;
        const next=monsterCatalogView(data,game,state);output.replaceWith(next);
        const select=next.querySelector('select');if(select){select.value=value;select.focus();}
      }},el('option',{value:''},'すべて'),essenceOptions.map(essence=>
        el('option',{value:essence.id,selected:essence.id===state.essence},essence.name)))):null,
    el('p', { class: 'small muted' }, `発見 ${monsters.filter(m => encountered.has(m.id)).length} / ${monsters.length}種`),
    el('div', { class: 'shop-layout' }, grid, panel));
  return output;
}
