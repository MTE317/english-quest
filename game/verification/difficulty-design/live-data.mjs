import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {loadGameData} from '../../js/gamedata.js';
import {loadLearningCatalog} from '../../js/learning-catalog.js';

// Same table assembly and publish-flag decisions as the web client. Only file
// transport is replaced; no network or localStorage are used. Historical
// comparisons must explicitly opt into legacyBattleFixtures (or the relevant
// legacy catalog flag); the default loads the public v5-only data.
async function withDataFiles(load, adventureV4, adventureStonesV3, materialCleanup, materialEconomyA) {
  const old = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input);
    assert(url.href.startsWith(new URL('../../../data/', import.meta.url).href), url.href);
    try {
      const body=await readFile(url);
      // Explicit historical verification fixture only; the public loader
      // continues to read the repository's actual publish configuration.
      if((adventureV4!==undefined||adventureStonesV3!==undefined||materialCleanup!==undefined||materialEconomyA!==undefined)&&url.pathname.endsWith('/balance.json')){
        const config=JSON.parse(body.toString('utf8').replace(/^\uFEFF/,''));
        if(adventureV4!==undefined)config.loot_refresh.adventureV4={enabled:adventureV4===true};
        if(adventureStonesV3!==undefined||adventureV4!==undefined)config.loot_refresh.adventureStonesV3=adventureStonesV3===true;
        if(materialCleanup!==undefined||adventureV4!==undefined||adventureStonesV3!==undefined)config.loot_refresh.materialCleanupV1=materialCleanup===true;
        if(materialEconomyA!==undefined)config.loot_refresh.materialEconomyA=materialEconomyA===true;
        return new Response(JSON.stringify(config),{status:200});
      }
      return new Response(body,{status:200});
    }
    catch (error) { if (error.code==='ENOENT') return new Response(null,{status:404}); throw error; }
  };
  try { return await load(); }
  finally { globalThis.fetch = old; }
}

export const loadLiveData = ({adventureV4,adventureStonesV3,materialCleanup,materialEconomyA,...options}={}) => withDataFiles(() => loadGameData(options),adventureV4,adventureStonesV3,materialCleanup,materialEconomyA);
export const loadLiveLearning = () => withDataFiles(loadLearningCatalog);
