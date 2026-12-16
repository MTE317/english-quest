import { el, render } from '../dom.js?v=skill-growth-2';
import { guildHabitatOffers, guildHabitatInfo } from '../guild-habitat.js?v=ultimate-rarity-2';
import { worldNode } from '../world-journey.js?v=season-calendar-1';
import { enemySpriteUrl } from './enemy-sprite.js?v=job-arena-2';
import { dropRefreshSiteInfo, showSiteDropRates } from './drop-refresh-catalog.js?v=ultimate-rarity-2';
import { monsterCatalogDetail } from './monster-catalog-view.js?v=ultimate-rarity-2';

const yen = n => `${n.toLocaleString('ja-JP')} G`;

export function guildHabitatView(data, game, currentSeason, state, onBuy) {
  const offers = guildHabitatOffers(data,game);
  const panel = el('div', {class:'guild-habitat-panel'});
  const regionOf = offer => String(worldNode(data, offer.id)?.region ?? 1);
  const regions = [...new Set(offers.map(regionOf))].sort((a, b) => Number(a) - Number(b));
  const selected = offers.find(offer => offer.id === state.dungeon);
  if (!regions.includes(state.region)) state.region = selected ? regionOf(selected) : regions[0];
  const dungeonSelect = el('select', { class: 'select', 'aria-label': '生息情報のダンジョン',
    onchange: event => select(event.target.value) });
  const regionSelect = el('select', { class: 'select', 'aria-label': 'ワールドマップ', onchange: event => {
    state.region = event.target.value; fillDungeons();
  } }, regions.map(region => {
    const stone = data.worldRoutes?.stones.find(stone => String(stone.region ?? 1) === region);
    return el('option', { value: region, selected: region === state.region }, `MAP${region}${stone ? `：${stone.name}` : ''}`);
  }));
  function fillDungeons() {
    const available = offers.filter(offer => regionOf(offer) === state.region);
    const id = available.find(offer => offer.id === state.dungeon)?.id ?? available[0]?.id;
    render(dungeonSelect, available.map(offer => el('option', { value: offer.id, selected: offer.id === id },
      offer.name + (offer.purchased ? '（購入済み）' : ''))));
    select(id);
  }
  const select = id => {
    state.dungeon = id;
    dungeonSelect.value = id ?? '';
    const offer = offers.find(o=>o.id===id);
    if (!offer) return;
    const heading = el('h4', {}, offer.name);
    const dropInfo = dropRefreshSiteInfo(data,id);
    if (!offer.purchased) {
      render(panel, heading, offer.price === null ? el('p', {}, '販売準備中です。')
        : [el('p', {}, `買い切り ${yen(offer.price)}。生息情報・全階数・${dropInfo ? '入手装備の★と共通装備の内訳' : '討伐レシピの進捗'}を確認できます。未遭遇の敵は「？？？」で表示します。`),
          el('button', {type:'button', class:'primary', disabled:game.gold<offer.price, onclick:()=>onBuy(id)},
            `生息情報を購入する（${yen(offer.price)}）`),
          game.gold<offer.price ? el('p', {class:'small error'}, '所持金が足りません。') : null]);
      return;
    }
    const { floors, recipes, slots } = guildHabitatInfo(data,game,id,currentSeason);
    const details = el('section', {class:'shop-detail', hidden:true, 'aria-label':'モンスター図鑑の詳細'});
    const grid = el('ul', {class:'habitat-slots', 'aria-label':'生息モンスター一覧'}, slots.map(slot=>{
      const season = data.seasonCalendarRetired ? null : el('small', {}, `${slot.seasonNames}・${slot.inSeason ? '対象季節' : '対象季節外'}`);
      const recipe = !dropInfo && slot.hasLockedRecipe ? el('small', {class:'habitat-recipe'}, 'レシピあり') : null;
      if (!slot.encounteredId) return el('li', {}, el('div', {class:'habitat-slot'},
        el('span', {'aria-hidden':'true',class:'habitat-icon'}, '？'), el('strong', {}, '？？？'), season, recipe));
      const monster = data.monsters.get(slot.encounteredId);
      const src = enemySpriteUrl(id,monster.id);
      const icon = el('span', {'aria-hidden':'true',class:'habitat-icon'}, src
        ? el('img', {src,alt:'',width:40,height:40,loading:'lazy',onerror:()=>{icon.textContent=monster.icon;}})
        : monster.icon);
      return el('li', {}, el('button', {type:'button',class:'habitat-slot',
        onclick:()=>{
          render(details, monsterCatalogDetail(data,game,monster,{showKind:false, dungeonId:id}));
          details.hidden=false;
          details.setAttribute('tabindex','-1');
          details.focus();
        }}, icon, el('strong', {}, monster.name), season, recipe));
    }));
    render(panel, heading,
      el('p', {class:'habitat-summary'}, el('strong', {}, `全${floors}階`),
        dropInfo ? null : el('strong', {}, `討伐レシピ ${recipes.unlocked}/${recipes.total}`)),
      showSiteDropRates(dropInfo,data),
      el('p', {class:'small muted'}, data.seasonCalendarRetired ? '購入済み。出現を保証するものではありません。' : '購入済み。対象季節でも出現を保証するものではありません。'),
      grid, details);
  };
  if (offers.length) fillDungeons();
  return el('section', {class:'panel guild-habitat','aria-labelledby':'guild-habitat-title'},
    el('h3', {id:'guild-habitat-title'}, 'ダンジョンの生息情報'),
    el('p', {class:'small muted'}, '発見したダンジョンの生息情報を購入できます。出会った敵は、場所を問わず一覧に反映されます。'),
    offers.length ? [el('div', { class: 'guild-habitat-selectors' },
      el('label', {}, 'ワールドマップ', regionSelect), el('label', {}, 'ダンジョン', dungeonSelect)), panel] : el('p',{},'購入できるダンジョンはまだありません。'));
}
