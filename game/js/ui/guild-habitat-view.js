import { el, render } from '../dom.js?v=skill-growth-2';
import { guildHabitatOffers, guildHabitatInfo } from '../guild-habitat.js?v=current-battle-1';
import { regionName, worldNode } from '../world-journey.js?v=current-battle-1';
import { enemySpriteUrl } from './enemy-sprite.js?v=astraea-1';
import { dropRefreshSiteInfo, showSiteDropRates } from './drop-refresh-catalog.js?v=retired-runtime-1';
import { monsterCatalogDetail } from './monster-catalog-view.js?v=current-battle-1';
import { habitatRewardState, EXPLORATION_REWARD, EXPLORATION_TEXT } from '../guild-habitat-rewards.js?v=current-battle-1';
import { catalogMonster, MONSTER_UNLOCK_THRESHOLDS } from '../monster-catalog.js?v=job-arena-1';

const yen = n => `${n.toLocaleString('ja-JP')} G`;

function rewardRow(data, reward, onClaim, unit) {
  const ready = reward.complete && !reward.claimed;
  const status = reward.claimed ? '受取済' : ready ? '受け取る' : '未達成';
  return el('li', { class: 'habitat-reward-row' + (ready ? ' reward-ready' : '') + (reward.claimed ? ' reward-received' : '') },
    el('div', { class: 'habitat-reward-main' },
      el('div', { class: 'habitat-reward-heading' },
        el('strong', {}, reward.label),
        el('small', {}, reward.current + '/' + reward.total + (reward.label === 'ボス初討伐' || reward.key.endsWith(':refund') ? '' : unit))),
      el('progress', { max: reward.total, value: reward.current, 'aria-label': reward.label + 'の進捗' }),
      el('div', { class: 'habitat-reward-items' }, [
        ...Object.entries(reward.materials).map(([id, count]) =>
          el('span', {}, (data.materials.get(id)?.name ?? id) + ' ×' + count)),
        ...(reward.gold ? [el('span', {}, '調査費還元 ' + yen(reward.gold))] : []),
      ]),
      reward.key === EXPLORATION_REWARD ? el('p', { class: 'small' }, EXPLORATION_TEXT) : null),
    ready && onClaim
      ? el('button', { type: 'button', class: 'primary habitat-claim', 'aria-label': reward.label + 'の報酬を受け取る',
        onclick: () => onClaim(reward.key) }, status)
      : el('span', { class: 'habitat-reward-status' }, status));
}

function rewardGroup(data, rows, onClaim, title, unit = '地点') {
  return el('section', { class: 'habitat-reward-group', 'aria-label': title },
    el('h5', {}, title), el('ul', { class: 'habitat-reward-list' }, rows.map(r => rewardRow(data, r, onClaim, unit))));
}

