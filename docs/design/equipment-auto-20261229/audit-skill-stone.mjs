/** Read-only current-public recommendation skill audit. Run node <this-file> from repository. */
import {writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../../../game/verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../../game/js/game-state.js';
import {effectiveSkill,skillMaxLevel} from '../../../game/js/growth.js';
import {design} from '../../../game/js/f2.js';
import {JOB_ROLES,skillProfile} from '../../../game/js/recommendation-roles.js';
import {magicStoneCatalog} from '../../../game/js/magic-stone-catalog.js';
import {magicStoneGuard} from '../../../game/js/magic-stone-skill-guards.js';
import {GUARD_EFFECTS,GUARD_ROWS} from '../../../game/js/magic-stone-skill-guard-data.js';
import assert from 'node:assert/strict';
const data=await loadLiveData({includeFixedEquipmentCatalog:true});
const example=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true}).party[0];
const jout=new Map(), rows=[], jobs=data.jobsById;
const effects=magicStoneCatalog.listEffects();
const statMod=new Set(['hp','mp','str','dex','mag','mnd','def','res','spd','luk','crt','eva','sres','mag2phys','mag_to_atk','normal_damage','healp','fist']);
const statPath=['weapon','spell','common'];
const join=(xs)=>[...new Set(xs.filter(Boolean))].join('|');
const csv=rows=>rows.map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\n')+'\n';
const write=(file,content)=>writeFile(new URL(file,import.meta.url),content);
const headers=['ID','job','job_name','job_role_design','job_score_role','skill','kind','ultimate','max_lv','AP_learn','capacity','level1_mp','max_mp','required_weapon','shield_condition','fav','attribute','base','target','reference_weights','reference_gear','effect_multiplier','profile_capture','static_mod_capture','other_mod','other_rule_keys','effect_level1','effect_max','guard_eligible','guard_conditions','assessment'];
const srows=[headers], mrows=[['ID','job','skill',...GUARD_EFFECTS]];
for(const skill of data.skills.values()){
 const job=jobs.get(skill.job), p=design(skill), lv=skillMaxLevel(skill);
 const probe={...structuredClone(example),job:skill.job,equip:{}};
 const a=effectiveSkill(data,probe,skill,{level:1}),z=effectiveSkill(data,probe,skill,{level:lv});
 const e=a.effect,r=e.rules??{},mod=e.mod??{};
 const profile=skillProfile([a],job.startWeapon,data.weaponTypes.get(job.startWeapon)?.name);
 const captured=[];
 if(profile.attacks.length)captured.push('attack approximation');
 if(profile.healing)captured.push('healing coefficient');
 if(profile.statuses.size)captured.push('status tag');
 if(profile.partyBuff)captured.push('party buff tag');
 if(profile.debuff)captured.push('debuff tag');
 if(profile.shield)captured.push('shield tag');
 if(profile.song)captured.push('song tag (single-skill scan only)');
 if(profile.weaponBonus)captured.push('weapon passive condition bonus');
 if(profile.magicBonus)captured.push('magic passive condition bonus');
 const staticCovered=Object.keys(mod).filter(k=>statMod.has(k));
 const modOther=Object.keys(mod).filter(k=>!statMod.has(k));
 const dynamic=Object.keys(r).filter(k=>!['attack_reference','choose_element','hybrid_mag_rate','instrument','condition_damage','attack_after','entry_barrier','shield'].includes(k));
 const status=[];
 if(e.st?.[0])status.push(e.st[0]);
 const modes=GUARD_EFFECTS.map(id=>magicStoneGuard(skill.id,id));
 const eligible=GUARD_EFFECTS.filter((_,i)=>!['N','P'].includes(modes[i]));
 const ref=profile.attacks[0]?.ref;
 const note=[!captured.length&&!staticCovered.length?'NOT_EXPLICITLY_RECOGNIZED':'PARTIAL_APPROXIMATION',dynamic.length?'DYNAMIC_CONDITIONS_REQUIRE_SCENE':null,skill.isFinal?'EX_COST_NOT_SCORED':null,a.mp>0?'MP_COST_NOT_SCORED_PER_ACTION':null,eligible.length?'STONE_NOT_SCORED_IN_FIXED_RECOMMENDATION':null].filter(Boolean);
 const assessment=note.join('|');
 rows.push({skill,a,z,job,profile,captured,staticCovered,modOther,dynamic,modes,eligible,note});
 srows.push([skill.id,skill.job,job.name,job.role,JOB_ROLES[skill.job],skill.name,skill.kind,skill.isFinal,lv,skill.apToLearn,skill.cost,a.mp,z.mp,join(e.weapons??[e.require_weapon]),join([r.requires_shield?'requires_shield':'',...(e.offhand_types??[])]),join(p?.fav??[]),join([...(a.elements??[]),e.element,...(r.choose_element??[])]),e.base,e.tgt??e.target??'',JSON.stringify(ref?.weights??{}),JSON.stringify(ref?.equipment??[]),e.m??'',join(captured),join(staticCovered),join(modOther),join(dynamic),JSON.stringify(e),JSON.stringify(z.effect),eligible.length,eligible.map(id=>id+':'+magicStoneGuard(skill.id,id)).join('|'),assessment]);
 mrows.push([skill.id,skill.job,skill.name,...modes]);
 const acc=jout.get(skill.job)??{job,rows:[],captured:0,stat:0,unrepresented:0};
 acc.rows.push(rows.at(-1));acc.captured+=!!captured.length;acc.stat+=!!staticCovered.length;acc.unrepresented+=!captured.length&&!staticCovered.length;jout.set(skill.job,acc);
}
assert.equal(jobs.size,50);assert.equal(rows.length,850);assert.equal(effects.length,66);
assert.deepEqual(new Set(data.skills.keys()),new Set(Object.keys(GUARD_ROWS).filter(id=>id!=='NORMAL')));
mrows.push(['NORMAL','','通常攻撃',...GUARD_EFFECTS.map(id=>magicStoneGuard('NORMAL',id))]);
const jrows=[['job','name','role_design','role_score','start_weapon','start_armor','preferred_weapon_S','preferred_weapon_A','stat_reference','style','ultimate_concept','active','passive','ultimate','skill_total','explicit_profile','static_mod','not_explicit_profile_or_static','base_attack_approx','healing_approx','dynamic_rule_skills','eligible_stone_skills','candidate_stone_families','risk_flags']];
for(const [id,{job,rows:rr,captured,stat,unrepresented}] of jout){
 const families=effects.filter(g=>rr.some(x=>!['N','P'].includes(magicStoneGuard(x.skill.id,g.id)))).map(g=>g.id);
 jrows.push([id,job.name,job.role,JOB_ROLES[id],job.startWeapon,job.startArmorWeight,join(job.sWeapons??[]),join(job.aWeapons??[]),job.statReference,job.style,job.ultimateConcept,rr.filter(x=>!x.skill.isFinal&&x.skill.kind!=='passive').length,rr.filter(x=>x.skill.kind==='passive').length,rr.filter(x=>x.skill.isFinal).length,rr.length,captured,stat,unrepresented,rr.filter(x=>x.profile.attacks.length).length,rr.filter(x=>x.profile.healing).length,rr.filter(x=>x.dynamic.length).length,rr.filter(x=>x.eligible.length).length,join(families),'条件ごとの発動頻度・実MP・EX・敵状況を測定要']);
}
const grows=[['effect_id','name','category','effect','low','mid','high','unit','min_star','weapon_group_specific','exclusive','target','guard_eligible_skills_excluding_normal','normal_guard','guard_mode_counts','runtime_condition','current_recommendation']];
const cond=e=>e.id==='pursuit_lock'?'対象の拘束中、または当巡・前巡に付与成功。行動開始時に判定':
 e.id==='atk_hit'?'通常攻撃と武器依存・物理の直接攻撃。命中判定がある場合のみ':
 e.id.startsWith('elem_')?'武器由来成分のみ又は一致する魔法成分。ガードモードと属性実構成の両方を要する':e.id.startsWith('phys_')?'一致物理成分のみ':e.id.startsWith('race_')?'種族一致の直接攻撃':e.id.startsWith('proc_')?'正答自発直接攻撃、主対象/1行動1回、奥義/既存同状態/死んだ対象除外':e.id.startsWith('pursuit_')?'行動開始時点で対象状態が既にある直接攻撃':({status_rate:'技能固有の対象状態付与のみ。特定状態を除外',dot_power:'本人付与のDOT',atk_normal:'選択通常攻撃',atk_weapon_skill:'武器依存技能',atk_magic:'武器非依存攻撃魔法',atk_weak:'弱点成分のみ',atk_def_pierce:'物理成分のみ・既存貫通以上の調整',atk_res_pierce:'魔法成分のみ・既存貫通以上の調整',atk_crit:'会心成立時のみ',support_heal:'能動HP回復',support_buff:'味方能動能力上昇',support_shield:'能動吸収障壁',support_mp:'通常技能かつMP消費>0、奥義除外'}[e.id]??'ガードと実発動条件の照合が必要');
