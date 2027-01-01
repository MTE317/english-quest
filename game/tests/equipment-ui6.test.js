import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
const root = new URL('../../',import.meta.url);
const read = path => readFileSync(new URL(path,root),'utf8');
const manifest = JSON.parse(read('docs/design/equipment-ui-20261229/ui6/cutover-manifest.json'));

test('UI6 cutover inventory points to real public surfaces, and retains shared functionality',()=>{
  assert.equal(manifest.policy,'fresh_start_keep_learning');
  const decisions = new Set(['replace_at_cutover','remove_at_cutover','preserve']);
  assert.equal(new Set(manifest.entries.map(x=>x.path)).size,manifest.entries.length);
  for (const entry of manifest.entries) {
    assert.ok(decisions.has(entry.decision));
    assert.ok(entry.path.startsWith('game/'));
    const source = read(entry.path);
    if (entry.path === 'game/js/pages/town-page.js') {
      // This public surface has completed the fresh-start cutover in #1109.
      // Keep the historical manifest, but verify the replacement and retirement.
      for (const anchor of ['stoneWorkshop(data,session', 'magicStoneCatalogView(data,session', 'fixedLootCatalogView(data,session.game', 'fixedCatalogView(data,session.game', 'normalizeSessionGame(data, session)']) {
        assert.ok(source.includes(anchor),entry.path+': '+anchor);
      }
      for (const anchor of entry.anchors) assert.ok(!source.includes(anchor),entry.path+': retired '+anchor);
    } else {
      for (const anchor of entry.anchors) assert.ok(source.includes(anchor),entry.path+': '+anchor);
    }
  }
  for (const group of ['party','picker','storage','recommended','workshop','catalog','enchant','town','loot','monster','adventure','reward','debug','save','learning','effects','payment','css']) {
    assert.ok(manifest.entries.some(x=>x.group===group),group);
  }
  assert.deepEqual(manifest.entries.filter(x=>x.decision==='remove_at_cutover').map(x=>x.path),['game/js/ui/enchant-catalog-view.js']);
  for (const path of ['game/js/save.js','game/js/storage.js','game/js/ui/skill-upgrade-labels.js','game/css/enchant.css']) {
    assert.equal(manifest.entries.find(x=>x.path===path)?.decision,'preserve');
  }
});

test('old enhancement setting is isolated in workshop; save viewer does not persist or migrate the actual session',()=>{
  const records=read('game/js/pages/records-page.js');
  const workshop=read('game/js/ui/facility-view.js');
  const save=read('game/js/pages/save-page.js');
  assert.doesNotMatch(records,/stonePriority|material-payment/);
  assert.match(workshop,/picker && starStoneActive\(data\) \? stonePriorityControl\(\)/);
  assert.match(workshop,/saveSettings\(\{ \.\.\.loadSettings\(\), stonePriority:value \}\)/);
  assert.match(save,/structuredClone\(session.state\)/);
  assert.doesNotMatch(save,/session\.(save|transactTown|startNew|rollbackRun)\(|normalizeSessionGame\(/);
  assert.match(save,/confirm\(.*session.deleteSave\(\)/);
});

test('removed enchant editor selectors are not used by public JS and shared dismantle rules remain',()=>{
  const css=read('game/css/enchant.css');
  const obsolete=/\bec-(?:editor|affix|tools|caption|odds|result|diff|buttons|subject|card|bill|tabs)\b/;
  assert.doesNotMatch(css,obsolete);
  for (const entry of readdirSync(new URL('game/js/',root),{recursive:true})) {
    if (entry.endsWith('.js')) assert.doesNotMatch(read('game/js/'+entry),obsolete,entry);
  }
  for (const selector of ['.ec-modal','.ec-head','.ec-foot','.ec-body','.ec-warning','.ec-danger']) assert.ok(css.includes(selector),selector);
  assert.match(read('game/js/ui/facility-view.js'),/ec-modal dismantle-modal/);
});
