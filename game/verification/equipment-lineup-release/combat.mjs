import { writeFileSync } from 'node:fs';
import { configs,fixture,fight,metrics,seedAt } from '../difficulty-design/fixed.mjs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { makeEnemy } from '../../js/battle.js';
import { makeEncounter } from '../../js/encounter.js';
import { canEquip, maxHp, maxMp } from '../../js/character.js';
import { LINEUP_V2 } from '../../js/drop-lineup-v2-data.js';
import { dropRefreshPool } from '../../js/drop-refresh.js';
import { mint } from './audit.mjs';
import { seededRng } from '../../tests/helpers.js';

const data=await loadLiveData();
const n=Number(process.argv.find(x=>x.startsWith('--n='))?.slice(4)??24);
const rows=[];
for(let star=1;star<=7;star++){
  const [site]=configs[star-1];
  const node=data.worldRoutes.nodes.find(x=>x.id===site);
  const boss=makeEnemy(data,node.bossId,{dungeonId:site,boss:true});
  const common=dropRefreshPool(data,star,1).flatMap(x=>x.defs);
  const candidates=LINEUP_V2.filter(x=>x[1]===star&&x[3]&&!x[6]).map(x=>common.find(g=>g.id===x[0])).filter(Boolean);
  const setups=[1,2].map(v=>{
    const setup=fixture(data,star,boss,1);
    const chosen=[];
    for(const m of setup.g.party) {
      const diffs=[];
      for(const slot of ['weapon','head','body','arm','cloak','accessory1']){
        const old=m.equip[slot];
        const currentDef=old && data.equipment.get(old.id);
        const candidatesForSlot=candidates.filter(d=>d.slot===(slot==='accessory1'?'accessory':slot)
          && (slot==='weapon'?d.kind===currentDef?.kind:!d.armorWeight||d.armorWeight===currentDef?.armorWeight));
        for(const def of candidatesForSlot) {
          const gear=mint(data,def.id,star,v); gear.uid=setup.g.nextUid;
          if(!canEquip(data,m,slot,gear).ok)continue;
          setup.g.nextUid++;
          m.equip[slot]=gear;
          if(slot==='weapon'&&m.equip.offhand&&!canEquip(data,m,'offhand',m.equip.offhand).ok)m.equip.offhand=null;
          diffs.push(def.id);
          break;
        }
      }
      m.hp=maxHp(data,m);m.mp=maxMp(data,m);
      chosen.push(m.job+':'+diffs.join('/'));
    }
    return {setup,chosen:chosen.join(';')};
  });
  if(setups[0].chosen!==setups[1].chosen)throw Error('fixture differs');
  const encounters=['ordinary','boss'].map(role=>Array.from({length:n},(_,i)=>{
    const random=seededRng(seedAt(i)^0x17ff10);
    return role==='boss'?[boss]:makeEncounter(data,site,1,random,{season:'spring'});
  }));
  for(const [j,{setup,chosen}] of setups.entries()){
    for(const [k,samples] of encounters.entries()){
      const m=metrics(samples.map((es,i)=>fight(data,setup,es,seedAt(i),.8)));
      rows.push({star,site,role:['ordinary','boss'][k],lineup:j+1,changed_fixture:chosen,n:m.n,wins:m.wins,win_pct:m.pct,
        ...Object.fromEntries(['round','count','damage','hpDamage','healed','spent','ko'].map(key=>[key,m[key]]))});
    }
  }
}
const header=Object.keys(rows[0]);
const csv=header.join(',')+'\n'+rows.map(r=>header.map(k=>JSON.stringify(r[k]??'')).join(',')).join('\n')+'\n';
if(process.argv.includes('--write'))writeFileSync(new URL('combat.csv',import.meta.url),csv);
else console.log(csv);
