// Run from repo root as game/verification/combat-integration/ledger.mjs.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {parseCsv} from '../../js/csv.js';
import {effectiveSkill,skillMaxLevel} from '../../js/growth.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {canonicalEffectId} from '../../js/affix-rulebook-v2.js';
import {individualDefinition,armorAcquisitionDefinition} from '../../js/individual-equipment.js';

const root=new URL('../../../',import.meta.url);
const out=new URL('docs/design/combat-integration/',root);
const read=async p=>(await readFile(new URL(p,root),'utf8')).replace(/^\uFEFF/,'');
const csv=async p=>{const result=parseCsv(await read(p));assert.deepEqual(result.errors,[],p);return result.rows;};
const config=JSON.parse(await read('data/affix_rules_v2.json'));
const equipmentDesign='docs/design/equipment-redesign-20261212/';
const proposal=new Map((await csv(equipmentDesign+'affix-proposal.csv')).map(r=>[r.id,r]));
const data=await loadLiveData();
const json=v=>v==null?'':JSON.stringify(v);
const fmt=v=>v==null?'':typeof v==='object'?json(v):String(v);
const q=x=>'"'+fmt(x).replaceAll('"','""')+'"';
const files=new Map();
const save=(name,fields,rows)=>files.set(name,[fields,...rows].map(r=>r.map(q).join(',')).join('\n')+'\n');
const short='game/js/';
const code=(file,fn)=>short+file+'#'+fn;
const byFamily={};
const add=(keys,...fields)=>keys.split(' ').forEach(k=>byFamily[k]=fields);
add('HP MP STR DEX MAG DEF RES SPD LUK','常時能力','基礎・装備基礎・個体固定／可変・パッシブを各経路で集計','固定加算後割合','ステータス算出','算出ごと',code('character.js','computeStats'),'固定/割合出所を分離。HP/MPと同じ変数名の現在値を混ぜない','常時+100%; 戦闘強化+100%; 弱体味方/雑魚50%,ボス30%');
add('MND','常時回復能力','基礎MNDに主武器固定＋抽選MND。抽選の加算上限は基礎の20%','固定加算','C/共通仕様とは別の取得世代判定あり','算出ごと',code('character.js','equippedRandomMnd'),'固定と抽選を二重計上せず回復・保護は別経路','能力枠+100%; 抽選MND基礎比は検証');
add('CRT','命中後・会心','基礎会心＋装備・技能・戦闘中補正','加算','会心可能な命中','現行1打単位',code('battle.js','doAttack'),'段階を保持して重複上限適用','最終会心率85%');
add('CRIT_DMG','会心','会心基礎倍率＋装備・技能の会心増分','加算','会心時','現行1打単位',code('battle.js','doAttack'),'汎用与ダメージから分離','最終会心倍率3倍');
add('HIT EVA','命中・回避','基礎式に率加算、確定命中・行動不能等の例外','加算','命中判定または敵直接攻撃','現行1打単位',code('battle.js','doAttack'),'命中・回避・状態異常を独立','命中最終100%; 回避60%');
add('DEF_PIERCE RES_PIERCE','防御','防御値から貫通率を減算適用。RES貫通は対応世代・魔法経路','加算','該当する防御参照','各防御区分',code('battle.js','doAttack'),'属性部分のDEF/RES別に適用','DEF70%/RES50%');
add('NORMAL_DMG WEAPON_SKILL_DMG MAGIC_DMG','攻撃性能','対象種別に対応する装備与ダメージ倍率（派生攻撃は除く）','該当装備率加算; 既存directDamagePct','通常/武器技/魔法ごとに照合','1行動から命中に継承',code('battle.js','doAttack'),'発動種別のタグ一本化・個別後グループ上限','通常100%/武器技40%/魔法40%; 群100%');
add('WEAK_DMG','条件特効','弱点判定後に装備率上限60%を乗算','現行弱点倍率に別乗算','弱点属性','命中ごと',code('battle.js','doAttack'),'C改では該当属性部分だけ強化','条件群100%; 弱点部分限定');
add('FIRST_HIT NORMAL_SKILL','条件特効（行動履歴）','初撃または通常攻撃→次の技能の装備率を適用','加算','戦闘初回の攻撃／直前の通常攻撃条件','初撃1回／発動準備ごと',code('battle.js','doAttack'),'発動履歴を命中数から独立させる','条件群100%; 個別効果幅は検証');
add('ELEMENT','属性合成','武器・個体追加属性の集合。属性優先選択と公開OFFの分割を区別','属性集合','対応武器・個体','主副の各攻撃',code('battle.js','attackProfile'),'C改の割合・無属性・同属性マージを共有','武器100%／固定属性武器技50+50');
add('ELEM_DMG','属性性能','属性に対応して装備補正。現行vs分割試験は別経路','装備率加算','対応属性','属性ごと',code('battle.js','doAttack'),'C改の該当部分だけ強化','属性群150%');
add('ELEM_RES','属性耐性','防御対象の装備＋バフ＋香＋全体パッシブ','率加算','対応属性の被弾','属性ごと',code('battle.js','allyElementMultiplier'),'直接軽減と別レイヤー','80%');
add('TYPE_BONUS VS_STATUS VS_DEBUFFED','条件特効','種族と状態ごとの特効を照合。現行V2は種族／状態の最大値と集約上限を使用','最大／加算は経路別','標的の種族／状態','命中時に標的ごと',code('battle.js','doAttack'),'条件重複と標的時点を定義','種族60%/状態60%; 条件群100%');
add('STATUS_RATE DOT_POWER','状態付与／継続','集約別名と対象別加算。付与判定の追加率／DOT補正','率加算','該当状態アクティブ・通常攻撃','付与時、DOTは周期',code('battle.js','applyAttackStatuses'),'上限・耐性・再付与と別段階、付与とDOT計算の二重計上防止','候補：最終付与95%; 個別効果は検証');
add('STATUS_RES ALL_STATUS_RES','状態耐性','総合＋状態個別＋戦闘補正。旧個体のSTATUS_RESを総合IDへ正規化','率加算','該当する状態付与','対象ごとに1回',code('battle.js','allyStatusChance'),'旧総合IDと新対象別を分離、負耐性維持','耐性上限100%; 過剰拘束を別検証');
add('PHYS_CUT MAGIC_CUT','直接軽減','攻撃区分に応じた装備割合を直接減算。敵攻撃には最低被害床','率加算・区分別','敵からの直接攻撃','被弾ごと',code('battle.js','enemyTurn'),'物理/魔法/汎用を合算して一度だけ上限、防御別枠','合算70%; 最低ダメージ比較8%');
add('EXTRA_HIT COUNTER EVA_COUNTER','追撃・反撃','装備確率→追加攻撃の既存分岐。回避反撃の別判定あり','発動率の集計＋追加攻撃','通常命中／直接被弾／回避','既存分岐の回数、共有枠は未統合',code('battle.js','doAttack'),'追加行動の再帰禁止、確定と確率の競合契約','追撃1/自発行動、両反撃共有1/巡; 威力上限候補');
add('HEAL_POWER PARTY_BUFF_POWER SHIELD_POWER HEAL_RECEIVED','回復・防護','該当値を基礎に乗算。固有装備/スキル/対象被回復を分離','出所内加算、段階間乗算','回復／パーティーバフ／障壁の対象','対象ごと',code('affix-combat-v2.js','receivedSpellHealing'),'即時・周期・蘇生・吸収・道具の適用表が必要','使用者常時100%/条件50%; 被回復50%; 障壁HP50%');
add('MP_SAVE','MP支出','元MP×(1−節約率)、既存最小消費・端数処理','率加算後コスト引下げ','MP消費を伴う技能','支払時1回',code('battle.js','skillMp'),'丸め・ロス/譲渡を分離','軽減50%');
add('LIFESTEAL ATTACK_HEAL','吸収・攻撃回復','実ダメージ/本人の回復経路、クリティカル等の追加効果と別','枠ごと率集計','命中・正解等の該当条件','行動/命中・経路別',code('battle.js','doAttack'),'被回復など適用表、固定代償や無限耐久を検証','回復枠と独立; 適用契約を検証');
add('MP_ON_HIT CRIT_MP','MP獲得','最大MP基準の装備追加回復。個別発動ラッチあり','上限付き追加','通常命中/会心; 英語条件','現行は各経路ラッチ',code('battle.js','doAttack'),'通常正解10%を除外し共通追加枠を採用','追加自動MP回復5%/行動');
add('OVERHEAL_SHIELD','余剰回復障壁','回復余剰×変換率、既存障壁空きへ','率加算後変換','正解回復の余剰等','対象ごと',code('battle.js','healAlly'),'変換率と最大HPに対する障壁上限を別管理','余剰障壁HP20%／障壁合計HP50%');
add('EXP DROP FLEE BOUNTY_CHANCE','遠征・戦闘外','経験値乗算／生存組の最大DROP／逃走率／装備者あり+5pp','種類ごと加算・最大・真偽','報酬／逃走／賞金首遭遇','報酬・逃走・遭遇時',code('battle.js','battleRewards'),'第4工程では報酬と敵の数値は据え置き','戦闘枠外');
add('FIRST_SPD','開幕SPD','第1巡の速度に装備割合と技能を加算乗算','率加算','第1巡','行動順生成時',code('battle.js','startRound'),'常時SPDと開幕補正別、追加行動なし','既存効果幅維持し試算');
add('STATUS_ON_HIT','通常攻撃状態付与','現行は最大値経路と公開OFFの同異常加算試験。通常抽選は対応世代・付与対象限定','既存最大/試験加算','通常命中。耐性・ボス補正','試験は行動・状態・対象単位',code('on-hit-status.js','normalOnHitRates'),'装備のみ上限→確定/パッシブ込み上限→耐性/ボス補正。一部異常は固有限定','状態別20/60等・行動不能10/25等; 最終率95%');
add('REGEN','周期回復','効果合計を付与・周期処理で使用。上限補正を差し引く経路あり','率加算','本人の周期、生存','本人の周期',code('growth.js','memberMods'),'継続、吸収、即時を分離','適用範囲を回復グランドルールで固定');
add('ENDURE','致死・KO','耐えるフラグをメンバー補正に立てる','真偽','致死条件、消費済みなら不可','使用回数は現行戦闘枝に従う',code('growth.js','memberMods'),'復活・代償・反撃との競合検証','重複で回数を増やさない');
add('NORMAL_ALL','通常対象','通常攻撃全体化の係数と武器由来全体化の最大','最大','通常攻撃','行動ごと、各対象へ分配',code('battle.js','doAttack'),'対象追加で副作用回数を増やさない','対象数に関わらず追加枠は1');
assert.deepEqual([...proposal.keys()].sort(),Object.keys(byFamily).sort());

