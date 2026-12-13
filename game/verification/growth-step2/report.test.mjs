import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collect,report} from './report.mjs';
const row=(seed,withGear=false)=>({seedIndex:seed,battles:1,asked:5,wipes:0,trips:1,retreats:0,wins:1,halt:null,
 firstByStar:{7:{battle:1,questions:0,step2Stats:[{lv:14}]}},
 publicAudit:{bosses:[{id:'map5_null_azravel',star:7,outcome:'win',battle:1,levels:[14],loadout:[{equipment:{weapon:{star:withGear?7:6}}}]}],
 firstUpdateByStar:withGear?{7:{battle:0}}:{}},
 step2:{checkpoints:[],byStar:{7:{boss:[{win:true,asked:5,rounds:1,xp:[11]}],ordinary:[],other:[]}}},
 policy:{}});
const fixture=(xp,rs)=>({step2Xp:xp,limit:300,results:{standard:{runs:rs}}});
test('separates first-boss equipment from later/ever equipment and extracts paired deltas',()=>{
 const x=report(collect({first:fixture('A',[row(1)]),second:fixture('B',[row(1,true)])}));
 assert.equal(x['standard/A'].wornAtFirstFinals,0);
 assert.equal(x['standard/B'].wornAtFirstFinals,1);
 assert.equal(x['standard/B'].byStar[7].stages.boss.wins,1);
 assert.equal(x['standard/B'].paired.questions.median,0);
});
test('rejects duplicate seed and incomplete final arms',()=>{
 assert.throws(()=>collect({a:fixture('A',[row(1),row(1)])}),/duplicate seed/);
 assert.throws(()=>collect({a:fixture('A',[row(1)])},{expected:['A','B','C','D','E']}),assert.AssertionError);
});
