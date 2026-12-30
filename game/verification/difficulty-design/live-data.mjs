import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {loadGameData} from '../../js/gamedata.js';
import {loadLearningCatalog, loadWordCatalog} from '../../js/learning-catalog.js';
import {loadJson} from '../../js/data.js';

// Different profiles replace the same global fetch. Serialize their scopes,
// leaving requests inside one profile parallel. A failed load must not block retries.
let fileQueue = Promise.resolve();
function withDataFiles(load, ...flags) {
  const result = fileQueue.then(() => readDataFiles(load, ...flags));
  fileQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function readDataFiles(load, adventureV4, adventureStonesV3, materialCleanup, materialEconomyA) {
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

// Public release. Do not override balance flags or the new-game equipment mode.
const publicGame = () => loadGameData({fixedEquipmentPublicRelease:true});
export const loadPublicGameData = () => withDataFiles(publicGame);
export const loadPublicAdventureData = () => withDataFiles(async () => {
  const [data, srs, catalog] = await Promise.all([publicGame(), loadJson('srs.json'), loadWordCatalog()]);
  return {data, srs:srs.data, catalog};
});

// Historical comparisons depend on these defaults. Without explicit options
// loadLiveData() uses the pre-fixed equipment profile, and loadLiveLearning()
// includes phrases and chunks. Neither is the public adventure entry point.
export const loadLiveData = ({adventureV4,adventureStonesV3,materialCleanup,materialEconomyA,...options}={}) => withDataFiles(() => loadGameData(options),adventureV4,adventureStonesV3,materialCleanup,materialEconomyA);
export const loadLiveLearning = () => withDataFiles(loadLearningCatalog);
