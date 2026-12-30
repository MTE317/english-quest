// node game/verification/build-enemy-ordinary.mjs [--check]
// Compile the accepted Japanese design CSV into runtime-only typed fields.
// Do not parse prose in a live battle. Manual exceptions below are keyed by ID.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {parseCsv} from '../js/csv.js';
async function table(name) {
  const {rows,errors}=parseCsv(await readFile(new URL('../../docs/design/enemy-redesign-20261230/'+name+'.csv',import.meta.url),'utf8'));
  assert.deepEqual(errors,[]);
  return rows;
}
const ordinary=await table('ordinary'), skills=await table('skills'), passives=await table('passives');
assert.equal(ordinary.length,483); assert.equal(skills.length,1312);
assert.equal(new Set(ordinary.map(r=>r.敵ID)).size,483);
const stat={物攻:'str',魔攻:'mag',物防:'def',魔防:'res',速度:'spd'};
const element={斬撃:'slash',刺突:'pierce',打撃:'blunt',炎:'fire',氷:'ice',雷:'thunder',風:'wind',土:'earth',水:'water',光:'light',闇:'dark',無:'none'};
const status={毒:'poison',猛毒:'toxic',火傷:'burn',出血:'bleed',呪い:'curse',睡眠:'sleep',麻痺:'paralysis',凍結:'freeze',スタン:'stun',石化:'petrify',束縛:'bind',恐怖:'fear',沈黙:'silence',封印:'seal',暗闇:'blind',混乱:'confusion',魅了:'charm',挑発:'taunt',弱体:'weaken',魔力漏出:'weaken',死の宣告:'doom'};
const stars=s=>s.split('・').map(Number);
function starMap(value) {
  if(value==='—')return {};
  return Object.fromEntries(value.split(' ／ ').map(s=>{
    const m=s.match(/^★(\d+) ([\d.]+)$/); assert.ok(m,value);return [m[1],Number(m[2])];
  }));
}
const targetId=s=>s==='単体'?1:s==='全体'?'all':s==='仲間'?'ally':s==='自身'?'self':Number(s.replace('人',''));
const typeOf=f=>({回復:'heal',強化:'buff',障壁:'barrier',かばう:'cover',単体溜め:'charge',範囲溜め:'charge',反射の構え:'reflect'})[f]??'attack';
const data={};
for(const r of ordinary){
  const id=r.敵ID, group=skills.filter(x=>x.敵ID===id).sort((a,b)=>+a.技順-+b.技順), ss=stars(r['出現★']);
  assert.equal(group.length,+r.技枠,id);assert.equal(new Set(group.map(s=>s.技ID案)).size,group.length,id);
  const entry={stars:ss,role:r.区分==='通常'?'normal':'strong',skills:[]};
  const passiveId=r.主能力ID;
  const partner=r.相方例ID==='—'?undefined:r.相方例ID;
  if(r.特殊行動!=='なし') entry.special=r.特殊行動;
  if(['rock_troll','iron_worm','map4_ridge_throm','eq3_frost_dragon','eq3_sealed_dragon'].includes(id))entry.allowBasicWhileCharging=true;
  const findSkill=name=>id+'_'+group.find(s=>s.技名===name).技ID案;
  for(const s of group){
    const f=s.機能, basic=+s.技順===1, kind=typeOf(f), magic=s.物魔==='魔', c=s['効果・条件'], plan=s.行動条件の優先指定;
    const skill={id:id+'_'+s.技ID案,name:s.技名,kind,basic,magic,type:magic?'magic':'physical',targets:targetId(s.対象),mp:+s.MP,weight:+s.抽選重み,cooldown:+s.再使用間隔値,ordinary:true};
    assert.ok(['all','ally','self',1,2,3].includes(skill.targets),id);
    const w={};
    if(s.戦闘上限!=='—')skill.maxUses=+s.戦闘上限;
    if(s.属性!=='—'){assert.ok(element[s.属性],s.属性);skill.element=element[s.属性];}
    const powers=starMap(s['倍率案（★別）']);
    if(kind==='attack'||kind==='charge'){
      assert.deepEqual(Object.keys(powers).map(Number),ss,id);
      skill.powerByStar=powers;
    }else assert.equal(Object.keys(powers).length,0,id);
    if(s.状態異常と基礎付与率!=='—'){
      const m=s.状態異常と基礎付与率.match(/^(.+?)(\d+)%$/);assert.ok(m&&status[m[1]],id);
      skill.ailments=[{id:status[m[1]],rate:+m[2]/100}];
    }
    if(c.includes('低HP割合優先'))skill.selector='lowestHpRatio';
    if(c.includes('高HP割合優先'))skill.selector='highestHpRatio';
    if(c.includes('高物攻優先'))skill.selector='highestPhysical';
    for(const [regex,key] of [[/(\d+)R以降/,'fromRound'],[/対象(\d+)人以上/,'minPlayerTargets'],[/他の敵が(\d+)体以上/,'minOtherEnemies'],[/対象HP(\d+)%以下/,'targetHpAtMost'],[/自身HP(\d+)%以下/,'selfHpAtMost']]){
      const m=c.match(regex);if(m)w[key]=+m[1];
    }
    const lack=Object.keys(status).sort((a,b)=>b.length-a.length).find(k=>c.includes(k+'がない相手'));if(lack)w.targetLacks=status[lack];
    if(kind==='heal'){
      const m=c.match(/最大HPの(\d+)%を回復/);assert.ok(m,id);skill.rate=+m[1]/100;skill.priority=1;
    }
    if(kind==='buff'){
      const m=c.match(/(.+?)＋(\d+)%・(\d+)R/);assert.ok(m&&stat[m[1]],id);skill.stat=stat[m[1]];skill.rate=+m[2]/100;skill.turns=+m[3];w.unbuffedStat=skill.stat;skill.priority=2;
      if(/物理技を使う仲間|物理攻撃役/.test(plan))w.targetAttackType='physical';
      if(/魔法を使う仲間/.test(plan))w.targetAttackType='magic';
    }
    if(kind==='barrier'){
      const m=c.match(/最大HPの(\d+)%・(\d+)R/);assert.ok(m,id);skill.rate=+m[1]/100;skill.turns=+m[2];w.unbuffedStat='barrier';w.targetHpBelow=100;skill.priority=2;
    }
    if(kind==='cover'){
      skill.coverHits=1;w.excludeGuardReflect=true;skill.priority=3;
      if(plan.includes('回復役への護衛は戦闘1回'))w.limitHealerCover=true;
    }
    if(kind==='reflect'){skill.reflection=c.includes('物理全反射')?'physical':'magic';}
    if(kind==='charge')skill.showTarget=true;
    if(f==='部分貫通')skill.penetration=.15; // CSV multiplier already incorporates the 0.9 power adjustment
    if(f==='連撃')skill.displayHits=2; // total multiplier is the authored combined value; procs/reactions once.
    if(f==='吸血')skill.drain={rate:.15,maxHpRate:.05,maxUses:2},skill.oncePerRound=true;
    if(f==='状態異常特効'){
      const m=c.match(/(?:付与後|付与し).*?(\d+(?:\.\d+)?)倍/); assert.ok(m,id+' '+c);
      const ids=r['特効状態'].split('・').map(x=>{assert.ok(status[x],id);return status[x]});
      const required=c.includes('解除されたら候補から外す');
      if(required){w.targetHasAny=ids;w.afterPlayerCommandSinceAilment=true;skill.priority=1;skill.effect={powerIfHitTargetHasAny:{ailments:ids,multiplier:+m[1]}};}
      else {skill.conditionalAfterStatus={ids,multiplier:+m[1],oncePerRound:true,excludeVengeance:c.includes('仇討ちの強化中')};skill.oncePerRound=true;}
    }
    if(f==='追い打ち'){skill.selector='lowestHpRatio';w.targetHpAtMost=30;w.excludeSelfHitRound=true;skill.priority=1;}
    if(f==='連携攻撃') {
      if(c.includes('他の敵が1体以上'))w.minOtherEnemies=1;
      else {assert.ok(partner,id);const m=c.match(/(\d+(?:\.\d+)?)倍/);skill.partnerPower={partnerId:partner,multiplier:m?+m[1]:1.2};}
    }
    if(c.includes('が行動可能なら') && c.includes('強化')) {
      assert.ok(partner,id);skill.partnerPower={partnerId:partner,multiplier:1.2};
    }
    // Shared prose multiplexes several skills. Attach the stated constraints to the named skill only.
    const same=plan.match(/^(.+?)は2R以降、対象2人以上で各R1回。(.+?)と同じRに併用しない。$/);
    if(same){
      if(s.技名===same[1])Object.assign(w,{fromRound:2,minPlayerTargets:2,excludeUsedRound:[findSkill(same[2])]}),skill.oncePerRound=true;
      if(s.技名===same[2])w.excludeUsedRound=[findSkill(same[1])];
    }
    // A second common form lists a single sweep and the ordinary fallback.
    if(plan.includes(s.技名+'は2R以降、対象2人以上で各R1回。')||
       plan.includes(s.技名+'は2R以降に各R1回、対象2人以上')){
      w.fromRound=2;w.minPlayerTargets=2;skill.oncePerRound=true;
    }
    if(plan.includes(s.技名+'は2R以降に優先。')){
      w.fromRound=2;skill.priority=1;
    }
    if(id==='map1_carabus'&&kind==='cover'){skill.selector='highestAttack';w.targetNonHealer=true;}
    if(id==='map4_cloud_nival'&&!basic){skill.oncePerRound=true;w.targetLacks='freeze';}
    if(id==='map4_flame_ignel'&&!basic){w.fromRound=2;skill.maxUses=1;w.targetLacks='burn';}
    if(id==='map4_melt_volk'&&!basic){skill.oncePerRound=true;w.targetLacks='stun';}
    if(id==='map4_den_rhodra'&&!basic){skill.oncePerRound=true;w.targetLacks='bleed';}
    if(id==='map4_den_ohrun'&&s.技ID案==='signature')w.excludeUsedRound=[id+'_spellFan'];
    if(id==='map4_den_ohrun'&&s.技ID案==='spellFan')w.fromRound=2,w.excludeUsedRound=[id+'_signature'];
    if(id==='map11_polune'&&s.技ID案==='signature')skill.selector='highestHpRatio';
    if(id==='map11_polune'&&s.技ID案==='burst')w.minOtherEnemies=1,skill.oncePerRound=true;
    if(s['交互基本の偶数回']!=='—'){
      const m=c.match(/（[物魔]・(.+?)）/);assert.ok(m&&element[m[1]],id);
      const even=starMap(s['偶数回倍率案（★別）']);assert.deepEqual(Object.keys(even).map(Number),ss,id);
      const evenMagic=s.偶数回区分==='魔';
      skill.alternatingBasic={name:s['交互基本の偶数回'],magic:evenMagic,type:evenMagic?'magic':'physical',element:element[m[1]],powerByStar:even};
      skill.silenceAlternating=magic?'pause':'physical';
    }
    if(s.沈黙時代替!=='—')skill.silenceFallback={id:'silenced_basic',name:s.沈黙時代替,power:.75,element:'blunt',targets:1};
    if(id==='snow_hare'&&!basic){w.maxPlayerTargets=1;skill.priority=1;}
    if(id==='map1_field_great_mantis'&&!basic)w.fromRound=2,skill.oncePerRound=true;
    if(id==='map1_hill_crown_florula'&&!basic)w.fromRound=2,skill.oncePerRound=true,w.excludeRageRound=true;
    if(id==='map4_ridge_ravok'&&!basic)skill.priority=1,skill.priorityOnce=true;
    if(id==='map6_turim'&&s.技ID案==='heavy')skill.priorityAfterSkill=id+'_ice';
    if(id==='map5_alloy_bruk'&&s.技ID案==='forge')w.afterBarrierGone=true,skill.maxUses=1;
    if(id==='map8_garm'&&s.技ID案==='burst')w.maxOtherEnemies=0;
    if(id==='map4_obsid_sord'&&kind==='charge')skill.afterSelfDebuff={stat:'def',rate:.15,untilNextAction:true};
    if(id==='map4_future_berio'&&kind==='charge')w.excludeUsedRound=[findSkill('火弾の拡散')];
    if(id==='map4_future_berio'&&s.技名==='火弾の拡散')w.excludeUsedRound=[findSkill('封炎の大噴火')],w.excludeCharging=true;
    if(['map6_valg','map6_belgar'].includes(id)&&kind==='attack'&&magic)w.fromRound=2;
    if(id==='map13_alvi'&&s.技ID案==='burst')w.fromRound=2,w.excludeUsedRound=[id+'_signature'];
    if(id==='map13_alvi'&&s.技ID案==='signature')w.excludeUsedRound=[id+'_burst'];
    if(id==='map14_orti'&&s.技ID案==='signature')skill.selector='highestPhysical';
    if(id==='map14_orti'&&s.技ID案==='burst')skill.oncePerRound=true;
    if(id==='map13_felda'&&s.技ID案==='burst')w.fromRound=2,skill.oncePerRound=true;
    if(id==='map1_highway_fang_goblin'&&kind==='buff')skill.maxUses=1,skill.marksRageRound=true;
    if(id==='map1_highway_fang_goblin'&&basic)w.limitAfterRage=true;
    if(id==='map3_pearl_klav'&&kind==='buff')skill.maxUses=1;
    if(id==='map3_pearl_klav'&&kind==='attack'&&!basic)skill.priorityIfAlone=1;
    if(Object.keys(w).length)skill.when=w;
    entry.skills.push(skill);
  }
  // E05 and E07 are owned by assignOrdinaryPassives in the passive module.
  if(passiveId==='E05')for(const s of entry.skills)delete s.partnerPower;
  assert.equal(entry.skills.filter(s=>s.basic).length,1,id);
  data[id]=entry;
}
const output=new URL('../js/enemy-ordinary-v2-data.js',import.meta.url);
const generated='// Generated by game/verification/build-enemy-ordinary.mjs; do not edit.\nexport const ordinaryEnemyDesign = {\n'+Object.entries(data).map(([k,v])=>'  '+JSON.stringify(k)+':'+JSON.stringify(v)+',').join('\n')+'\n};\n';
if(process.argv.includes('--check'))assert.equal(await readFile(output,'utf8'),generated);
else await writeFile(output,generated);
console.log('ordinary enemy design:',ordinary.length,'enemies,',skills.length,'skill rows,',passives.length,'passive definitions');
