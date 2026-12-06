// 現行配置を読み取る設計用簡略戦闘。敵AI/ジョブ技能の完全再現ではない。
import {writeFileSync} from 'node:fs';
import {loadData,rngFor,sourceFingerprint} from '../../../sim/balance.mjs';
import {makeEncounter,makeWorldBountyOffer,floorRow} from '../../../game/js/encounter.js';
import {P,W,stats,hitParts,healing,mpCost,clamp} from './model.mjs';
const data=loadData({worldLayout:'map5'}),fingerprint=sourceFingerprint(),runs=64;
const results=new URL('./results/',import.meta.url),configs=[
{id:'sword',weapon:'sword',hands:1,profile:'STR_DEX',action:'mixed'},
{id:'sword_small',weapon:'sword',hands:1,shield:'small',profile:'STR_DEX',action:'mixed'},
{id:'sword_large',weapon:'sword',hands:1,shield:'large',profile:'STR_DEX',action:'mixed'},
{id:'dual',weapon:'sword',hands:1,offhand:'sword',profile:'STR_DEX',action:'normal'},
{id:'greatsword',weapon:'greatsword',hands:2,profile:'STR_DEX',action:'mixed'},
{id:'fist',weapon:'fist',hands:2,profile:'STR_DEX',action:'normal'},
{id:'staff_shield',weapon:'staff',hands:1,shield:'standard',profile:'MAG',action:'magic'},
{id:'staff2',weapon:'staff',hands:2,profile:'MAG',action:'magic'},
{id:'tome',weapon:'tome',hands:2,profile:'MAG',action:'magic'},
{id:'instrument2',weapon:'instrument',hands:2,profile:'SUPPORT',action:'heal'}];
const fixed=[{weapon:'sword',hands:1,profile:'STR',action:'mixed'},{weapon:'bow',hands:2,profile:'DEX',action:'normal'},{weapon:'staff',hands:1,shield:'small',profile:'MAG',action:'magic'},{weapon:'staff',hands:1,shield:'standard',profile:'SUPPORT',action:'heal'},{weapon:'sword',hands:1,shield:'large',profile:'DEF',action:'normal'}];
function affinity(e,w){return Math.max(...data.weaponTypes.get(w).elements.map(el=>e.immune.includes(el)?0:e.strongWeak?.includes(el)?2:e.weak.includes(el)?1.5:e.resist.includes(el)?.5:1));}
function makeParty(n,config){return[config,...fixed].map(c=>{const cfg={...c,lv:n.level,star:n.rank,enh:3,rarity:'rare',apt:1,armor:'medium',skillMul:1.8,skillMp:6};const s=stats(data,cfg);return{cfg,s,hp:s.hp,mp:s.mp,skipped:0};});}
function sim(n,config,seed,season,forcedBounty=null,stress=0){
 const erng=rngFor(seed),rng=rngFor(seed+503),party=makeParty(n,config);let answers=0,taken=0,healed=0,mpSpent=0,rounds=0,battles=0,win=true;
 function attack(a,e,mode,mul=1,off=false){
 const cfg=off?{...a.cfg,weapon:a.cfg.offhand,hands:1,offhand:null}:{...a.cfg};cfg.elementMul=mode==='magic'?1:affinity(e,cfg.weapon);
 const p=hitParts(data,cfg,e,mode);let total=0;
 for(const hit of p.hits){if(e.hp<=0)break;if(rng()>p.hit)continue;const d=Math.min(e.hp,p.single*hit*(rng()<p.crit?p.cm:1)*(.95+.1*rng())*mul);e.hp-=d;total+=d;}
 if(!off&&mode==='normal'&&a.cfg.offhand&&e.hp>0)total+=attack(a,e,'normal',mul*P.dual.second,true);
 return total;
 }
 for(let floor=1;floor<=n.battles;floor++){
 const row=floorRow(data,n.id,floor);let enemies=makeEncounter(data,n.id,floor,erng,{boss:!!row.worldFixedEncounter||row.lastBattleIsBoss,season,elites:false});
 if(forcedBounty&&floor===forcedBounty.floors[0])enemies=makeWorldBountyOffer(data,n.id,row,forcedBounty,season,erng).enemies;
 for(const e of enemies)if(!Number.isFinite(e.hp))throw Error('bad enemy');
 let r=0;
 while(enemies.some(e=>e.hp>0)&&party.some(a=>a.hp>0)&&r<30){r++;rounds++;
 const queue=[...party.map((a,i)=>({ally:true,i,spd:a.s.spd*(.9+.2*rng())})),...enemies.map((e,i)=>({ally:false,i,spd:e.spd*(.9+.2*rng())}))].sort((a,b)=>b.spd-a.spd);
 for(const turn of queue){if(!enemies.some(e=>e.hp>0)||!party.some(a=>a.hp>0))break;
 if(turn.ally){const a=party[turn.i];if(a.hp<=0)continue;if(a.skipped){a.skipped--;continue;}answers++;const cm=rng()<.9?1:.1+.4*rng();
 const cost=mpCost(6,{},a.cfg.lv);
 const hurt=party.filter(x=>x.hp>0).sort((x,y)=>x.hp/x.s.hp-y.hp/y.s.hp)[0];
 if(a.cfg.action==='heal'&&hurt.hp<hurt.s.hp*.7&&a.mp>=cost){const amount=Math.min(hurt.s.hp-hurt.hp,healing(data,a.cfg)*cm);hurt.hp+=amount;healed+=amount;a.mp-=cost;mpSpent+=cost;continue;}
 const mode=a.mp>=cost&&(a.cfg.action==='magic'||a.cfg.action==='mixed'&&r%2===1)?a.cfg.action==='magic'?'magic':'skill':'normal';
 if(mode!=='normal'){a.mp-=cost;mpSpent+=cost;}
 const e=enemies.find(e=>e.hp>0);attack(a,e,mode,cm);if(mode==='normal'&&cm===1)a.mp=Math.min(a.s.mp,a.mp+Math.ceil(a.s.mp*.1));
 }else{const e=enemies[turn.i];if(e.hp<=0)continue;const living=party.filter(a=>a.hp>0),a=living[Math.floor(rng()*living.length)];if(rng()<a.s.evasion)continue;
 const attacks=e.skillProfile?.skills?.filter(s=>s.kind==='attack')??[],total=attacks.reduce((a,s)=>a+(s.weight??1),0);let pick=rng()*total;const skill=attacks.find(s=>(pick-=s.weight??1)<=0);
 const magical=skill?!!skill.magic:rng()<(e.magicRate??0),power=skill?.power??1;
 // 個別固定相性は装備案未定なので中立。別ファイルで耐性/弱点の感度を測る。
 const d=Math.min(a.hp,(magical?e.mag:e.str)*power*1.62*100/(100+(magical?a.s.res:a.s.def))*(.9+.2*rng()));a.hp-=d;taken+=d;
 if(stress&&rng()<stress*(1-a.s.sres))a.skipped=1; // 実在異常ではなく、20%一手休みの仮定
 }
 }
 }
 battles++;if(enemies.some(e=>e.hp>0)||!party.some(a=>a.hp>0)){win=false;break;}
 }
 return{win,answers,taken,healed,mpSpent,rounds,battles,survivors:party.filter(a=>a.hp>0).length};
}
function wilson(k,n){const z=1.96,p=k/n,den=1+z*z/n,mid=(p+z*z/(2*n))/den,half=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;return[mid-half,mid+half];}
const rows=[];let trials=0;
for(const n of data.worldRoutes.nodes.filter(n=>!n.pending))for(const config of configs){
 const cases=[null,...(n.bounties??[])];
 for(const bounty of cases){const all=[];for(let i=0;i<runs;i++){all.push(sim(n,config,20261206+i*7919,['spring','summer','autumn','winter'][i%4],bounty));trials++;}
 const successes=all.filter(r=>r.win),ci=wilson(successes.length,runs),mean=(set,key)=>set.length?set.reduce((s,r)=>s+r[key],0)/set.length:null;
 rows.push({map:n.region??1,node:n.key,name:n.name,lv:n.level,star:n.rank,loadout:config.id,bounty:bounty?.id??'',runs,completion:successes.length/runs,ciLow:ci[0],ciHigh:ci[1],answersOnSuccess:mean(successes,'answers'),answersAll:mean(all,'answers'),taken:mean(all,'taken'),healed:mean(all,'healed'),mpSpent:mean(all,'mpSpent'),survivors:mean(all,'survivors')});
 }
}
// 同一の一手休み圧力を全構成へ掛ける追加感度。現行異常AIの勝率とは呼ばない。
for(const n of data.worldRoutes.nodes.filter(n=>!n.pending&&['01','10','19','28','37'].includes(n.key)))for(const config of configs){const all=Array.from({length:runs},(_,i)=>sim(n,config,20261206+i*7919,'spring',null,.2));rows.push({map:n.region??1,node:n.key,name:n.name,lv:n.level,star:n.rank,loadout:config.id,bounty:'synthetic-skip-20pct',runs,completion:all.filter(x=>x.win).length/runs,answersAll:all.reduce((s,x)=>s+x.answers,0)/runs});trials+=runs;}
const keys=Object.keys(rows[0]),quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';writeFileSync(new URL('map-probe.csv',results),keys.join(',')+'\n'+rows.map(r=>keys.map(k=>quote(r[k])).join(',')).join('\n')+'\n');
if(sourceFingerprint()!==fingerprint)throw Error('source changed');
writeFileSync(new URL('map-manifest.json',results),JSON.stringify({runsPerCell:runs,trials,rows:rows.length,seed:20261206,sourceFingerprint:fingerprint,correctRate:.9,partySize:6,changedMembers:1,rarity:'rare',enh:3,aptitude:'A',armor:'medium',enchant:'none',mode:'proposal direct-damage model',limitations:['敵AIの補助/回復/特殊攻撃・状態異常・奥義・ジョブパッシブ・道具・逃亡は未再現','敵の攻撃候補だけを重み抽選、MP/クールダウン制約なし','強制賞金首は現行の供付き抽選を使用。自然遭遇確率ではない','HP/MP持越し・戦闘後自然回復なし・蘇生なし','楽器支援を独断で強化しない。instrument2は回復担当比較','MAPレベル/★は現行node値。Lv50以降はこの試算では実装地域扱いしない','踏破率は実ゲーム実測ではない。95%Wilson区間は標本誤差のみ']},null,2)+'\n');console.log({trials,rows:rows.length});
