import {readFileSync,writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {xpToNext} from '../../js/character.js';
import {XP_VARIANTS,xpVariantData} from './xp-variants.mjs';
const [prefix,path]=process.argv.slice(2);
if(!prefix)throw Error('Usage: node chart.mjs /tmp/step2 [first.json]');
const data=await loadLiveData(), colors={A:'#235581',B:'#1b7851',C:'#946125',D:'#985297',E:'#a13a24','A-feather':'#455b20'};
function svg({title,description,xs,ymax,ys,zero,points,labels}){
 const X=x=>66+(x-xs[0])/(xs.at(-1)-xs[0])*620,Y=y=>275-(y-zero)/(ymax-zero)*198;
 const attrs='font-family="system-ui,sans-serif"';
 const xLabel=(x,s)=>`<text x="${X(x)}" y="297" text-anchor="middle" font-size="12">${s}</text>`;
 const px=(label,seq)=>{
  const color=colors[label], cuts=seq.reduce((a,y,i)=>{
   if(!Number.isFinite(y)){if(a.at(-1).length)a.push([]);return a;}
   a.at(-1).push([X(xs[i]),Y(y)]);return a;
  },[[]]);
  return cuts.map(seg=>`<polyline fill="none" stroke="${color}" stroke-width="2" ${label==='D'?'stroke-dasharray="4 3"':''} points="${seg.map(([x,y])=>x.toFixed(1)+','+y.toFixed(1)).join(' ')}"/>`+
   (points?seg.map(([x,y])=>`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="${color}"/>`).join(''):'')).join('');
 };
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 725 335" width="725" height="335" role="img" aria-label="${title}"><rect width="725" height="335" fill="#f8fafc"/><g ${attrs} fill="#172941"><text x="36" y="36" font-size="22" font-weight="bold">${title}</text><text x="36" y="57" font-size="12">${description}</text>`+
  ys.map(y=>`<path d="M66 ${Y(y)}H686" stroke="#dbe4ee"/><text x="58" y="${Y(y)+4}" text-anchor="end" font-size="11">${y.toLocaleString('en-US')}</text>`).join('')+
  labels.map(([x,l])=>xLabel(x,l)).join('')+Object.entries(ys.series??{}).map(([label,seq])=>px(label,seq)).join('')+
  Object.keys(ys.series??{}).map((label,i)=>`<text x="${70+i*93}" y="322" font-size="12" fill="${colors[label]}">● ${label}</text>`).join('')+'</g></svg>\n';
}
const levels=Array.from({length:70},(_,i)=>i+1);
const ticks=[0,5000,10000,15000,20000,25000];
ticks.series=Object.fromEntries(XP_VARIANTS.map(k=>[k,levels.map(l=>xpToNext(xpVariantData(data,k),l))]));
writeFileSync(prefix+'-xp.svg',svg({title:'XP needed for the next level',description:'D uses the same XP thresholds as A; only eligible victory rewards change.',xs:levels,ymax:25000,ys:ticks,zero:0,
 labels:[1,10,20,30,40,50,60,70].map(l=>[l,'Lv '+l])}));
if(path){
 const r=JSON.parse(readFileSync(path,'utf8')),xs=[1,2,3,4,5,6,7],ys=[0,5,10,15,20,25,30];
 ys.series=Object.fromEntries(XP_VARIANTS.filter(k=>k in r).map(k=>[k,xs.map(l=>r[k].byStar[l].entryStats.lv?.median??null)]));
 writeFileSync(prefix+'-arrivals.svg',svg({title:'Observed level at first entry by difficulty',description:'Standard policy, paired seeds. Medians among campaigns that reached the tier.',xs,ymax:30,ys,zero:0,points:true,
 labels:xs.map(x=>[x,'★'+x])}));
}
