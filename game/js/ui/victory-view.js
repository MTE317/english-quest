import { isFixedEquipmentGear } from '../fixed-equipment.js?v=fixed-equipment-v1';
import { fixedGearView } from './fixed-equipment-bridge.js';
import { fixedGearDetails, fixedGearHeading, fixedDisplayName } from './fixed-gear-card.js';
import { QUALITY_CRYSTALS, PROMOTION_CRYSTAL_ID, TRANSFER_CRYSTAL_ID, isRarityCrystal } from '../rarity-items.js?v=affix-transfer-1';
import { materialIcon } from './item-icons.js?v=material-detail-1';
import { definitionForInstance } from '../individual-equipment.js?v=gear12-1';
import { gearAffixValue, maxHp, maxMp } from '../character.js?v=perf-step8-1';
import { expeditionBattleScene } from './scenery.js?v=astraea-1';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { portraitIcon } from './portrait.js?v=step9-debug-cleanup-1';
import { equipmentIcon } from './equipment-icons.js?v=material-detail-1';
import { uiIcon } from './pixel-icons.js?v=step9-debug-cleanup-1';

import { effectDisplay, fixedEffectDisplays } from '../equipment-effects.js?v=rarity-release-1';
import { equipmentAffixRating, equipmentEffectLine } from './equipment-effect-display.js?v=perf-step8-1';
import { gearRarity, gearRarityLabel } from '../equipment-scaling.js?v=rarity-release-1';
import { equipmentBaseRows, equipmentEffectRows } from '../equipment-picker-model.js?v=equipment-ui2-1';
import { groupIdenticalGear, rewardBreakdown } from './reward-summary.js';
import { equipmentDetails } from './town-shops.js?v=perf-step8-1';

function resource(label, value, max) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return el('div', { class: `victory-resource ${label.toLowerCase()}` },
    el('span', {}, label),
    el('span', {}, `${value}/${max}`),
    el('span', { class: 'victory-meter', 'aria-hidden': 'true' },
      el('span', { style: `width:${percent}%` })));
}

function memberCard(data, member, growth) {
  const levelUp = growth.levels > 0;
  const conditions = (member.persist ?? []).map((id) => data.statusEffects.get(id)?.name ?? id);
  if (member.hp <= 0) conditions.unshift('戦闘不能');

  return el('li', { class: levelUp ? 'victory-member leveled' : 'victory-member' },
    el('div', { class: 'victory-member-head' },
      el('span', { class: 'victory-avatar', 'aria-hidden': 'true' }, portraitIcon(member.icon, { small: true })),
      el('div', {},
        el('h4', {}, member.name),
        el('span', { class: 'victory-level' }, levelUp ? `Lv. ${member.lv - growth.levels} → ${member.lv}` : `Lv. ${member.lv}`)),
      levelUp ? el('span', { class: 'victory-level-up' }, 'レベルアップ') : null),
    el('div', { class: 'victory-gains' },
      el('span', {}, '経験値 ', el('b', {}, `+${growth.xp}`)),
      el('span', {}, 'AP ', el('b', {}, `+${growth.ap}`))),
    resource('HP', member.hp, maxHp(data, member)),
    resource('MP', member.mp, maxMp(data, member)),
    conditions.length ? el('div', { class: 'victory-conditions' }, conditions.join('・')) : null);
}

