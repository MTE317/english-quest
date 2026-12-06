// Design-only data overlays. Never writes game/data or production JavaScript.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {data,setup,teach,act,csv,json,round,here,maxHp,maxMp,effectiveSkill,skillMaxLevel,battleStats,memberMods,nextTurn,setPending,resolvePending,actionOptions,masterBuff,makeGear} from './retuning-fixtures.mjs';
const plan=JSON.parse(readFileSync(resolve(here,'retuning-proposal.json'),'utf8'));
const levels=[1,10,25,50,75,99];
function merge(a,b){for(const [k,v] of Object.entries(b)){if(v&&typeof v==='object'&&!Array.isArray(v))merge(a[k]??={},v);else a[k]=structuredClone(v);}}
function eachLevel(s,fn){fn(s.effect,1);for(const [i,l] of s.effect.levels.entries())fn(l.effect,i+2);}
function patch(d,variant='adjusted'){
 if(variant==='current')return;
 for(const [id,p] of Object.entries(plan.ultimate_changes))eachLevel(d.skills.get(id),fx=>merge(fx,p.effect_merge));
 for(const [id,p] of Object.entries(plan.passive_changes))eachLevel(d.skills.get(id),(fx,L)=>fx.mod=structuredClone(p.mods_by_level[L-1]));
 if(variant==='dex-adjusted')for(const [id,p] of Object.entries(plan.dex_passive_changes))eachLevel(d.skills.get(id),(fx,L)=>{fx.mod=structuredClone(p.mods_by_level[L-1]);fx.weapons=[...p.weapons];});
 // Resource proposals need new dedicated runtime handling; tested separately as analytic formulas.
}
const pairRows=[];
for(const variant of ['current','adjusted'])for(const lv of levels)for(const def of [0,100,300])for(const count of [1,3,6])for(const [id,job,kind] of [
 ['black_mage_U01','sage','tome'],['sage_U01','sage','tome'],['warrior_U01','sword_saint','katana'],['sword_saint_U01','sword_saint','katana']]){
 const c=setup({lv,def,count,job,kind});patch(c.data,variant);teach(c,id);
 c.b.allies[0].sageMemory={element:'ice',level:1};c.b.allies[0].swordChainStage=3;c.b.allies[0].swordChainId='sword_saint_A01';
 const r=act(c,id,{element:'fire'});assert(r.damage>0);assert.equal(r.gauge,0);
 pairRows.push({variant,lv,def,enemies:count,skill:id,...r});
}
csv('ultimate-pairs.csv',pairRows);
const pairRatios=[];
for(const variant of ['current','adjusted'])for(const lv of levels)for(const def of [0,100,300])for(const count of [1,3,6])for(const [old,newer] of [['black_mage_U01','sage_U01'],['warrior_U01','sword_saint_U01']]){
 const get=id=>pairRows.find(r=>r.variant===variant&&r.lv===lv&&r.def===def&&r.enemies===count&&r.skill===id).damage;
 const ratio=get(old)/get(newer);pairRatios.push({variant,lv,def,enemies:count,legacy:old,legend:newer,ratio:round(ratio)});
 if(variant==='adjusted')assert(ratio<=1.25,'legacy/fully prepared legend guardrail');
}
csv('ultimate-ratios.csv',pairRatios);
const family=[];
for(const [id,p] of Object.entries(plan.ultimate_changes))if(data.skills.get(id).kind==='attack')for(const lv of [10,50,99])for(const variant of ['current','adjusted']){
 const s=data.skills.get(id),job=s.job,kind=data.jobsById.get(job).startWeapon;
 const c=setup({job,kind,lv,count:3});patch(c.data,variant);teach(c,id);
 const opts=actionOptions(c.data,c.game,c.b,0).ultimate;assert(!opts.reason,`${id}: ${opts.reason}`);
 const r=act(c,id,{element:opts.elements?.[0]});assert(r.damage>0);
 family.push({skill:id,name:s.name,lv,variant,...r,setup:'no optional resources; no target debuffs; no kills'});
}
csv('ultimate-family.csv',family);
// All fifty ultimates get an explicit keep/change decision. This is a design review, not 50 combo simulations.
const ultReview=[];
for(const s of data.skills.values())if(s.isFinal)ultReview.push({skill:s.id,name:s.name,decision:plan.ultimate_changes[s.id]?'adjust':'retain',old_effect:JSON.stringify(s.effect),proposed_merge:JSON.stringify(plan.ultimate_changes[s.id]?.effect_merge??{}),reason:plan.ultimate_changes[s.id]?.reason??'維持。今回の過剰倍率群へ一括係数を適用しない。専用資源・回復・特殊効果は次の実戦統合検証に残す'});
assert.equal(ultReview.length,50);csv('ultimate-decisions.csv',ultReview);

