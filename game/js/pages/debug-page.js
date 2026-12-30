import { loadGameData } from '../gamedata.js?v=enemy-redesign-runtime-2';
import { GameSession } from '../save.js?v=enemy-redesign-runtime-2';
import { normalizeSessionGame } from '../game-state.js?v=enemy-redesign-runtime-2';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { DEBUG_ACTIONS, applyTownDebugAction, debugMaterialIds } from '../town-debug-actions.js?v=enemy-redesign-runtime-2';

const view = document.getElementById('view');
const session = new GameSession();
let data, flash;

function draw() {
  if (session.loadStatus !== 'ok' || session.readOnly || !session.game?.party?.length) {
    return render(view, el('p', {class:'error'}, session.loadError || '有効なセーブがありません。セーブ管理から確認してください。'));
  }
  if (session.inDungeon) return render(view, el('p', {class:'error'}, '冒険中は操作できません。町に戻ってから使用してください。'));
  const materialGroups = Object.fromEntries(['normal','rare'].map(group => [group,debugMaterialIds(data,group)]));
  const materialList = (group, label) => {
    const ids = materialGroups[group];
    const list = el('ul', {class:'small'});
    const details = el('details', { ontoggle:event => {
      if (event.target.open && !list.childElementCount) render(list, ids.map(id => el('li', {}, data.materials.get(id)?.name ?? id)));
    }}, el('summary', {}, `${label}：${ids.length}種類`), list);
    return details;
  };
  const buttons = group => DEBUG_ACTIONS.filter(a => a.group === group).map(a =>
    el('button', {class:'btn', type:'button', disabled:(a.levels && session.game.party.every(m => m.lv >= data.balance.player.level_cap)) ||
      (a.materialGroup && materialGroups[a.materialGroup].length === 0),
      onclick:() => {
        try { flash = {ok:true, text:applyTownDebugAction(data, session, a.id)}; }
        catch (error) { flash = {ok:false, text:error.message}; }
        draw();
      }}, a.label));
  render(view,
    el('p', {class:'small muted'}, 'テスト用。操作は現在のセーブに自動保存されます。'),
    el('section', {class:'panel'},
      el('h2', {}, 'レベル・AP'),
      el('div', {class:'small'}, session.game.party.map(m =>
        el('div', {class:'row'}, el('span',{},m.name), el('span',{},`Lv${m.lv} / AP ${m.ap.toLocaleString('ja-JP')}`)))),
      el('div', {class:'row', style:'flex-wrap:wrap;gap:8px'}, buttons('growth'))),
    el('section', {class:'panel'},
      el('h2', {}, '素材入手'),
      materialList('normal','通常素材'),
      materialList('rare','希少素材'),
      el('div', {class:'row', style:'flex-wrap:wrap;gap:8px'}, buttons('materials'))),
    flash ? el('p', {class:flash.ok?'panel':'panel error', role:'status'}, flash.text) : null);
}
(async () => {
  try {
    if (session.loadStatus === 'ok' && !session.readOnly && !session.inDungeon && session.game?.party?.length) {
      data = await loadGameData({fixedEquipmentPublicRelease:true});
      normalizeSessionGame(data,session);
    }
    draw();
  } catch (error) {
    render(view, el('p', {class:'error'}, `読み込みに失敗：${error.message}`));
  }
})();
