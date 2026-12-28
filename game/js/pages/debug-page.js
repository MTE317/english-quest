import { materialCleanupActive } from "../material-cleanup.js";
import { loadGameData } from '../gamedata.js?v=d-route-1';
import { GameSession } from '../save.js?v=step9-debug-cleanup-1';
import { normalizeSessionGame } from '../game-state.js?v=d-route-1';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { DEBUG_ACTIONS, applyTownDebugAction, debugMaterialIds } from '../town-debug-actions.js?v=town-debug-1';

const view = document.getElementById('view');
const session = new GameSession();
let data, flash;

function draw() {
  if (session.loadStatus !== 'ok' || session.readOnly || !session.game?.party?.length) {
    return render(view, el('p', {class:'error'}, session.loadError || '有効なセーブがありません。セーブ管理から確認してください。'));
  }
  if (session.inDungeon) return render(view, el('p', {class:'error'}, '冒険中は操作できません。町に戻ってから使用してください。'));
  const buttons = group => DEBUG_ACTIONS.filter(a => a.group === group).map(a =>
    el('button', {class:'btn', type:'button', disabled:a.levels && session.game.party.every(m => m.lv >= data.balance.player.level_cap),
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
      el('p', {class:'small muted'}, `通常素材：魔素・強化石（${debugMaterialIds(data,'normal').length}種類）`),
      el('p', {class:'small muted'}, `希少素材：装備魔石・刻印石・星運の魔晶石（${debugMaterialIds(data,'rare').length}種類）`),
      el('div', {class:'row', style:'flex-wrap:wrap;gap:8px'}, buttons('materials'))),
    flash ? el('p', {class:flash.ok?'panel':'panel error', role:'status'}, flash.text) : null);
}
(async () => {
  try {
    if (session.loadStatus === 'ok' && !session.readOnly && !session.inDungeon && session.game?.party?.length) {
      data = await loadGameData();
      normalizeSessionGame(data,session);
    }
    draw();
  } catch (error) {
    render(view, el('p', {class:'error'}, `読み込みに失敗：${error.message}`));
  }
})();
