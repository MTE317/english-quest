import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {loadGameData} from '../../js/gamedata.js';

// Same table assembly and publish-flag decisions as the web client. Only file
// transport is replaced; no network, localStorage, or runtime flags are used.
export async function loadLiveData() {
  const old = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input);
    assert(url.href.startsWith(new URL('../../../data/', import.meta.url).href), url.href);
    try { return new Response(await readFile(url), {status:200}); }
    catch (error) { if (error.code==='ENOENT') return new Response(null,{status:404}); throw error; }
  };
  try { return await loadGameData(); }
  finally { globalThis.fetch = old; }
}
