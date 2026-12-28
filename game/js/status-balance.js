// 候補B。対象側の強度は status_effects.csv、付与率の補正・上限はここに集約。
// 装備・クイズ・耐性・連続拘束耐性は battle.js の既存計算で評価する。
export const BURN_STR_DOWN = Object.freeze({ally:.50, enemy:.30});
export const BIND_SPD_DOWN = Object.freeze({ally:.30, enemy:.20});
export function statusValueFor(data,id,side,fallback=0) {
  const status=data.statusEffects.get(id);
  return (side==='enemy' ? status?.enemyValue : undefined) ?? status?.value ?? fallback;
}
export function statusBaseRateFor(data,id,rate) {
  if(id==='fear')return rate*.70;
  if(id==='stun')return Math.max(rate,Math.min(.60,rate*1.50));
  return rate;
}
export function statusRateCap(id,boss) {
  if(id==='taunt' && boss) return .90;
  if(id==='fear') return boss ? .35 : .60;
  if(id==='stun') return boss ? .40 : .75;
  return 1;
}
export function enemyStatusDuration(id,boss,control,turns) {
  return Math.min(turns,id==='fear'?(boss?1:2):boss&&control?1:Infinity);
}
export function tauntTarget(b,state) {
  const enemy=b.enemies[state.actor];
  return enemy && enemy.hp>0 && !enemy.statuses?.petrify && !enemy.retired ? state.actor : null;
}

// 発動経路や専用設計を尊重し、範囲で同時に多数を拘束する技だけを抑制する。
// 回数/MP/予告を持つ単体技や、特化・奥義による高率は個性として残す。
const MASS_CONTROL_CAP=Object.freeze({sleep:.35,freeze:.35,paralysis:.40,confusion:.35,charm:.30,petrify:.20,doom:.20,curse:.30});
export function enemyAuthoredRate(id,rate,targets,rank) {
  if(!Number.isFinite(rate))return rate;
  const mass=targets==='all'||Number(targets)>1;
  const cap=mass?(MASS_CONTROL_CAP[id]??(id==='poison' ? .45 : id==='toxic' ? .25 : 1)):1;
  // 序盤の通常毒は対策があれば回復可能な頻度に。高ランクの毒専門技は維持。
  return Math.min(rate,cap,rank<=2&&id==='poison' ? .55 : 1);
}
// 通常毒ではなく猛毒を意図した毒専門技。別の技・残滓には波及させない。
const TOXIC_TECHNIQUES=Object.freeze({
  poison_spider_signature:.35, map5_lab_noedra_signature:.40, eq3_lab_vine_signature:.40,
  poison_spider_1:.35,
});
// 強打の一部をスタン持ちへ。通常攻撃や予告全体技には追加しない。
const STUN_TECHNIQUES=Object.freeze({
  goblin_crush:.30, skeleton_signature:.30, mud_slime_heavy:.32,
  eq3_spark_golem_heavy:.32, map3_pearl_klav_heavy:.35,
});
export function reassessEnemyProfile(enemy,rank=enemy.rank) {
  const profile=enemy.skillProfile;
  if (!profile?.skills) return;
  enemy.skillProfile={...profile,skills:profile.skills.map(skill=>{
    const toxicRate=TOXIC_TECHNIQUES[skill.id];
    const stunRate=STUN_TECHNIQUES[skill.id];
    if(profile.version!==2){
      const id=toxicRate&&skill.status==='poison'?'toxic':skill.status;
      return {...skill,...(id?{status:id,statusRate:enemyAuthoredRate(id,toxicRate??skill.statusRate,skill.sweep?'all':1,rank)}:{})};
    }
    const old=skill.ailments??[];
    const ailments=old.map(a=>{
      const id=toxicRate&&a.id==='poison'?'toxic':a.id;
      return {...a,id,rate:enemyAuthoredRate(id,id==='toxic'&&a.id==='poison'?toxicRate:a.rate,skill.targets,rank),
        // 低ランクの呪いは神殿まで持ち越さず、短期の治療阻害に限る。
        ...(id==='curse'&&rank<=2?{turns:2}:{})};
    });
    if(stunRate&&!old.length)ailments.push({id:'stun',rate:stunRate});
    if(!ailments.length||JSON.stringify(ailments)===JSON.stringify(old))return skill;
    const first=ailments[0];
    return {...skill,ailments,...(Object.hasOwn(skill,'status')?{status:first.id,statusRate:first.rate}:{}),
      ...(toxicRate?{name:skill.name.replace(/(?<!猛)毒/,'猛毒'),
        ...(skill.when?.targetLacks==='poison'?{when:{...skill.when,targetLacks:'toxic'}}:{})}: {})};
  })};
}

// 範囲攻撃のおまけとして付く強拘束を抑える。専用状態技・奥義・反応/設置には適用しない。
export function playerAuthoredRate(id,rate,skill) {
  const e=skill?.effect;
  if(!e||skill.kind!=='attack'||skill.isFinal||e.tags?.some(t=>['trap','reaction','followup'].includes(t)))return rate;
  const mass=e.tgt==='all'||e.tgt==='random'||e.target?.includes('敵全体')||e.target?.includes('敵複数')||Number(e.select_targets?.count)>1;
  return mass?Math.min(rate,MASS_CONTROL_CAP[id]??1):rate;
}
export const STATUS_URGENCY=Object.freeze({doom:100,petrify:95,charm:90,toxic:85,curse:80,paralysis:75,confusion:70,freeze:65,sleep:60,blind:55,poison:50,burn:48,bleed:47,fear:45,silence:44,seal:43,weaken:30,bind:25,stun:20,taunt:15});
