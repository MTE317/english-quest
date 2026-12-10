import { loadGameData } from '../gamedata.js?v=intro-crafting-1';
import { loadJson } from '../data.js?v=skill-growth-2';
import { loadLearningCatalog } from '../learning-catalog.js?v=battle-vocabulary-examples-2';
import { Scheduler } from '../srs.js?v=adventure-learning-1';
import { LearningStore, loadSettings } from '../storage.js?v=adventure-learning-1';
import { createBattleView } from '../ui/battle-view.js?v=battle-affinity-preview-1';
import { createEnemyCountDebugSession } from '../debug-battle.js?v=battle-affinity-preview-1';
import { el, render } from '../dom.js?v=skill-growth-2';

const view = document.getElementById('view');
const params = new URLSearchParams(location.search);
const count = Number(params.get('enemies') ?? '5');
const weaknessPreview = params.has('weakness');
const resultLabels = { win: '勝利', lose: '全滅', flee: '逃走' };

try {
  const [data, srsFile, { lexicon: lex }] = await Promise.all([
    loadGameData(), loadJson('srs.json'), loadLearningCatalog(),
  ]);
  const stoneId = lex.stones.find(stone => stone.id === '00')?.id ?? lex.stones[0].id;
  const session = createEnemyCountDebugSession(data, { count, stoneId, weaknessPreview });
  createBattleView({
    view, data, lex, session,
    scheduler: new Scheduler(srsFile.data),
    store: new LearningStore(session.store.storage),
    settings: loadSettings(),
    onEnd: result => render(view, el('section', { class: 'panel' },
      el('h2', {}, `敵${count}体の戦闘テスト：${resultLabels[result] ?? '終了'}`),
      el('details', {}, el('summary', {}, '戦闘ログ'),
        el('ul', {}, session.run.battle.log.map(line => el('li', {}, line)))))),
  }).start();
} catch (error) {
  render(view, el('p', { class: 'error', role: 'alert' }, error.message));
  console.error(error);
}
