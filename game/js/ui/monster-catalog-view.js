import { essenceConversionTarget } from '../essences.js?v=status-after-mnd-1';
import { monsterLootSummary, publicMonsterReward } from '../monster-rewards.js?v=status-after-mnd-1';
import { el, render } from '../dom.js?v=skill-growth-2';
import { catalogMonsters, monsterUnlocks } from '../monster-catalog.js?v=guild-points-1';
import { dropRefreshMonsterDropText, dropRefreshMonsterInfo } from './drop-refresh-catalog.js?v=status-after-mnd-1';
import { monsterKnowledge } from '../monster-knowledge.js?v=battle-affinity-preview-1';
import { monsterSpriteUrl } from './enemy-sprite.js?v=step7-enemy-art-1';

const waiting = (count, threshold) => `未解放（討伐 ${count}/${threshold}）`;
const row = (label, value) => el('div', { class: 'monster-catalog-row' }, el('dt', {}, label), el('dd', {}, value));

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
  if (!game.catalog?.monsters?.includes(monster.id) ||
      !monsterUnlocks(monster,game.catalog?.defeats?.[monster.id]??0,game.catalog?.affinities?.[monster.id]).drops) return [];
  const materials=(loot??monsterLootSummary(data,monster)).materials;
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

export function monsterCatalogDetail(data, game, monster, {showKind=true, dungeonId} = {}) {
  if (!game.catalog?.monsters?.includes(monster.id)) return [];
  const count = game.catalog?.defeats?.[monster.id] ?? 0;
  const known = monsterUnlocks(monster, count, game.catalog?.affinities?.[monster.id]);
  const threshold = monster.isBoss ? { elements: 2, hp: 1, types: 1, statuses: 3, stats: 4, drops: 5 }
    : { elements: 3, hp: 1, types: 2, statuses: 10, stats: 20, drops: 30 };
  const unlock = (key, value) => known[key] ? value : waiting(count, threshold[key]);
  const sample = monster.fixedStats ? { ...monster.fixedStats, lv: monster.fixedStats.level } : game.catalog?.sightings?.[monster.id];
  const affinity = monsterKnowledge(data, game, { ...monster, monsterId: monster.id });
  const seenElements = [...affinity.weak, ...affinity.resist, ...affinity.normal];
  const elementText = [...data.elements.values()].filter(e => e.id !== 'none').map(e => {
    const symbol = monster.immune.includes(e.id) ? '×' : monster.strongWeak.includes(e.id) ? '★'
      : monster.weak.includes(e.id) ? '◎' : monster.resist.includes(e.id) ? '△' : '〇';
    return `${e.name} ${symbol}`;
  }).join('・');
  const statusText = [...data.statusEffects.values()].map(s =>
    `${s.name} ${monster.isBoss && (data.balance.battle_formulas?.boss_status_immune ?? []).includes(s.id)
      ? '×' : monster.statusAffinity?.[s.id] ?? '〇'}`).join('・');
  const dropInfo = known.drops ? dropRefreshMonsterInfo(data, game, monster, dungeonId) : null;
  const dropRefresh = data.balance?.loot_refresh?.active === true;
  const loot = !dropRefresh || known.drops ? monsterLootSummary(data, monster, dungeonId) : null;
  const displayMaterial = id => data.materials.get(id)?.name ?? id;
  const drops = (loot?.materials ?? []).map(({ id, min, max, chance }) => {
    const quantity = max > 1 ? ' ×' + (min === max ? min : min + '〜' + max) : '';
    const rate = chance == null ? '' : '（' + Math.round(chance * 100) + '%）';
    return displayMaterial(id) + quantity + rate;
  });
  drops.push(...(loot?.unique ?? []).map(id => data.equipment.get(id)?.name).filter(Boolean));
  // Do not look up or render conversion data from a still-locked drop list.
  const essenceDrops=known.drops && !dropRefresh ? revealedEssenceDrops(data,game,monster,loot).filter(({ material }) => material).map(({material,essence})=>
    `${material.name} → ${essence.name}（${data.essences.conversionCount}個で1個）`):[];
  const stolen = (loot?.steal ?? []).map(displayMaterial).join('・') || 'なし';
  const stats = sample ? `${monster.fixedStats ? '通常個体・固定Lv' : '記録Lv'} ${sample.lv}：MP ${sample.mp}・攻撃 ${Math.round(sample.str)}・魔力 ${Math.round(sample.mag)}・防御 ${Math.round(sample.def)}・魔防 ${Math.round(sample.res)}・素早さ ${Math.round(sample.spd)}`
    : '戦闘での記録なし';
  const reward = publicMonsterReward(data, monster);
  const xp = reward ? `公開ダンジョンの基礎経験値 ${reward.exp}・AP ${reward.ap}（冠・仲間のレベルなどで変動）` : sample ? `基礎経験値の目安 ${Math.round((6 + 3.2 * sample.lv) * (monster.isBoss ? 5 : 1))}（仲間のレベルなどで変動）` : '';
  return [
    el('header', {}, catalogPortrait(monster, 64), el('h2', {}, monster.name)),
    el('p', { class: 'shop-description' }, `討伐 ${count}体${showKind && monster.isBoss ? '・ボス' : ''}`),
    el('dl', { class: 'monster-catalog-facts' },
      row('最大HP', unlock('hp', sample ? `${sample.hp}（${monster.fixedStats ? '通常個体・固定Lv' : '記録したLv'} ${sample.lv}）` : '戦闘での記録なし')),
      row('種族', unlock('types', monster.types.map(id => data.monsterTypes.get(id)?.name ?? id).join('・'))),
      row('攻撃属性相性', known.elements ? elementText : seenElements.length ? `判明済み：${seenElements.join('・')} ／ ${waiting(count, threshold.elements)}` : waiting(count, threshold.elements)),
      row('状態異常相性', unlock('statuses', statusText)),
      row('HP以外の能力・取得経験値/AP', unlock('stats', `${stats}${xp ? ` ／ ${xp}` : ''}`)),
      row(dropRefresh ? 'ドロップ候補' : loot?.map1 && !dungeonId ? 'MAP1のドロップ・盗品候補' : 'ドロップ・盗品候補',
        unlock('drops', dropRefresh ? (dropInfo ? dropRefreshMonsterDropText(data,dropInfo) : '公開ダンジョンの戦利品は未確認です。')
          : `ドロップ：${drops.join('・') || 'なし'}${loot?.introVaries ? '（草原・井戸では一部異なる）' : ''} ／ 盗品候補：${stolen}`)),
      essenceDrops.length ? row('通常素材の変換先',el('ul',{},essenceDrops.map(value=>el('li',{},value)))):null,
    ),
  ];
}

export function monsterCatalogView(data, game, state) {
  const monsters = catalogMonsters(data);
  const encountered = new Set(game.catalog?.monsters ?? []);
  // Build options and matches from disclosed drops only, never unencountered monsters.
  const discoveredEssences=new Map(monsters.filter(m=>encountered.has(m.id)).map(m=>[m.id,revealedMonsterEssenceIds(data,game,m)]));
  const essenceOptions=[...new Set([...discoveredEssences.values()].flatMap(ids=>[...ids]))]
    .map(id=>data.essenceDefs.get(id)).sort((a,b)=>a.essenceStage-b.essenceStage||a.name.localeCompare(b.name,'ja'));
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
