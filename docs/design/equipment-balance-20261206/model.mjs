// 設計専用モデル。ゲーム本体へ import しない。DEX は仮想プロファイルのみ。
import {readFileSync} from 'node:fs';
export const P=JSON.parse(readFileSync(new URL('./proposal.json',import.meta.url)));
export const W=Object.fromEntries(P.weapons.map(w=>[w.id,w]));
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function baseStats(lv,profile){return Object.fromEntries(Object.entries(P.profiles[profile]).map(([s,g])=>[s,s==='hp'?70+g*30+(lv-1)*g*9:s==='mp'?12+g*6+(lv-1)*2:8+g*6+(lv-1)*g*1.6]));}
export const quality=(data,r)=>r==='unique'?data.balance.crafting.base_multiplier:data.rarityTable.find(x=>x.id===r).baseMul;
export function derivedEffect(raw,{hands=1,enh=0,mult=P.twoHand.enchant,intrinsic=false,key='' }={}){
 if(intrinsic||!P.enchant.numericFamilies.includes(key.split(':')[0]))return raw;
 return raw*(enh>=10?1.1:enh>=5?1.05:1)*(hands===2?mult:1);
}
export function stats(data,c,fx={}){
 const b=baseStats(c.lv,c.profile),w=W[c.weapon],h=c.hands??w.defaultHands;
 const t=data.equipmentTiers.get(c.star),q=quality(data,c.rarity??'common'),en=1+c.enh*.1,apt=c.apt??1;
 const out={...b};for(const k of Object.keys(b))out[k]+=(fx[k.toUpperCase()]??0);
 out.wp=t.weaponBase*q*en*w.power*apt*(h===2?(c.baseMul??P.twoHand.base):1)*(c.mastery??1);
 out.spell=(3+1.8*t.spellLevelBase)*q*en*w.spell*apt*(h===2?(c.baseMul??P.twoHand.base):1);
 out.mp+=out.spell*w.mpFromSpell;out.res+=out.spell*w.resFromSpell;
 const armor=c.armor??'medium',pieces=c.armorPieces??[armor,armor,armor],armorBase=t.armorBase*1.6*q*en*(c.armorApt??1);
 const avg=key=>pieces.reduce((n,k)=>n+(data.armorWeights.get(k)?.[key]??0),0)/3;
 out.def+=armorBase*avg('defResMul');out.res+=armorBase*avg('defResMul');
 const shield=P.shield[c.shield];if(shield)out.def+=t.armorBase*1.6/3*shield.defFactor*q*en*(c.shieldApt??1);
 const equipRate=clamp(1+w.spd+(pieces.reduce((n,k)=>n+(P.speed.armorRates[k]??0),0)/3)+(shield?.spd??0),P.speed.equipmentFloor,P.speed.equipmentCeiling);
 out.spd=out.spd*equipRate*(1+(c.passiveSpd??0));const preBattleSpd=out.spd;
 out.spd*=1+clamp(c.buffSpd??0,0,1)-clamp(c.debuffSpd??0,0,.5);
 out.crit=clamp(.03+.15*out.luk/(20+6*c.lv)+(fx.CRT??0)/100,0,.85); // 武器会心は各手の攻撃へ
 out.evasion=clamp(Math.min(.45,.02+.08*preBattleSpd/(20+6*c.lv)+avg('evasionBonus'))+(fx.EVA??0)/100,0,.6);
 out.sres=clamp(Math.min(.8,.25*out.luk/(20+6*c.lv))+(fx.STATUS_RES??0)/100,0,1);
 return out;
}
export function hitParts(data,c,e,mode='normal',fx={}){
 const st=stats(data,c,fx),w=W[c.weapon];const magic=mode==='magic'||mode==='normal'&&w.spell>0||mode==='skill'&&w.spell>0;
 let stat=mode==='magic'?st.mag:Object.entries(w.dependency).reduce((s,[k,v])=>s+st[k]*v,0);
 const power=mode==='magic'?st.spell:st.wp;
 const pierce=magic?0:clamp(w.pierce+(fx.DEF_PIERCE??0)/100+(c.skillPierce??0),0,data.basicJobRules.caps.def_ignore);
 const hit=clamp((1-(magic?0:c.blind??0))*(1-(e.evasion??0))+(mode==='magic'?0:w.accuracy),0,1);
 const crit=clamp(st.crit+(mode==='magic'?0:w.crit),0,.85),cm=Math.min(3,1.5+(fx.CRIT_DMG??0)/100);
 const targetCount=c.targets??1;
 const mult=mode==='normal'?(w.normalAll||1):c.skillMul??1.8;
 const elem=c.elementMul??1;
 const bonus=1+(elem>1?Math.min(.6,(fx.WEAK_DMG??0)/100):0)+(fx['ELEM_DMG:fire']??0)/100*(c.fire?1:0);
 const single=(stat+power)*mult*100/(100+(magic?e.res:e.def)*(1-pierce))*elem*bonus;
 return {single,hit,crit,cm,hits:mode==='normal'?w.hits:[1],targets:mode==='normal'&&w.normalAll?targetCount:1,st};
}
export function damage(data,c,e,mode='normal',fx={}){
 const p=hitParts(data,c,e,mode,fx);
 let v=p.single*p.hit*(1+p.crit*(p.cm-1))*p.hits.reduce((a,b)=>a+b,0)*p.targets;
 if(mode==='normal')v*=1+Math.min(.4,(fx.EXTRA_HIT??0)/100)*.5;
 if(mode==='normal'&&c.offhand){const sub={...c,weapon:c.offhand,hands:1,offhand:null,apt:c.offApt??c.apt};v+=damage(data,sub,e,mode,fx)*(c.second??P.dual.second);}
 return v;
}
export const mpCost=(base,fx={},lv=1)=>base===0?0:Math.max(1,Math.ceil(base*(1+.015*(lv-1))*(1-Math.min(.5,(fx.MP_SAVE??0)/100))));
export const healing=(data,c,fx={})=>{const s=stats(data,c,fx);return(s.mag+s.spell)*(c.healMul??1.4)*(1+(fx.HEAL_POWER??0)/100);};
export const support=(data,c,fx={})=>{const s=stats(data,c,fx);return(1+.2*s.mag/(s.mag+100))*(1+Math.min(.5,(fx.PARTY_BUFF_POWER??0)/100));};
export function incoming(data,c,e,fx={},magical=false,resistance=0,shieldCut=0){const s=stats(data,c,fx);return (magical?e.mag:e.str)*1.62*100/(100+(magical?s.res:s.def))*(1-s.evasion)*(1-Math.min(.7,(fx[magical?'MAGIC_CUT':'PHYS_CUT']??0)/100+shieldCut))*(1-Math.min(.8,resistance));}
export function sustained(data,c,e,mode,fx={},turns=20){
 const st=stats(data,c,fx),cost=mpCost(c.skillMp??6,fx,c.lv),regen=Math.ceil(st.mp*.1);let mp=st.mp,casts=0,normals=0,total=0,mpSpent=0;
 for(let i=0;i<turns;i++){const skill=mode!=='normal'&&(mode!=='mixed'||i%2===0)&&mp>=cost;
 if(skill){mp-=cost;casts++;mpSpent+=cost;total+=damage(data,c,e,mode==='magic'?'magic':'skill',fx);}
 else{normals++;mp=Math.min(st.mp,mp+regen);total+=damage(data,c,e,'normal',fx);}}
 return{casts,normals,mpSpent,mpEnd:mp,total};
}
// 実際の重み付き抽選を外部で行い、倍率は raw affixes を変更せず導出する。
export function effectiveFx(gear,hands,mult=P.twoHand.enchant){return Object.fromEntries(Object.entries(gear.affixes).map(([key,v])=>[key,derivedEffect(v,{hands,mult,enh:gear.enh,key})]));}
export function addFx(...sets){const out={};for(const set of sets)for(const[k,v]of Object.entries(set))out[k]=(out[k]??0)+v;return out;}

export function escapeRate({allySpd,enemySpd,allyLuk,allyLv,enemyLv,bonus=0,allowed=true}){return allowed?clamp(.5+.5*(allySpd-enemySpd)/Math.max(20,enemySpd)+.05*allyLuk/(20+6*allyLv)+.02*(allyLv-enemyLv)+bonus,.1,.95):0;}
