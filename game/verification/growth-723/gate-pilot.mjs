// Runs in a disposable checkout. Patch the native shared equip check only for
// this process and its children; never commit the temporary character.js.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const [policy='standard',rate='80',gate='off',seed='1501',out]=process.argv.slice(2);
assert(['off','band','band-minus-2'].includes(gate));
assert(out && process.env.EQ_DISPOSABLE_CHECKOUT==='1','use a disposable checkout');
const path=new URL('../../js/character.js',import.meta.url);
const original=readFileSync(path,'utf8');
const seam="function canUseSlot(data, member, slot, gear) {\n  const def = gearDef(data, gear);";
assert.equal(original.split(seam).length,2);
const offset=gate==='band-minus-2'?2:0;
const code=seam+`
  const pilotMinimum = Math.max(1, (def.star - 1) * 10 + 1 - ${offset});
  if (member.lv < pilotMinimum) return { ok: false, reason: \`必要Lv\${pilotMinimum}\` };
`;
try {
  if(gate!=='off')writeFileSync(path,original.replace(seam,code));
  const result=spawnSync('bash',['game/verification/growth-723/run.sh',policy,rate,seed,'1','220',out],{stdio:'inherit'});
  if(result.error)throw result.error;
  assert.equal(result.status,0,'native growth run failed');
} finally { if(gate!=='off')writeFileSync(path,original); }
