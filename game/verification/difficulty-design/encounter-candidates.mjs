// Draft-only projection for the next simulation pass. Does not load into the game.
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {parseCsv} from '../../js/csv.js';

const base=new URL('./',import.meta.url);
const read=name=>readFileSync(new URL(name,base),'utf8');
const table=name=>parseCsv(read(name)).rows;
const placements=table('roster-placements.csv');
const sites=table('roster-sites.csv');
const xp=table('economy-level-cost.csv');
const json=new URL('fixed-profiles.json',base);
const fixed=JSON.parse(existsSync(json)?read('fixed-profiles.json'):gunzipSync(readFileSync(new URL('fixed-profiles.json.gz',base)))).result;
const pace=table('fixed-pace-results.csv');
assert.equal(placements.length,319);
assert.equal(sites.length,45);
assert.equal(fixed.length,7);
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const targetBattles=[28,28,35,35,42,35,38];
const goals={normal:[1,2,1.65],strong:[2,3,2.5],midboss:[3,5,4]};
const observedRole={normal:'appropriateNormal',strong:'strong',midboss:'midboss'};
const weight={normal:1,strong:1.5,midboss:2.25,boss:3.25,bounty:2.5};
const ranks=Array.from({length:7},(_,i)=>{
 const from=10*i+1, to=10*(i+1), slice=sites.filter(x=>+x.star===i+1);
 const xpBudget=+xp[to-1].xp_total_at_level-+xp[from-1].xp_total_at_level;
 const avgEnemies=slice.reduce((s,row)=>s+Number(row.main_foes),0)/slice.reduce((s,row)=>s+Number(row.battles),0);
 return {xpBudget,avgEnemies};
});
const metrics=['lv','hp','mp','str','mag','def','res','spd','exp','ap'];
const output=placements.map(p=>{
 const star=+p.star, level=+p.proposedLv, group=goals[p.role];
 const reference=fixed.find(x=>x.star===star);
 const isReference=reference.site===p.site&&reference.provisional.id===p.id;
 const boss=isReference?reference.provisional:null;
 const sample=pace.find(r=>+r.star===star&&r.boss===observedRole[p.role]);
 const rounds=sample?.winRounds?Number(sample.winRounds):null;
 // Bound ordinary adjustments to +/-20% per iteration. A low-wins row
 // cannot infer HP from surviving battles, so test it unchanged first.
 const validPace=group&&sample&&+sample.n>=12&&+sample.pct>=85&&rounds>0;
 const scale=validPace&&(rounds<group[0]||rounds>group[1])?clamp(group[2]/rounds,.8,1.2):1;
 const values=Object.fromEntries(metrics.map(k=>['draft_'+k,+(p[k]||0)]));
 const {xpBudget,avgEnemies}=ranks[star-1];
 // Budget for a prototype, not multiplier chosen by the fitting experiment.
 // 0.65 discount is an explicit approximation of typical EXP retention;
 // role and within-band position preserve stronger enemies' reward advantage.
 const exp=Math.max(1,Math.round(xpBudget/targetBattles[star-1]/avgEnemies/.65*
    weight[p.role]*(.82+.04*(level-(star*10-9)))));
 values.draft_exp=p.role==='bounty'?+p.exp:exp;
 values.draft_lv=boss?.level??level;
 values.draft_hp=Math.round(+p.hp*scale);
 if(boss)for(const k of ['hp','mp','str','mag','def','res','spd'])values['draft_'+k]=boss[k];
 const notes=boss?'仮想基準単体。既存護衛は別対照で保持・本編置換不可'
   :p.role==='bounty'?'任意報酬・能力据置。Lv帯対照のみ'
   :scale!==1?'同★役割の実戦巡数を基にHPのみ±20%以内の再試験候補'
   :'能力据置。現行との差を確認してから個別に調整';
 return {map:p.map,site:p.site,star,id:p.id,role:p.role,roleTags:p.roleTags,
   ...Object.fromEntries(metrics.map(k=>['live_'+k,p[k]])),...values,
   sampled_pace_n:sample?.n??'',sampled_win_rounds:rounds??'',sampled_win_percent:sample?.pct??'',
   hp_scale:boss?Math.round(boss.hp/+p.hp*1000)/1000:scale,reason:notes,
   reward_reason:p.role==='bounty'?'賞金首報酬は既存プロファイルを保持':'帯の必要総EXP・旗印までの目安戦数・平均敵数を元に仮集計。APは据置',
   validation:'provisional_not_replayed_as_full_map'};
});
const fields=Object.keys(output[0]);
const quote=x=>'"'+String(x??'').replaceAll('"','""')+'"';
writeFileSync(new URL('encounter-candidates.csv',base),fields.join(',')+'\n'+output.map(row=>fields.map(key=>quote(row[key])).join(',')).join('\n')+'\n');
console.log({placements:output.length,bossPrototypes:output.filter(x=>x.reason.includes('仮想基準')).length,paceHpEdits:output.filter(x=>x.reason.includes('±20%')).length});
