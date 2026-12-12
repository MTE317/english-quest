// Reproduce proposal from original master. node review.mjs path/to/world_enemy_redesign.json > result.json
import {readFileSync} from 'node:fs';
function review(master){
const clone=x=>JSON.parse(JSON.stringify(x));
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const set=(a,k,v)=>{a[k]=v;};
const roleNotes={"標準":"素直な単体攻撃・属性の使い分け","群体":"敵数で圧力を作る。技単体の複雑さを抑える","護衛":"単体攻撃の撃破順を変える","妨害":"単一の異常・行動制限に特化","魔法":"属性魔法と範囲の使い分け","狙撃":"HPが減った味方への集中攻撃","回復":"負傷した仲間を回復する","連携":"仲間の存在・状態異常・低HPなどの条件を利用","状態異常":"特定異常の治療・耐性に価値を持たせる","強襲":"即時攻撃と機動力","物理範囲":"複数対象に継続的な攻撃圧力","重戦士":"強い単体攻撃または自己強化","支援":"仲間の能力を強化する","特殊":"個別機構を維持・整理"};
const healSoft=new Set(["cave_bat","glowmoss_sprite","map1_valley_wisp","map3_pearl_niad","map4_spring_lumi"]);
const healUrgent=new Set(["eq3_sun_bloom","map3_moon_aurea","map4_cloud_lumiel","eq3_star_fairy","map5_core_naxel","eq3_sealed_tree"]);
const guardWounded=new Set(["m04_007","wandering_armor","map3_drowned_ossia","map3_palace_silex","map4_melt_kryot","map5_auto_plating","map5_alloy_jargo","eq3_sealed_golem"]);
const guardOffense=new Set(["map1_valley_hornbeetle","map2_reservoir_aquaguard","map3_coral_cerula","map3_palace_brass","map4_ridge_olarn","map5_foundry_castor","map5_tower_taldor"]);
const guardProtect=new Set(["map1_carabus","map1_valley_mossstag","map1_castle_knight","stone_statue","eq3_drowned_marshal","map4_obsid_quarn"]);
const keepRangeDisrupt=new Set(["map3_moon_nimbis","map5_seal_shivra","eq3_lab_moth"]); 
const keepRangeStatus=new Set(["map1_valley_weaver","map1_castle_weaver","map5_core_vohld","eq3_sealed_moth"]);
const keepCharge=new Set(["iron_worm","rock_troll","eq3_frost_dragon","eq3_sealed_dragon"]);
const sniperHigh=new Set(["eq3_shadow_scout","map3_palace_vespa","map4_sky_solfer","map5_auto_trixel","map5_null_zenrak"]);
const sniperWide=new Set(["map3_drowned_neval","map4_cloud_zeon","map5_trans_voltis","map5_tower_volkrax","eq3_auto_ranger"]);
const explicit= new Set([...healSoft,...healUrgent,...guardWounded,...guardOffense,...guardProtect,...keepRangeDisrupt,...keepRangeStatus,...keepCharge,...sniperHigh,...sniperWide]);
const ordinary=Object.entries(master.enemies).filter(([id,e])=>["normal","seasonal"].includes(e.grade)), allIds=new Set(ordinary.map(([id])=>id));for(let id of explicit)if(!allIds.has(id))throw Error("missing "+id);
let result=[];
for(let [id,e] of ordinary){
let a=clone(e.actions), reasons=[], notes=[], original=clone(e);
const mark=s=>{if(!reasons.includes(s))reasons.push(s)};
const remove=(key,why)=>{if(a.some(x=>x.id===key)){a=a.filter(x=>x.id!==key);mark(why)}};
const change=(x,key,value,reason)=>{if(!eq(x[key],value)){set(x,key,value);mark(reason)}};
let basic=a[0], locations=[];
for(let [site,n] of Object.entries(master.nodes))for(let s of n.sections||[])if(s.pool.includes(id)){let patterns=s.formation?.patterns??[];let direct=patterns.filter(p=>p.enemies.includes(id)), seasonal=patterns.filter(p=>Object.values(p.seasonal_variants??{}).some(v=>v.to===id));locations.push({site,star:n.rank,section:s.id,floors:s.floorNumbers,directPatternIds:direct.map(p=>p.id),seasonalPatternIds:seasonal.map(p=>p.id),directWeight:direct.reduce((t,p)=>t+p.weight,0),coEnemies:[...new Set([...direct,...seasonal].flatMap(p=>p.enemies).filter(x=>x!==id))]});}
let co=[...new Set(locations.flatMap(l=>l.coEnemies))], coRoles=[...new Set(co.map(k=>master.enemies[k]?.role).filter(Boolean))];
if(e.role==="回復"){
 for(let x of a.filter(x=>x.kind==="heal")){
 let rate=x.rate??x.effect?.maxHpRate, currentWeight=x.weight;
 let soft=healSoft.has(id),urgent=healUrgent.has(id);
 let nr=soft?Math.min(rate,.20):urgent?Math.min(rate,.25):Math.min(rate,.22);
 let target=soft?60:urgent?40:50;
 change(x,"when",{...(x.when??{}),targetHpAtMost:target},"回復閾値を個体の役割別に分離");
 if(x.rate!=null)change(x,"rate",nr,"回復量の比較調整");else change(x,"effect",{...x.effect,maxHpRate:nr},"回復量の比較調整");
 change(x,"maxUses",soft?2:1,"回復の戦闘内回数を制限");
 change(x,"cooldown",soft?2:3,"回復の繰返しを抑制");
 change(x,"weight",soft?Math.min(34,currentWeight):urgent?40:35,"回復抽選重みを役割別に設定");
 notes.push(`仲間のみ回復、${target}%以下、最大HP${nr*100}%、${soft?2:1}回。`);
 }
 if(healUrgent.has(id)&&a.some(x=>x.id==="defend"))remove("defend","緊急回復役は範囲攻撃を外し、回復役の優先撃破を明確化");
}
if(e.role==="護衛"){
 const mode=guardWounded.has(id)?"負傷者護衛":guardOffense.has(id)?"攻撃兼護衛":"護衛専門";
 for(let x of a.filter(x=>x.kind==="cover")){
 let w={...(x.when??{}),excludeEnemyIds:[...new Set([...(x.when?.excludeEnemyIds??[]),id,...co.filter(k=>master.enemies[k]?.role==="護衛")])],uncoveredTarget:true};
 if(mode==="負傷者護衛")w.targetHpAtMost=Math.min(w.targetHpAtMost??100,70);
 change(x,"when",w,"護衛同士の連鎖を避け、個体別の護衛条件を明示");
 change(x,"effect",{...(x.effect??{}),intercepts:1},"護衛回数1を明記");
 change(x,"cooldown",mode==="護衛専門"?1:2,"護衛専門と攻撃兼任の再使用差");
 change(x,"weight",mode==="護衛専門"?35:mode==="負傷者護衛"?30:25,"護衛タイプ別の重み");
 notes.push(mode+"。同じ一撃への連鎖なし、全体攻撃には護衛しない。");
 }
 if(id==="map1_castle_knight")remove("strike","護衛と範囲攻撃に絞り、通常敵のため技を減らす");
 if(mode!=="攻撃兼護衛"&&id!=="map1_castle_knight")remove("guardBash","汎用盾返しを省き護衛役の個性を明確化");
}
if(e.role==="支援"||a.some(x=>x.kind==="buff"&&x.targets==="otherEnemy")){
 for(let x of a.filter(x=>x.kind==="buff"&&x.targets==="otherEnemy")){
 const stat=x.stat??x.effect?.stat,rate=x.rate??x.effect?.rate,duration=x.turns??x.effect?.duration;
 // 保持する能力種類を変えず、速度以外を全体ではなく単体に固定。
 change(x,"when",{...(x.when??{}),minOtherEnemies:1,excludeEnemyIds:[...new Set([...(x.when?.excludeEnemyIds??[]),id])]},"単独時の支援候補除外を明示");
 change(x,"weight",stat==="spd"?30:25,"支援対象の手番・効果を踏まえ重みを調整");
 change(x,"cooldown",3,"支援再付与による足止めを抑制");
 notes.push(`仲間1体の${stat.toUpperCase()}+${Math.round(rate*100)}%・${duration}行動。`);
 }
}
if(e.role==="狙撃"){
 let threshold=sniperHigh.has(id)?50:sniperWide.has(id)?70:60;
 for(let x of a.filter(x=>x.kind==="attack"&&x.id!=="basic"&&x.when?.targetHpAtMost!=null)){
 change(x,"when",{...x.when,targetHpAtMost:threshold},"狙撃のHP閾値を個体別に調整");
 change(x,"selector","lowestHpRatio","瀕死対象選択を明示");
 change(x,"power",sniperHigh.has(id)?Math.max(x.power,1.4):Math.min(x.power,1.25),"高威力型と広い対象条件型の差別化");
 change(x,"weight",sniperHigh.has(id)?35:30,"狙撃抽選重みを調整");
 notes.push(`対象HP${threshold}%以下。回復や護衛で対処可能。`);
 }
 if(!sniperWide.has(id))remove("suppress","単体狙撃型から汎用2人攻撃を除去");
}
if(id==="m01_001")remove("sleep","毒連携と束縛に絞り睡眠を外す");
if(a.some(x=>x.when?.afterPlayerActionSinceStatus||x.when?.afterPlayerCommandSinceAilment)){
 remove("groupSetup","異常連携に集中させ汎用範囲技を削除");
 for(let x of a.filter(x=>x.when?.afterPlayerActionSinceStatus||x.when?.afterPlayerCommandSinceAilment)){
 change(x,"weight",30,"異常後追撃の抽選重みを調整");notes.push("異常付与後に味方コマンド1回以上、実被弾者の異常で倍率判定。");
 }
}
if(e.role==="妨害"){
 if(!keepRangeDisrupt.has(id))remove("disrupt","単体妨害を主題にし同じ異常の範囲技を削除");
 else for(let x of a.filter(x=>x.id==="disrupt")){change(x,"cooldown",3,"範囲妨害の再使用制限");change(x,"weight",15,"範囲妨害の重み調整");}
}
if(e.role==="状態異常"&&!keepRangeStatus.has(id))remove("residue","複数異常の重複付与を整理");
if(id==="map1_valley_rockscorpion"){let x=a.find(x=>x.id==="venom");change(x,"ailments",x.ailments.filter(v=>v.id==="poison"),"毒砂針を毒特化にし暗闇を外す");}
if(id==="map5_core_vohld"){let x=a.find(x=>x.id==="residue");change(x,"ailments",x.ailments.filter(v=>v.id==="weaken"),"魔力漏出に特化し毒を外す");}
if(id==="eq3_sealed_moth"){let x=a.find(x=>x.id==="residue");change(x,"ailments",x.ailments.filter(v=>v.id==="paralysis"),"麻痺に特化し毒を外す");}
for(let x of a.filter(x=>x.kind==="charge"&&!keepCharge.has(id))){
 x.kind="attack";delete x.release;delete x.chargeGroup;delete x.maxUses;delete x.selector;
 x.when={...(x.when??{})};delete x.when.fromRound;
 if(x.targets==="all"){x.targets=3;x.power=Math.min(x.power,.57);x.when.minPlayerTargets=2;}
 else{x.power=Math.min(x.power,1.30);}
 x.mp=Math.min(x.mp,3);x.cooldown=2;x.weight=25;
 mark("ため攻撃を即時技へ変更し通常戦の待ち時間を減らす");
}
if(id==="map1_valley_hawk")remove("wind","風属性の範囲技重複を整理");
if(id==="eq3_sealed_spirit")remove("spellFan","即時氷範囲に絞り光範囲技を外す");
for(let x of a.filter(x=>x.kind==="attack"&&x.id!=="basic")){
 let aff=x.ailments??[];
 if(aff.length){
  if(!x.when?.targetLacks&&x.targets===1&&aff.length===1){change(x,"when",{...(x.when??{}),targetLacks:aff[0].id},"単体異常の再付与候補を抑制");}
  if(aff.some(s=>["sleep","freeze","stun"].includes(s.id))){
   let next=aff.map(s=>["sleep","freeze","stun"].includes(s.id)?{...s,rate:Math.min(s.rate,x.targets===1?.30:.15)}:s);
   change(x,"ailments",next,"完全行動不能の付与率を比較調整");
   change(x,"cooldown",Math.max(x.cooldown,2),"完全行動不能の連発抑制");
  }
 }
 if(typeof x.targets==="number"&&x.targets>1&&!x.when?.minPlayerTargets){change(x,"when",{...(x.when??{}),minPlayerTargets:2},"範囲技の最低対象人数を明示");}
}
if(id==="snow_hare"){let x=a.find(x=>x.id==="snowball");change(x,"weight",35,"冬季個体の物理氷単体技を活かす");}
if(id==="fire_lizard"){let x=a.find(x=>x.id==="signature");change(x,"targets",3,"夏季個体を炎範囲型に差別化");change(x,"power",.52,"対象増加に合わせ1体威力を調整");}
if(id==="dark_crow"){let x=a.find(x=>x.id==="signature");change(x,"ailments",[{id:"blind",rate:.40}],"秋季個体の暗闇強化を維持し過剰付与を抑制");}
if(id==="kamaitachi"){let x=a.find(x=>x.id==="signature");change(x,"power",.65,"春季の2人風攻撃を維持し威力調整");}
if(id==="thunderbird"){let x=a.find(x=>x.id==="spellFan");change(x,"targets",3,"夏季の雷範囲を強調");change(x,"power",.48,"対象増加に合わせ1体威力を調整");}
if(id==="eq3_lamp_bug"){let x=a.find(x=>x.id==="signature");change(x,"ailments",[{id:"burn",rate:.40}],"序盤群体の火傷付与率を抑える");}
if(id==="eq3_stingbee"){let x=a.find(x=>x.id==="signature");change(x,"ailments",[{id:"poison",rate:.50}],"序盤の毒特化を維持し付与率を調整");}
if(id==="eq3_mantis"){let x=a.find(x=>x.id==="signature");change(x,"ailments",[{id:"bleed",rate:.45}],"序盤の出血特化を維持し付与率を調整");}
if(id==="map3_drowned_velis"||id==="map3_moon_wisp"||id==="map5_seal_malvora"||id==="map5_null_lyssa"||id==="map3_drowned_serag"||id==="cursed_idol"){
 notes.push("呪いは現行持続・回復禁止のまま。技別3行動はボス共通機構の別検討。");
 for(let x of a.filter(x=>x.ailments?.some(v=>v.id==="curse"))){
  change(x,"maxUses",Math.min(x.maxUses??1,1),"通常敵の長期持越し呪いは1戦1回の比較案");
 }
}
if(a.length>3)throw Error("too many "+id);
// 全候補が使える場合の割合を最大剰余法で100へ正規化。元重みの比を可能な限り維持。
let sum=a.reduce((t,x)=>t+x.weight,0), quotas=a.map((x,i)=>({i,exact:100*x.weight/sum,base:Math.floor(100*x.weight/sum)}));
let rem=100-quotas.reduce((t,x)=>t+x.base,0);for(let z of [...quotas].sort((x,y)=>(y.exact-y.base)-(x.exact-x.base)||x.i-y.i).slice(0,rem))z.base++;
let changedBeforeNormalize=!eq(a,e.actions);
let normalization=quotas.some(q=>q.base!==a[q.i].weight);for(let q of quotas)a[q.i].weight=q.base;
let status=changedBeforeNormalize?"性能・条件変更":normalization?"重み正規化のみ":"維持";
let primary=a.filter(x=>x.id!=="basic").map(x=>x.name).join("／")||"通常攻撃のみ";
let counters=[];for(let x of a){if(x.kind==="cover")counters.push("範囲攻撃・護衛消費");if(x.kind==="heal")counters.push("回復役優先・沈黙");if(x.kind==="buff")counters.push("強化解除・集中撃破");if(x.kind==="charge")counters.push("予告対処・中断");if(x.ailments?.length)counters.push(x.ailments.map(z=>z.id).join("/")+"治療・耐性");if(x.when?.targetHpAtMost!=null&&x.kind==="attack")counters.push("早めの回復・護衛");}
if(a.some(x=>x.type==="magic"&&x.kind==="attack"))counters.push("RES・属性耐性・沈黙");if(a.some(x=>x.type==="physical"&&x.kind==="attack"))counters.push("DEF・物理軽減");if(a.some(x=>x.targets==="all"||+x.targets>1))counters.push("全体回復・範囲対策");
result.push({id,name:e.name,grade:e.grade,role:e.role,theme:roleNotes[e.role],primary,counters:[...new Set(counters)],coRoles,locations,original,actions:a,status,changes:reasons.length?reasons:[normalization?"元の比率を100へ丸め":"現行の個性と技構成を維持"],notes});
}
return result;
}
process.stdout.write(JSON.stringify(review(JSON.parse(readFileSync(process.argv[2],'utf8'))),null,2)+'\n');
