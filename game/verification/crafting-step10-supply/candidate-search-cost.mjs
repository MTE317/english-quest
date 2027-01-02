// Verification-only Node loader hook; never edits production files.
import {registerHooks} from 'node:module';
const [lo,hi]=String(process.env.CRAFT_VERIFY_SEARCH_COST??'').split(',').map(Number);
if(!Number.isSafeInteger(lo)||!Number.isSafeInteger(hi)||lo<1||hi<lo||hi>100)throw Error('CRAFT_VERIFY_SEARCH_COST must be low,high positive integers');
globalThis.__CRAFT_STEP10_SEARCH_COST_HYPOTHESIS=Object.freeze({lo,hi,verificationOnly:true});
registerHooks({
  load(url,ctx,next){
    const r=next(url,ctx);
    const u=new URL(url);
    if(u.protocol!=='file:'||!u.pathname.endsWith('/game/js/loot-search.js'))return r;
    const source=typeof r.source==='string'?r.source:Buffer.from(r.source).toString('utf8');
    const original='return star<=8?20:30;';
    if(source.split(original).length!==2)throw Error('baseline search-cost expression changed; re-audit candidate');
    return {...r,source:source.replace(original,`return star<=8?${lo}:${hi};`)};
  }
});
