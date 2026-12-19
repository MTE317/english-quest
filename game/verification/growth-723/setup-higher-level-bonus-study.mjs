import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';

const variant=process.argv[2];
const options={moderate:[.20,1.80],strong:[.34,2.60]};
assert.ok(Object.hasOwn(options,variant));
const [extra,cap]=options[variant];
const battle='game/js/battle.js';
const old='const higherLevelBonus = Math.min(underlevel_cap, underlevel_step * Math.max(0, e.lv - m.lv));';
const next=`const levelGap = Math.max(0, e.lv - m.lv);
        const higherLevelBonus = Math.min(${cap}, underlevel_step * levelGap + ${extra} * Math.max(0, levelGap - 2));`;
const source=readFileSync(battle,'utf8');
assert.equal(source.split(old).length,2,'expected the exact level-based EXP seam');
for(let d=-5;d<=2;d++) assert.equal(Math.min(cap,.12*Math.max(0,d)+extra*Math.max(0,d-2)),Math.min(.6,.12*Math.max(0,d)));
writeFileSync(battle,source.replace(old,next));