const QUALITY_ORDER = ['origin','artifact','legendary','epic','rare','uncommon','common','unique'];
export function lootGearGroups(gear = []) {
  const groups = new Map();
  for (const item of gear) {
    const quality = gearRarity(item);
    const rarity = QUALITY_ORDER.includes(quality) ? quality : 'common';
    if (!groups.has(rarity)) groups.set(rarity, []);
    groups.get(rarity).push(item);
  }
  return QUALITY_ORDER.filter(rarity => groups.has(rarity)).map(rarity => ({
    rarity, items: groups.get(rarity),
  }));
}
function iconGrid(entries, label) {
  return el('ul', { class: 'result-icon-grid', 'aria-label': label },
    entries.map(entry => el('li', { class: 'result-icon-tile', 'data-rarity': entry.rarity },
      el('span', { class: 'result-item-icon', 'aria-hidden': 'true' }, entry.icon()),
      el('span', { class: 'result-item-name' }, entry.name),
      el('span', { class: 'result-item-count' }, entry.countLabel ?? ('×' + entry.count)))));
}
export function createLootIcons(data, loot, gearName, game) {
  const {gear,clearMaterials,materials}=rewardBreakdown(loot);
  if (!gear.length && !materials.length && !clearMaterials.length) return el('p', { class: 'victory-empty' }, 'なし');
  const detail = el('section', { class: 'victory-loot-detail', 'aria-label': '獲得装備の性能', 'aria-live': 'polite' },
    el('p', { class: 'muted small' }, '装備のアイコンを選ぶと性能を表示します。'));
  const buttons = [];
  const gearTiles = lootGearGroups(gear).flatMap(({ rarity, items }) => groupIdenticalGear(items).map(({item,count}) => {
    const def = definitionForInstance(data, item);
    const isFixed=isFixedEquipmentGear(item);
    const view = isFixed ? fixedGearView(data, item) : null;
    const name = isFixed ? fixedDisplayName(def.name) : def ? `${def.name}${item.enh > 0 ? ` +${item.enh}` : ''}` : gearName(item);
    const button = el('button', { type: 'button', class: isFixed ? 'result-icon-tile fg-option' : 'result-icon-tile', 'data-rarity': isFixed ? null : rarity,
      'aria-label': `${name}、${(isFixed?'★'+view.star+'、品質 +'+item.quality:gearRarityLabel(data, rarity))}の性能（${count}個）`, title: isFixed?'品質 +'+item.quality:gearRarityLabel(data,rarity), 'aria-pressed': 'false', onclick: () => {
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
        if(isFixed){render(detail,fixedGearDetails(data,view,{count}));return;}
        if (!def) {
          render(detail, el('h4', {}, name), el('p', {class:'muted small'}, 'この装備の性能を表示できません。'));
          return;
        }
        const modern = data.balance?.loot_refresh?.active === true && game?.party?.[0];
        const member = game?.party?.[0];
        const fixed = fixedEffectDisplays(data, def).map(effect => equipmentEffectLine(effect, { fixed: true }));
        const effects = modern ? equipmentEffectRows(data,member,item) : [];
        render(detail, el('h4', {}, name),
          count>1?el('p',{class:'small muted'},'同性能 '+count+'個'):null,
          el('p', {}, `${gearRarityLabel(data, rarity)} ／ ★${def.star}${item.enh ? ` ／ 強化 +${item.enh}` : ''}`),
          modern ? el('div', { class:'small' },
            equipmentBaseRows(data,member,item).map(({label,value})=>equipmentEffectLine({label,amount:String(value)})),
            effects.map(effect=>equipmentEffectLine(effect, {
              fixed: ['固定相性','専用効果'].includes(effect.group), rating:equipmentAffixRating(data,def,item,effect.key),
            }))) : el('div', { class: 'small' }, fixed,
            Object.entries(item.affixes ?? {}).map(([key, value]) => equipmentEffectLine(effectDisplay(data, key, gearAffixValue(data, item, def, game, key, value)), {
              prefix: item.affixOrigins?.[key] === 'unique' ? '固有：' : '',
              rating: def && equipmentAffixRating(data, def, item, key),
            }))),
          game ? equipmentDetails(data, game, def, item, { showFixedEffects:!modern }) : null);
        // 最初に装備可能な仲間の実能力値を表示。他の仲間との比較は必要時に開く。
        const firstComparison = detail.querySelector('details');
        if (firstComparison) firstComparison.open = true;
      } },
      isFixed ? fixedGearHeading(view, {count, compact:true}) : [
      el('span', { class: 'result-item-icon', 'aria-hidden': 'true' }, equipmentIcon(def, data) ?? uiIcon('gear')),
      el('span', { class: 'result-item-name' }, name),
      el('span', { class: 'result-item-count rarity-star' }, '★' + (def?.star ?? '?') + ' ／ ×' + count)]);
    buttons.push(button);
    return el('li', {}, button);
  }));
  const fixedLoot = gear.length > 0 && gear.every(isFixedEquipmentGear);
  if (fixedLoot) buttons[0].click();
  return el('div', { class: fixedLoot ? 'victory-loot-groups fg-rewards' : 'victory-loot-groups' },
    gear.length ? el('p', { class: 'victory-loot-total' }, `装備 ${gear.length}個・${gearTiles.length}枠（同性能を集約）`) : null,
    el('div', { class: 'victory-loot-box' },
      gear.length ? el('ul', { class: fixedLoot ? 'result-icon-grid fg-loot' : 'result-icon-grid', 'aria-label': '獲得装備一覧' }, gearTiles) : null,
      fixedLoot ? detail : null,
      materials.length ? el('h4',{},'獲得素材'):null,
      materials.length ? iconGrid([...materials].sort((a,b)=>Number(isRarityCrystal(b.id))-Number(isRarityCrystal(a.id))).map(({ id, count }) => ({
        name: data.materials.get(id)?.name ?? id, count, icon: () => materialIcon(data.materials.get(id), id),
        rarity: id === PROMOTION_CRYSTAL_ID ? 'origin' : id === TRANSFER_CRYSTAL_ID ? 'legendary' : QUALITY_CRYSTALS[id],
      })), '獲得素材一覧') : null,
      clearMaterials.length?el('h4',{},'踏破報酬'):null,
      clearMaterials.length?iconGrid(clearMaterials.map(({id,count})=>({name:data.materials.get(id)?.name??id,count,icon:()=>materialIcon(data.materials.get(id),id)})),'踏破報酬一覧'):null),
    gear.length && !fixedLoot ? detail : null);
}