// Recheck the original seven numerical dominance pairs at all five ranks.
const originalPairs=[...['berserker','bounty_hunter','dragoon','gunner','pirate','beastmaster'].map(j=>['warrior_P02',j+'_P02']),['knight_P02','gladiator_P02']];
const passiveRows=[];
for(const variant of ['current','adjusted'])for(const L of [1,2,3,4,5])for(const [a,b] of originalPairs){
 const d=structuredClone(data);patch(d,variant);const fx=id=>effectiveSkill(d,{skillLevels:{[id]:L},learned:[id],equip:{}},d.skills.get(id)).effect.mod;
 const x=fx(a),y=fx(b),keys=[...new Set([...Object.keys(x),...Object.keys(y)])];
 const dominates=keys.every(k=>(x[k]??0)>=(y[k]??0))&&keys.some(k=>(x[k]??0)>(y[k]??0));
 if(variant==='adjusted')assert(!dominates,'must remove original dominance at every rank');
 passiveRows.push({variant,level:L,hybrid:a,specialist:b,hybrid_mod:JSON.stringify(x),specialist_mod:JSON.stringify(y),dominates});
}
csv('passive-pairs.csv',passiveRows);
// Full conservative pure-stat scan after tuning, matching the original audit's definition.
const pureScan=[];
for(const variant of ['current','adjusted']){
 const d=structuredClone(data);patch(d,variant);
 const pure=[...d.skills.values()].filter(s=>s.kind==='passive').map(s=>{const e=effectiveSkill(d,{learned:[s.id],skillLevels:{[s.id]:skillMaxLevel(s)},equip:{}},s).effect;return {id:s.id,cost:s.cost,e};}).filter(s=>Object.keys(s.e.mod??{}).length&&!Object.keys(s.e.rules??{}).length&&!s.e.weapons?.length&&!s.e.offhand_types?.length);
 let pairs=0;
 for(const a of pure)for(const b of pure)if(a.id!==b.id&&a.cost<=b.cost){const x=a.e.mod,y=b.e.mod,k=[...new Set([...Object.keys(x),...Object.keys(y)])];if(k.every(k=>typeof(x[k]??0)==='number'&&typeof(y[k]??0)==='number'&&(x[k]??0)>=(y[k]??0))&&k.some(k=>(x[k]??0)>(y[k]??0)))pairs++;}
 pureScan.push({variant,pairs});if(variant==='adjusted')assert.equal(pairs,0);
}
json('passive-scan.json',pureScan);
// Validate equipment gating through the existing memberMods implementation; DEX damage is not simulated.
const dexRows=[];
for(const id of Object.keys(plan.dex_passive_changes))for(const L of [1,2,3,4,5])for(const kind of data.weaponTypes.keys()){
 const c=setup({job:'warrior',kind});patch(c.data,'dex-adjusted');teach(c,id,0,L);
 const mods=memberMods(c.data,c.m),enabled=plan.dex_passive_changes[id].weapons.includes(kind),rate=plan.dex_passive_changes[id].mods_by_level[L-1].dex;
 assert.equal(mods.dex??0,enabled?rate:0);assert.equal(mods.str??0,enabled?rate:0);
 dexRows.push({skill:id,level:L,weapon:kind,enabled,str:mods.str??0,dex:mods.dex??0});
}
csv('dex-weapon-gates.csv',dexRows);

const shieldRows=[];
for(const variant of ['current','adjusted'])for(const lv of levels)for(const high of [false,true])for(const twoHandPower of [1,1.6]){
 const eq={lv,rarity:high?'origin':'common',enh:high?10:0};
 const k=setup({...eq,job:'knight',kind:'sword',shield:'great_shield'}),w=setup({...eq,job:'warrior',kind:'greatsword'});
 patch(k.data,variant);patch(w.data,variant);w.data.weaponTypes.get('greatsword').powerMul*=twoHandPower;
 for(const id of ['knight_A03','knight_A05','knight_P02'])teach(k,id);
 for(const id of ['warrior_A01','warrior_A08','warrior_P02'])teach(w,id);
 act(k,'knight_A05');act(w,'warrior_A08');let kd=0,wd=0;
 for(let n=0;n<3;n++){kd+=act(k,'knight_A03').damage;wd+=act(w,'warrior_A01').damage;}
 shieldRows.push({variant,lv,quality:high?'origin+10':'common+0',twoHandPower,knight_damage:kd,warrior_damage:wd,ratio:round(kd/wd)});
}
csv('shield-combined.csv',shieldRows);

