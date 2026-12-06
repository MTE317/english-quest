import {writeFileSync} from 'node:fs';
import {loadData} from '../../../sim/balance.mjs';
import {candidates,uniqueCandidates} from '../../../game/js/enchantment-roll.js';
import {P,W,stats,damage,healing,support,sustained,effectiveFx,addFx,incoming} from './model.mjs';
const data=loadData({worldLayout:'map5'}),out=new URL('./results/',import.meta.url);
const csv=(name,rows)=>{const k=Object.keys(rows[0]),q=v=>'"'+String(typeof v==='object'?JSON.stringify(v):v??'').replaceAll('"','""')+'"';writeFileSync(new URL(name,out),k.join(',')+'\n'+rows.map(r=>k.map(x=>q(r[x])).join(',')).join('\n')+'\n');};
const stages=[{lv:1,star:1,enh:0},{lv:10,star:2,enh:3},{lv:25,star:4,enh:5},{lv:50,star:7,enh:5},{lv:75,star:10,enh:10},{lv:99,star:12,enh:10}];
const high=[],countRows=[];
for(const stage of stages)for(const em of P.twoHand.enchantCandidates)for(const theme of ['physical','magic','support']){
 const selected=theme==='physical'?['STR','CRT','DEF_PIERCE','CRIT_DMG','EXTRA_HIT']:theme==='magic'?['MAG','HEAL_POWER','MP_SAVE','CRT','CRIT_DMG']:['MAG','PARTY_BUFF_POWER','MP_SAVE','SPD','LUK'];
 const raw=Object.fromEntries(selected.map(key=>{const row=candidates(data,'weapon').find(r=>r.id===key);return[key,row.max*(row.scales?data.equipmentTiers.get(stage.star).affixScale:1)*1.12*1.8];}));
 const c={...stage,rarity:'origin',apt:1,armor:'medium',weapon:theme==='physical'?'katana':theme==='magic'?'staff':'instrument',hands:1,profile:theme==='physical'?'STR_DEX':'MAG'},e={def:6+3.2*stage.lv,res:6+3.2*stage.lv,evasion:.05};
 const one=effectiveFx({affixes:raw,enh:stage.enh},1),two=effectiveFx({affixes:raw,enh:stage.enh},2,em);
 high.push({...stage,theme,em,numericEffects:selected.length,twoNormal:damage(data,{...c,hands:2},e,'normal',two),twoSkill:damage(data,{...c,hands:2},e,theme==='physical'?'skill':'magic',two),dualSkill:theme==='physical'?damage(data,c,e,'skill',addFx(one,one)):null,dualNormal:theme==='physical'?damage(data,{...c,offhand:'katana'},e,'normal',addFx(one,one)):null,heal:healing(data,{...c,hands:2},two),song:support(data,{...c,hands:2},two),sustain20:sustained(data,{...c,hands:2},e,theme==='physical'?'skill':'magic',two).total,raw});
}
csv('targeted-high.csv',high);
for(const r of [...data.rarityTable.map(r=>({id:r.id,mean:r.effects+1,min:r.effects,max:r.effects+2})),{id:'unique',mean:4,min:2,max:6}])for(const em of P.twoHand.enchantCandidates)countRows.push({rarity:r.id,min:r.min,max:r.max,mean:r.mean,em,twoHandNumericBudget:r.mean*em,twoItemsNumericBudget:r.mean*2,plusOneBudget:r.mean+1,plusTwoBudget:r.mean+2,ratio:em/2});
csv('effect-count-options.csv',countRows);
const unique=[];for(const def of data.equipment.values())if(def.recipeId||def.unique)unique.push({id:def.id,name:def.name,star:def.star,slot:def.slot,candidates:uniqueCandidates(data,def),intrinsic:def.intrinsicEffects??{},warning:'効果候補のraw値。fixedEffectsは永久固定とは限らず固有抽選候補。'});
csv('unique-audit.csv',unique);
// 銃/拳/大剣等の低DEF・高DEF、盲目、敵数1/3/8、特化/複合での相対値。
const danger=[];
for(const stage of stages)for(const profile of ['STR','DEX','STR_DEX','MAG','MAG_DEX','SUPPORT'])for(const weapon of ['sword','greatsword','axe','hammer','bow','gun','fist','whip','staff','tome','instrument','fan'])for(const defMul of [.25,1,3])for(const blind of [0,.5])for(const targets of [1,3,8]){
 const e={def:(6+3.2*stage.lv)*defMul,res:(6+3.2*stage.lv)*defMul,evasion:.1},c={...stage,profile,weapon,hands:W[weapon].hands.includes(2)?2:1,rarity:'common',apt:1,armor:'medium',blind,targets};
 danger.push({...stage,profile,weapon,hands:c.hands,defMul,blind,targets,normal:damage(data,c,e),skill:damage(data,c,e,'skill'),magic:damage(data,c,e,'magic'),heal:healing(data,c),song:support(data,c)});
}
csv('edge-cases.csv',danger);
// 支援装備の比較は装備補助を現行歌式へ混ぜない。MPを全体回復/支援回数へ換算。
const caster=[];for(const stage of stages)for(const weapon of ['staff','tome','instrument','fan'])for(const hands of W[weapon].hands){const c={...stage,profile:'SUPPORT',weapon,hands,apt:1,rarity:'common',armor:'medium'},s=stats(data,c);caster.push({...stage,weapon,hands,wp:s.wp,spell:s.spell,res:s.res,mp:s.mp,heal:healing(data,c),song:support(data,c)});}csv('casters.csv',caster);
// 現行防御技能はスキル使用枠と回答を占有する。盾だけに無償で付与しない。
const defense=[];for(const stage of stages)for(const shield of ['',...Object.keys(P.shield)])for(const cut of [0,.25,.35]){const c={...stage,profile:'DEF',weapon:'sword',hands:1,apt:1,rarity:'common',armor:'heavy',shield},e={str:100,mag:100};defense.push({...stage,shield,cut,existingSkill:cut===0?'none':'warrior_A07',physical:incoming(data,c,e,{},false,0,cut),magic:incoming(data,c,e,{},true,0,cut),initialAnswerCost:cut===0?0:1});}csv('existing-defense-skill.csv',defense);
console.log({high:high.length,edge:danger.length,unique:unique.length});
