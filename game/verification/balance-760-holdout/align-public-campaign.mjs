import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

// Preserve the latest campaign's public-versus-archived skill selection.
// This changes only the verification adapter in the disposable engine checkout.
const old='{publishEquipment:!equipmentAudit}';
const current='{publishEquipment:!equipmentAudit,legacySkillFixtures:!publicAudit}';
const anchor='game/verification/difficulty-design/campaign-play.mjs';
const adapter='game/verification/economy-step4/run.mjs';
assert(readFileSync(anchor,'utf8').includes('const liveData=await loadLiveData('+current+');'));
const original=readFileSync(adapter,'utf8');
assert.equal(original.split(old).length,3,'unexpected public loader hook');
writeFileSync(adapter,original.replaceAll(old,current));
const changed=execFileSync('git',['diff','--name-only'],{encoding:'utf8'}).trim().split('\n');
assert(changed.includes(adapter));
assert(changed.every(file=>file===adapter||file==='game/js/character.js'));