const affinitySources=new Map();
const fixedRows=[];
const fixedSeen=new Map();
const record=(id,source,kind,effects)=>{
  for(const [raw,value] of Object.entries(effects??{})){
    const canonical=canonicalEffectId(raw);
    const key=JSON.stringify([id,kind,raw,value]);
    if(fixedSeen.has(key)){
      const row=fixedSeen.get(key);
      if(!row[1].split('|').includes(source))row[1]+='|'+source;
      continue;
    }
    const row=[id,source,kind,raw,canonical,value,data.affixV2.registry.has(canonical)?'registry':'legacy/要確認'];
    fixedSeen.set(key,row);fixedRows.push(row);
    if(!affinitySources.has(canonical))affinitySources.set(canonical,new Set());
    affinitySources.get(canonical).add(kind);
  }
};
const readDefinition=(id,def,source)=>{
  if(!def)return;
  record(id,source,'固定',def.intrinsicEffects);
  record(id,source,'追加属性',def.addedElement?{['ELEMENT:'+def.addedElement]:1}:null);
  record(id,source,'専用抽選（固定と別）',def.uniquePool);
  record(id,source,'旧固定/旧原本',def.fixedEffects);
};
for(const [id,def] of data.equipment){
  readDefinition(id,def,'runtime equipment');
  readDefinition(id,individualDefinition(data,id),'individualDefinition');
  readDefinition(id,armorAcquisitionDefinition(data,id),'armorAcquisitionDefinition');
}
for(const [id,effects] of data.dropRefreshFixedIdentity??[])record(id,'dropRefreshFixedIdentity','固定',effects);
for(const [,named] of data.extraNamedDrops??[])readDefinition(named.def.id,named.def,'extraNamedDrops');
for(const r of data.recipes??[]){
  const entries=(r.fixed_effects??'').split('|').map(v=>v.match(/^(.*):(-?[\d.]+)$/)).filter(Boolean);
  record(r.id,'base recipe','旧制作固定（新規ドロップと別）',Object.fromEntries(entries.map(m=>[m[1],Number(m[2])])));
}
for(const [version,lineup] of data.dropRefreshLineups??[])for(const [id,o] of lineup){record(id,'dropRefreshLineup '+version,'固定',o.fixed);record(id,'dropRefreshLineup '+version,'追加属性',o.element?{['ELEMENT:'+o.element]:1}:null);}
const tokens=/(?:[A-Z][A-Z_]+)(?::[a-z_]+)?[+−-]\d+(?:\.\d+)?/g;
for(const r of await csv(equipmentDesign+'star1-equipment.csv')) {
  record(r.id,'#507 ★1','設計固定',Object.fromEntries((r.fixed_effects.match(tokens)??[]).map(x=>x.split(/(?=[+−-])/))));
  record(r.id,'#507 ★1','設計追加属性',r.added_element?{['ELEMENT:'+r.added_element]:1}:null);
}
for(const name of ['star2-7-equipment.md','accessories.md']){
  for(const line of (await read(equipmentDesign+name)).split('\n').filter(line=>line.startsWith('| '))){
    const cols=line.split('|').map(s=>s.trim());
    const id=cols[1]?.split('／')[0];
    if(!/^[a-z][a-z0-9_]+$/.test(id??''))continue;
    const value=cols[name==='accessories.md'?3:6]??'';
    record(id,'#507 '+name,'設計固定',Object.fromEntries((value.match(tokens)??[]).map(x=>x.split(/(?=[+−-])/))));
    const attribute=name==='star2-7-equipment.md'?cols[5]?.split('／').at(-1)?.trim():null;
    if(attribute&&data.elements.has(attribute))record(id,'#507 '+name,'設計追加属性',{['ELEMENT:'+attribute]:1});
  }
}
save('fixed-effect-ledger.csv',['equipment_id','path','kind','raw_effect_id','canonical_effect_id','amount_or_range','registry_status'],fixedRows);