/**
 * 勝利画面。報酬の直下に回復操作を置き、仲間の状態を本文の末尾に置く。
 * 踏破時だけ行き先・帰還を勝利見出しの直下に置き、次戦への操作は下端に固定。
 */
export function createVictoryView({ data, game, dungeon, party, result, backpack, totalGold, gearName, floorLabel, actions, primaryActions = [], status, dock, extras = [] }) {
  const { loot, growth } = result;
  const totals=rewardBreakdown(loot);

  return el('div', { class: `victory-screen scene-${expeditionBattleScene(dungeon.id)}` },
    el('header', { class: 'victory-header' },
      el('p', {}, dungeon.name, floorLabel ? `　${floorLabel}` : null),
      el('h2', { tabindex: '-1' }, '勝利！'),
      el('strong', {}, `＋${loot.gold} G　装備 ×${totals.gearCount}　素材 ×${totals.materialCount}`)),
    primaryActions.length ? el('div', { class: 'victory-primary-actions' }, primaryActions) : null,
    el('section', { class: 'victory-rewards', 'aria-labelledby': 'victory-rewards-title' },
      el('div', { class: 'victory-rewards-head' },
        el('h3', { id: 'victory-rewards-title' }, '戦闘報酬'),
        el('div', { class: 'victory-gold' }, el('span', {}, 'ゴールド'), el('strong', {}, `+${loot.gold}`))),
      el('div', { class: 'victory-drops-title' }, 'ドロップ品'),
      createLootIcons(data, loot, gearName, game),
      totals.gathered.length ? el('div', {},
        el('div', { class: 'victory-drops-title' }, '探索で発見'),
        createLootIcons(data, {materials:totals.gathered}, gearName, game)) : null),
    el('div', { class: 'victory-actions' }, actions),
    el('div', { class: 'victory-expedition' },
      el('span', {}, `拾った物 ${backpack}`),
      el('span', {}, `遠征合計 ${totalGold} G`)),
    extras.some(Boolean) ? el('div', { class: 'victory-actions victory-extras' }, extras) : null,
    el('details', { class: 'ex-box' },
      el('summary', {}, '仲間の成長・獲得AP'),
      el('ul', { class: 'victory-party' }, party.map((member, index) =>
        memberCard(data, member, growth[index])))),
    status,
    dock);
}

