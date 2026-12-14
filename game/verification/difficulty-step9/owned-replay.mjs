import assert from 'node:assert/strict';
import {createReadStream,writeFileSync} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {canEquip,gearDef,slotAcceptsGear,equipFromStorage,computeStats,equipmentAttackPreview} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {standalone} from '../difficulty-step5/replay.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {formations} from '../star-winrate/measure.mjs';
import {encounterStatsForRun,pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
const [path,out,cap='1',seeds='2']=process.argv.slice(2);
assert(path&&out&&/^\d+$/.test(cap)&&Number(cap)>0&&Number(seeds)>0,
  'usage: owned-replay.mjs SNAPSHOTS.jsonl.gz OUTPUT.json [per-group parties] [combat seeds]');
const live=await loadLiveData(), pin={};pinEnemyStatPreview(live,pin);
const data=encounterStatsForRun(live,pin);
const contrast=process.env.EQ9_CONTRAST??'star';
assert(['star','rarity','named'].includes(contrast));
const ordered=['common','uncommon','rare','epic','legendary','artifact','origin'];
const hasNamed=(item,d)=>Boolean(item.dropLineupName||d.unique);
const tiers={common:'common',uncommon:'uncommon',rare:'rare',epic:'epic',legendary:'legendary',artifact:'artifact-origin',origin:'artifact-origin'};
const input=createInterface({input:createReadStream(path).pipe(createGunzip())});
const rows=[], seen=new Map(), emitted=new Set(), cached=new Map(), dropped=new Map();let checked=0, parties=0;
const omit=(label)=>dropped.set(label,(dropped.get(label)??0)+1);
const stats=(m)=>{
 const s=computeStats(data,m),attack=equipmentAttackPreview(data,m,s),w=equipmentWeight(data,m);
 return Object.fromEntries([...['hp','mp','str','dex','mag','mnd','def','res','spd','luk'].map(k=>[k,s[k]??null]),
   ...['normal','subNormal','weaponBase','spell','heal'].map(k=>[k,attack[k]??null]),['weight',w?.total??null],['weightCap',w?.cap??null]]);
};
function describe(m,slot){
 const x=m.equip[slot],d=gearDef(data,x);
 return {id:x.id,name:d.name,named:hasNamed(x,d),kind:d.kind,uid:x.uid,star:d.star,tier:x.rarity,enh:x.enh??0,affixes:x.affixes??{},enchants:x.enchants??[],fixed:d.intrinsicEffects??d.fixedAffixes??{},stats:stats(m)};
}
scan: for await(const line of input){
 const p=JSON.parse(line); checked++;
 if(process.env.EQ9_STAR&&p.star!==Number(process.env.EQ9_STAR))continue;
 if(process.env.EQ9_STAGES&&!process.env.EQ9_STAGES.split(',').includes(p.stage))continue;
 if(p.diary||p.composition!=='balanced'||p.source?.kind==='supplemental-town')continue;
 if(!p.game.party.every(m=>equipmentWeight(data,m)?.ok===true)){omit('illegal-or-legacy-baseline');continue;}
 const node=data.worldRoutes.nodes.find(n=>n.id===p.siteId&&n.rank===p.star&&!n.pending);
 if(!node){omit('no-public-entry-site');continue;}
 const current=p.game.storage.gear.filter(x=>!x.starterIssued&&tiers[x.rarity]&&(x.enh??0)===0).map(gear=>({gear,def:gearDef(data,gear)})).filter(x=>x.def.star===p.star);
 if(!current.length){omit('no-target-star-unenhanced-stash');continue;}
 for(const [i,m] of p.game.party.entries())for(const [slot,old] of Object.entries(m.equip)){
  if(!old)continue;
  const def=gearDef(data,old);
  if(contrast==='star'&&(p.star>1&&def.star!==p.star-1||p.star===1&&def.star!==1))continue;
  if(contrast!=='star'&&(def.star!==p.star||(old.enh??0)!==0||old.starterIssued))continue;
  if(contrast==='named'&&hasNamed(old,def))continue;
  const oldBand=contrast!=='star'?contrast:p.star===1?(old.starterIssued?'initial':'same-star'):(old.enh??0)>=3?'prior-plus3+':'prior-plus0-2';
  if(process.env.EQ9_OLD_BAND&&oldBand!==process.env.EQ9_OLD_BAND)continue;
  for(const t of new Set(Object.values(tiers))){
   if(process.env.EQ9_QUALITY&&!process.env.EQ9_QUALITY.split(',').includes(t))continue;
   const key=[p.star,p.stage,def.slot,oldBand,t].join('/');
   if((seen.get(key)??0)>=Number(cap))continue;
   const candidate=current.filter(x=>x.def.slot===def.slot&&(def.slot!=='weapon'||x.def.kind===def.kind)
      &&tiers[x.gear.rarity]===t&&slotAcceptsGear(slot,x.def)
      && (contrast==='rarity'?x.gear.id===old.id&&ordered.indexOf(x.gear.rarity)>ordered.indexOf(old.rarity)
       :contrast==='named'?hasNamed(x.gear,x.def)&&x.gear.rarity===old.rarity
       :x.gear.id!==old.id||x.gear.rarity!==old.rarity||(old.enh??0)>0||old.starterIssued))
     .sort((a,b)=>a.gear.uid-b.gear.uid).find(x=>canEquip(data,m,slot,x.gear).ok);
   if(!candidate)continue;
   const id=[key,p.partySeed].join(':');
   if(emitted.has(id))continue;
   if(!cached.has(node.id))cached.set(node.id,formations(data,node,1,0));
   const pools=cached.get(node.id), choices=['normal','boss'].flatMap(role=>pools[role][0]?[[role,pools[role][0]]]:[]);
   if(!choices.length){omit('no-native-formation');continue;}
   const next=structuredClone(p.game);equipFromStorage(data,next,next.party[i],slot,candidate.gear.uid);
   assert(next.party.every(x=>equipmentWeight(data,x)?.ok===true));
   assert.equal(next.party[i].equip[slot].uid,candidate.gear.uid);
   assert.equal(next.gold,p.game.gold);
   const pair={star:p.star,stage:p.stage,site:node.id,source:p.source?.kind??null,partySeed:p.partySeed,
    sourceSha:p.source?.campaignCommit??null,member:i,job:m.job,lv:m.lv,slot,oldBand,tierGroup:t,
    old:describe(m,slot),new:describe(next.party[i],slot),
    priorOffhand:m.equip.offhand?.id??null,newOffhand:next.party[i].equip.offhand?.id??null,combat:[]};
   const compare=r=>Object.fromEntries(['outcome','questions','rounds','hpSpent','mpSpent','knockouts','incapacitations','weaknessHits','resistedHits','alchemyUsed'].map(k=>[k,r[k]]));
   for(const [role,formation] of choices)for(let k=0;k<Number(seeds);k++){
    const seed=seedFor('owned',node.id,p.partySeed,slot,role,k);
    const a=standalone(data,p,node,formation,role,seed,80);
    const b=standalone(data,{...p,game:next},node,formation,role,seed,80);
    assert.deepEqual(a.enemyIds,b.enemyIds);
    pair.combat.push({role,seed,formation:a.enemyIds,old:compare(a),new:compare(b)});
   }
   seen.set(key,(seen.get(key)??0)+1);emitted.add(id);rows.push(pair);parties++; if(parties>=Number(process.env.EQ9_MAX_PAIRS??Infinity))break scan;
  }
 }
}
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert(checked>0,'no readable party snapshots');
writeFileSync(out,JSON.stringify({commit,checked,parties,dropped:Object.fromEntries(dropped),rows},null,2)+'\n');
console.log({commit,checked,parties,battlePairs:rows.reduce((n,r)=>n+r.combat.length,0),stars:[...new Set(rows.map(r=>r.star))]});
