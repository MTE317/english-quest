import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';

// Only the exact experiment's unshipped player policy is instrumented.
// This does not edit the game, grant resources or alter any battle effect.
const arm=process.argv[2];
assert(['control','resupply','withdraw'].includes(arm));
const path='campaign-adaptive.mjs';let s=readFileSync(path,'utf8');
function replace(before,after){
  assert.equal(s.split(before).length,2,'unexpected campaign seam');
  s=s.replace(before,after);
}
replace("out.route=route;",`out.route=route;out.readinessPolicy='${arm}';`);
replace("  const inter=emptyCost();useInterBattleItems(d,s.game,'standard',inter,maxHp);",
`  const inter=emptyCost();
  useInterBattleItems(d,s.game,'standard',inter,maxHp);
  if('${arm}'==='resupply'&&here.rank>=2)useInterBattleItems(d,s.game,'standard',inter,maxHp);
`);
replace("s.game.party.reduce((a,m)=>a+m.hp/maxHp(d,m),0)/6<.35))",
`s.game.party.reduce((a,m)=>a+m.hp/maxHp(d,m),0)/6<(('${arm}'==='withdraw'&&here.rank>=2)?.55:.35)))`);
writeFileSync(path,s);
