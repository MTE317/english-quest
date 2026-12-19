import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
assert.equal(process.argv[2], '3');
assert.equal(process.env.NIGHT13_FOCUSED, '1');
const arm = process.env.NIGHT13_BOSS_ARM ?? 'pressure';
assert(['pressure','pacing'].includes(arm));
const variants = arm === 'pressure'
  ? "arms.push(...[1.45,1.85,2.25,3.25,3.70].map(p=>['power'+p,{str:p,mag:p}]));"
  : "arms.push(['armor100',{def:100/48,res:100/48}],['armor130',{def:130/48,res:130/48}],['speed125',{spd:1.25}],['speed150',{spd:1.5}],['armor130-speed150',{def:130/48,res:130/48,spd:1.5}]);";
registerHooks({
 load(url, context, next) {
   const result = next(url, context);
   if (!new URL(url).pathname.endsWith('/night13-fixed/measure.mjs')) return result;
   let source = String(result.source);
   for (const [before, after] of [
    ["arms.push(['final-defense90',{def:.90,res:.90}],['final-pressure90',{str:.90,mag:.90}]);",
      variants],
    ['const witness=fixtureFor','if(swap) continue;\n    const witness=fixtureFor'],
    ['enemyActions:[],guards:[]','enemyActions:[],openingKo:[],openingDmg:[],openingActions:[],guards:[]'],
    ['out.guards.push(r.guards)','out.openingKo.push(r.beforeFirstInputKnockouts);out.openingDmg.push(r.beforeFirstInputHpLostPct);out.openingActions.push(r.enemiesBeforeFirstAlly);out.guards.push(r.guards)'],
    ['ap:budget(lv),...r}));','ap:budget(lv),testedStats:foes.filter(e=>e.boss).map(({hp,str,mag,def,res,spd})=>({hp,str,mag,def,res,spd})),...r}));'],
    ['guardsMedian:median(out.guards)','openingKoTotal:out.openingKo.reduce((a,b)=>a+b,0),openingDmgMedian:median(out.openingDmg),openingActionsMedian:median(out.openingActions),guardsMedian:median(out.guards)'],
   ]) {
      assert.equal(source.split(before).length, 2, 'benchmark seam: '+before);
      source = source.replace(before, after);
   }
   return {...result, source};
 },
});
