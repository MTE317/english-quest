import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const n=x=>Number.isFinite(x)?x:0;
const label=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const fmt=x=>new Intl.NumberFormat('ja-JP',{maximumFractionDigits:1}).format(x);
const order=['A','B','C','D','E','F','G-income','G-fees','Mix'];

export function economySvg(digest){
 const rows=digest.summary.filter(r=>r.policy==='main'&&r.profile==='standard')
  .sort((a,b)=>order.indexOf(a.arm)-order.indexOf(b.arm));
 if(!rows.length)throw Error('No standard main-route measurements');
 const width=1120,height=104+44*rows.length;
 const svg=[`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc">`,
  '<title id="title">English Quest STEP4: AP・ゴールドの自然進行比較</title>',
  '<desc id="desc">標準方策・本線、各案のシード中央値。獲得、支出、全滅時ゴールド喪失の別表示。APはパーティー合計。</desc>',
  '<rect width="100%" height="100%" fill="#fff"/>',
  '<g font-family="system-ui,sans-serif" font-size="13" fill="#18233b">'];
 const addText=(x,y,t,attr='')=>svg.push(`<text x="${x}" y="${y}" ${attr}>${label(t)}</text>`);
 const bar=(x,y,w,h,fill)=>svg.push(`<rect x="${x}" y="${y}" width="${w.toFixed(2)}" height="${h}" fill="${fill}"/>`);
 const maxA=Math.max(1,...rows.flatMap(r=>[n(r.apEarned),n(r.apSpent)]));
 const maxG=Math.max(1,...rows.flatMap(r=>[n(r.goldIn),n(r.goldOut),n(r.goldLost)]));
 addText(24,29,'標準方策・本線：APとゴールドの収支','font-weight="bold" font-size="21"');
 addText(24,53,'各案のシード中央値。APは6人の合計。支出と全滅喪失は別集計。');
 addText(140,77,'AP獲得 / 消費');
 addText(600,77,'G収入 / 支出 / 全滅喪失');
 rows.forEach((r,i)=>{
  const y=88+i*44;
  if(i%2===0)bar(12,y-3,width-24,43,'#f1f5fa');
  addText(24,y+18,r.arm,'font-weight="bold"');
  const xa=140,xg=600,w=300;
  bar(xa,y,n(r.apEarned)*w/maxA,8,'#2852a8');
  bar(xa,y+12,n(r.apSpent)*w/maxA,8,'#087a63');
  addText(xa+w+8,y+9,fmt(n(r.apEarned)));addText(xa+w+8,y+23,fmt(n(r.apSpent)));
  bar(xg,y,n(r.goldIn)*w/maxG,8,'#2852a8');
  bar(xg,y+12,n(r.goldOut)*w/maxG,8,'#087a63');
  bar(xg,y+24,n(r.goldLost)*w/maxG,8,'#b74733');
  addText(xg+w+8,y+9,fmt(n(r.goldIn)));addText(xg+w+8,y+21,fmt(n(r.goldOut)));
  addText(xg+w+8,y+33,fmt(n(r.goldLost)));
 });
 svg.push('</g>','</svg>');
 return svg.join('\n')+'\n';
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [digest,out]=process.argv.slice(2);
 writeFileSync(out,economySvg(JSON.parse(readFileSync(digest,'utf8'))));
}
