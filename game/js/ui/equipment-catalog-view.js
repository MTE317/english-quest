import { el, render } from '../dom.js?v=skill-growth-2';
import { equipmentCatalogRows } from './drop-refresh-catalog.js?v=dungeon-info-icons-1';
import { dropRefreshPreview } from '../drop-refresh.js?v=alchemy-loot-1';
import { introTrialRoute } from '../intro-equipment-trial.js?v=gear12-1';
import { gearDef, equipmentRequiredLevel, SLOT_LABEL } from '../character.js?v=retired-runtime-1';
import { definitionWeight } from '../equipment-weight.js?v=gear12-1';
import { weaponHands } from '../dual-wield.js?v=dual-wield-1';
import { equipmentBaseRows, equipmentEffectRows, equipmentType, rarityLabel } from '../equipment-picker-model.js?v=retired-runtime-1';
import { equipmentEffectLine } from './equipment-effect-display.js?v=retired-runtime-1';
import { equipmentIcon } from './equipment-icons.js?v=affix-transfer-1';
import { monsterUnlocks } from '../monster-catalog.js?v=job-arena-1';
import { catalogSites } from '../monster-catalog-details.js?v=expedition-save-1';

const categories = { weapon:'武器', armor:'防具', accessory:'アクセサリー' };
const count = rows => rows.filter(row => row.collected).length;
const progress = rows => count(rows) + ' / ' + rows.length;
const note = text => el('p', {class:'catalog-note small muted'}, text);
const section = (title, ...children) => el('section', {class:'catalog-section'}, el('h3', {}, title), children);

function typeName(data, def) {
  if (def.slot === 'cloak') return SLOT_LABEL.cloak;
  if (def.armorWeight) return equipmentType(data,def) + '・' + SLOT_LABEL[def.slot];
  return equipmentType(data,def);
}

// ★1の同一IDでも入手地点によって性能が異なる。未発見地点や未解放の敵情報は公開しない。
export function catalogEquipmentDetails(data, game, entry) {
  if (!entry.collected) return null;
  const {def,monster,locations} = entry;
  const seen = new Set([...(game.worldJourney?.seen ?? []), ...(game.worldJourney?.visited ?? [])]);
  const disclosed = monster && game.catalog?.monsters?.includes(monster.id)
    && monsterUnlocks(monster,game.catalog.defeats?.[monster.id]).drops;
  const known = monster
    ? disclosed ? catalogSites(data,game,monster).filter(site => site.star === def.star) : []
    : locations.filter(node => seen.has(node.key) || game.cleared?.[node.id] > 0);
  const groups = new Map();
  for (const site of known.length ? known : locations.slice(0,1)) {
    const trial = introTrialRoute(game,site.id,def.star);
    if (!groups.has(trial)) groups.set(trial, []);
    if (known.length) groups.get(trial).push(site.name);
  }
  const member = game.party[0];
  const variants = [...groups].map(([introEquipmentTrial,sites]) => {
    const gear = dropRefreshPreview(data,def,{introEquipmentTrial,cloakAccessoryTrial:game.cloakAccessoryTrial});
    const item = gearDef(data,gear);
    return {
      item, sites, rarity:rarityLabel(data,gear.rarity),
      base:equipmentBaseRows(data,member,gear), effects:equipmentEffectRows(data,member,gear),
      weight:definitionWeight(data,item), level:equipmentRequiredLevel(item,data),
    };
  });
  return { variants, source:disclosed && known.length ? monster.name : null };
}

function detailView(data, game, {variants,source}) {
  const header = el('header');
  const body = el('div', {class:'catalog-detail-body'});
  function show({item,sites,rarity,base,effects,weight,level}) {
    const hands = item.slot === 'weapon' ? (weaponHands(data,item,game.party[0].equipmentRulesGeneration) === 2 ? '両手' : '片手') : '';
    const facts = [{label:'必要Lv',value:level},{label:'重量',value:weight},...base];
    render(header, equipmentIcon(item,data), el('div', {}, el('h2', {}, item.name),
      note(['★'+item.star, typeName(data,item), hands, item.unique ? '固有装備' : '共通装備'].filter(Boolean).join(' ／ '))));
    render(body,
      section('基礎性能', el('dl', {class:'catalog-pairs'}, facts.map(({label,value}) =>
        el('div', {}, el('dt', {}, label), el('dd', {}, value)))),
        note(rarity+'・未強化・ランダム付与なし')),
      section('固定効果', item.namedConcept ? note('用途：'+item.namedConcept) : null, effects.length ? effects.map(effect => equipmentEffectLine(effect,{fixed:true})) : note('なし')),
      section('入手先', item.unique ? source ? el('strong', {}, source) : note('モンスター図鑑でドロップ情報を解放すると表示されます。') : null,
        sites.length ? note(sites.join('・')) : !item.unique ? note('★'+item.star+'のダンジョン') : null));
  }
  show(variants[0]);
  return [header,
    variants.length > 1 ? el('label', {class:'catalog-site-picker'}, '入手地点ごとの性能',
      el('select', {class:'select', onchange:event => show(variants[event.target.value])},
        variants.map(({sites},i) => el('option', {value:i}, sites[0]+(sites.length>1 ? ' ほか'+(sites.length-1)+'地点' : ''))))) : null,
    body,
  ];
}

