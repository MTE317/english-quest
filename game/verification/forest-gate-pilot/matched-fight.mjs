import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,fight,metrics,seedAt} from '../difficulty-design/fixed.mjs';
import {makeEncounter} from '../../js/encounter.js';
import {computeStats,maxHp,maxMp,gearDef} from '../../js/character.js';
import {seededRng} from '../../tests/helpers.js';

const data=await loadLiveData(), id='map2_forest_king_gate', enemies=makeEncounter(data,id,3,seededRng(1),{boss:true,season:'spring'});
const bulk=enemies.find(x=>x.monsterId==='map2_gate_bulk');
assert.equal(bulk.skillProfile.skills.find(x=>x.basic).targets,'all');
const single=structuredClone(enemies);
const newBulk=single.find(x=>x.monsterId==='map2_gate_bulk');
newBulk.skillProfile.skills.find(x=>x.basic).targets=1;
assert.deepEqual(newBulk.skillProfile.skills.filter(x=>!x.basic),bulk.skillProfile.skills.filter(x=>!x.basic));
const rows=[];
for(const [name,condition] of [['star1_common',0],['star2_rare3',3]])for(const lv of [9,11]){
 const setup=fixture(data,2,bulk,condition,undefined,'entry');
 for(const [i,m] of setup.g.party.entries()){
  m.lv=lv; m.hp=maxHp(data,m);m.mp=maxMp(data,m);setup.snapshot[i].stats=computeStats(data,m);
 }
 const equipment=setup.g.party.map(m=>m.job+'='+Object.entries(m.equip).filter(([,g])=>g).map(([slot,g])=>slot+'/'+gearDef(data,g).id+'/'+g.rarity+'/+'+g.enh).join('|')).join(';');
 for(const [mode,foes] of [['current',enemies],['basic_single',single]]) {
  const r=metrics(Array.from({length:24},(_,i)=>fight(data,setup,foes,seedAt(i),.8)));
  rows.push({fixture:name,lv,mode,n:r.n,wins:r.wins,rounds:r.round,questions:r.count,hpDamage:r.hpDamage,healing:r.healed,spentMp:r.spent,ko:r.ko,equipment});
 }
}
const keys=Object.keys(rows[0]), quote=x=>'"'+String(x??'').replaceAll('"','""')+'"';
const out=keys.join(',')+'\n'+rows.map(r=>keys.map(k=>quote(r[k])).join(',')).join('\n')+'\n';
if(process.argv.includes('--write'))writeFileSync(new URL('matched-fight.csv',import.meta.url),out);
for(const {equipment,...r} of rows)console.log(JSON.stringify(r));