const scope=(f,field)=>({DEF_PIERCE:'def_pierce_cap',RES_PIERCE:'RES_PIERCE',FIRST_HIT:'first_hit_cap',NORMAL_SKILL:'normal_skill_cap',PHYS_CUT:'damage_cut_cap',MAGIC_CUT:'damage_cut_cap',EXTRA_HIT:'extra_hit_cap',COUNTER:'counter_affix_cap',EVA_COUNTER:'evade_counter_cap',ATTACK_HEAL:'attack_heal_rate_cap',MP_ON_HIT:'on_hit_mp_cap',OVERHEAL_SHIELD:'overheal_shield_rate_cap',LIFESTEAL:'lifesteal_rate_cap'}[f]);
const capLimit={NORMAL_DMG:'directDamagePct',WEAPON_SKILL_DMG:'directDamagePct',MAGIC_DMG:'directDamagePct',TYPE_BONUS:'maxTypePct',VS_STATUS:'maxStatusPct',VS_DEBUFFED:'maxStatusPct',STATUS_RATE:'statusRatePct',STATUS_ON_HIT:'onHitStatusPct',MP_ON_HIT:'bonusMpPct',CRIT_MP:'bonusMpPct'};
const affixRows=[...data.affixV2.registry].map(([id,r])=>{
  const f=r.family,p=proposal.get(f);
  const [stage,formula,stack,trigger,count,path,delta,nextCap]=byFamily[f];
  const aliases=id==='DOT_POWER'||id==='STATUS_RATE';
  return [id,r.name,f,r.unit,aliases?'旧集約別名':'#507設計対象',r.supported,r.fixedOnly,
    [r.common?'ランダム可':'標準抽選不可',...(affinitySources.get(id)??[])].join('/'),
    r.min,r.max,r.weight,r.cap, scope(f),data.balance.battle_formulas?.[scope(f)],
    capLimit[f],data.affixV2.combatLimits[capLimit[f]],stage,formula,stack,trigger,count,path,
    p.new_star1_min,p.new_star1_max,p.growth_mode,p.twohand_scale,p.workshop_scale,p.targets,p.fixed_only_targets,
    [p.weapon_weight,p.armor_weight,p.shield_weight,p.cloak_weight,p.accessory_weight].join('/'),nextCap,delta];
});
save('affix-effect-ledger.csv',['effect_id','name','family','unit','coverage','connected','fixed_only','acquisition','current_min','current_max','current_weight','registry_cap_pct','current_rule_key','current_rule_value','combat_pool_key','combat_pool_pct','stage','current_formula','stacking','trigger','count','runtime_path','507_min','507_max','507_scaling','507_twohand','507_workshop','507_targets','507_fixed_only','507_weights_weapon_armor_shield_cloak_accessory','phase4_cap_or_policy','required_delta'],affixRows);

