import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadData,rngFor,sourceFingerprint} from '../../../sim/balance.mjs';
import {rollSet,rollCommon,candidates,uniqueCandidates,facilityValueMul} from '../../../game/js/enchantment-roll.js';
import {roundGold,goldScale} from '../../../game/js/gold.js';
import {P,W,baseStats,stats,damage,healing,support,incoming,sustained,effectiveFx,addFx,mpCost,escapeRate} from './model.mjs';
const data=loadData({worldLayout:'map5'}),before=sourceFingerprint();
const out=new URL('./results/',import.meta.url);mkdirSync(out,{recursive:true});
export function csv(name,rows){const keys=Object.keys(rows[0]??{}),quote=v=>'"'+String(typeof v==='object'?JSON.stringify(v):v??'').replaceAll('"','""')+'"';writeFileSync(new URL(name,out),keys.join(',')+'\n'+rows.map(r=>keys.map(k=>quote(r[k])).join(',')).join('\n')+'\n');}
const round=x=>Math.round(x*10000)/10000;
const stages=[{lv:1,star:1,enh:0},{lv:10,star:2,enh:3},{lv:25,star:4,enh:5},{lv:50,star:7,enh:5},{lv:75,star:10,enh:10},{lv:99,star:12,enh:10}];
const enemy=lv=>({def:6+3.2*lv,res:6+3.2*lv,str:20+5*lv,mag:20+5*lv,evasion:.05});
const defaults={rarity:'common',apt:1,armor:'medium',profile:'STR_DEX'};
const variants=P.weapons.flatMap(w=>w.hands.map(hands=>({weapon:w.id,hands})));
csv('weapons.csv',P.weapons.map(({dependency,...w})=>({...w,hands:w.hands.join('|'),...dependency})));
const baseRows=[];
for(const stage of stages)for(const profile of Object.keys(P.profiles))for(const v of variants){
 const c={...defaults,...stage,...v,profile},s=stats(data,c),e=enemy(c.lv);
 baseRows.push({...c,normal:round(damage(data,c,e)),skill:round(damage(data,c,e,'skill')),magic:round(damage(data,c,e,'magic')),heal:round(healing(data,c)),song:round(support(data,c)),spd:round(s.spd),mp:round(s.mp),res:round(s.res),normalVsHighDef:round(damage(data,c,{...e,def:e.def*3})),normalVsHighRes:round(damage(data,c,{...e,res:e.res*3})),normalVs8:round(damage(data,{...c,targets:8},e)),skill20:round(sustained(data,c,e,'skill').total),mixed20:round(sustained(data,c,e,'mixed').total),incoming:round(incoming(data,c,e))});
}
csv('stage-weapons.csv',baseRows);
// 全 Lv×★×レアリティ×強化×適性×型の直交表。全22持ち方。非進行組合せも意図的に残す。
let fullCases=0;const agg=new Map();
for(const lv of [1,10,25,50,75,99])for(const profile of Object.keys(P.profiles))for(let star=1;star<=12;star++)for(const rarity of [...data.rarityTable.map(r=>r.id),'unique'])for(const enh of [0,3,5,10])for(const apt of [1.2,1,.85,.7,.55]){
 const c={...defaults,lv,profile,star,rarity,enh,apt},e=enemy(lv);
 const ref=damage(data,{...c,weapon:'sword',hands:1},e);
 for(const v of variants){const ratio=damage(data,{...c,...v},e)/ref,key=`${lv}/${v.weapon}/${v.hands}`;let a=agg.get(key);if(!a){a={lv,...v,n:0,sum:0,min:Infinity,max:0};agg.set(key,a);}a.n++;a.sum+=ratio;a.min=Math.min(a.min,ratio);a.max=Math.max(a.max,ratio);fullCases++;}
}
csv('factorial-summary.csv',[...agg.values()].map(({sum,...r})=>({...r,mean:round(sum/r.n),min:round(r.min),max:round(r.max)})));
// 両手倍率、二刀目倍率、エンチャ倍率の比較。装備能力比は相殺せず絶対値で評価。
const sweeps=[];
for(const stage of stages)for(const profile of Object.keys(P.profiles))for(const h of P.twoHand.baseCandidates)for(const second of P.dual.candidates){
 const c={...defaults,...stage,profile},e=enemy(c.lv);
 const one={...c,weapon:'katana',hands:1},two={...one,hands:2,baseMul:h},dual={...one,offhand:'katana',second};
 const cast1={...c,weapon:'staff',hands:1},cast2={...cast1,hands:2,baseMul:h};
 sweeps.push({...stage,profile,h,second,oneNormal:round(damage(data,one,e)),twoNormal:round(damage(data,two,e)),dualNormal:round(damage(data,dual,e)),twoSkillGain:round(damage(data,two,e,'skill')/damage(data,one,e,'skill')),twoHealGain:round(healing(data,cast2)/healing(data,cast1)),twoMixed20:round(sustained(data,two,e,'mixed').total),dualMixed20:round(sustained(data,dual,e,'mixed').total)});
}
csv('multiplier-sweep.csv',sweeps);
const pairRows=[];const duals=P.weapons.filter(w=>w.dual);
for(const stage of stages)for(const profile of Object.keys(P.profiles))for(const main of duals)for(const sub of duals)for(const offApt of [1.2,1,.85,.7,.55]){
 const c={...defaults,...stage,profile,weapon:main.id,hands:1,offhand:sub.id,offApt},e=enemy(c.lv);
 pairRows.push({...c,capacity:main.id===sub.id?2:4,ap:main.id===sub.id?15:30,normal:round(damage(data,c,e)),skill:round(damage(data,c,e,'skill')),spd:round(stats(data,c).spd)});
}
csv('dual-pairs.csv',pairRows);
// 現行の抽選関数をそのまま使用。効果スコアで選別した P90 は独立抽選の90百分位、理論最大ではない。
const enchRows=[],enchCompare=[],samples=32;let rollCount=0;
for(let star=1;star<=12;star++)for(const rarity of [...data.rarityTable.map(r=>r.id),'unique'])for(let grade=1;grade<=11;grade++){
 const def=rarity==='unique'?[...data.equipment.values()].find(d=>d.slot==='weapon'&&d.star===star&&d.recipeId):{id:'design-probe',slot:'weapon',star};
 const rollDef=def??{id:'synthetic-future-unique',slot:'weapon',star,fixedEffects:{}};
 const mul=facilityValueMul(data,{facilities:{workshop:grade}}),rng=rngFor(20261206+star*113+grade*701+rarity.length);
 const rolls=Array.from({length:samples},()=>{rollCount++;return rollSet(data,rollDef,rarity,rng,{mul,forceUnique:rarity==='unique'});});
 for(const enh of [0,3,5,10])for(const em of P.twoHand.enchantCandidates){
 const stage=stages.reduce((a,b)=>Math.abs(b.star-star)<Math.abs(a.star-star)?b:a),c={...defaults,...stage,star,enh,rarity,weapon:'katana',hands:2},e=enemy(c.lv);
 const vals=rolls.map(r=>{const fx=effectiveFx({...r,enh},2,em);return{gain:damage(data,c,e,'skill',fx)/damage(data,c,e,'skill'),count:Object.keys(r.affixes).length,fx};}).sort((a,b)=>a.gain-b.gain);
 const mean=vals.reduce((a,b)=>a+b.gain,0)/samples;
 enchRows.push({star,rarity,grade,enh,mult:em,samples,uniqueSource:rarity==='unique'?rollDef.id:'',meanCount:round(vals.reduce((a,b)=>a+b.count,0)/samples),meanSkillRatio:round(mean),p90SkillRatio:round(vals[Math.floor(.9*(samples-1))].gain)});
 }
 // 代表進行点だけ、同じ raw 抽選を共通乱数として1装備・2装備を比較。
 if(stages.some(s=>s.star===star)&&grade===Math.min(11,star)){
 const stage=stages.find(s=>s.star===star),c={...defaults,...stage,rarity,weapon:'katana',hands:1},e=enemy(c.lv);
 const shieldDef={slot:'shield',star,fixedEffects:{}};const shields=Array.from({length:samples},()=>rollSet(data,shieldDef,rarity,rng,{mul,forceUnique:rarity==='unique'}));
 for(const em of P.twoHand.enchantCandidates){let acc={twoSkill:0,dualSkill:0,twoNormal:0,dualNormal:0,shieldIncoming:0,twoIncoming:0};
 for(let i=0;i<samples;i++){
 const fx1=effectiveFx({...rolls[i],enh:stage.enh},1),fx2=effectiveFx({...rolls[(i+1)%samples],enh:stage.enh},1),fxh=effectiveFx({...rolls[i],enh:stage.enh},2,em),fxs=effectiveFx({...shields[i],enh:stage.enh},1);
 acc.twoSkill+=damage(data,{...c,hands:2},e,'skill',fxh)/samples;acc.dualSkill+=damage(data,c,e,'skill',addFx(fx1,fx2))/samples;
 acc.twoNormal+=damage(data,{...c,hands:2},e,'normal',fxh)/samples;acc.dualNormal+=damage(data,{...c,offhand:'katana'},e,'normal',addFx(fx1,fx2))/samples;
 acc.shieldIncoming+=incoming(data,{...c,shield:'standard'},e,addFx(fx1,fxs))/samples;acc.twoIncoming+=incoming(data,{...c,hands:2},e,fxh)/samples;
 }
 enchCompare.push({...stage,rarity,em,shieldRarity:rarity,...Object.fromEntries(Object.entries(acc).map(([k,v])=>[k,round(v)]))});
 }
 }
}
csv('enchant-sweep.csv',enchRows);csv('enchant-loadouts.csv',enchCompare);
// 確率効果・上限の感度。既存基準 max×工房1.8×レア1.12×強化1.1。
const capMap={MP_SAVE:.5,DEF_PIERCE:.7,EXTRA_HIT:.4,CRT:.85,EVA:.6,PHYS_CUT:.7,MAGIC_CUT:.7,STATUS_RES:1,'ELEM_RES:fire':.8,PARTY_BUFF_POWER:.5};
const capRows=[];for(const em of P.twoHand.enchantCandidates)for(const[key,cap]of Object.entries(capMap)){
 const rule=candidates(data,['EVA','PHYS_CUT','MAGIC_CUT','STATUS_RES','ELEM_RES:fire'].includes(key)?'armor':'weapon').find(r=>r.id===key);if(!rule)continue;
 const raw=Number(rule.max)*1.8*1.12*1.1/100;
 for(const background of [0,.25,.5])capRows.push({key,em,background,cap,twoHand:round(Math.min(cap,background+raw*em)),twoItems:round(Math.min(cap,background+raw*2)),lostTwoHand:round(Math.max(0,background+raw*em-cap))});
}csv('caps.csv',capRows);
// 重量・SPD・盾適性・盾技能仮定。防具3部位の平均を使う。
const speedRows=[],shieldRows=[];
for(const stage of stages)for(const weapon of ['sword','greatsword','dagger','fist','staff','fan'])for(const armor of ['heavy','medium','light'])for(const shield of ['',...Object.keys(P.shield)]){
 if(shield&&!W[weapon].hands.includes(1))continue;
 const c={...defaults,...stage,weapon,hands:shield?1:W[weapon].defaultHands,armor,shield},s=stats(data,c),b=baseStats(c.lv,c.profile),e=enemy(c.lv);
 const old=b.spd+(data.armorWeights.get(armor)?.spdMod??0)+(data.weaponTypes.get(weapon)?.spdMod??0)+(shield?{small:0,standard:-2,large:-5}[shield]:0);
 const flee=spd=>Math.max(.1,Math.min(.95,.5+(spd-b.spd)*.01+s.luk*.002));
 // 100×100中点積分で、敵同基礎SPD・双方±10%の行動順を積分。
 let first=0;for(let i=0;i<100;i++)for(let j=0;j<100;j++)if(s.spd*(.9+.2*(i+.5)/100)>b.spd*(.9+.2*(j+.5)/100))first++;
 speedRows.push({...stage,weapon,armor,shield,oldSpd:round(old),newSpd:round(s.spd),ratio:round(s.spd/b.spd),evasion:round(s.evasion),flee:round(flee(s.spd)),proposedFlee:round(escapeRate({allySpd:s.spd,enemySpd:b.spd,allyLuk:s.luk,allyLv:c.lv,enemyLv:c.lv})),firstChance:first/10000,spdSkillRatio:round(s.spd/old)});
 if(weapon==='sword')for(const apt of [1.2,1,.85,.7,.55])for(const cut of [0,.1,.2])for(const resist of [-.25,0,.2,.3]){
 shieldRows.push({...stage,armor,shield,apt,cut,resist,physical:round(incoming(data,{...c,shieldApt:apt},e,{},false,resist,shield?cut:0)),magical:round(incoming(data,{...c,shieldApt:apt},e,{},true,resist,shield?cut:0))});
 }
}
csv('speed.csv',speedRows);csv('shield-sensitivity.csv',shieldRows);
// 実際の強化失敗救済（失敗毎+5pp）を含む期待試行数。素材も別建てで保持する。
function attempts(p){let remain=1,total=0;for(let fails=0;remain>1e-12;fails++){total+=remain;remain*=1-Math.min(1,p+.05*fails);}return total;}
function cost(star,enh,slot){let gold=Number(data.economy.get(star).craft_gold),stones={};const t=data.equipmentTiers.get(star);
 for(let n=0;n<enh;n++){const r=data.enhanceRates[n],a=attempts(Number(r.success_rate));gold+=roundGold(data,goldScale(data)*t.enhanceBase*data.balance.enhance_cost_growth**n*(slot==='weapon'?1:.5),'ceil')*a;stones[r.stone_id]=(stones[r.stone_id]??0)+a*Number(r.stone_count);}
 return{gold,stones};}
