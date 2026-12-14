import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { bulkDismantleYield } from '../../js/workshop.js';
const root=process.argv[2];
assert(root,'pass native paired outcome directory');
const d=await loadLiveData(), rows=[];
const allowed=new Set(['observe','early-feather','prepared-feather']);
for(const name of readdirSync(root).filter(n=>n.endsWith('.json.gz')).sort()){
 const data=JSON.parse(gunzipSync(readFileSync(join(root,name))));
 for(const [profile,group] of Object.entries(data.results))for(const r of group.runs){
  const f=r.gearFlow;
  assert(allowed.has(f.mode)&&group.rate===.8&&!group.hours&&group.runs.length===1);
  const eligible=Object.values(f.items).filter(i=>i.rewardRolled);
  const keep=eligible.filter(i=>i.banked);
  // Compare only same UID AND trip with a recorded bank and subsequent equip.
  const equipped=i=>i.equipped&&i.equipped.battle>=i.banked.battle;
  const unspent=keep.filter(i=>!equipped(i));
  const potential=bulkDismantleYield(d,unspent).stones.enhancement_stone_star_7??0;
  rows.push({seed:r.seedIndex,sha:data.commit,profile,policy:f.mode,battles:r.battles,questions:r.asked,wipes:r.wipes,
    finalBossWon:r.naturalAcceptance.fights.some(b=>b.finalBoss&&b.result==='win'),
    rolled:eligible.length,banked:keep.length,wiped:eligible.filter(i=>i.loss?.cause==='wipe').length,
    rolledButUnsettled:eligible.filter(i=>i.end==='unsettled_at_horizon').length,
    updates:keep.filter(equipped).length,ownedForFirstFinal:f.firstFinalBoss?.used?.length??null,
    firstUsefulFight:f.firstUsefulBeforeBoss?.battle??null,noLegalFeatherFight:f.noLegalFeather?.battle??null,
    featherUsedFight:f.earlyFeather?.battle??null,
    preparedGold:f.preparedFeather?.gold??null,preparedMana:f.preparedFeather?.materials?.mana_star_1??null,
    upperSalvageIfAllNeverEquippedBanked:potential});
 }
}
assert(rows.length===6);
for(const seed of new Set(rows.map(r=>r.seed)))assert.equal(rows.filter(r=>r.seed===seed).length,3);
const q=x=>x==null?'':typeof x==='string'?'"'+x.replaceAll('"','""')+'"':String(x);
console.log(Object.keys(rows[0]).join(','));
for(const r of rows)console.log(Object.values(r).map(q).join(','));
