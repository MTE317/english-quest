import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
assert.equal(process.argv[2], '3');
assert.equal(process.env.NIGHT13_FOCUSED, '1');
registerHooks({
 load(url, context, next) {
   const result = next(url, context);
   if (!new URL(url).pathname.endsWith('/night13-fixed/measure.mjs')) return result;
   let source = String(result.source);
   for (const [before, after] of [
    ["arms.push(['final-defense90',{def:.90,res:.90}],['final-pressure90',{str:.90,mag:.90}]);",
      "arms.push(...[1.45,1.85,2.25,3.25,3.70].map(p=>['power'+p,{str:p,mag:p}]));"],
    ['const witness=fixtureFor','if(swap) continue;\n    const witness=fixtureFor'],
    ['enemyActions:[],guards:[]','enemyActions:[],openingKo:[],openingDmg:[],openingActions:[],guards:[]'],
    ['out.guards.push(r.guards)','out.openingKo.push(r.beforeFirstInputKnockouts);out.openingDmg.push(r.beforeFirstInputHpLostPct);out.openingActions.push(r.enemiesBeforeFirstAlly);out.guards.push(r.guards)'],
    ['guardsMedian:median(out.guards)','openingKoTotal:out.openingKo.reduce((a,b)=>a+b,0),openingDmgMedian:median(out.openingDmg),openingActionsMedian:median(out.openingActions),guardsMedian:median(out.guards)'],
   ]) {
      assert.equal(source.split(before).length, 2, 'benchmark seam: '+before);
      source = source.replace(before, after);
   }
   return {...result, source};
 },
});