const costs=[];for(let star=1;star<=12;star++)for(const enh of [0,3,5,10])for(const slot of ['weapon','shield']){const v=cost(star,enh,slot);costs.push({star,enh,slot,gold:round(v.gold),stones:v.stones,rerollGold:Number(data.economy.get(star).craft_gold)*2,powder:10,craftEssence:1});}csv('costs.csv',costs);
const budgets=[];
for(const stage of stages){const budget=cost(stage.star,stage.enh,'weapon').gold,cs={...defaults,...stage,rarity:'unique',weapon:'katana',hands:1},e=enemy(stage.lv);
 for(const mode of ['one','two','dual','shield']){let best=null;
 for(let main=0;main<=10;main++)for(let sub=0;sub<=(['dual','shield'].includes(mode)?10:0);sub++){
 const spent=cost(stage.star,main,'weapon').gold+(['dual','shield'].includes(mode)?cost(stage.star,sub,mode==='dual'?'weapon':'shield').gold:0);if(spent>budget+1e-6)continue;
 const c={...cs,enh:main,hands:mode==='two'?2:1};
 const mainD=damage(data,c,e),subD=mode==='dual'?.5*damage(data,{...cs,enh:sub},e):0;
 const cycle=sustained(data,c,e,'mixed');const score=cycle.total+cycle.normals*subD;
 if(!best||score>best.mixed20)best={main,sub,spent:round(spent),normal:round(mainD+subD),mixed20:score};
 }
 budgets.push({...stage,mode,budget:round(budget),feasible:!!best,...best});
 }
}csv('equal-gold.csv',budgets);
// 実在スキルの影響索引：機械検出条件を列として残し、削除対象とは断定しない。
const impacts=[];for(const s of data.skills.values()){
 const text=JSON.stringify(s.effect),reasons=[];
 if(s.effect.base==='weapon')reasons.push('能力依存をSTR固定から武器別へ');
 if(s.effect.base==='weapon'&&(!s.effect.weapons?.length||s.effect.weapons.includes('sword')))reasons.push('剣MP軽減撤廃');
 if(s.effect.base==='weapon'&&(!s.effect.weapons?.length||s.effect.weapons.includes('greatsword')))reasons.push('大剣1.10撤廃');
 if(s.kind.startsWith('heal')||/regen|healp|heal_power/.test(text))reasons.push('杖回復1.15撤廃・装備補助再評価');
 if(s.effect.base==='mag')reasons.push('魔導書MAG1.10適用経路確認');
 if(s.kind==='party_buff')reasons.push('扇支援1.10撤廃');
 if(/bleed|出血/.test(text))reasons.push('鎌自動出血・出血特効撤廃');
 if(/stun|スタン/.test(text))reasons.push('鎚自動スタン撤廃');
 if(/spd|SPD/.test(text))reasons.push('SPD参照・速度条件確認');
 if(/scythe_spell/.test(text))reasons.push('鎌術補助は独立機構・両手補正の適用を別承認');
 if(/weak_damage|blind|暗闇/.test(text))reasons.push('弓の弱点・暗闇特性撤廃');
 if(reasons.length)impacts.push({id:s.id,name:s.name,job:s.job,kind:s.kind,ap:s.apToLearn,capacity:s.cost,base:s.effect.base??'',weapons:(s.effect.weapons??[]).join('|'),reasons:reasons.join('|')});
}csv('skill-impact.csv',impacts);
const final=sourceFingerprint();if(before!==final)throw Error('runtime source changed');
const manifest={baseline:P.baselineCommit,runtimeFingerprint:before,sourceUnchanged:true,seed:20261206,fullFactorialCases:fullCases,stagedCases:baseRows.length,dualPairs:pairRows.length,enchantmentDraws:rollCount,enchantRows:enchRows.length,skillImpactRows:impacts.length,stages,limitations:['独立式モデル。ゲームエンジン実戦ではない','DEXプロファイルは仮定','平均エンチャントは32抽選、P90は効果選別・理論最大ではない','全直交表はエンチャント無し・中装・中立敵','等額比較は同★の製作品・強化G期待値のみ。素材/AP/施設制限は別軸','歌のMAG式を保持。装備補助値は支援倍率へ入れない']};
writeFileSync(new URL('manifest.json',out),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify(manifest,null,2));