// Actual nextTurn battle loop with enemies and seeded turn/damage RNG. Synthetic stress test, not MAP progression.
const supportRows=[];
for(const id of ['knight_U01','bard_U01'])for(const users of [1,3])for(const correctRate of [1,.8])for(const seed of [11,29,47])for(const variant of ['none','current','adjusted']){
 const c=setup({job:'knight',kind:'sword',lv:50,count:3,seed});if(variant==='adjusted')patch(c.data);
 c.data.balance.battle_formulas.max_rounds=8;
 c.data.balance.battle_formulas.ally_rand=[.9,1.1];c.data.balance.battle_formulas.enemy_rand=[.9,1.1];
 for(let i=0;i<users;i++)teach(c,id,i);
 c.b.round=0;c.b.queue=[];c.b.turn=null;c.b.pending=null;
 for(const [i,e] of c.b.enemies.entries()){e.str=450;e.mag=450;e.spd=[90,180,280][i];e.sureHit=true;e.mp=10000;e.maxMp=10000;e.boss=false;e.magicRate=i===1?1:0;e.attackElement=i===1?'fire':'slash';e.skillProfile={skills:[{id:'probe',name:'検証攻撃',kind:'attack',basic:true,magic:i===1,mp:0,power:1,weight:1,element:e.attackElement}]};}
 const initialHP=c.game.party.reduce((n,m)=>n+m.hp,0),initialEnemyHP=c.b.enemies.reduce((n,e)=>n+e.hp,0);
 let actions=0,casts=0,state=seed,checks=0,active=0;
 while(!c.b.result){const turn=nextTurn(c.data,c.game,c.b);if(!turn||c.b.round>8)break;assert(++actions<200);
  const i=turn.i;checks++;if(masterBuff(c.data,c.game,c.b,i,'cut')>0)active++;
  const ready=i<users&&variant!=='none'&&c.game.party[i].ultimateGauge>=100;
  const otherAlive=c.game.party.flatMap((m,j)=>m.hp>0?[j]:[]);
  const hasEffect=otherAlive.some(j=>masterBuff(c.data,c.game,c.b,j,'cut')>0);
  const cast=ready&&!hasEffect;const target=c.b.enemies.findIndex(e=>e.hp>0);
  setPending(c.b,cast?{type:'skill',skillId:id,target:0}:{type:'attack',target},{});
  state=(Math.imul(state,1664525)+1013904223)>>>0;const correct=state/4294967296<correctRate;
  const r=resolvePending(c.data,c.game,c.b,correct);assert(!r.blocked);casts+=Number(cast);
 }
 assert(c.b.round<=8,'No ninth-round enemy attacks in eight-round horizon');
 supportRows.push({skill:id,users,correct_rate:correctRate,seed,variant,ally_actions:actions,casts,alive:c.game.party.filter(m=>m.hp>0).length,hp_lost:initialHP-c.game.party.reduce((n,m)=>n+m.hp,0),damage:initialEnemyHP-c.b.enemies.reduce((n,e)=>n+e.hp,0),active_at_ally_start:round(active/Math.max(1,checks)),end_round:c.b.round,result:c.game.party.some(m=>m.hp>0)&&c.b.round===8?'8-round horizon':c.b.result});
}
csv('support-battles.csv',supportRows);
// Analytic recovery specification: actual maxMp growth, all skill ranks, correctness and near-full boundaries.
const resources=[];
for(const [id,p] of Object.entries(plan.resource_changes))for(const lv of levels)for(const L of [1,2,3])for(const correct of [false,true])for(const missingMode of ['half','one','full']){
 const c=setup({job:id==='sage_A06'?'sage':'sword_saint',kind:id==='sage_A06'?'tome':'katana',lv});const max=maxMp(c.data,c.m);
 const missing=missingMode==='half'?max-Math.floor(max/2):missingMode==='one'?1:0;
 const recovery=correct?Math.min(missing,Math.ceil(max*p.recovery_max_mp_rates[L-1])):0;
 const normal=correct?Math.min(missing,Math.ceil(max*c.data.balance.mp_rules.normal_attack_regen_rate)):0;
 assert(recovery>=0&&recovery<=missing&&recovery<=normal);
 resources.push({skill:id,lv,level:L,correct,missing_mode:missingMode,max_mp:max,missing,recovery,normal_recovery:normal,mp_cost:0,kind:'analytic proposal; dedicated runtime not implemented'});
}
csv('resource-formulas.csv',resources);
json('summary.json',{baseline:plan.baseline_commit,changed_ultimates:Object.keys(plan.ultimate_changes).length,changed_passives:Object.keys(plan.passive_changes).length,dex_condition_changes:Object.keys(plan.dex_passive_changes).length,resource_redesigns:Object.keys(plan.resource_changes).length,ultimate_pair_actions:pairRows.length,ultimate_pair_ratios:pairRatios.length,ultimate_family_actions:family.length,passive_rank_pairs:passiveRows.length,dex_gate_cases:dexRows.length,shield_cases:shieldRows.length,support_battles:supportRows.length,resource_formula_cases:resources.length,adjusted_legacy_legend_ratio_max:Math.max(...pairRatios.filter(r=>r.variant==='adjusted').map(r=>r.ratio)),pure_dominance_after:pureScan[1].pairs});
console.log('Retuning complete; outputs confined to retuning-results.');
