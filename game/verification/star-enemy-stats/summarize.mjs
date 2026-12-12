import {readFileSync} from 'node:fs';
const [file] = process.argv.slice(2);
const output=JSON.parse(readFileSync(file,'utf8'));
const sums = (arr, select) => arr.reduce((n,x)=>n+select(x),0);
const summ = records => {
  if(!records.length)return null;
  const rows=records.flatMap(x=>x.rows);
  const boss=rows.filter(r=>r.foes.some(m=>m.boss&&!m.bounty));
  const roles = rows.filter(r=>!boss.includes(r));
  const vitals=rows=>({
    hp:sums(rows,r=>sums(r.before,m=>m.hp)),
    mp:sums(rows,r=>sums(r.before,m=>m.mp)),
    maxHp:sums(rows,r=>sums(r.before,m=>m.maxHp)),
    maxMp:sums(rows,r=>sums(r.before,m=>m.maxMp)),
  });
  const mean=(rows,key)=>rows.length?Number((sums(rows,r=>r[key])/rows.length).toFixed(2)):null;
  const moves = {};
  for(const row of rows)for(const [name,cell] of Object.entries(row.incoming)){
    const m=moves[name]??={hits:0,damage:0,max:0};m.hits+=cell.hits;m.damage+=cell.damage;m.max=Math.max(m.max,cell.max);
  }
  return {clear:records.filter(r=>r.cleared).length,n:records.length,battles:rows.length,wins:rows.filter(r=>r.outcome==='win').length,
    meanRounds:mean(rows,'rounds'),meanQuestions:mean(rows,'questions'),boss:{battles:boss.length,wins:boss.filter(r=>r.outcome==='win').length,...vitals(boss)},
    ordinary:{battles:roles.length,wins:roles.filter(r=>r.outcome==='win').length},
    meds:Object.fromEntries([...new Set(rows.flatMap(r=>Object.keys(r.medicine)))].map(id=>[id,sums(rows,r=>r.medicine[id]??0)])),
    exp:sums(rows,r=>sums(r.exp,x=>x)),ap:sums(rows,r=>sums(r.ap,x=>x)),gear:sums(rows,r=>r.gear.length),mana:sums(rows,r=>sums(r.mana,m=>m.count)),
    moves:Object.fromEntries(Object.entries(moves).map(([id,m])=>[id,{...m,average:Number((m.damage/m.hits).toFixed(2))}]))};
};
const bySite={};
for (const site of new Set(output.results.map(x=>x.site))) {
  const rows=output.results.filter(x=>x.site===site);
  const boss=rows.flatMap(r=>r.bossOnly);
  bySite[site]={baseline:summ(rows.map(r=>r.baseline)),adjusted:summ(rows.map(r=>r.adjusted).filter(Boolean)),
    bossOnly:{baseline:summ(boss.map(r=>({rows:[r.control]}))),adjusted:summ(boss.map(r=>({rows:[r.candidate]})))}};
}
console.log(JSON.stringify({star:output.star,kind:output.kind,requestedSeeds:output.requestedSeeds,capturedSeeds:output.capturedSeeds,bySite},null,2));