export function guildHabitatView(data, game, currentSeason, state, onBuy, onClaim) {
  const offers = guildHabitatOffers(data,game);
  const panel = el('div', {class:'guild-habitat-panel'});
  const rewardState = habitatRewardState(data, game);
  const regionPanel = el('div', {class:'habitat-region-rewards'});
  function drawRegionRewards() {
    const rows = rewardState.regions.get(Number(state.region));
    if (!rows) { render(regionPanel); return; }
    const region = state.region;
    const ready = [...rows, ...[rewardState.world, rewardState.worldAll].filter(Boolean)].filter(r => r.complete && !r.claimed).length;
    const open = state.rewardMapOpen?.[region] ?? ready > 0;
    render(regionPanel, el('details', { class: 'habitat-reward-details', open,
      ontoggle: event => { (state.rewardMapOpen ??= {})[region] = event.currentTarget.open; } },
      el('summary', {}, el('strong', {}, regionName(data, region) + 'の調査報酬'),
        ready ? el('span', { class: 'habitat-reward-badge' }, '受取可能 ' + ready + '件') : null),
      el('p', { class: 'small muted' }, '購入済みの生息情報で達成した地点が集計対象です。'),
      rewardGroup(data, rows, onClaim, regionName(data, region) + 'の達成報酬'),
      rewardState.world ? rewardGroup(data, [rewardState.world], onClaim, '最初の5地域の達成報酬', '地域') : null,
      rewardState.worldAll ? rewardGroup(data, [rewardState.worldAll], onClaim, '全20地域の達成報酬', '地域') : null));
  }
  const regionOf = offer => String(worldNode(data, offer.id)?.region ?? 1);
  const regions = [...new Set(offers.map(regionOf))].sort((a, b) => Number(a) - Number(b));
  const selected = offers.find(offer => offer.id === state.dungeon);
  if (!regions.includes(state.region)) state.region = selected ? regionOf(selected) : regions[0];
  const dungeonSelect = el('select', { class: 'select', 'aria-label': '生息情報のダンジョン',
    onchange: event => select(event.target.value) });
  const regionSelect = el('select', { class: 'select', 'aria-label': '調査する地域', onchange: event => {
    state.region = event.target.value; fillDungeons();
  } }, regions.map(region => el('option', { value: region, selected: region === state.region }, regionName(data, region))));
  function fillDungeons() {
    const available = offers.filter(offer => regionOf(offer) === state.region);
    const id = available.find(offer => offer.id === state.dungeon)?.id ?? available[0]?.id;
    render(dungeonSelect, available.map(offer => el('option', { value: offer.id, selected: offer.id === id },
      offer.name + (offer.purchased ? '（購入済み）' : ''))));
    select(id);
  }
  const select = id => {
    state.dungeon = id;
    drawRegionRewards();
    dungeonSelect.value = id ?? '';
    const offer = offers.find(o=>o.id===id);
    if (!offer) return;
    const heading = el('h4', {}, offer.name);
    const dropInfo = dropRefreshSiteInfo(data,id);
    if (!offer.purchased) {
      render(panel, heading, offer.price === null ? el('p', {}, '販売準備中です。')
        : [el('p', {}, `買い切り ${yen(offer.price)}。生息情報・全階数・${dropInfo ? '入手装備の★と共通装備の内訳' : '討伐レシピの進捗'}を確認できます。未遭遇の敵は「？？？」で表示します。`),
          rewardState.regions.size ? el('p', {class:'small muted'}, '全図鑑完成で購入価格の半額（' + yen(Math.floor(offer.price / 2)) + '）が還元されます。') : null,
          el('button', {type:'button', class:'primary', disabled:game.gold<offer.price, onclick:()=>onBuy(id)},
            `生息情報を購入する（${yen(offer.price)}）`),
          game.gold<offer.price ? el('p', {class:'small error'}, '所持金が足りません。') : null]);
      return;
    }
    const { floors, recipes, slots } = guildHabitatInfo(data,game,id,currentSeason);
    const siteRewards = rewardState.sites.get(id);
    const details = el('section', {class:'shop-detail', hidden:true, 'aria-label':'モンスター図鑑の詳細'});
    const grid = el('ul', {class:'habitat-slots', 'aria-label':'生息モンスター一覧'}, slots.map(slot=>{
      const season = data.seasonCalendarRetired ? null : el('small', {}, `${slot.seasonNames}・${slot.inSeason ? '対象季節' : '対象季節外'}`);
      const recipe = !dropInfo && slot.hasLockedRecipe ? el('small', {class:'habitat-recipe'}, 'レシピあり') : null;
      if (!slot.encounteredId) return el('li', {}, el('div', {class:'habitat-slot'},
        el('span', {'aria-hidden':'true',class:'habitat-icon'}, '？'), el('strong', {}, '？？？'), season, recipe));
      const monster = catalogMonster(data,slot.encounteredId);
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
        }}, icon, el('strong', {}, monster.name), season, recipe,
        siteRewards ? (() => {
          const max = MONSTER_UNLOCK_THRESHOLDS.drops;
          const count = Math.min(max, game.catalog?.defeats?.[monster.id] ?? 0);
          return el('small', { class: count >= max ? 'habitat-book-complete' : 'habitat-book-progress' },
            count >= max ? '図鑑完成' : '図鑑 ' + count + '/' + max);
        })() : null));
    }));
    render(panel, heading,
      el('p', {class:'habitat-summary'}, el('strong', {}, `全${floors}階`),
        dropInfo ? null : el('strong', {}, `討伐レシピ ${recipes.unlocked}/${recipes.total}`)),
      showSiteDropRates(dropInfo,data),
      el('p', {class:'small muted'}, data.seasonCalendarRetired ? '購入済み。出現を保証するものではありません。' : '購入済み。対象季節でも出現を保証するものではありません。'),
      siteRewards && !Object.hasOwn(game.habitatPurchasePrices ?? {}, id)
        ? el('p', {class:'small muted'}, '旧購入記録の調査費還元は現在の販売価格を基準にします。') : null,
      siteRewards ? rewardGroup(data, siteRewards, onClaim, 'ダンジョンの調査報酬', '種') : null,
      grid, details);
  };
  if (offers.length) fillDungeons();
  return el('section', {class:'panel guild-habitat','aria-labelledby':'guild-habitat-title'},
    el('h3', {id:'guild-habitat-title'}, 'ダンジョンの生息情報'),
    el('p', {class:'small muted'}, '発見したダンジョンの生息情報を購入できます。出会った敵は、場所を問わず一覧に反映されます。'),
    offers.length ? [el('div', { class: 'guild-habitat-selectors' },
      el('label', {}, '調査する地域', regionSelect), el('label', {}, 'ダンジョン', dungeonSelect)), regionPanel, panel] : el('p',{},'購入できるダンジョンはまだありません。'));
}