const ignored=new Set(['description','source_description','levels','master','path','growth_mode','tags','reference','prerequisite','prerequisites']);
const game=createNewGame(data,defaultPartySpecs(data));
const snapshot=(skill,lv)=>{
  const m={...game.party[0],job:skill.job,learned:[skill.id],skillLevels:{[skill.id]:lv}};
  const e=effectiveSkill(data,m,skill,{level:lv});
  return {mp:e.mp,kind:e.kind,elements:e.elements,keys:Object.fromEntries(Object.entries(e.effect??{}).filter(([k])=>!ignored.has(k)))};
};
const runtime=new Map([...data.skills].map(([id,s])=>[id,{s,levels:Array.from({length:skillMaxLevel(s)},(_,i)=>snapshot(s,i+1))}]));
const design=await csv('docs/design/skill-design-v2-20261212.csv');
const strip=s=>s.normalize('NFKC').replace(/\s/g,'');
const seen=new Set();
const total={same_id_name:0,unique_same_job_name:0,ambiguous:0,id_renamed_unconfirmed:0,no_match:0};
const kinds={};
const skillRows=design.map(r=>{
  const id=r['設計ID'],name=r['スキル名'],kind=r['スキル種別'];
  kinds[kind]=(kinds[kind]??0)+1;
  const expect=id==='V2-common-P01'?'common_mana_afterglow':id.replace(/^V2-/,'').replace(/-([APU]\d+)$/,'_$1');
  const declared=runtime.get(expect);
  const job=id==='V2-common-P01'?'common':expect.replace(/_[APU]\d+$/,'');
  const byName=[...runtime.values()].filter(({s})=>s.job===job&&strip(s.name)===strip(name));
  let match=null,tag;
  if(declared&&strip(declared.s.name)===strip(name)) {match=declared;tag='same_id_name';}
  else if(byName.length===1){match=byName[0];tag='unique_same_job_name';}
  else if(byName.length>1)tag='ambiguous';
  else if(declared)tag='id_renamed_unconfirmed';
  else tag='no_match';
  total[tag]++;
  if(match) seen.add(match.s.id);
  const skill=match?.s;
  const lv1=match?.levels[0];
  return [id,r['ジョブ'],kind,name,r['効果分類'],r['対象'],r['参照能力・基礎'],r['属性／合成'],r['装備条件'],
    r['基礎MP'],r['基礎付与率（Lv1→最大）'],r['持続'],r['発動条件'],r['代償'],r['重点確認事項'],
    tag,expect,declared?.s.name,skill?.id,byName.map(x=>x.s.id).join('|'),lv1?.kind,
    lv1?.mp,lv1?.keys?.base,lv1?.elements,lv1?.keys?.weapons,lv1?.keys?.target,
    skill?.effect?.prerequisites,match?.levels.map(l=>l.keys?.m??''), lv1&&Object.keys(lv1.keys).join('|'),
    skill?'既存挙動の照合・設計差分は未確定':'名前/ID候補。別スキルへの自動置換禁止'];
});
save('skill-design-ledger.csv',['design_id','job','kind','name','design_stage','target','reference','element','equipment_condition','mp','chance','duration','trigger','cost','review','mapping','ordinal_candidate','ordinal_current_name','mapped_current_id','same_job_name_candidates','current_kind','current_mp','current_base','current_elements','current_weapons','current_target','current_prereq','current_level_multipliers','current_level1_keys','required_delta'],skillRows);
const compactLevels=levels=>{
  const [base,...rest]=levels;
  return [base,...rest.map(l=>{
    const diff={};
    for(const k of ['mp','kind','elements'])if(json(l[k])!==json(base[k]))diff[k]=l[k];
    const changed=Object.fromEntries(Object.entries(l.keys).filter(([k,v])=>json(v)!==json(base.keys[k])));
    const omitted=Object.keys(base.keys).filter(k=>!Object.hasOwn(l.keys,k));
    if(Object.keys(changed).length)diff.keys=changed;
    if(omitted.length)diff.omit=omitted;
    return diff;
  })];
};
const runtimeRows=[...runtime.values()].map(({s,levels})=>[s.id,s.job,s.name,s.kind,s.path,s.isFinal,s.apToLearn,s.cost,s.effect?.description,s.effect?.prerequisites,seen.has(s.id)?'checked name match':'runtime only/unconfirmed',compactLevels(levels)]);
save('skill-runtime-ledger.csv',['runtime_id','job','name','kind','path','ultimate','current_ap','current_capacity','current_description','current_prereq','design_link_status','current_effective_level1_then_deltas_against_level1'],runtimeRows);
assert.equal(config.families.length,56);
assert.equal(affixRows.length,183);
assert.equal(affixRows.filter(r=>r[4]==='#507設計対象').length,181);
assert.equal(design.length,850);assert.equal(new Set(design.map(x=>x['設計ID'])).size,850);
assert.equal(runtime.size,764);
const summary={affixFamilies:56,authoredEffectIds:181,legacyAggregateAliases:2,
  fixedSourceRows:fixedRows.length,fixedIds:new Set(fixedRows.map(r=>r[4])).size,
  designSkills:design.length,designKinds:kinds,loadedSkillIds:runtime.size,matching:total,mappedRuntimeIds:seen.size,unconfirmedRuntimeIds:runtime.size-seen.size,
  accounting:'Counts are data coverage, not execution coverage or proof that every current effect is functional.'};
files.set('ledger-counts.json',JSON.stringify(summary,null,2)+'\n');
const check=process.argv.includes('--check');
if(!check)await mkdir(out,{recursive:true});
for(const [name,contents] of files) {
  if(check)assert.equal(await readFile(new URL(name,out),'utf8'),contents,name);
  else await writeFile(new URL(name,out),contents);
}
console.log(JSON.stringify(summary,null,2));
