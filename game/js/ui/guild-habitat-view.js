import { siteUniqueMaterialPanel, monsterUniqueDropBadge } from './unique-material-hints.js?v=level-relative-playtest-5-star1-1';
import { fixedEquipmentRun } from '../fixed-equipment-acquisition.js?v=loot-search-1';
import { fixedSiteLootView } from './fixed-loot-view.js?v=loot-search-1';
import { materialCleanupActive } from "../material-cleanup.js?v=loot-search-1";
import { affixV4Active } from '../affix-design-v4.js';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { sectionTabs } from './section-tabs.js?v=step9-debug-cleanup-1';
import { guildHabitatOffers, guildHabitatInfo } from '../guild-habitat.js?v=loot-search-1';
import { regionName, worldNode } from '../world-journey.js?v=enemy-redesign-runtime-3';
import { enemySpriteUrl } from './enemy-sprite.js?v=collection-xp-d-1';
import { dropRefreshSiteInfo, showSiteDropRates } from './drop-refresh-catalog.js?v=collection-xp-d-1';
import { monsterCatalogDetail } from './monster-catalog-view.js?v=level-relative-playtest-5-star1-1';
import { habitatRewardState, EXPLORATION_REWARD, EXPLORATION_TEXT } from '../guild-habitat-rewards.js?v=collection-xp-d-1';
import { materialIcon } from './item-icons.js?v=unique-crystals-extra-1';
import { catalogMonster, MONSTER_UNLOCK_THRESHOLDS } from '../monster-catalog.js?v=enemy-category-icons-1';

const yen = n => `${n.toLocaleString('ja-JP')} G`;

function rewardRow(data, reward, onClaim, unit) {
  const ready = reward.complete && !reward.claimed;
  const materialLabel=(id,count)=>[materialIcon(data.materials.get(id),id),el('span',{},(data.materials.get(id)?.name??id)+' ×'+count)];
  const choicePreview=el('span',{class:'habitat-material-label'});
  const choice=ready&&reward.choices?.length?el('select',{class:'select','aria-label':reward.label+'の報酬素材',
    onchange:e=>render(choicePreview,...materialLabel(e.target.value,1))},
    reward.choices.map(id=>el('option',{value:id,selected:Object.hasOwn(reward.materials,id)},data.materials.get(id)?.name??id))):null;
  if(choice){
    const initial=reward.choices.find(id=>Object.hasOwn(reward.materials,id))??reward.choices[0];
    render(choicePreview,...materialLabel(initial,1));
  }
  const status = reward.claimed ? '受取済' : ready ? '受け取る' : '未達成';
  return el('li', { class: 'habitat-reward-row' + (ready ? ' reward-ready' : '') + (reward.claimed ? ' reward-received' : '') },
    el('div', { class: 'habitat-reward-main' },
      el('div', { class: 'habitat-reward-heading' },
        el('strong', {}, reward.label),
        el('small', {}, reward.current + '/' + reward.total + (reward.label === 'ボス初討伐' ? '' : unit))),
      el('progress', { max: reward.total, value: reward.current, 'aria-label': reward.label + 'の進捗' }),
      el('div', { class: 'habitat-reward-items' }, [
        ...Object.entries(reward.materials).filter(([id])=>!choice||!reward.choices.includes(id)).map(([id, count]) =>
          el('span',{class:'habitat-material-label'},...materialLabel(id,count))),
        ...(choice?[choicePreview,choice]:[]),
        ...(reward.gold ? [el('span', {}, yen(reward.gold))] : []),
      ]),
      !materialCleanupActive(data)&&reward.key === EXPLORATION_REWARD ? el('p', { class: 'small' }, affixV4Active(data)?EXPLORATION_TEXT.replace('・粉',''):EXPLORATION_TEXT) : null),
    ready && onClaim
      ? el('button', { type: 'button', class: 'primary habitat-claim', 'aria-label': reward.label + 'の報酬を受け取る',
        onclick: () => onClaim(reward.key,choice?.value) }, status)
      : el('span', { class: 'habitat-reward-status' }, status));
}

function rewardGroup(data, rows, onClaim, title, unit = '地点', showHeading = true) {
  return el('section', { class: 'habitat-reward-group', 'aria-label': title },
    showHeading ? el('h5', {}, title) : null, el('ul', { class: 'habitat-reward-list' }, rows.map(r => rewardRow(data, r, onClaim, unit))));
}

