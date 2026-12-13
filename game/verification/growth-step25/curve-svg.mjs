import {readFileSync} from 'node:fs';
const rows=readFileSync(new URL('./xp-ledger.csv',import.meta.url),'utf8').trim().split('\n').slice(1,25).map(row=>row.split(',').map(Number));
const x=n=>65+(n-1)*25,y=n=>236-n/24;
const options=[['A',1,'#36548b'],['C',3,'#9b5521'],["C-prime",5,'#17684b']];
console.log('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 690 300" role="img" aria-label="XP needed at each level: current, C, and C prime">');
console.log('<rect width="690" height="300" fill="#f7f9fc"/><g font-family="system-ui,sans-serif" fill="#172941"><text x="24" y="33" font-size="21" font-weight="bold">XP needed for the next level</text>');
for(const t of [0,1000,2000,3000,4000])console.log(`<path d="M65 ${y(t)}H650" stroke="#d9e2ef"/><text x="56" y="${y(t)+4}" font-size="11" text-anchor="end">${t}</text>`);
for(const t of [1,5,9,10,15,20,24])console.log(`<text x="${x(t)}" y="254" font-size="11" text-anchor="middle">${t}</text>`);
for(const [[label,i,color],idx] of options.map((v,i)=>[v,i])){
 const ps=rows.map(r=>[x(r[0]),y(r[i]).toFixed(1)].join(',')).join(' ');
 console.log(`<polyline points="${ps}" fill="none" stroke="${color}" stroke-width="2.5" ${label==='C'?'stroke-dasharray="4 3"':''}/><text x="${65+85*idx}" y="280" font-size="12" fill="${color}">● ${label}</text>`);
}
console.log('</g></svg>');