for(const e of effects){
 const counts={};rows.forEach(s=>{const x=magicStoneGuard(s.skill.id,e.id);counts[x]=(counts[x]??0)+1;});
 grows.push([e.id,e.name,e.category,e.effect,...e.values,e.unit,e.unlock_star,e.group_specific,e.exclusive,e.target??join(e.targets??[]),850-(counts.N??0)-(counts.P??0),magicStoneGuard('NORMAL',e.id),JSON.stringify(counts),cond(e),'数値スコアへの加算なし。専用魔石で主武器固定あり（魔石の自動装着なし）']);
}
const fullSkillCsv='\ufeff'+csv(srows);
await write('all-skills-audit.csv.gz',gzipSync(fullSkillCsv));
const compactColumns=srows[0].map((name,i)=>['effect_level1','effect_max','guard_conditions'].includes(name)?-1:i).filter(i=>i>=0);
await write('all-skills-audit.csv','\ufeff'+csv(srows.map(row=>compactColumns.map(i=>row[i]))));await write('all-jobs-audit.csv','\ufeff'+csv(jrows));await write('all-stones-audit.csv','\ufeff'+csv(grows));await write('skill-stone-guard-matrix.csv','\ufeff'+csv(mrows));
const counts={sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),jobs:jobs.size,skills:rows.length,active:rows.filter(s=>!s.skill.isFinal&&s.skill.kind!=='passive').length,passive:rows.filter(s=>s.skill.kind==='passive').length,ultimate:rows.filter(s=>s.skill.isFinal).length,stoneFamilies:effects.length,stoneItems:magicStoneCatalog.listItems().length,guardCells:(rows.length+1)*effects.length,profileCaptured:rows.filter(x=>x.captured.length).length,statModCapture:rows.filter(x=>x.staticCovered.length).length,notExplicit:rows.filter(x=>!x.captured.length&&!x.staticCovered.length).length,withDynamicRules:rows.filter(x=>x.dynamic.length).length,withStoneGuard:rows.filter(x=>x.eligible.length).length};
await write('skill-stone-summary.json',JSON.stringify(counts,null,2)+'\n');console.log(counts);
