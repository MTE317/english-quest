// Reconstruct only the exact recorded resource stock, not a natural player save.
// Live recipe quote classifies unmet requirements; no combining different sites' stock.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {magicStoneContext} from '../../js/magic-stone-town.js';
import {magicStoneCatalog} from '../../js/magic-stone-catalog.js';
import {magicStoneRecipeUnlocked} from '../../js/magic-stone-unlocks.js';
import {quoteMagicStoneCraft} from '../../js/magic-stone-transactions.js';
const d=await loadPublicGameData(),root=fileURLToPath(new URL('../../../',import.meta.url));
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const quoteSHA=git('rev-parse','HEAD');
const sourceSHAs=(process.env.SOURCE_SHAS??quoteSHA).split(',');
// Historical evidence may mention an unpublished local commit whose exact
// tree matches the published PR commit. An explicit alias must be justified
// by the run manifest; production tree equality is still enforced.
const aliases=process.env.SOURCE_SHA_ALIASES?JSON.parse(process.env.SOURCE_SHA_ALIASES):{};
for(const sha of sourceSHAs){
  // Source commits must have the same production tree; historical comparisons
  // are run in their original checkout (or an identical verification-only tree).
  for(const p of ['data','game/js'])assert.equal(git('rev-parse',(aliases[sha]??sha)+':'+p),git('rev-parse','HEAD:'+p),'engine tree differs: '+sha);
}
assert.equal(git('status','--porcelain','--','data','game/js'),'','dirty production engine');
const milestone=Number(process.env.MILESTONE??20);
const rows=process.argv.slice(2).flatMap(path=>{const raw=readFileSync(path);return (path.endsWith('.gz')?gunzipSync(raw):raw).toString().trim().split('\n').filter(Boolean).map(JSON.parse);}).filter(r=>r.trip===milestone);
assert(rows.length);
const classes=['gold','core','imprint','catalyst','unique','other'];
const groups=new Map();
for(const row of rows){
  assert.equal(row.kind,'conditional-repeat');assert(sourceSHAs.includes(row.baselineSHA),'unknown input SHA');
  const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});g.gold=row.gold;g.storage.materials=structuredClone(row.materialsBalance);g.magicStoneRecipeProgress={star:row.star,pendingFrom:null};
  const ctx=magicStoneContext(d,g),tally={unlocked:0,affordable:0,only:{},missing:{}};
  for(const item of magicStoneCatalog.listItems()){
    const recipe=ctx.recipes.get(item.itemId);if(!magicStoneRecipeUnlocked(ctx,recipe))continue;
    for(let i=0;i<recipe.options.length;i++){
      tally.unlocked++;const quote=quoteMagicStoneCraft(g,ctx,{itemId:item.itemId,recipeIndex:i,qty:1});
      if(quote.affordable)tally.affordable++;
      else{
        const missing=new Set(quote.materials.filter(x=>x.missing>0).map(x=>classes.find(k=>x.id.startsWith('ms_'+k+'_'))??'other'));
        if(g.gold<quote.gold)missing.add('gold');assert(missing.size);
        for(const k of missing)tally.missing[k]=(tally.missing[k]??0)+1;
        if(missing.size===1){const [k]=missing;tally.only[k]=(tally.only[k]??0)+1;}
      }
    }
  }
  assert.equal(tally.affordable,row.craft.initiallyAffordableRecipeOptions,'same recorded stock yields different quote counts');
  const key=[row.star,row.mode,row.bounty].join('/'),group=groups.get(key)??{star:row.star,mode:row.mode,bounty:row.bounty,series:0,unlocked:0,affordable:0,only:{},missing:{}};
  group.series++;group.unlocked+=tally.unlocked;group.affordable+=tally.affordable;
  for(const k of classes){group.only[k]=(group.only[k]??0)+(tally.only[k]??0);group.missing[k]=(group.missing[k]??0)+(tally.missing[k]??0);}groups.set(key,group);
}
console.log(['quoteSHA','sourceSHAs','milestone','star','mode','bounty','series','recipeOptions','affordable',...classes.flatMap(k=>[k+'_missing',k+'_only'])].join(','));
for(const g of [...groups.values()].sort((a,b)=>a.star-b.star||a.mode.localeCompare(b.mode)))console.log([quoteSHA,sourceSHAs.join(';'),milestone,g.star,g.mode,g.bounty,g.series,g.unlocked,g.affordable,...classes.flatMap(k=>[g.missing[k],g.only[k]])].join(','));
