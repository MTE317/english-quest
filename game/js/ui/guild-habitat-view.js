import { el, render } from '../dom.js?v=skill-growth-2';
import { guildHabitatOffers, guildHabitatSlots } from '../guild-habitat.js?v=map1-encounters-bg-1';
import { enemySpriteUrl } from './enemy-sprite.js?v=map1-encounters-bg-1';
import { monsterCatalogDetail } from './monster-catalog-view.js?v=guild-habitat-1';

const yen = n => `${n.toLocaleString('ja-JP')} G`;

export function guildHabitatView(data, game, currentSeason, state, onBuy) {
  const offers = guildHabitatOffers(data,game);
  const panel = el('div', {class:'guild-habitat-panel'});
  const tabs = el('div', {class:'district-switch', role:'group', 'aria-label':'生息情報のダンジョン'});
  const buttons = new Map();
  const select = id => {
    state.dungeon = id;
    for (const [key,btn] of buttons) btn.setAttribute('aria-pressed',String(key===id));
    const offer = offers.find(o=>o.id===id);
    if (!offer) return;
    const heading = el('h4', {}, offer.name);
    if (!offer.purchased) {
      render(panel, heading, offer.price === null ? el('p', {}, '販売準備中です。')
        : [el('p', {}, `買い切り ${yen(offer.price)}。未遭遇の敵は「？？？」になり、季節だけ分かります。`),
          el('button', {type:'button', class:'primary', disabled:game.gold<offer.price, onclick:()=>onBuy(id)},
            `生息情報を購入する（${yen(offer.price)}）`),
          game.gold<offer.price ? el('p', {class:'small error'}, '所持金が足りません。') : null]);
      return;
    }
    const slots = guildHabitatSlots(data,game,id,currentSeason);
    const details = el('section', {class:'shop-detail', hidden:true, 'aria-label':'モンスター図鑑の詳細'});
    const grid = el('ul', {class:'habitat-slots', 'aria-label':'生息モンスター一覧'}, slots.map(slot=>{
      const season = el('small', {}, `${slot.seasonNames}・${slot.inSeason ? '対象季節' : '対象季節外'}`);
      if (!slot.encounteredId) return el('li', {}, el('div', {class:'habitat-slot'},
        el('span', {'aria-hidden':'true',class:'habitat-icon'}, '？'), el('strong', {}, '？？？'), season));
      const monster = data.monsters.get(slot.encounteredId);
      const src = enemySpriteUrl(id,monster.id);
      const icon = el('span', {'aria-hidden':'true',class:'habitat-icon'}, src
        ? el('img', {src,alt:'',width:40,height:40,loading:'lazy',onerror:()=>{icon.textContent=monster.icon;}})
        : monster.icon);
      return el('li', {}, el('button', {type:'button',class:'habitat-slot',
        onclick:()=>{
          render(details, monsterCatalogDetail(data,game,monster,{showKind:false}));
          details.hidden=false;
          details.setAttribute('tabindex','-1');
          details.focus();
        }}, icon, el('strong', {}, monster.name), season));
    }));
    render(panel, heading, el('p', {class:'small muted'}, '購入済み。対象季節でも出現を保証するものではありません。'), grid, details);
  };
  for (const offer of offers) {
    const button = el('button', {type:'button',onclick:()=>select(offer.id)}, offer.name);
    buttons.set(offer.id,button); tabs.append(button);
  }
  if (offers.length) select(offers.some(o=>o.id===state.dungeon)?state.dungeon:offers[0].id);
  return el('section', {class:'panel guild-habitat','aria-labelledby':'guild-habitat-title'},
    el('h3', {id:'guild-habitat-title'}, 'ダンジョンの生息情報'),
    el('p', {class:'small muted'}, '発見したダンジョンの生息情報を購入できます。出会った敵は、場所を問わず一覧に反映されます。'),
    offers.length ? [tabs,panel] : el('p',{},'購入できるダンジョンはまだありません。'));
}
