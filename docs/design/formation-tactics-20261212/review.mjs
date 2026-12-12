// Usage: node review.mjs path/to/master.json path/to/proposed-actions.json
import {readFileSync} from 'node:fs';
function design(master,actions){
const clone=x=>JSON.parse(JSON.stringify(x)), e=master.enemies, tags={};
for(let [id,a] of Object.entries(actions))tags[id]={role:e[id].role,strong:e[id].grade==="strong",heal:a.some(x=>x.kind==="heal"),cover:a.some(x=>x.kind==="cover"),buff:a.some(x=>x.kind==="buff"&&x.targets==="otherEnemy"),control:a.some(x=>x.ailments?.some(z=>["sleep","freeze","stun","paralysis","confusion","charm","petrify"].includes(z.id))),ail:[...new Set(a.flatMap(x=>(x.ailments??[]).map(z=>z.id)))],range:a.some(x=>x.targets==="all"||+x.targets>=3),all:a[0].targets==="all",chain:a.some(x=>x.when?.afterPlayerActionSinceStatus||x.when?.afterPlayerCommandSinceAilment)};
const support=t=>t.heal||t.cover||t.buff;
function inspect(ids){let t=ids.map(id=>tags[id]);if(t.some(x=>!x))throw Error("tag "+ids);
let ailments=t.flatMap(x=>x.ail),duplicate=[...new Set(ailments.filter((x,i)=>ailments.indexOf(x)!==i))];
let role=new Set(t.map(x=>x.role)),n=ids.length;
let flags={soloSupport:n===1&&support(t[0]),supportOnly:n>1&&t.every(support),heal:t.filter(x=>x.heal).length,cover:t.filter(x=>x.cover).length,buff:t.filter(x=>x.buff).length,control:t.filter(x=>x.control).length,range:t.filter(x=>x.range).length,strong:t.filter(x=>x.strong).length,duplicate,chain:t.some(x=>x.chain),same:n>1&&new Set(ids).size===1,roleCount:role.size};
flags.score=Number(flags.soloSupport)*2+Number(flags.supportOnly)*3+Math.max(0,flags.control-1)*5+Math.max(0,flags.heal-1)*5+Math.max(0,flags.cover-1)*5+Math.max(0,flags.range-1)*1.5+duplicate.length*(flags.chain?.3:1.5)+Number(flags.same);
return flags;
}
const strength=ids=>ids.reduce((s,id)=>s+e[id].stats.hp,0),offense=ids=>ids.reduce((s,id)=>s+Math.max(e[id].stats.str,e[id].stats.mag),0);
function metrics(patterns){let hp=0,atk=0,count=0,soloSupport=0,supportOnly=0,control=0,range=0,dup=0,strong=0,heals=0,covers=0;let counts={},species={};for(let p of patterns){let w=p.weight/100,t=inspect(p.enemies);hp+=w*strength(p.enemies);atk+=w*offense(p.enemies);count+=w*p.count;counts[p.count]=(counts[p.count]??0)+p.weight;for(let id of p.enemies)species[id]=(species[id]??0)+p.weight;soloSupport+=w*Number(t.soloSupport);supportOnly+=w*Number(t.supportOnly);control+=w*Number(t.control>=2);range+=w*Number(t.range>=2);dup+=w*Number(t.duplicate.length>0);strong+=w*Number(t.strong>0);heals+=w*Number(t.heal>0);covers+=w*Number(t.cover>0);}return {hp,atk,count,counts,species,soloSupport,supportOnly,control,range,dup,strong,heals,covers};}
const proposals={
"22a":{donor:"22a-2D",id:"22a-3N",ids:["map3_tide_nera","map3_shore_kail","wind_spirit"],weight:3,reason:"水・物理・風の3体混成を少数追加"},
"35a":{donor:"35a-2C",id:"35a-3N",ids:["map4_sky_draen","map4_sky_solfer","map3_trench_reference_mola"],weight:3,reason:"魔法・狙撃・RES支援の3体混成"},
"42b":{donor:"42b-2C",id:"42b-3N",ids:["map5_trans_voltis","eq3_tower_falcon","map5_tower_taldor"],weight:3,reason:"同時狙撃2体の一部を狙撃・強襲・護衛の3体混成に変更"}};
let results=[];
for(let [site,n] of Object.entries(master.nodes))for(let s of n.sections){
let old=clone(s.formation), next=clone(old), before=metrics(old.patterns),logs=[];
const seasonal=old.patterns.some(p=>Object.keys(p.seasonal_variants??{}).length);
let current=()=>metrics(next.patterns);
const valid=()=>{let m=current();if(Math.abs(m.hp/before.hp-1)>.0500001||Math.abs(m.atk/before.atk-1)>.0500001||Math.abs(m.strong-before.strong)>1e-8)return false;
for(let [id,v] of Object.entries(before.species)){let w=m.species[id]??0;if(w<=0||Math.abs(w-v)>Math.max(2,Math.min(5,v*.25))+1e-8)return false;}return true;};
if(!seasonal){
const p=proposals[s.id];if(p){let donor=next.patterns.find(x=>x.id===p.donor);if(!donor||donor.weight<=p.weight||p.ids.some(id=>!s.pool.includes(id)))throw Error(s.id);let test={id:p.id,count:3,weight:p.weight,enemies:p.ids,seasonal_variants:{},type:"混成"};donor.weight-=p.weight;next.patterns.push(test);if(valid())logs.push({kind:"add",id:p.id,from:p.donor,weight:p.weight,reason:p.reason});else{next.patterns.pop();donor.weight+=p.weight;logs.push({kind:"defer",id:p.id,reason:"静的HP/攻撃圧・供給差の制限に抵触したため保留"});}}
const ordered=old.patterns.map(p=>({id:p.id,score:inspect(p.enemies).score})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
for(let item of ordered){let p=next.patterns.find(p=>p.id===item.id),t=inspect(p.enemies);
if(t.strong||p.weight<6)continue;
// 同一異常でも連携が主題の編成は維持。全員支援の編成や同一異常の重複を少し減らす。
if(t.chain&&!t.supportOnly&&t.control<2&&t.range<2&&!t.same)continue;
let candidates=next.patterns.filter(q=>q.id!==p.id&&q.count===p.count&&!inspect(q.enemies).strong&&inspect(q.enemies).score+0.01<t.score).sort((a,b)=>inspect(a.enemies).score-inspect(b.enemies).score||Math.abs(strength(a.enemies)-strength(p.enemies))-Math.abs(strength(b.enemies)-strength(p.enemies))||a.id.localeCompare(b.id));
let orig=old.patterns.find(q=>q.id===p.id).weight;
let max=Math.min(4,Math.max(0,Math.floor(orig*.25)),p.weight-3);if(max<1)continue;
let picked=false;for(let q of candidates){for(let k=max;k>=1;k--){p.weight-=k;q.weight+=k;if(valid()){logs.push({kind:"weight",from:p.id,to:q.id,weight:k,reason:t.supportOnly?"支援役だけの組合せを減らす":t.soloSupport?"単独支援役の出現を少し減らす":t.control>=2?"行動制限の重複を抑える":t.range>=2?"範囲攻撃の同時圧力を少し分散":t.duplicate.length?"同じ異常の重複を抑える":"同一個体だけの編成を少し減らす"});picked=true;break;}p.weight+=k;q.weight-=k;}if(picked)break;}
}
// 既存の各編成は削除しない。季節の確率は一切変更しない。
}
let after=metrics(next.patterns);next.counts=after.counts;
if(!valid()||next.patterns.some(p=>p.weight<=0||p.count!==p.enemies.length||p.count>8||p.enemies.some(id=>!s.pool.includes(id))||inspect(p.enemies).strong>1||inspect(p.enemies).heal>1||inspect(p.enemies).cover>1)||next.patterns.reduce((s,p)=>s+p.weight,0)!==100)throw Error("validation "+s.id);
if(seasonal&&JSON.stringify(old)!==JSON.stringify(next))throw Error("season "+s.id);
for(let p of old.patterns){let q=next.patterns.find(x=>x.id===p.id);if(!q||JSON.stringify(p.enemies)!==JSON.stringify(q.enemies)||JSON.stringify(p.seasonal_variants)!==JSON.stringify(q.seasonal_variants))throw Error("old "+p.id);}
results.push({site,name:n.name,map:Number(site.match(/^map(\d)/)[1]),star:n.rank,section:s.id,floors:s.floorNumbers,seasonal,old,next,before,after,logs,reason:seasonal?"季節置換の出現率を維持":logs.some(l=>l.kind!=="defer")?"既存の役割と供給を守った限定調整":"現行の役割・出現頻度を維持"});
}
return results;
}
process.stdout.write(JSON.stringify(design(JSON.parse(readFileSync(process.argv[2],'utf8')),JSON.parse(readFileSync(process.argv[3],'utf8'))),null,2)+'\n');