export function equipmentCatalogView(data, game, state) {
  const rows = equipmentCatalogRows(data,game);
  if (!rows.length) return note('現在、図鑑に登録できる装備はありません。');
  if (!rows.some(row => row.star === state.star)) state.star = rows[0].star;
  state.category ??= rows.find(row => row.star === state.star).entries.find(row => row.collected)?.category ?? 'weapon';
  const details = new Map();
  function record(entry) {
    if (!details.has(entry)) details.set(entry, catalogEquipmentDetails(data,game,entry));
    return details.get(entry);
  }
  const stars = el('div', {class:'gear-stars',role:'group','aria-label':'装備の★'}, rows.map(({star}) =>
    el('button', {type:'button',onclick:() => { state.star = star; draw(); }}, '★'+star)));
  const tabs = el('div', {class:'gear-categories',role:'group','aria-label':'装備の分類'});
  for (const [key,label] of Object.entries(categories)) {
    tabs.append(el('button', {type:'button','aria-label':label,onclick:() => { state.category = key; draw(); }},
      label, el('small')));
  }
  const summary = el('div', {class:'catalog-progress','aria-live':'polite'});
  const grid = el('div', {class:'shop-grid',role:'group','aria-label':'装備一覧'});
  const panel = el('section', {class:'shop-detail','aria-label':'装備の詳細','aria-live':'polite'});
  const filter = el('label', {class:'small'}, el('input', {type:'checkbox',checked:state.collectedOnly,
    onchange:event => { state.collectedOnly = event.target.checked; draw(); }}), '入手済みのみ');
  function draw() {
    const {entries} = rows.find(row => row.star === state.star);
    rows.forEach(({star},i) => stars.children[i].setAttribute('aria-pressed', String(star === state.star)));
    Object.keys(categories).forEach((key,i) => {
      const button = tabs.children[i];
      button.setAttribute('aria-pressed', String(key === state.category));
      button.lastElementChild.textContent = progress(entries.filter(row => row.category === key));
    });
    const common = entries.filter(row => !row.def.unique);
    const named = entries.filter(row => row.def.unique);
    render(summary,
      el('progress', {max:entries.length,value:count(entries),'aria-label':'★'+state.star+'の収集状況'}),
      el('span', {}, '共通 '+progress(common)+'　固有 '+progress(named)));
    const visible = entries.filter(row => row.category === state.category && (!state.collectedOnly || row.collected))
      .sort((a,b) => Number(b.collected) - Number(a.collected));
    const selected = visible.find(row => row.collected && row.def.id === state.selected) ?? visible.find(row => row.collected);
    function select(entry) {
      state.selected = entry.def.id;
      visible.forEach((row,i) => grid.children[i].setAttribute('aria-pressed', String(row === entry)));
      render(panel,detailView(data,game,record(entry)));
    }
    render(grid,visible.map(entry => {
      if (!entry.collected) return el('button', {type:'button',class:'shop-slot',disabled:true,'aria-label':'未入手の装備'},
        el('span', {class:'shop-item-icon'}, '？'), '未入手');
      const {item} = record(entry).variants[0];
      return el('button', {type:'button',class:'shop-slot',onclick:() => {
        select(entry);
        if (window.matchMedia('(max-width: 650px)').matches && panel.getBoundingClientRect().top > window.innerHeight / 2) {
          grid.scrollIntoView({block:'start'});
        }
      }},
        equipmentIcon(item,data), el('span', {class:'shop-slot-name'}, item.name),
        el('span', {class:'shop-slot-count'}, item.unique ? '固有装備' : typeName(data,item)));
    }));
    grid.scrollTop = 0;
    if (selected) select(selected);
    else render(panel,note('★'+state.star+'の'+categories[state.category]+'はまだ入手していません。'));
    grid.hidden = !visible.length;
  }
  draw();
  return el('section', {class:'gear-catalog'}, stars,summary,tabs,
    el('div', {class:'gear-filter'}, note('帰還時に図鑑に登録'),filter),
    el('div', {class:'shop-layout'}, grid,panel));
}
