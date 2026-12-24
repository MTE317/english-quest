import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {loadGameData} from '../../js/gamedata.js';
import {loadLearningCatalog} from '../../js/learning-catalog.js';

// Same table assembly and publish-flag decisions as the web client. Only file
// transport is replaced; no network or localStorage are used. Historical
// comparisons must explicitly opt into legacyBattleFixtures (or the relevant
// legacy catalog flag); the default loads the public v5-only data.
async function withDataFiles(load) {
  const old = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input);
    assert(url.href.startsWith(new URL('../../../data/', import.meta.url).href), url.href);
    try { return new Response(await readFile(url), {status:200}); }
    catch (error) { if (error.code==='ENOENT') return new Response(null,{status:404}); throw error; }
  };
  try { return await load(); }
  finally { globalThis.fetch = old; }
}

export const loadLiveData = (options) => withDataFiles(() => loadGameData(options));
export const loadLiveLearning = () => withDataFiles(loadLearningCatalog);