export function guildHabitatView(data, game, currentSeason, state, onBuy, onClaim) {
  const offers = guildHabitatOffers(data,game);
  const panel = el('div', {class:'guild-habitat-panel'});
  const rewardState = habitatRewardState(data, game);
  const regionOf = offer => String(worldNode(data, offer.id)?.region ?? 1);
  const regions = [...new Set(offers.map(regionOf))].sort((a, b) => Number(a) - Number(b));
  const selected = offers.find(offer => offer.id === state.dungeon);
  if (!regions.includes(state.region)) state.region = selected ? regionOf(selected) : regions[0];
  const dungeonChoices = el('div', { class: 'habitat-dungeon-choices', role: 'group',
    'aria-label': 'ダンジョン情報のダンジョン' });
  const regionSelect = el('select', { class: 'select', 'aria-label': '調査する地域', onchange: event => {
    state.region = event.target.value; fillDungeons();
  } }, regions.map(region => el('option', { value: region, selected: region === state.region }, regionName(data, region))));
  const choiceButtons = new Map();
  function fillDungeons() {
    const available = offers.filter(offer => regionOf(offer) === state.region);
    const id = available.find(offer => offer.id === state.dungeon)?.id ?? available[0]?.id;
    choiceButtons.clear();
    render(dungeonChoices, available.map(offer => {
      const button = el('button', {
      type: 'button', class: 'habitat-dungeon-choice',
      'data-dungeon-id': offer.id, 'aria-pressed': String(offer.id === id),
      onclick: () => select(offer.id)
    }, el('strong', {}, offer.name),
      el('small', {}, offer.purchased ? '購入済み' : '未購入'));
      choiceButtons.set(offer.id, button);
      return button;
    }));
    select(id);
  }
  const select = id => {
    state.dungeon = id;
    for (const [dungeonId, button] of choiceButtons)
      button.setAttribute('aria-pressed', String(dungeonId === id));
    const offer = offers.find(o=>o.id===id);
    if (!offer) {render(panel,el('p',{class:'muted'},'条件に合うダンジョンがありません。'));return;}
    const heading = el('h4', {}, offer.name);
    const dropInfo = dropRefreshSiteInfo(data,id);
    if (!offer.purchased) {
      render(panel, heading, offer.price === null ? el('p', {}, '販売準備中です。')
        : [siteUniqueMaterialPanel(data,game,id),el('p', {}, `買い切り ${yen(offer.price)}。生息モンスター・全階数・${data.craftingNoQualityV1===true?'判明した制作素材':dropInfo ? '入手装備の★・出やすい装備・素材' : '討伐レシピの進捗'}を確認できます。未遭遇の敵は「？？？」で表示します。`),
          rewardState.regions.size ? el('p', {class:'small muted'}, fixedEquipmentRun(game)?'観測・図鑑完成で素材報酬を受け取れます。':'全モンスター観測：' + yen(offer.price) + '／全図鑑完成：購入額の3〜5倍') : null,
          el('button', {type:'button', class:'primary', disabled:game.gold<offer.price, onclick:()=>onBuy(id)},
            `ダンジョン情報を購入する（${yen(offer.price)}）`),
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
          render(details, monsterCatalogDetail(data,game,monster,{dungeonId:id}));
          details.hidden=false;
          details.setAttribute('tabindex','-1');
          details.focus();
        }}, icon, el('strong', {}, monster.name), season, recipe,
        monsterUniqueDropBadge(data,game,monster),
        siteRewards ? (() => {
          const max = MONSTER_UNLOCK_THRESHOLDS.drops;
          const count = Math.min(max, game.catalog?.defeats?.[monster.id] ?? 0);
          return el('small', { class: count >= max ? 'habitat-book-complete' : 'habitat-book-progress' },
            count >= max ? '図鑑完成' : '図鑑 ' + count + '/' + max);
        })() : null));
    }));
    render(panel, heading,
      dropInfo ? null : el('p', {class:'habitat-summary'}, el('strong', {}, `全${floors}階`),
        el('strong', {}, `討伐レシピ ${recipes.unlocked}/${recipes.total}`)),
      siteUniqueMaterialPanel(data,game,id),
      fixedEquipmentRun(game)?fixedSiteLootView(data,id,game):showSiteDropRates(dropInfo,data),
      grid, details);
  };
  // Keep the information selection independent of the reward region. Switching
  // tabs must not reset the purchased-site/monster information selection.
  const infoBody = el('div', {class:'habitat-info-body'},
    offers.length ? [el('div', { class: 'guild-habitat-selectors' },
      el('label', {}, '調査する地域', regionSelect),
      el('div', {class:'habitat-dungeon-picker'}, el('div', {}, 'ダンジョン'), dungeonChoices)), panel]
      : el('p',{},'購入できるダンジョンはまだありません。'));
  let infoDrawn = false;
  const readyCount = rows => rows.filter(r => r.complete && !r.claimed).length;
  const purchasedSites = offers.filter(o => o.purchased && rewardState.sites.has(o.id));
  const sitesIn = region => purchasedSites.filter(o => regionOf(o) === region);
  const regionRows = region => rewardState.regions.get(Number(region)) ?? [];
  const countForRegion = region => readyCount(regionRows(region)) +
    sitesIn(region).reduce((n,o)=>n+readyCount(rewardState.sites.get(o.id)),0);
  const totalReady = regions.reduce((n,region)=>n+countForRegion(region),0) + readyCount(rewardState.milestones);

  function rewardDetails(title, rows, openMap, key, unit, defaultOpen=false, extra=null, siteId=null) {
    const ready=readyCount(rows), received=rows.filter(r=>r.claimed).length;
    return el('details',{class:'habitat-reward-details'+(ready?' reward-ready':''), 'data-dungeon-id':siteId,
      open:openMap[key] ?? (ready>0 || defaultOpen),
      ontoggle:event=>{openMap[key]=event.currentTarget.open;}},
      el('summary',{},el('strong',{},title),
        el('span',{class:ready?'habitat-reward-badge':'habitat-reward-count'},
          ready ? '受取可能 '+ready+'件' : received===rows.length ? '受取済' : '受取 '+received+'/'+rows.length+'件')),
      extra,
      rewardGroup(data, rows, onClaim, title, unit, false));
  }
  function rewardBody(){
    if(!rewardState.regions.size && !rewardState.sites.size && !rewardState.milestones.length)
      return el('p',{class:'muted'},'調査報酬は現在利用できません。');
    if(!regions.length)
      return el('p',{class:'muted'},'ダンジョン情報を購入すると調査報酬を確認できます。');
    if(!regions.includes(state.rewardRegion)){
      const current=regions.includes(state.region)?state.region:regions[0];
      state.rewardRegion=countForRegion(current)>0?current:regions.find(region=>countForRegion(region)>0)??current;
    }
    const selectedRegion=el('div',{class:'habitat-reward-region'});
    const regionFilter=el('select',{class:'select','aria-label':'報酬の地域',onchange:event=>{
      state.rewardRegion=event.target.value; drawRewards();
    }},regions.map(region=>{
      const count=countForRegion(region);
      return el('option',{value:region,selected:region===state.rewardRegion},
        regionName(data,region)+(count?'（受取可能 '+count+'件）':''));
    }));
    function drawRewards(){
      const region=state.rewardRegion, rows=regionRows(region);
      const sites=sitesIn(region).sort((a,b)=>readyCount(rewardState.sites.get(b.id))-readyCount(rewardState.sites.get(a.id)));
      render(selectedRegion,
        el('section',{class:'habitat-reward-scope','aria-label':'ダンジョン別報酬'},
          el('h4',{},'ダンジョン別報酬'),
          sites.length ? sites.map(o=>{
            const extra=!fixedEquipmentRun(game)&&!Object.hasOwn(game.habitatPurchasePrices??{},o.id)
              ? el('p',{class:'small muted'},'購入額の記録がない場合、現在の販売価格を報酬の基準にします。'):null;
            return rewardDetails(o.name+'の調査報酬',rewardState.sites.get(o.id),state.rewardSiteOpen??={},o.id,'種',
              o.id===state.dungeon,extra,o.id);
          }) : el('p',{class:'small muted'},'この地域に購入済みのダンジョン情報がありません。')),
        rows.length ? el('section',{class:'habitat-reward-scope','aria-label':'地域別報酬'},
          el('h4',{},'地域別報酬'),
          rewardDetails(regionName(data,region)+'の調査報酬',rows,state.rewardMapOpen??={},region,'地点',false,
            el('p',{class:'small muted'},'購入済みのダンジョン情報で達成した地点が集計対象です。'))) : null);
    }
    drawRewards();
    return el('div',{class:'habitat-reward-body'},
      el('label',{},'地域',regionFilter),selectedRegion,
      rewardState.milestones.length ? el('section',{class:'habitat-reward-scope'},
        el('h4',{},'累計報酬'),
        rewardDetails('地域図鑑の累計達成報酬',rewardState.milestones,state.rewardMapOpen??={},'world','地域')):null);
  }
  const tabsHost=el('div',{class:'habitat-tabs-host'});
  const content=el('div',{id:'habitat-content',class:'habitat-tab-content',role:'tabpanel'});
  function drawTab(){
    const active=state.habitatTab==='rewards'?'rewards':'info';
    state.habitatTab=active;
    render(tabsHost,sectionTabs({id:'habitat-tab',label:'ダンジョン情報の表示',
      tabs:[['info','情報を見る'],['rewards','報酬受取'+(totalReady?'（'+totalReady+'）':'')]],
      active,panelId:'habitat-content',onSelect:id=>{
        state.habitatTab=id;drawTab();
        document.getElementById?.('habitat-tab-'+id)?.focus({preventScroll:true});
      }}));
    content.setAttribute('aria-labelledby','habitat-tab-'+active);
    if(active==='info'){
      if(!infoDrawn&&offers.length){fillDungeons();infoDrawn=true;}
      render(content,infoBody);
    }else render(content,rewardBody());
  }
  drawTab();
  return el('section',{class:'panel guild-habitat','aria-label':'ダンジョン情報'},tabsHost,content);
}

