import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, resolve, sep} from 'node:path';

const gameRoot = fileURLToPath(new URL('../', import.meta.url));
const dataRoot = new URL('../../data/', import.meta.url);
const moduleRef = /(?:\bfrom|\bimport)\s*\(?\s*['"](\.{1,2}\/[^'"\n]+?\.js)(?:\?[^'"\n]*)?['"]/g;
const scriptRef = /<script[^>]*\bsrc=['"](js\/[^'"\n]+?\.js)(?:\?[^'"\n]*)?['"]/g;

async function files(dir) {
  const result=[];
  for(const entry of await readdir(dir,{withFileTypes:true})) {
    const path=resolve(dir,entry.name);
    if(entry.isDirectory()) result.push(...await files(path));
    else if(path.endsWith('.js')) result.push(path);
  }
  return result;
}

test('公開JSは現行HTMLから到達し、旧交換モジュール・旧訓練CSSは参照しない', async () => {
  const stack=(await readdir(gameRoot)).filter(name=>name.endsWith('.html')).map(name=>resolve(gameRoot,name));
  const seen=new Set();
  while(stack.length) {
    const path=stack.pop();
    if(seen.has(path)) continue;
    seen.add(path);
    const source=await readFile(path,'utf8');
    if(path.endsWith('.html')) assert.doesNotMatch(source,/training\.css/);
    for(const m of [...source.matchAll(moduleRef),...source.matchAll(scriptRef)]) {
      const target=resolve(dirname(path),m[1]);
      assert.ok(target.startsWith(resolve(gameRoot,'js')+sep),target);
      assert.ok(existsSync(target),target);
      stack.push(target);
    }
  }
  // The previous guard data URL intentionally remains available for browser sessions
  // that loaded the preceding release's module graph before a deployment.
  // New HTML must reach the updated table. The five retired catalog/storage
  // modules are retained for historical comparisons and previously cached
  // module graphs, but must not be reachable from any current HTML entry point.
  // Keep an exact allowlist: any new orphan or retired public route fails.
  const cachedAndHistoricalModules=[
    'magic-stone-skill-guard-data.js','magic-stone-skill-guard-data-v885.js',
    'enchant-catalog.js','ui/enchant-catalog-view.js',
    'ui/equipment-catalog-view.js','ui/loot-catalog-view.js','ui/storage-view.js',
  ].map(name=>resolve(gameRoot,'js',name));
  assert.ok(seen.has(resolve(gameRoot,'js/magic-stone-skill-guard-data-v895.js')));
  assert.deepEqual((await files(resolve(gameRoot,'js'))).filter(path=>!seen.has(path)).sort(),cachedAndHistoricalModules.sort());
  const records=await readFile(resolve(gameRoot,'records.html'),'utf8');
  assert.match(records,/css\/records\.css/);
  const css=await readFile(resolve(gameRoot,'css/records.css'),'utf8');
  for(const name of ['learning-category-grid','learning-meter','learning-meter-caption']) assert.ok(css.includes('.'+name));
  assert.doesNotMatch(css,/\.training-/);
});

test('公開HTMLとCSSから参照するスタイル・ローカル画像が存在する', async () => {
  const sheets = new Set();
  for (const name of (await readdir(gameRoot)).filter(name => name.endsWith('.html'))) {
    const html = await readFile(resolve(gameRoot,name), 'utf8');
    for (const match of html.matchAll(/<link[^>]*\brel=["']stylesheet["'][^>]*\bhref=["'](css\/[^"'?]+)(?:\?[^"']*)?["']/g)) {
      const sheet = resolve(gameRoot,match[1]);
      assert.ok(existsSync(sheet), name + ': ' + match[1]);
      sheets.add(sheet);
    }
  }
  assert.ok(sheets.has(resolve(gameRoot,'css/style.css')));
  for (const path of sheets) {
    const css = await readFile(path,'utf8');
    for (const match of css.matchAll(/url\(\s*["']?(\.{1,2}\/[^"'\s)?]+)(?:\?[^"'\s)]*)?["']?\s*\)/g)) {
      assert.ok(existsSync(resolve(dirname(path),match[1])), path + ': ' + match[1]);
    }
  }
});

test('世界依存表と上位装備を独立取得し、重い表の完了待ちをしない', async t => {
  const requested=[];
  const pairs=[['world_map20.json','world_enemy_redesign.json'],['star2_equipment_trial.json','upper_equipment.json']];
  // The core table is intentionally held; only the MAP5 file should gate world redesign.
  const gates=pairs.map(([slow,fast])=>{
    let release;
    const ready=new Promise(r=>{release=r;});
    return {slow,fast,ready,release,overlapped:false};
  });
  const timer=setTimeout(()=>gates.forEach(g=>{g.expired=true;g.release();}),8000);
  t.after(()=>{clearTimeout(timer);gates.forEach(g=>g.release());});
  t.mock.method(globalThis,'fetch',async input=>{
    const url=new URL(input);
    const file=decodeURIComponent(url.pathname.slice(dataRoot.pathname.length));
    requested.push(file);
    for(const g of gates) if(file===g.fast){g.overlapped=!g.expired;g.release();}
    for(const g of gates) if(file===g.slow) await g.ready;
    try{return new Response(await readFile(url));}
    catch(error){if(error.code==='ENOENT')return new Response(null,{status:404});throw error;}
  });
  const {loadGameData}=await import('../js/gamedata.js?load-assets-cleanup');
  const data=await loadGameData();
  clearTimeout(timer);
  for(const g of gates) assert.ok(requested.indexOf(g.slow)<requested.indexOf(g.fast)&&g.overlapped,g.fast);
  assert.equal(requested.length,new Set(requested).size);
  assert.ok(!requested.some(name=>name.startsWith('legacy/')));
  assert.equal(data.worldRoutes.nodes.length,123);
  assert.equal(data.jobs.length,50);
  assert.equal(data.currentEquipmentOnly,true);
});
