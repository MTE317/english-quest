import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
const root = new URL('../', import.meta.url);

test('町に残すデバッグメニューはセーブ管理と専用操作画面だけ', async () => {
  const menu=await readFile(new URL('debug.html',root),'utf8');
  const town=await readFile(new URL('js/pages/town-page.js',root),'utf8');
  assert.match(town,/href: 'debug\.html'[^\n]+デバッグメニュー/);
  assert.match(menu,/href="save\.html">セーブの確認・初期化/);
  assert.match(menu,/href="backup\.html">バックアップ/);
  assert.deepEqual([...menu.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(x=>x[1]),['index.html','save.html','backup.html']);
  assert.match(menu, /src="js\/pages\/debug-page\.js\?v=[\w-]+"/);
  assert.doesNotMatch(menu,/<(?:button|input|form)\b|\?debug/);
  const page=await readFile(new URL('js/pages/debug-page.js',root),'utf8');
  assert.match(page,/town-debug-actions\.js/);
  assert.doesNotMatch(town,/town-debug-actions|debug-page\.js/);
});

test('旧デバッグ画面と専用の本番モジュールは存在しない', async () => {
  for (const page of ['battle-debug','status-debug','quiz','data']) {
    for(const file of [page+'.html','js/pages/'+page+'-page.js']) {
      await assert.rejects(access(new URL(file,root)),{code:'ENOENT'});
    }
  }
  for(const file of ['debug-battle','debug-status','debug-party']) {
    await assert.rejects(access(new URL('js/'+file+'.js',root)),{code:'ENOENT'});
  }
});

test('公開JavaScriptから開発用ストレージ・時計・画面分岐・試験専用モジュールを参照しない',async()=>{
  for(const entry of await readdir(new URL('js/',root),{recursive:true})){
    if(!entry.endsWith('.js'))continue;
    const code=await readFile(new URL('js/'+entry,root),'utf8');
    assert.doesNotMatch(code,/englishQuest\.dev\.|englishQuest\.debug\.dayOffset|isDebugPage|debugHref|scopedDebugStorage|[gs]etDebugDayOffset|debugTools\(|searchParams\.has\(['"]debug['"]\)|\?debug(?:=|['"])|\/(?:debug-battle|debug-status|debug-party)\.js|tests\/fixtures/,entry);
  }
});
