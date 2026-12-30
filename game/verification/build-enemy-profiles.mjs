// node game/verification/build-enemy-profiles.mjs [--check]
// Read the design tables offline. The application only needs the versioned deltas.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {parseCsv} from '../js/csv.js';
import {loadPublicGameData} from './difficulty-design/live-data.mjs';
import {enemyAccuracy} from '../js/enemy-accuracy-v6.js';

async function table(name) {
  const url=new URL('../../docs/design/enemy-redesign-20261230/'+name+'.csv',import.meta.url);
  const {rows,errors}=parseCsv(await readFile(url,'utf8'));
  assert.deepEqual(errors,[]);
  return rows;
}
const key=r=>r.敵ID+'@'+r['★'];
const index=rows=>new Map(rows.map(r=>[key(r),r]));
const profiles=index(await table('profiles'));
const individuals=index(await table('individuals'));
const bosses=index(await table('boss-status'));
const ordinary=await table('encounters');
const fixed=await table('boss-formations');
const data=await loadPublicGameData();
assert.equal(profiles.size,773);
assert.equal(individuals.size,71);
assert.equal(bosses.size,128);

// Probability that x acts before y given independent uniform rolls in [0.9,1.1].
function ahead(x,y) {
  const a=.9*x,b=1.1*x,c=.9*y,d=1.1*y;
  const lo=Math.max(a,c),hi=Math.min(b,d);
  const area=hi>lo ? ((lo+hi)/2-c)*(hi-lo)/(d-c) : 0;
  return (Math.max(0,b-Math.max(d,a))+area)/(b-a);
}
const pairs=[];
for(const r of [...ordinary.filter(r=>Number(r['提案確率(%)'])>0),...fixed]) {
  const units=(r.敵ID||r.初期敵ID).split('|').map(id=>profiles.get(id+'@'+r['★']));
  assert.ok(units.every(Boolean));
  units.forEach((a,i)=>{
    for(const b of units.slice(i+1)) pairs.push([a,b,ahead(+a.比較元SPD,+b.比較元SPD)]);
  });
}
for(const [k,r] of profiles) r.speed=individuals.has(k)?+r.比較元SPD:+r.STEP1案SPD;
// Apply each pass simultaneously. A cap can expose another pair on the next pass.
for(;;) {
  const risky=pairs.filter(([a,b,prior])=>Math.abs(ahead(a.speed,b.speed)-prior)>=.20);
  if(!risky.length) break;
  let changed=false;
  for(const [a,b] of risky) for(const r of [a,b]) {
    const base=+r.比較元SPD,limit=Math.floor(.02*base);
    const next=Math.max(base-limit,Math.min(base+limit,r.speed));
    if(next!==r.speed) changed=true;
    r.speed=next;
  }
  assert.ok(changed,'速度の補正が収束しません');
}

const statPatches={},elementPatches={},statusPatches={};
for(const [k,r] of profiles) {
  const id=r.敵ID,star=+r['★'],m=data.monsters.get(id),individual=individuals.get(k);
  const current=data.worldDifficultyPlacements.get(star).get(id);
  assert.ok(current,k);
  const stats={};
  for(const s of ['HP','STR','MAG','DEF','RES','SPD']) {
    let value=individual?+r['比較元'+s]:+r['STEP1案'+s];
    if(s==='SPD') value=r.speed;
    if(k==='map4_future_berio@7'&&s==='MAG') value=11171;
    if(value!==+r['比較元'+s]) {
      assert.equal(current[s.toLowerCase()],+r['比較元'+s],k);
      stats[s.toLowerCase()]=value;
    }
  }
  if(Object.keys(stats).length) statPatches[k]=stats;
  assert.deepEqual(enemyAccuracy(id,star,null),{
    evasion:+r['回避率%']/100,physicalHit:+r['物理命中補正pt']/100
  },k);
  const groups={weak:[],strongWeak:[],resist:[],immune:[]};
  for(const [el,{name}] of data.elements) {
    const tier=individual?individual[name+'・開幕案']:
      ['弱点','大弱点','半減','無効'].find(t=>r[t].split('・').includes(name))??'等倍';
    if(tier==='等倍') continue;
    // G系の反射が実行時に置換する前の基礎相性は雷無効。
    const field=({弱点:'weak',大弱点:'strongWeak',半減:'resist',耐性:'resist',無効:'immune',反射:'immune'})[tier];
    assert.ok(field,k+' '+tier);
    groups[field].push(el);
  }
  if(Object.entries(groups).some(([field,list])=>list.length!==(m[field]??[]).length ||
     list.some(el=>!m[field]?.includes(el)))) elementPatches[k]=groups;
  if(!individual&&!bosses.has(k)) continue;
  const statuses={};
  for(const [status,{name}] of data.statusEffects) {
    const tier=individual?individual[(status==='weaken'?'弱体':name)+'・案']:bosses.get(k)[name];
    assert.ok(['★','◎','〇','△','×'].includes(tier),k+' '+name);
    if(tier!==(m.statusAffinity?.[status]??'〇')) statuses[status]=tier;
  }
  if(Object.keys(statuses).length) statusPatches[k]=statuses;
}

// Use floor numbers as well as site IDs. A pattern ID can be repeated across sections.
const formationPatches={};
const sections=new Map();
for(const r of ordinary) {
  const id=r.ダンジョンID+'@'+r.区間;
  if(!sections.has(id)) sections.set(id,[]);
  sections.get(id).push(r);
}
assert.equal(sections.size,234);
for(const rows of sections.values()) {
  const {ダンジョンID:site,階:range}=rows[0];
  const [from,to=from]=range.replace('F','').split('〜').map(Number);
  const weights={},add=[];
  for(const r of rows) {
    const weight=+r.重み_提案;
    if(r.変更==='追加') add.push({id:r.編成ID,count:+r.敵数,weight,enemies:r.敵ID.split('|')});
    else if(weight!==+r.重み_現行) weights[r.編成ID]=weight;
  }
  for(let floor=from;floor<=to;floor++) {
    const row=data.dungeonFloors.find(f=>f.dungeonId===site&&f.floor===floor);
    if(row.worldFixedEncounter) continue;
    const {patterns,counts}=row.worldEncounter.formation;
    assert.equal(rows.length,patterns.length+add.length,site);
    for(const p of patterns) {
      const r=rows.find(r=>r.編成ID===p.id);
      assert.equal(p.enemies.join('|'),r.敵ID,site);
      assert.ok(Math.abs(p.weight-r.重み_現行)<.00001,site);
      assert.equal(counts[p.count],+r.人数抽選の重み,site);
    }
  }
  if(add.length||Object.keys(weights).length) (formationPatches[site]??=[]).push({from,to,weights,add});
}
const output=new URL('../js/enemy-profile-v1-data.js',import.meta.url);
let source='// Generated by game/verification/build-enemy-profiles.mjs from #1027.\n';
for(const [name,patches] of Object.entries({statPatches,elementPatches,statusPatches,formationPatches})) {
  source+='export const '+name+' = {\n';
  for(const [k,v] of Object.entries(patches)) source+='  '+JSON.stringify(k)+': '+JSON.stringify(v)+',\n';
  source+='};\n';
  console.log(name,Object.keys(patches).length);
}
if(process.argv.includes('--check')) assert.equal((await readFile(output,'utf8')).replaceAll('\r\n','\n'),source);
else await writeFile(output,source);
