import {extraDChoice,extraDReleaseReady,extraDCanReply} from './enemy-redesign-boss-extra-d.js?v=enemy-redesign-runtime-3';
import {extraBPlacements,extraBChoice,applyExtraBProfile,extraBRecordChoice,extraBFinishChoice} from './enemy-redesign-boss-extra-b.js?v=enemy-redesign-runtime-3';
import {applyExtraA,extraAChoice,extraARecordChoice,extraAFinishChoice,extraAReleaseReady} from './enemy-redesign-boss-extra-a.js?v=enemy-redesign-runtime-3';
import {extraCReady,applyExtraC,extraCChoice,extraCRecord,extraCFinish,extraCEnemyHit,extraCPlayerHit,extraCCharge} from './enemy-redesign-boss-extra-c.js?v=enemy-redesign-runtime-3';
// Placement-scoped enemy actions. Existing selected star stats and encounter weights are immutable.
import {bossPlacements,bossPlacementBySiteFloor,individualPlacements} from './enemy-redesign-boss-data.js?v=enemy-redesign-runtime-2';
// Release gating is deliberate: candidate data and per-case probes exist for all
// placements; cases requiring more battle hooks remain off in public battles.
export const bossReleaseReady=new Set([...extraAReleaseReady,...extraBPlacements,...extraCReady,...extraDReleaseReady,'E001','E003','E004','E005','E006','E012','E023','E027','E030','E032','E053','E057','E010','E013','E017','E018','E021','E022','E031','E033','E065','E079','E094','E102','E129','E140','E141','E014','E016','E024','E037','E040','E068','E002','E019','E020','E029','E039','E043','E044','E049','E054','E058','E082','E091','E104','E143','E081','E109','E086','E072','E067','E112','E103','E120','E130','E132','E137','E145','E087','E073','E045','E047','E048','E050','E059','E061','E070','E075','E084','E090','E096','E097','E114','E119','E121','E131','E133','E144','E095','E106','E142','E123','E124','E125','E128','E088','E092','E127','E136','E126','E138','E089','E099','E100','E101','E107','E111','E116','E117','E118','E064','E108','E113']);
export const individualReleaseReady=new Set(['S01','S03','S04','S06','S07','S10','S16','S25','S41','S43','S45','S47','S59']);
const living=u=>u?.hp>0&&!u.statuses?.petrify&&!u.retired;
const activeFriends=(b,i)=>b.enemies.map((u,j)=>j!==i&&living(u)?j:null).filter(j=>j!==null);
const state=u=>u.redesignBossState??=( {records:{},hits:{}} );
const record=(u,name)=>state(u).records[name]??{};
const used=(u,name)=>record(u,name).count??0;
const lastRound=(u,name)=>record(u,name).round??0;
const readyPreviousRound=(u,name,r)=>lastRound(u,name)>0&&lastRound(u,name)<r;
const roundUsed=(u,name,r)=>lastRound(u,name)===r;
const wide=s=>s.targets==='all'||Number(s.targets)>1;
const strong=s=>s.kind==='attack'&&!s.basic&&s.targets===1&&s.power>=1.1;
const skillByName=(u,name)=>u.skillProfile?.skills?.find(s=>s.name===name);
const category=s=>['attack','charge'].includes(s.kind);
const from=(enemy,s)=>({...structuredClone(s),id:enemy.monsterId+'_'+s.id,basic:false,magic:s.type==='magic',
  ...(s.kind==='heal'?{rate:s.rate??s.effect?.maxHpRate}:{}),
  ...(s.kind==='buff'?{stat:s.stat??s.effect?.stat,rate:s.rate??s.effect?.rate,turns:s.turns??s.effect?.duration}:{}),
});
function addMissing(enemy,rows) {
  const skills=enemy.skillProfile.skills;
  for(const row of rows??[]) {
    if(skills.some(s=>s.name===row.name))continue;
    const s=from(enemy,row);
    if(skills.some(x=>x.id===s.id))s.id=enemy.monsterId+'_redesign_'+row.id;
    skills.push(s);
  }
}
const change=(u,name,patch)=>{
  const s=skillByName(u,name);
  if(s)Object.assign(s,patch);
};
const when=(u,name,patch)=>{
  const s=skillByName(u,name);
  if(s)s.when={...s.when,...patch};
};
const remove=(u,names)=>{
  u.skillProfile.skills=u.skillProfile.skills.filter(s=>!names.includes(s.name)||s.basic);
};
const immediate=(u,name,power,targets,element,magic,mp=3,cooldown=2,maxUses)=>{
  change(u,name,{kind:'attack',power,targets,element,magic,type:magic?'magic':'physical',mp,cooldown,
    ...(maxUses?{maxUses}:{}),when:{},priority:0,weight:Math.max(1,skillByName(u,name)?.weight??30)});
};
const noStatus=(u,name)=>change(u,name,{ailments:[],status:undefined,statusRate:undefined});
const byOpening={
 E001:['角で突く','身構え','鋭角突き'],E002:['石盾打ち','井戸水はね'],E003:['角で突く','身構え','鋭角突き'],E004:['門守りの斬撃','横薙ぎ'],
 E005:['花風'],E006:['花風'],E007:['巨牙','咆哮'],E008:['重甲の構え'],E009:['荊冠の一閃','荊冠の一閃'],E010:['鐘盾の打撃'],
 E011:['闇弾'],E012:['墓灯刈り・前兆'],E013:['空鎧の盾','剣の一閃'],E014:['石拳'],E015:['岩拳','薙ぎ払い斬撃'],E016:['石拳'],
 E017:['渦潮の頭突き'],E018:['風刃'],E019:['裂風の爪突き'],E020:['根の拳','樹皮の鎧'],E021:['森王の拳'],E022:['雷弾','雷羽'],
 E023:['血潮の追牙・前兆'],E024:['珊瑚槌'],E025:['潮翼の切り返し'],E026:['潮翼の切り返し'],E027:['血潮の追牙・前兆'],
 E028:['沈門剣'],E029:['闇弾','沈都の鎮魂'],E030:['闇弾','闇弾の拡散'],E031:['光弾','光弾'],E032:['闇弾','闇弾の拡散'],
 E033:['潮門の槍突き'],E034:['海王の三叉槍'],E035:['魔弾'],E036:['灰翼の爪'],E037:['黒晶鎚','黒晶地震'],E038:['灰翼の爪'],
 E039:['星爪'],E040:['黒晶鎚','黒晶地震'],E041:['雷角突き'],E042:['光弾'],E043:['星爪'],E044:['星門槌'],E045:['天蓋の光弾','光翼の拡散'],
 E046:['灰竜の爪'],E047:['原鱗の牙','薙ぎ払い打撃'],E048:['炉喰いの頭突き'],E049:['歯輪の切刃'],E050:['炉心の臂鎚'],
 E051:['自律核の槍'],E052:['封門の大刃'],E053:['侵蝕の断罪・前兆'],E054:['歯輪の切刃'],E055:['昇降塔の押槍'],E056:['自律核の槍'],
 E057:['侵蝕の断罪・前兆'],E058:['城核の穿針','城核障壁'],E059:['雷弾'],E060:['封骸の黒腕'],E061:['零界の魔弾'],E062:['魔弾'],
 E063:['凍牙の吐息'],E064:['氷竜の氷弾','竜息の氷縛'],E065:['白嶽の大拳','氷岩落とし'],E066:['氷霊の縛鎖'],E067:['氷冠鳥の嘴撃','氷冠の羽弾'],
 E068:['武王の鉄拳','砕山の拳'],E069:['毒胞子'],E070:['風の扇','眠りの微風'],E071:['夢惑いの鱗粉'],E072:['皇槍','穿ち角'],
 E073:['水塊の拳','圧縮水槌'],E074:['毒の奔流'],E075:['菌糸の槍','猛毒の王冠'],E076:['宿場の宵闇'],E077:['群王の呪詛'],
 E078:['光槍','埋葬騎兵の守り'],E079:['石の牙','岩塩の嵐'],E080:['羽ばたき','潮風の刃'],E081:['潮甲の構え'],E082:['傷開き'],
 E083:['槍吻','渦潮'],E084:['水竜の息','逆巻く潮'],E085:['王槍','螺旋の突き'],E086:['偽りの姿','鏡膜打ち'],E087:['氷晶','凍れる飛沫'],
 E088:['闇の火','黒鏡の瞳'],E090:['王の光','王樹の光芒'],E091:['無影剣','幻鏡斬'],E092:['王剣','鏡断ち'],
 E093:['甲殻の構え'],E094:['水槍','脈流砲'],E095:['蜜の水弾'],E096:['培養の光','培養液'],E097:['水圧の腕','圧水撃'],
 E098:['岩門の構え'],E099:['風牙','峡風の跳躍'],E100:['稲妻','雷雲'],E101:['雷爪','疾風の急降下'],E102:['地砕き','太古の構え'],
 E103:['風の息吹','風の刃'],E104:['秒針の狙撃'],E105:['刻の封鎖'],E107:['氷雨','氷の秒針'],E108:['雷の息吹','雷竜の咆哮'],
 E109:['永刻の爪','狩人の双刃'],E110:['守護の障壁'],E111:['結界の矢','重層結界'],E112:['光竜の息吹','星光の雨'],
 E114:['電撃弾','禁庫の照準'],E115:['禁書の光','禁句の光芒'],E116:['皇角の一刺し'],E117:['炉土の弾','溶岩礫'],E118:['灼印'],
 E119:['放電','高圧雷撃'],E120:['炉殻突進','溶岩の角'],E121:['炎竜の息吹','火竜の豪雨'],E122:['地竜の牙'],E123:['地殻打ち','地殻の障壁'],
 E124:['巨鎚打ち','落鎚の衝撃'],E125:['闇竜の息吹','黒翼の嵐'],E126:['雷角撃','天雷の狙撃'],E127:['開門','裏界の拳'],
 E128:['聖角の閃き'],E129:['瀑布の拳','獣王の鉄槌'],E130:['霜王の牙','氷刃の舞'],E131:['守護根の鞭'],E132:['創生の光','天穹の一閃'],
 E133:['亡将の太刀','曠野断ち'],E135:['闇の矢','城郭侯の裁き'],E136:['終灯の炎','消えゆく光'],E137:['虚無の剣','滅界の黒刃'],
 E138:['不滅の刃','真っ向斬り'],E140:['巨刃','戦斧一閃'],E141:['王鎚','戦王の鉄拳'],E142:['異星の牙'],E143:['狙い突き'],
 E144:['雷光','虚星の脈動'],E145:['白竜の息','無色の閃光'],
};
const multiOpening={
 E089:[['陽光の盾'],['月の氷槍']],
 E106:[['進時の槍'],['逆時の盾']],
 E113:[['焔の一節'],['氷章の庇護'],['雷弾']],
 E134:[['黒冠の加護'],['墓刃'],['骸盾の陣']],
 E139:[['朱の一閃'],['蒼の一突き'],['金剛の守り'],['翠旗の守勢']],
};
const immediateEdits={
 E020:['樹皮の鎧・大技',1.16,1,'slash',false,3,0,1],
 E024:['珊瑚槌崩し',1.22,1,'blunt',false],
 E029:['沈都の鎮魂',.60,1,'dark',true,3,2,2],
 E030:['沈鐘の氷葬',1.15,1,'ice',true],
 E032:['沈鐘の氷葬',1.15,1,'ice',true],
 E037:['黒晶地震',.56,2,'earth',false,2,2],
 E040:['黒晶地震',.56,2,'earth',false,2,2],
 E039:['星爪の光陣',1.15,1,'light',true,3,0,1],
 E043:['星爪の光陣',1.15,1,'light',true,3,0,1],
 E041:['雷角の震天',1.22,1,'thunder',true],
 E044:['星門の障壁・大技',1.25,1,'blunt',false,3,0,1],
 E049:['歯輪の大切断',1.24,1,'slash',false],
 E054:['歯輪の大切断',1.24,1,'slash',false],
 E058:['城核障壁・大技',1.26,1,'slash',false,3,0,1],
 E069:['胞殻の大突進',1.25,1,'pierce',false],
 E076:['鍵束の影',1.10,1,'dark',true],
 E077:['塩骸の葬列',1.20,1,'dark',true],
 E081:['大潮崩し',1.24,1,'water',false],
 E085:['万槍貫き',.76,2,'pierce',false],
 E091:['千刃の剣舞',1.18,1,'slash',false],
 E096:['開花の奔流',.68,2,'water',true,3,1,2],
 E100:['天雷の裁き',1.24,1,'thunder',true],
 E105:['時の崩落',.66,2,'none',true],
 E116:['灼熱の大突進',1.18,1,'fire',false],
};
const removeEdits={
 E059:['都市核の崩壊波','薙ぎ払い雷弾','決戦の構え','都市核の崩壊波・決戦'],
 E066:['吹雪の広がり'],E070:['千花の竜巻'],E073:['空洞の大津波'],E074:['腐土の噴出'],
 E076:['亡者の行列'],E086:['千変万化'],E087:['氷湖崩落'],E090:['天冠の光','芽吹きの祝福'],
 E101:['雷嶺の閃光'],E104:['大時計の雷砲'],E108:['天空の雷獄'],E120:['炉殻大噴火'],
 E125:['竜底の闇'],E126:['逆天の雷光'],E131:['根源の地鳴り'],E133:['黒風一閃'],
 E136:['冥府の大燈'],E138:['不滅の大剣'],E142:['星を呑む顎'],E143:['虚星の一刺し'],
};
// Only use a referenced named action; no arbitrary substitution for an unimplemented mechanic.
export function bossPlacementFor(run,enemies) {
  const shifted=['map6_blizzard_gates','map19_last_arena'].includes(run.dungeonId);
  // Saved pre-expansion routes still have the original floor numbers.
  // Actor IDs disambiguate the old and new positions; only fixed bosses match.
  const candidates=new Set([...(bossPlacementBySiteFloor[run.dungeonId+'@'+run.floor]??[]),
    ...(shifted?(bossPlacementBySiteFloor[run.dungeonId+'@'+(run.floor+1)]??[]):[])]);
  const found=[...candidates].filter(id=>{
    const p=bossPlacements[id];
    return p.actors.every(monsterId=>enemies.some(e=>e.monsterId===monsterId&&Boolean(e.bounty)===p.bounty));
  });
  if(found.length>1)throw Error('重複したボス配置: '+found.join(','));
  return found[0]??null;
}
export function applyBossRedesign(run,enemies) {
  const id=bossPlacementFor(run,enemies);
  if(!id)return null;
  const p=bossPlacements[id];
  for(const e of enemies) {e.redesignBossBattle=id;e.redesignBossStar=p.star;}
  for(const [actorIndex,monsterId] of p.actors.entries()) {
    const e=enemies.find(e=>e.monsterId===monsterId&&Boolean(e.bounty)===p.bounty);
    if(!e?.skillProfile?.skills||e.redesignBossPlacement===id)continue;
    e.redesignBossPlacement=id;e.redesignBossActor=actorIndex;
    e.redesignBossStar=p.star;
    e.redesignBossInitialAllies=enemies.filter(u=>u!==e).map(u=>u.monsterId);
    e.redesignBossOpening=multiOpening[id]?.[actorIndex]??byOpening[id]??[];
    e.skillProfile.allowBasicWhileCharging=false;
    addMissing(e,p.restore[monsterId]);
    // The placement sheet is the authority for charges, including old instant attacks
    // that the current plan changes to charges. Existing skill numeric values remain.
    for(const s of e.skillProfile.skills) {
      if(p.chargeNames.includes(s.name)) {
        s.kind='charge';s.maxUses=1;s.when={...s.when,fromRound:Math.max(2,s.when?.fromRound??0)};
        s.showTarget=true;
      }
    }
    if(immediateEdits[id])immediate(e,...immediateEdits[id]);
    remove(e,removeEdits[id]??[]);
    applyBossEdits(e,id);applyExtraA(e,id);applyExtraBProfile(e);applyExtraC(e);
    // STEP4: E015の完成済み技構成にだけ適用。旧遠征は従来の範囲を保持する。
    if(id==='E015' && run.enemyConceptRevision===2){
      change(e,'岩拳',{targets:2});
      change(e,'薙ぎ払い斬撃',{targets:4});
    }
    if(['E020','E044','E058'].includes(id)) {
      e.limitSweepPerRound=true;
      for(const skill of e.skillProfile.skills)if(skill.kind==='attack'&&wide(skill)&&(skill.targets==='all'||skill.targets>2))skill.targets=2;
    }
    const missing=e.redesignBossOpening.filter(n=>!skillByName(e,n));
    // Kept for explicit audit -- missing authored actions aren't silently invented.
    e.redesignBossMissingOpening=missing;
  }
  return id;
}
function applyBossEdits(e,id) {
  const ch=(n,p)=>change(e,n,p), w=(n,p)=>when(e,n,p);
  switch(id){
    case 'E001':case 'E003': ch('身構え',{maxUses:1});break;
    case 'E002': ch('井戸底の一撃',{maxUses:1});ch('水脈の奔流',{maxUses:1});break;
    case 'E004':w('門砕き',{selfHpAtMost:65});break;
    case 'E005':case 'E006':ch('花の祝福',{maxUses:1});break;
    case 'E012':ch('墓灯刈り・前兆',{maxUses:2});break;
    case 'E013':ch('空鎧の盾',{maxUses:1});break;
    case 'E094':case 'E130':case 'E097':e.skillProfile.allowBasicWhileCharging=true;break;
    case 'E018': ch('追い風',{mp:2,maxUses:2});remove(e,['風刃の拡散']);break;
    case 'E020':ch('樹皮の鎧',{maxUses:1});break;
    case 'E023':case 'E027':ch('血潮の追牙・前兆',{maxUses:2});break;
    case 'E029':ch('沈都の鎮魂',{ailments:[{id:'curse',rate:.35}]});break;
    case 'E042':ch('光弾',{targets:1});break;
    case 'E044':ch('星門槌',{targets:2,element:'blunt'});ch('星門の障壁',{kind:'buff',stat:'def',rate:.22,maxUses:1,turns:3,targets:'self',magic:false,type:'physical',mp:3,cooldown:2,when:{unbuffedStat:'def'}});break;
    case 'E049':case 'E054':break;
    case 'E055': // A zero-damage speed debuff requires a dedicated executable action kind.
      remove(e,['昇降機の重力波']);break;
    case 'E058':ch('城核の穿針',{targets:2});ch('城核障壁',{maxUses:1});remove(e,['城核の物理防護','城核の術式防護']);break;
    case 'E060':ch('封骸の黒腕',{targets:1});ch('封骸の破壊拳',{when:{fromRound:2},effect:undefined});break;
    case 'E061':ch('零界の魔弾',{targets:1,power:.85});ch('虚無の波動',{targets:2,power:.69});
      ch('零界の終焉',{when:{fromRound:2},maxUses:1});w('零界の終焉・決戦',{selfHpAtMost:40});break;
    case 'E050':ch('炉心の臂鎚',{power:.817,targets:3});remove(e,['炉心出力上昇','炉心の横薙ぎ','薙ぎ払い斬撃']);
      ch('炉心暴走',{mp:4,outputCost:undefined,when:{fromRound:2},maxUses:1,weight:34});ch('炉心暴走・決戦',{targets:1,power:.75,element:'blunt',type:'physical',magic:false});break;
    case 'E062':remove(e,['虚無の零衝']);break;
    case 'E066':ch('雪霊の散弾',{targets:2,power:.62});w('雪霊の散弾',{targetLacks:'freeze'});break;
    case 'E076':w('鍵束の影',{targetHas:'blind'});break;
    case 'E077':w('塩骸の葬列',{targetHas:'curse'});break;
    case 'E079':ch('石化の眼差し',{maxUses:1});w('石化の眼差し',{fromRound:2});break;
    case 'E088': // Reflection is installed by the dedicated special module.
      remove(e,['常闇の大鏡']);break;
    case 'E093':ch('大鋏の護り',{maxUses:1});break;
    case 'E096':ch('培養の光',{maxUses:1,rate:.16,turns:2});break;
    case 'E098':ch('巨像の護り',{maxUses:1});break;
    case 'E102':ch('太古の構え',{maxUses:1});break;
    case 'E110':ch('守護の障壁',{maxUses:1});break;
    case 'E117':e.skillProfile.allowBasicWhileCharging=true;e.skillProfile.allowedWhileCharging=['岩盤の槍'];break;
    case 'E111':ch('重層結界',{kind:'barrier',targets:'self',rate:.1,turns:3,mp:5,maxUses:1,when:{unbuffedStat:'barrier'}});break;
    case 'E115': // K115 owns availability and the actual non-offensive result.
      ch('万象の終章',{kind:'passiveWait',targets:'self',mp:0,cooldown:0,weight:0,priority:1,maxUses:2,when:{}});break;
    case 'E123':ch('地殻の障壁',{maxUses:1});break;
    case 'E124':ch('天墜の一撃',{targets:2});break;
    case 'E126':ch('天雷の狙撃',{targets:1});break;
    case 'E127':remove(e,['天地の反転']);break;
    case 'E132':w('生命の夜明け',{selfHpAtMost:30});break;
  }
}

/** Individual design is separate from the generic 483-species table. 71 keys include boss variants. */
export function applyIndividualRedesign(run,enemies,star,{releaseOnly=false}={}) {
  for(const e of enemies) {
    const k=e.monsterId+'@'+(star??e.star??e.redesignBossStar);
    const individual=individualPlacements[k];
    if(!individual||releaseOnly&&!individualReleaseReady.has(individual.id)||!e.skillProfile?.skills||e.redesignIndividual===individual.id)continue;
    e.redesignIndividual=individual.id;
    if(e.redesignBossPlacement)continue; // placement-specific edits take priority
    addMissing(e,individual.restore);
    const ch=(n,p)=>change(e,n,p),w=(n,p)=>when(e,n,p);
    switch(individual.id) {
      case 'S01':ch('月獣の加護',{selector:'highestAttack',ordinary:true});w('月獣の加護',{targetAttackType:'magic'});break;
      case 'S02':ch('深淵の囁き',{selector:'highestMagic'});w('深淵の囁き・拡散',{fromRound:2});break;
      case 'S03':ch('深海の追牙',{ordinary:true,oncePerRound:true,effect:{powerIfHitTargetHasAny:{ailments:['poison','toxic'],multiplier:1.20}}});w('深海の追牙',{targetHasAny:['poison','toxic'],targetHas:undefined,afterPlayerCommandSinceAilment:true});break;
      case 'S04':w('深淵の瘴触手・残滓',{targetHas:'poison'});ch('深淵の瘴触手・残滓',{ailments:skillByName(e,'深淵の瘴触手・残滓')?.ailments?.filter(a=>a.id==='blind')});break;
      case 'S06':ch('雲上の癒光',{maxUses:1,priority:1});w('雲上の癒光',{targetHpAtMost:50});break;
      case 'S07':ch('星角の狙撃',{selector:'lowestHpRatio',ordinary:true,oncePerRound:true});w('星角の狙撃',{excludeSelfHitRound:true});break;
      case 'S10':ch('天獣の祝福',{selector:'highestPhysical',ordinary:true});w('天獣の祝福',{targetAttackType:'physical'});break;
      case 'S11':w('日輪の一閃',{targetHpAtMost:100});break;
      case 'S14':w('侵蝕の封印・拡散',{fromRound:2});ch('侵蝕の封印・拡散',{maxUses:1});break;
      case 'S15':ch('変異毒棘・残滓',{ailments:skillByName(e,'変異毒棘・残滓')?.ailments?.filter(a=>a.id==='blind')});break;
      case 'S16':w('侵蝕パルス・残滓',{targetHas:'weaken',targetLacks:undefined});ch('侵蝕パルス・残滓',{ailments:skillByName(e,'侵蝕パルス・残滓')?.ailments?.filter(a=>a.id==='poison')});break;
      case 'S18':ch('零界封縛・拡散',{maxUses:1});break;
      case 'S24':w('絡みつく腕',{targetLacks:'bind'});w('束ねた槍',{targetHas:'bind'});break;
      case 'S25':ch('隔膜の守り',{maxUses:1,ordinary:true});w('隔膜の守り',{excludeGuardReflect:true});break;
      case 'S40':w('閃光突き',{fromRound:1});break;
      case 'S41':ch('聖樹の庇護',{maxUses:1});w('聖樹の庇護',{targetHpAtMost:60,excludeEnemyIds:['map17_elgaia']});break;
      case 'S42': noStatus(e,'紋章の光');break;
      case 'S43':ch('金角の守り',{maxUses:1,ordinary:true});w('金角の守り',{excludeGuardReflect:true,targetAttackType:'magic'});break;
      case 'S45':ch('命の湧水',{maxUses:1,priority:1,targets:'otherEnemy'});w('命の湧水',{targetHpAtMost:50});break;
      case 'S47':ch('霜王の結界',{maxUses:1,priority:1,ordinary:true});w('霜王の結界',{targetHpBelow:100,unbuffedStat:'barrier'});break;
      case 'S48':ch('水鏡の狙撃',{selector:'highestMagic'});break;
      case 'S52':noStatus(e,'星屑散らし');break;
      case 'S54':ch('重殻の守り',{maxUses:1});break;
      case 'S55':ch('星間狙撃',{selector:'lowestHpRatio'});break;
      case 'S59':ch('恐怖の瞬き',{targets:1,ordinary:true,oncePerRound:true});w('恐怖の瞬き',{targetLacks:'fear'});break;
    }
  }
}
function only(options,name) {
  const match=options.filter(x=>x.skill.name===name);
  return match.length?match:options;
}
function omit(options,names) {return options.filter(x=>!names.includes(x.skill.name));}
function boost(options,name,power) {
  return options.map(x=>x.skill.name===name?{...x,skill:{...x.skill,power:x.skill.power*power}}:x);
}
function targetFrom(options,name,target) {
  return options.flatMap(x=>{
    if(x.skill.name!==name)return [x];
    return x.targets?.includes(target)?[{...x,targets:[target]}]:[];
  });
}
function targetedFollowup(b,e,options,setup,follow) {
  const hit=state(e).hits[setup];
  const isNext=hit&&hit.serial===state(e).serial;
  if(!isNext||!hit.landed)return options.filter(o=>o.skill.name!==follow||o.skill.basic);
  const candidates=targetFrom(options,follow,hit.target);
  return candidates.some(o=>o.skill.name===follow)?only(candidates.map(o=>o.skill.name===follow?{...o,skill:{...o.skill,redesignFollowup:true}}:o),follow):options.filter(o=>o.skill.name!==follow||o.skill.basic);
}
/** Call on the actual attack result; misses are kept separate from selected/attempted skills. */
export function recordRedesignEnemyHit(b,index,skill,target,{landed=false,damage=0}={}) {
  const e=b.enemies[index];
  if(!e?.redesignBossPlacement&&!e?.redesignIndividual)return;
  if(!skill?.name)return;
  extraCEnemyHit(b,index,skill,{landed});
  const s=state(e);
  const prev=s.hits[skill.name];
  // Keep first successful target for single-target follow-up records.
  if(prev&&prev.serial===s.serial&&prev.landed)return;
  if(landed)(s.hitsRound??={})[target]=b.round;
  s.hits[skill.name]={serial:s.serial,round:b.round,target,landed:Boolean(landed),damage,clock:b.redesignPlayerActions??0};
  if(['E039','E043'].includes(e.redesignBossPlacement)&&skill.name==='星爪'&&landed&&!s.tracking){
    s.tracking={target,round:b.round,initialAlive:activeFriends(b,index).length,used:false};
  }
}
// Actual successful application (not attempted rates); refreshing an ailment by
// another enemy transfers its source, even if an existing duration is retained.
export function recordBossEnemyStatus(b,index,skill,target,statusApplied=[]) {
  const a=b.allies[target];
  if(!a)return;
  for(const id of statusApplied)(a.redesignBossStatusOrigin??={})[id]=index;
  if(b.enemies[index]?.redesignBossPlacement==='E064'&&skill?.name==='竜息の氷縛'&&statusApplied.includes('freeze'))(state(b.enemies[index]).ownFreezeTargets??={})[target]=true;
}
/** Called at player/monster action boundaries before the next opportunity. */
export function reconcileBossStatusEnds(b){
  for(const [i,e] of b.enemies.entries()){
    if(e.redesignBossPlacement!=='E064'||!e.redesignBossState?.ownFreezeTargets)continue;
    const s=state(e);
    for(const t of Object.keys(s.ownFreezeTargets)){
      const a=b.allies[t];
      if(a?.statuses?.freeze&&a.redesignBossStatusOrigin?.freeze===i)continue;
      delete s.ownFreezeTargets[t];
      (s.freezeTruceUntil??={})[t]=b.round+1;
    }
  }
}
/** The next packet belongs to this same attack and never starts an action. */
export function bossChainTargets(b,index,skill,original,actual,eligible,targets,game){
  if(b.enemies[index]?.redesignBossPlacement!=='E108'||skill?.name!=='雷竜の咆哮'||targets.length!==1)return [];
  return eligible.filter(t=>t!==original&&t!==actual&&!targets.includes(t)&&game.party[t]?.hp>0);
}
export function recordRedesignPlayerHit(b,target,{element,magic,damage=0,landed=true}={}) {
  const e=b.enemies[target];
  if(!e?.redesignIndividual&&!e?.redesignBossPlacement)return;
  const s=state(e);
  s.received={element,magic,damage,landed,round:b.round};
  if(!landed&&e.redesignIndividual==='S35')s.gapPierce=true;
  if(landed&&damage>0) {
    if(e.redesignIndividual==='S26'&&damage>=e.maxHp*.25&&!s.milgaUsed)s.milgaReady=true;
    if(e.redesignIndividual==='S27'&&element==='ice')s.gilzaCold=true;
    if(e.redesignIndividual==='S50'&&magic&&!s.olmeaUsed)s.olmeaReady=true;
    if(e.redesignIndividual==='S56'&&['slash','pierce','blunt'].includes(element)&&!s.balgoaUsed)s.balgoaReady=true;
  }
}
export function individualChoicePolicy(b,index,options) {
  const e=b.enemies[index], s=state(e), id=e.redesignIndividual, r=b.round, n=s.last;
  switch(id){
    case 'S02': if(roundUsed(e,'深淵の囁き',r))return omit(options,['深淵の囁き・拡散']);if(roundUsed(e,'深淵の囁き・拡散',r))return omit(options,['深淵の囁き']);break;
    case 'S07':return options.flatMap(o=>{if(o.skill.name!=='星角の狙撃')return [o];const targets=o.targets.filter(t=>s.hitsRound?.[t]!==r);return targets.length?[{...o,targets}]:[];});
    case 'S06':return options.map(x=>x.skill.kind==='heal'&&b.enemies[x.friend]?.bounty?{...x,skill:{...x.skill,rate:Math.min(.05,x.skill.rate)}}:x);
    case 'S11':return e.buffs?.str&&n!=='日輪の一閃'?only(options,'日輪の一閃'):omit(options,['日輪の一閃']);
    case 'S14':{
      const prior=s.hits['侵蝕の封印'];
      if(!prior||prior.round!==r-1||prior.landed&&b.allies[prior.target]?.statuses?.seal)return omit(options,['侵蝕の封印・拡散']);
      return only(options,'侵蝕の封印・拡散');
    }
    case 'S15':return targetedFollowup(b,e,options,'変異毒棘','変異毒棘・残滓');
    case 'S18': if(!s.serial)return only(options,'零界封縛');if(!b.enemies.some(x=>x!==e&&!living(x)))return omit(options,['零界封縛・拡散']);break;
    case 'S24':return readyPreviousRound(e,'絡みつく腕',r)?only(options,'束ねた槍'):omit(options,['束ねた槍']);
    case 'S26':if(s.milgaReady&&!s.milgaUsed)return only(boost(options,'逆鱗砕き',1.2),'逆鱗砕き');break;
    case 'S27':if(n==='発火拳')return only(options,s.gilzaCold?'束ね拳':'爆炎の抱擁');break;
    case 'S28':return only(options,n==='水牙'?'岩殻突き':n==='岩殻突き'?'双頭の波':'水牙');
    case 'S29':return targetedFollowup(b,e,options,'裂時突き','断片の刃');
    case 'S30':if(roundUsed(e,'空間斬り',r))return omit(options,['永刻の波']);if(roundUsed(e,'永刻の波',r))return omit(options,['空間斬り']);break;
    case 'S36':{
      const partner=b.enemies.find(u=>living(u)&&u.redesignIndividual==='S35');
      const hit=partner?.redesignBossState?.hits?.['隙間抜け'];
      if(hit?.landed)return only(targetFrom(options,'虚ろな波動',hit.target),'虚ろな波動');
      break;
    }
    case 'S40':if(r===1&&!roundUsed(e,'閃光突き',r))return only(options,'閃光突き');return targetedFollowup(b,e,omit(options,['閃光突き']),'閃光突き','暁の角');
    case 'S42':return targetedFollowup(b,e,options,'氷紋の印','紋章の光');
    case 'S43':if(n==='金角の守り')return only(options,'大地の蹄');break;
    case 'S44':if(n==='霜羽の矢'&&!s.hits['霜羽の矢']?.landed)return only(omit(options,['氷羽の雨']),'白翼の閃光');break;
    case 'S50':if(s.olmeaReady&&!s.olmeaUsed)return only(options,'虚無の光輪');return omit(options,['虚無の光輪']);
    case 'S51':if(!used(e,'冥星'))return only(options,'冥星');if(!used(e,'星眼の光条'))return only(options,'星眼の光条');
      return s.hits['冥星']?.landed&&s.hits['星眼の光条']?.landed?only(options,'黒星の雨'):omit(options,['黒星の雨']);
    case 'S52':if(n==='雷胞子'&&s.hits[n]?.landed)return only(options,'星屑散らし');break;
    case 'S53':if(n==='暗弾')return only(options,'異孔の波動');break;
    case 'S56':if(s.balgoaReady&&!s.balgoaUsed)return only(boost(options,'重なる衝波',1.15),'重なる衝波');break;
    case 'S60':return options.map(x=>x.skill.name==='歪音'?{...x,skill:{...x.skill,conditionalAfterStatus:roundUsed(e,'歪音',r)?undefined:{ids:['fear'],multiplier:1.2}}}:x);
    case 'S61':{
      const hit=s.hits['狂い鐘'];
      if(hit?.round===r&&b.allies[hit.target]?.statuses?.confusion)return omit(options,['怯えの残響']);
      if(hit?.round===r-1)return options.flatMap(x=>x.skill.name==='狂い鐘'&&x.targets?.includes(hit.target)?(x.targets.filter(t=>t!==hit.target).length?[{...x,targets:x.targets.filter(t=>t!==hit.target)}]:[]):[x]);
      break;
    }
  }
  return options;
}

const prepAfter={
 E004:['門砕き','横薙ぎ',false], E017:['底渦大波','渦潮の頭突き',true], E022:['轟雷の翼','雷羽',true],
 E025:['潮翼の暴風','潮翼の切り返し',true], E026:['潮翼の暴風','潮翼の切り返し',true],
 E051:['自律王の電磁砲','自律核の槍',true], E056:['自律王の電磁砲','自律核の槍',true],
 E072:['千針天衝','穿ち角',true], E078:['葬送突撃','埋葬騎兵の守り',true], E083:['礁穿ちの突進','渦潮',false],
 E099:['渦巻く咆哮','峡風の跳躍',true], E107:['白銀の断時','氷の秒針',false],
 E112:['聖廊の白夜','星光の雨',false], E117:['大地の圧壊','岩盤の槍',false],
 E128:['日輪の裁き','暁天の突進',false], E129:['原初の大瀑布','獣王の鉄槌',true], E141:['永劫の大震撃','戦王の鉄拳',true],
};
const forceBasicAfter={
 E001:['鋭角突き'],E003:['鋭角突き'],E005:['花の祝福'],E006:['花の祝福'],E069:['胞殻の大突進'],
 E101:['疾風の急降下'],
};
const excludeSameRound={
 E023:['血潮の追牙','潮牙の薙ぎ'],E027:['血潮の追牙','潮牙の薙ぎ'],
 E030:['沈鐘の氷葬','闇弾の拡散'],E032:['沈鐘の氷葬','闇弾の拡散'],
 E037:['黒晶地震','黒晶の重撃'],E040:['黒晶地震','黒晶の重撃'],E065:['氷岩落とし','凍嶺の風息'],
 E085:['万槍貫き','槍の雨'],E091:['千刃の剣舞','双剣の舞'],E096:['開花の奔流','水の花弁'],
 E097:['圧水撃','熱水の波'],E100:['天雷の裁き','雷峰の槍'],E105:['時の崩落','停止の波'],E107:['凍刻の槍','氷雨'],
};
const basicAfterResolution=new Set(['E004','E010','E015','E022','E025','E026','E031','E068','E080','E107','E140','E141']);
const hardControls=new Set(['sleep','confusion','freeze','stun','petrify']);
function teamRecords(b,r) {
  let t=b.redesignBossRound;
  if(t?.round!==r) t={round:r,wide:0,principalWide:0,all:0,control:0,resolved:false};
  return t;
}
function familyLimit(b,index,options){
  const e=b.enemies[index],r=b.round,t=teamRecords(b,r),id=e.redesignBossPlacement;
  const resolving=t.resolved||b.enemies.some(u=>u.redesignCharge?.round===r);
  const initial=b.redesignBossInitialActions??b.enemies.reduce((sum,u)=>sum+(u.actionCount??1),0);
  return options.flatMap(o=>{
    let s=o.skill;
    if(s.kind==='charge'){
      if(!id||b.enemies.some(u=>u.redesignCharge)||(b.redesignBossLastResolution??-2)>=r-1)return [];
      if(id==='E002'&&(used(e,'井戸底の一撃')||used(e,'水脈の奔流')))return [];
      if(id==='E106'&&b.enemies.some(u=>Object.values(u.redesignBossState?.records??{}).some(x=>x.charge)))return [];
      if(id==='E113'){
        const a=e.redesignBossActor??0;
        if(r<2+3*a||b.enemies.some(u=>living(u)&&u.redesignBossPlacement===id&&u.redesignBossActor<a&&!used(u,['焔天の大書','氷河の大書','轟雷の大書'][u.redesignBossActor])))return [];
      }
      if(id==='E089'&&(e.redesignBossActor??0)===1&&b.enemies.some(u=>living(u)&&u.redesignBossActor===0&&!used(u,'日輪の審判')))return [];
      if(id==='E139'&&(e.redesignBossActor??0)===1&&b.enemies.some(u=>living(u)&&u.redesignBossActor===0&&!used(u,'紅蓮の大太刀')))return [];
      return [o];
    }
    if(category(s)&&s.ailments?.some(a=>hardControls.has(a.id))&&t.control>=1) {
      if(!s.basic)return [];
      o={...o,skill:{...s,ailments:s.ailments.filter(a=>!hardControls.has(a.id))}};s=o.skill;
    }
    if(strong(s)&&(resolving||(b.redesignBossStrongRounds?.[index]===r))&&!extraDCanReply(b,e,s)&&!(id==='E123'&&s.name==='衛兵の盾撃'&&state(e).lastResolvedRound===r&&!roundUsed(e,s.name,r))){
      const setup=({'E019':{'裂風の急降下':'裂風の爪突き'},'E049':{'歯輪の大切断':'歯輪の切刃'},'E054':{'歯輪の大切断':'歯輪の切刃'},'E091':{'千刃の剣舞':'幻鏡斬'}}[id]??{})[s.name];
      const hit=setup?state(e).hits[setup]:null;
      const carva=id==='E116'&&s.name===(state(e).lastCarvaSwitch==='皇角の一刺し'?'灼熱の大突進':'皇角の一刺し');
      const chargedSpear=id==='E117'&&s.name==='岩盤の槍'&&e.redesignCharge;
      if(!chargedSpear&&(resolving||!carva&&(!hit?.landed||hit.serial!==state(e).serial)))return [];
    }
    if(s.kind==='attack'&&(wide(s)||id==='E108'&&s.name==='雷竜の咆哮')) {
      const capped=resolving||(s.targets==='all'&&t.all>=1)
        ||(id&&t.principalWide>=2)||(id&&e.redesignBossWideRound===r)
        ||((e.redesignBossStar===1||initial>=6)&&r===1&&t.wide>=1);
      if(capped)return s.basic?[{...o,skill:{...s,targets:1,power:Math.min(1,s.power),mp:0}}]:[];
    }
    return [o];
  });
}
const remainingSlots=(b,index)=>Array.isArray(b.queue)?b.queue.filter(u=>u.side==='enemy'&&u.i===index).length:null;
function firstSlot(b,index) {
  const e=b.enemies[index],left=remainingSlots(b,index);
  return left===null?state(e).round!==b.round:left===(e.actionCount??1)-1;
}
function finalSlot(b,index) {
  const e=b.enemies[index],left=remainingSlots(b,index);
  return left===null?state(e).round===b.round&&state(e).roundCount===(e.actionCount??1)-1:left===0;
}
const nextRoundAfter=(u,name,r)=>lastRound(u,name)===r-1;
function basicSingle(options) {
  return options.filter(o=>o.skill.basic).map(o=>({...o,skill:{...o.skill,targets:1}}));
}
function bossSpecific(b,index,options){
  const e=b.enemies[index],id=e.redesignBossPlacement,s=state(e),r=b.round;
  const names=prepAfter[id], alive=activeFriends(b,index), ratio=e.hp/e.maxHp*100;
  if(names) {
    const [charge,pre,prior,count=1]=names;
    if(used(e,pre)<count||(prior&&!readyPreviousRound(e,pre,r)))options=omit(options,[charge]);
  }
  if(forceBasicAfter[id]?.includes(s.last))options=options.filter(o=>o.skill.basic);
  const ex=excludeSameRound[id];
  if(ex){
    if(roundUsed(e,ex[0],r))options=omit(options,[ex[1]]);
    if(roundUsed(e,ex[1],r))options=omit(options,[ex[0]]);
  }
  if(basicAfterResolution.has(id)&&id!=='E068'&&s.resolvedSerial!=null&&s.resolvedSerial===s.serial)options=options.filter(o=>o.skill.basic);
  switch(id){
    case 'E002': if(alive.length>=2||ratio>70)options=omit(options,['水脈の奔流']);else options=omit(options,['井戸底の一撃']);break;
    case 'E005':case 'E006':
      if(r===1&&alive.length>=3)return only(options,'花風').filter(o=>o.skill.name==='花風');
      if(alive.length>2)options=omit(options,['花園の旋風']);
      if(roundUsed(e,'花の祝福',r))options=omit(options,['花園の旋風']);break;
    case 'E007':if(!e.buffs?.str)options=omit(options,['谷砕きの薙ぎ払い']);break;
    case 'E008':if(alive.length)options=omit(options,['城門の断撃']);else options=omit(options,['重甲の構え']);break;
    case 'E009':if(alive.length>2||ratio>55||r<3) options=omit(options,['夜冠の奔流']);if(!used(e,'王墓砕き'))options=omit(options,['夜冠の奔流']);break;
    case 'E010':if(!record(e,'骨鐘の重槌').resolved)options=omit(options,['決戦の構え']);break;
    case 'E011':if(ratio<=50)options=omit(options,['冥燭の夜']);break;
    case 'E012':if(roundUsed(e,'墓灯刈り・前兆',r))options=omit(options,['墓灯刈り・前兆']);if(s.last==='墓灯刈り・前兆'&&!options.some(o=>o.skill.name==='墓灯刈り'))return only(options,'骨灯の一撃');break;
    case 'E013':if(e.redesignCover||roundUsed(e,'空鎧の盾',r)||!used(e,'剣の一閃'))options=omit(options,['重刃の一撃']);break;
    case 'E014':case 'E016':
      if(r!==2)options=omit(options,['晶殻落とし']);
      if(!s.lastResolvedRound||r<=s.lastResolvedRound)options=omit(options,['薙ぎ払い斬撃']);
      break;
    case 'E017':
      if(lastRound(e,'底渦大波')!==r&&lastRound(e,'渦潮の頭突き')!==r-1)options=omit(options,['底渦大波']);
      if(s.lastResolvedRound&&r===s.lastResolvedRound+1)return basicSingle(options);
      break;
    case 'E018':{
      if(!e.buffs?.spd||!nextRoundAfter(e,'追い風',r)||!firstSlot(b,index))options=omit(options,['嵐の翼']);
      if((r===1||r===3)&&finalSlot(b,index)&&!used(e,'嵐の翼'))return only(options,'追い風');
      options=omit(options,['追い風']);break;
    }
    case 'E019':if(s.followupRound===r)return omit(options,['裂風の急降下']);return targetedFollowup(b,e,options,'裂風の爪突き','裂風の急降下');
    case 'E020':if(!nextRoundAfter(e,'樹皮の鎧',r)||used(e,'樹皮の鎧・大技')||s.armorDecided)options=omit(options,['樹皮の鎧・大技']);
      else if(!e.buffs?.def&&firstSlot(b,index))return basicSingle(options);
      else if(firstSlot(b,index))return only(options,'樹皮の鎧・大技');
      else options=omit(options,['樹皮の鎧・大技']);break;
    case 'E021':if(!record(e,'森王の震撃').resolved||roundUsed(e,'決戦の構え',r)||roundUsed(e,'森王の震撃・決戦',r))options=omit(options,['決戦の構え','森王の震撃・決戦']);break;
    case 'E023':case 'E027':if(s.last==='血潮の追牙・前兆'&&!options.some(o=>o.skill.name==='血潮の追牙'))return only(options,'潮牙の連撃');break;
    case 'E024':if(r<2||roundUsed(e,'珊瑚槌崩し・決戦',r))options=omit(options,['珊瑚槌崩し']);
      if(roundUsed(e,'珊瑚槌崩し',r))options=omit(options,['珊瑚槌崩し・決戦']);break;
    case 'E029':{
      const hit=s.hits['沈都の鎮魂'];
      if(hit&&hit.serial===s.serial&&hit.landed){
        const base=options.find(o=>o.skill.name==='闇弾');
        if(base?.targets?.includes(hit.target)&&b.allies[hit.target]?.statuses?.curse)
          return [{...base,skill:{...base.skill,targets:1,selector:'recordedTarget',conditionalAfterStatus:{ids:['curse'],multiplier:1.20}},targets:[hit.target,...base.targets.filter(t=>t!==hit.target)]}];
        return only(options,'闇弾');
      }
      if(roundUsed(e,'沈都の鎮魂',r))options=omit(options,['沈都の鎮魂・決戦']);
      break;
    }
    case 'E030':case 'E032':if(s.last==='沈鐘の氷葬')return only(options,'闇弾');if(lastRound(e,'闇弾の拡散')!==r-1||s.round===r)options=omit(options,['沈鐘の氷葬']);else if(options.some(o=>o.skill.name==='沈鐘の氷葬'))return only(options,'沈鐘の氷葬');break;
    case 'E031':if(s.resolvedSerial!=null&&s.resolvedSerial===s.serial)return basicSingle(options);if((s.lightAttackCount??0)<2)options=omit(options,['月潮の天雷']);break;
    case 'E034':if(s.lastResolvedRound&&r<=s.lastResolvedRound+1)options=options.flatMap(o=>wide(o.skill)?o.skill.basic?[{...o,skill:{...o.skill,targets:1}}]:[]:[o]);break;
    case 'E037':case 'E040':if(roundUsed(e,'黒晶の重撃',r))options=omit(options,['黒晶の重撃']);break;
    case 'E039':case 'E043':{
      const mark=s.tracking;
      if(mark&&!mark.used&&mark.round===r-1&&firstSlot(b,index)&&!e.statuses?.bind&&alive.length>=mark.initialAlive){
        const track=options.find(o=>o.skill.name==='星爪の光陣'&&o.targets?.includes(mark.target));
        if(track)return [{...track,skill:{...track.skill,showTarget:false,selector:'recordedTarget'},targets:[mark.target,...track.targets.filter(t=>t!==mark.target)]}];
        return only(omit(options,['星爪の光陣']),'星爪');
      }
      if(mark&&!mark.used&&mark.round===r-1&&firstSlot(b,index))return only(omit(options,['星爪の光陣']),'星爪');
      options=omit(options,['星爪の光陣']);break;
    }
    case 'E044':{
      if(r===2&&finalSlot(b,index)&&!used(e,'星門の障壁'))return only(omit(options,['星門の障壁・大技']),'星門の障壁');
      options=omit(options,['星門の障壁']);
      if(nextRoundAfter(e,'星門の障壁',r)&&firstSlot(b,index)&&!used(e,'星門の障壁・大技')){
        const power=(s.armorBroken||!e.buffs?.def)?0.75:s.thunderWeak?0.9375:1.25;
        return only(options.map(o=>o.skill.name==='星門の障壁・大技'?{...o,skill:{...o.skill,power}}:o),'星門の障壁・大技');
      }
      options=omit(options,['星門の障壁・大技']);break;
    }
    case 'E049':case 'E054':return targetedFollowup(b,e,options,'歯輪の切刃','歯輪の大切断');
    case 'E053':case 'E057':if(roundUsed(e,'侵蝕の断罪・前兆',r))options=omit(options,['侵蝕の断罪・前兆']);if(s.last==='侵蝕の断罪・前兆'&&!options.some(o=>o.skill.name==='侵蝕の断罪'))return only(options,'牽制の斬撃');break;
    case 'E058':
      if(nextRoundAfter(e,'城核障壁',r)&&firstSlot(b,index)&&!used(e,'城核障壁・大技')){
        if(e.buffs?.def)return only(options,'城核障壁・大技');
        return basicSingle(options);
      }
      options=omit(options,['城核障壁・大技']);break;
    case 'E063':if(b.allies.some(a=>a.statuses?.freeze))options=omit(options,['氷原の猛襲']);break;
    case 'E064':{
      reconcileBossStatusEnds(b);
      if(b.allies.some(a=>a.statuses?.freeze))options=omit(options,['蒼氷の大咆哮']);
      if(s.lastResolvedRound===r)options=omit(options,['蒼氷の散弾']);
      options=options.flatMap(o=>{
        if(o.skill.name!=='竜息の氷縛')return [o];
        const targets=o.targets?.filter(t=>!b.allies[t]?.statuses?.freeze&&(s.freezeTruceUntil?.[t]??0)<r)??[];
        return targets.length?[{...o,targets}]:[];
      });
      break;
    }
    case 'E065':if(!record(e,'白嶽の地鳴り').resolved)options=omit(options,['凍嶺の風息']);break;
    case 'E068':if(s.resolvedSerial!=null&&s.resolvedSerial===s.serial)return only(options,'武王の旋回打');break;
    case 'E071':if(b.allies.some(a=>a.statuses?.confusion))options=omit(options,['夢惑いの鱗粉','夢境の大嵐']);break;
    case 'E076':if(options.some(o=>o.skill.name==='鍵束の影'))return only(options,'鍵束の影');break;
    case 'E077':if(options.some(o=>o.skill.name==='塩骸の葬列'))return only(options,'塩骸の葬列');break;
    case 'E078':if(!e.buffs?.barrier)options=omit(options,['葬送突撃']);break;
    case 'E079':if(r===2&&firstSlot(b,index)&&!used(e,'石化の眼差し'))return only(options,'石化の眼差し');
      options=omit(options,['石化の眼差し']);if(r<=2)options=omit(options,['大地の咆哮']);if(b.allies.some(a=>a.statuses?.petrify))return only(omit(options,['大地の咆哮']),'石の牙');break;
    case 'E081':if(s.last==='潮甲の構え')return e.buffs?.barrier?only(options,'大潮崩し'):only(omit(options,['大潮崩し']),'潮撃');options=omit(options,['大潮崩し']);break;
    case 'E082':options=options.flatMap(o=>o.skill.name==='荒波一刀'?o.targets?.some(t=>b.allies[t]?.statuses?.bleed)?[{...o,targets:o.targets.filter(t=>b.allies[t]?.statuses?.bleed)}]:[]:[o]);break;
    case 'E085':if(lastRound(e,'螺旋の突き')!==r-1)options=omit(options,['万槍貫き']);break;
    case 'E091':return targetedFollowup(b,e,options,'幻鏡斬','千刃の剣舞');
    case 'E093':
      if(e.redesignBossInitialAllies?.length)options=omit(options,['甲殻の構え']);
      if(r===1&&firstSlot(b,index)&&e.redesignBossInitialAllies?.length)return only(options,'大鋏の護り');
      if(e.redesignCover||(!used(e,'甲殻の構え')&&!used(e,'大鋏の護り')&&alive.length))options=omit(options,['外殻の大波']);break;
    case 'E094':if(roundUsed(e,'脈流砲',r))options=omit(options,['怒涛の逆流']);if(e.redesignCharge||s.lastResolvedRound===r)return only(options,'水槍');break;
    case 'E089':
      if(!alive.length){const wanted=e.redesignBossActor===0?'白日の光':'月の氷槍';return only(options.filter(o=>o.skill.basic||o.skill.name===wanted),wanted);}
      if(e.redesignBossActor===0&&e.redesignCover)options=omit(options,['日輪の審判']);
      break;
    case 'E099':{
      const jump=lastRound(e,'峡風の跳躍');
      if(jump&&(r===jump||r===jump+1)||e.redesignCharge||s.lastResolvedRound===r)options=omit(options,['疾風の乱爪']);
      if(jump&&r===jump+1&&!roundUsed(e,'風牙',r))return only(options,'風牙');
      if(jump&&r===jump+1&&roundUsed(e,'風牙',r))return only(options,'渦巻く咆哮');
      options=omit(options,['渦巻く咆哮']);break;
    }
    case 'E100':
      if(used(e,'雷雲')&&lastRound(e,'雷雲')===r-1&&!roundUsed(e,'天雷の裁き',r))return only(omit(options,['雷峰の槍']),'天雷の裁き');
      options=omit(options,['天雷の裁き']);break;
    case 'E107':
      if(s.last!=='氷の秒針')options=omit(options,['白銀の断時']);
      break;
    case 'E101':if(r===1&&firstSlot(b,index))return only(options,'雷爪');if(s.last==='疾風の急降下')return only(options,'雷爪');if(options.some(o=>o.skill.name==='疾風の急降下'))return only(omit(options,['風裂き']),'疾風の急降下');break;
    case 'E102':if(!e.buffs?.def||!used(e,'太古の構え')){options=omit(options,['峡谷崩し']);if(used(e,'太古の構え')&&!used(e,'峡谷崩し'))return only(options,'石槌の一撃');}break;
    case 'E104':if(s.followupRound===r)options=omit(options,['連続放電']);return targetedFollowup(b,e,options,'秒針の狙撃','電撃銃');
    case 'E045':
      if(e.redesignSpecial?.phase===2)return only(options,'天蓋の星嵐・決戦');
      if(ratio<=55&&ratio>45&&options.some(o=>o.skill.name==='決戦の構え'))return only(options,'決戦の構え');
      break;
    case 'E047':
      if(e.redesignSpecial?.phase===2)return only(options,'原鱗の牙');
      if(s.lastResolvedRound===r)options=omit(options,['薙ぎ払い打撃']);
      if(ratio<=55&&ratio>40&&options.some(o=>o.skill.name==='決戦の構え'))return only(options,'決戦の構え');
      break;
    case 'E048':
      if(e.redesignSpecial?.phase===2){
        if(s.last==='打撃の重撃'||roundUsed(e,'打撃の重撃',r))return only(options,'炉喰いの頭突き');
        return only(options,'打撃の重撃');
      }
      if(!s.lastResolvedRound||r<s.lastResolvedRound)options=omit(options,['薙ぎ払い斬撃']);
      break;
    case 'E050':
      if(e.redesignSpecial?.phase===2)return only(options,'炉心暴走・決戦');
      if(ratio<=55&&ratio>40&&options.some(o=>o.skill.name==='決戦の構え'))return only(options,'決戦の構え');
      break;
    case 'E061':
      if(e.redesignSpecial?.phase===2){
        if(e.redesignSpecial.memoryCount>0)return only(options,'魔弾');
        if(ratio<=40)return only(options,'零界の終焉・決戦');
      }
      if(ratio<=55&&ratio>50&&options.some(o=>o.skill.name==='決戦の構え'))return only(options,'決戦の構え');
      break;
    case 'E070':{
      const last=e.redesignSpecial?.lastSummonRound??0;
      if(last>0&&r>=last&&r<=last+1)return only(options,'風の扇');
      break;
    }
    case 'E075':{
      const last=e.redesignSpecial?.lastSummonRound??0;
      if(last>0&&r===last+1)options=omit(options,['猛毒の王冠','樹海の鳴動']);
      break;
    }
    case 'E084':
      if(e.redesignSpecial?.phase===2){
        if(used(e,'深潮の奔流')>=2||(e.skillUses?.[skillByName(e,'深潮の奔流')?.id]??0)>=2)return only(options,'逆巻く潮');
        const wanted=['深潮の奔流','逆巻く潮'][(e.redesignSpecial.sequenceCursor??0)%2];
        return options.some(o=>o.skill.name===wanted)?only(options,wanted):only(options,'水竜の息');
      }
      break;
    case 'E090':{
      const last=e.redesignSpecial?.lastSummonRound??0;
      if(last&&r<=last+1)return only(options,'王の光');
      if(last&&r>last+1&&e.buffs?.mag)return only(options,'王樹の光芒');
      break;
    }
    case 'E096':
      if(e.redesignSpecial?.phase===2){
        const wanted=(e.skillUses?.[skillByName(e,'開花の奔流')?.id]??0)>=2?'水の花弁':['開花の奔流','水の花弁'][(e.redesignSpecial.sequenceCursor??0)%2];
        return options.some(o=>o.skill.name===wanted)?only(options,wanted):only(options,'培養液');
      }
      break;
    case 'E095':
      if(s.last==='捕食'||e.redesignSpecial?.predationBoost?.count>0)return only(options.filter(o=>o.skill.basic||o.skill.name==='捕食の牙'),'捕食の牙');
      break;
    case 'E097':
      if(e.redesignSpecial?.phase===2){
        if(!used(e,'融合の業火')&&firstSlot(b,index)&&r>=2)return only(options,'融合の業火');
        return only(options,'火炎の腕');
      }
      break;
    case 'E114':{
      const cover=b.enemies.find(u=>living(u)&&u.redesignSummoner===index&&u.redesignSummonEffect==='cover');
      if(cover)options=omit(options,['抹消の雷砲']);
      const last=e.redesignSpecial?.lastSummonRound??0;
      if(last&&r>=last+1&&!cover&&!s.coverExitBasicDone&&!used(e,'抹消の雷砲'))return only(options,'電撃弾');
      break;
    }
    case 'E121':
      if(e.redesignSpecial?.phase===2){
        if(s.lastResolvedRound===r)return only(options,'炎竜の息吹');
        const wanted=['紅蓮の咆哮','火竜の豪雨'][(e.redesignSpecial.sequenceCursor??0)%2];
        return options.some(o=>o.skill.name===wanted)?only(options,wanted):only(options,'炎竜の息吹');
      }
      break;
    case 'E133':{
      const last=e.redesignSpecial?.lastSummonRound??0;
      if(last&&r===last+1)options=omit(options,['死兵の進撃']);
      break;
    }
    case 'E142':
      if(s.last==='捕食'||e.redesignSpecial?.predationBoost?.count>0)return only(options,'異星の牙');
      break;
    case 'E144':
      if(s.lastResolvedRound===r)options=omit(options,['星核の放電']);
      break;
    case 'E067':
      if(e.redesignSpecial?.phase===2)return only(options,'氷冠の急襲');
      break;
    case 'E072':
      if(e.redesignSpecial?.phase===2){
        if(roundUsed(e,'穿ち角',r)||e.redesignBossWideRound===r)return only(options,'皇槍');
        return only(options,'双槍');
      }
      if(lastRound(e,'穿ち角')!==r-1)options=omit(options,['千針天衝']);
      break;
    case 'E073':
      if(roundUsed(e,'圧縮水槌',r))options=omit(options,['しぶき払い']);
      if(roundUsed(e,'しぶき払い',r))options=omit(options,['圧縮水槌']);
      break;
    case 'E086':
      if(roundUsed(e,'偽りの姿',r))options=omit(options,['鏡膜の波']);
      if(roundUsed(e,'鏡膜の波',r))options=omit(options,['偽りの姿']);
      if(e.redesignSpecial?.phase===2){
        if(s.last==='鏡膜打ち'&&!roundUsed(e,'鏡膜の波',r)&&!roundUsed(e,'偽りの姿',r))return only(options,'鏡膜の波');
        return only(options,'鏡膜打ち');
      }
      break;
    case 'E087':
      if(roundUsed(e,'氷柱の槍',r))options=omit(options,['凍れる飛沫']);
      if(roundUsed(e,'凍れる飛沫',r))options=omit(options,['氷柱の槍']);
      break;
    case 'E103':
      if(e.redesignSpecial?.phase===2)return only(options,'竜巻の牙');
      if(s.lastResolvedRound===r)options=omit(options,['風の刃']);
      break;
    case 'E112':
      if(e.redesignSpecial?.phase===2)return only(options,'天光の咆哮');
      break;
    case 'E120':
      if(e.redesignSpecial?.phase===2){
        if(roundUsed(e,'溶岩の角',r))return only(options,'炉殻突進');
        return only(options,'灼熱の羽音');
      }
      break;
    case 'E130':
      if(e.redesignCharge)return only(options,'霜王の牙');
      if(e.redesignSpecial?.phase===2){
        if(s.last==='凍土の爪'||roundUsed(e,'凍土の爪',r))return only(options,'霜王の牙');
        return only(options,'凍土の爪');
      }
      break;
    case 'E132':
      if(e.redesignSpecial?.phase===2)return only(options,'創生の根');
      break;
    case 'E137':
      if(e.redesignSpecial?.phase===2){
        if(!used(e,'終焉の刻')){
          if(options.some(o=>o.skill.name==='終焉の刻')||s.phase2FirstRound==null||r===s.phase2FirstRound)return only(options.filter(o=>o.skill.basic||o.skill.name==='終焉の刻'),'終焉の刻');
        }
        if(s.lastResolvedRound===r)options=omit(options,['虚空薙ぎ']);
      }else return only(options,'滅界の黒刃');
      break;
    case 'E145':
      if(e.redesignSpecial?.phase===2){
        if(!used(e,'無涯の星蝕'))return only(options.filter(o=>o.skill.basic||o.skill.name==='無涯の星蝕'),'無涯の星蝕');
        if(!s.lastResolvedRound||r<=s.lastResolvedRound)options=omit(options,['星海の吐息']);
        return only(options,'星海の吐息');
      }else return only(options,'無色の閃光');
      break;
    case 'E088':
      if(e.redesignReflect)return only(options,'闇の火');
      break;
    case 'E092':
      if(e.redesignCharge||!record(e,'天地裂鏡斬').resolved)options=omit(options,['王の薙ぎ払い']);
      break;
    case 'E126':
      if(e.redesignSpecial?.reflectionBrokenRound===r)return only(options,'雷角撃');
      break;
    case 'E127':
      if([1,2,4].includes(r)||e.redesignReflect)return only(options,'裏界の拳');
      {
        const wanted=s.lastGateAttack==='門守の圧壊'?'虚空の波':'門守の圧壊';
        return only(options.filter(o=>o.skill.basic||o.skill.name===wanted),wanted);
      }
    case 'E136':
      if(s.fadingLight)options=options.map(o=>o.skill.kind==='attack'&&o.skill.targets===1&&o.skill.name!=='灯火の葬列'?
        {...o,skill:{...o.skill,power:o.skill.power*1.25,redesignFadingLight:true}}:o);
      break;
    case 'E138':
      if(e.redesignSpecial?.revivedRound!=null&&r<=e.redesignSpecial.revivedRound+1){
        options=omit(options,['陣崩し']);
        if(r===e.redesignSpecial.revivedRound+1&&firstSlot(b,index))return only(options,'不滅の刃');
      }
      break;
    case 'E108':
      if(roundUsed(e,'雷竜の咆哮',r))options=omit(options,['連鎖雷']);
      if(roundUsed(e,'連鎖雷',r))options=omit(options,['雷竜の咆哮']);
      break;
    case 'E113':{
      const a=e.redesignBossActor??0;
      if(!alive.length){
        const wanted=['炎章の槍','氷の槌','雷章の狙撃'][a];
        return only(options.filter(o=>o.skill.basic||o.skill.name===wanted),wanted);
      }
      if(a===1){
        const possible=b.enemies.map((u,j)=>({u,j})).filter(({u,j})=>j!==index&&living(u)&&u.redesignBossPlacement===id&&!used(u,['焔天の大書','氷河の大書','轟雷の大書'][u.redesignBossActor]));
        const current=possible.find(({u})=>u.redesignCharge)??possible.sort((x,y)=>x.u.redesignBossActor-y.u.redesignBossActor)[0];
        if(current)options=options.map(o=>o.skill.name==='氷章の庇護'?{...o,friend:current.j}:o);
        else options=omit(options,['氷章の庇護']);
      }
      if(a===2&&(teamRecords(b,r).resolved||b.enemies.some(u=>u.redesignBossPlacement===id&&u.redesignCharge?.round===r)))options=omit(options,['雷章の狙撃']);
      break;
    }
    case 'E109':{
      const mark=s.orvasMark,charge=options.find(o=>o.skill.name==='時空断ち');
      if(mark?.phase==='marked'&&mark.round===r-1&&charge){
        const originalAlive=charge.targets?.includes(mark.target);
        return [{...charge,skill:{...charge.skill,targets:originalAlive?Math.min(2,charge.targets.length):1,selector:'recordedTarget',showTarget:true},targets:originalAlive?[mark.target,...charge.targets.filter(t=>t!==mark.target)]:charge.targets}];
      }
      return omit(options,['時空断ち']);
    }
    case 'E111':
      if(!e.buffs?.barrier)options=omit(options,['結界の破片']);
      if(s.barrierBrokenRound===r)return only(options,'結界の矢');
      break;
    case 'E116':{
      const wanted=s.lastCarvaSwitch==='皇角の一刺し'?'灼熱の大突進':'皇角の一刺し';
      if(options.some(o=>o.skill.name===wanted))return only(options,wanted);
      const wait=options.filter(o=>o.skill.basic||o.skill.name==='鋼角乱舞'&&s.lastCarvaSwitchRound!==r);
      return wait;
    }
    case 'E117':
      if(e.redesignCharge)return only(options,'岩盤の槍');
      if(s.last!=='岩盤の槍')options=omit(options,['大地の圧壊']);
      break;
    case 'E118':{
      if(b.allies.some(a=>a.statuses?.burn))options=omit(options,['焼尽の焔']);
      if(!s.lastResolvedRound||s.lastResolvedRound!==r){
        const hot=options.find(o=>o.skill.name==='焦蝕の火種'&&o.targets?.some(t=>b.allies[t]?.statuses?.burn&&b.allies[t]?.redesignBossStatusOrigin?.burn===index));
        if(hot&&s.burnBonusRound!==r)return [{...hot,targets:hot.targets.filter(t=>b.allies[t]?.statuses?.burn&&b.allies[t]?.redesignBossStatusOrigin?.burn===index),skill:{...hot.skill,power:hot.skill.power*1.2,redesignBurnBonus:true}}];
      }
      break;
    }
    case 'E122':if(alive.length&&r<4)options=omit(options,['天地崩落']);break;
    case 'E123':
      if(!(e.buffs?.barrier?.[0]>0))options=omit(options,['崩山の重圧']);
      if(s.lastResolvedRound===r&&!roundUsed(e,'衛兵の盾撃',r))return only(options,'衛兵の盾撃');
      if(!s.lastResolvedRound)options=omit(options,['衛兵の盾撃']);
      break;
    case 'E124':
      if(s.lastResolvedRound===r)options=omit(options,['石段崩し']);
      if(e.redesignPassiveState?.effects?.D04){
        const lastWide=s.lastResolvedRound===r||s.lastAttackTargets===2;
        const attacks=options.filter(o=>o.skill.kind==='attack'&&(lastWide?!wide(o.skill):wide(o.skill)));
        const charges=options.filter(o=>o.skill.kind==='charge');
        if(charges.length&&!lastWide)return charges;
        if(attacks.length)return attacks;
      }
      break;
    case 'E135':if(alive.length)options=omit(options,['暗黒の天蓋']);break;
    case 'E140':if(s.lastSingleRound!==r-1)options=omit(options,['山割り']);break;
    case 'E141':if(lastRound(e,'戦王の鉄拳')!==r-1)options=omit(options,['永劫の大震撃']);break;
    case 'E143':{
      const hit=s.hits['狙い突き'];
      if(hit?.landed&&hit.serial===s.serial&&!options.some(o=>o.skill.name==='刺針'&&o.targets?.includes(hit.target)))return only(options,'針の雨');
      return targetedFollowup(b,e,options,'狙い突き','刺針');
    }
  }
  return options;
}
/** Refine the normal V2 candidate list without spending MP, randomness or usage. */
export function bossChoicePolicy(b,index,options,{individualPolicy=individualChoicePolicy}={}) {
  const e=b.enemies[index];
  if(!e.redesignBossBattle&&!e.redesignIndividual)return options;
  if(e.redesignBossBattle)options=familyLimit(b,index,options);
  if(e.redesignBossBattle==='E009'&&!e.redesignBossPlacement)return extraCChoice(b,index,options)??options;
  if(!e.redesignBossPlacement){
    if(e.redesignBossBattle==='E002'&&e.monsterId==='cave_bat'&&!used(e,'洞鳴きの癒し')){
      const i=b.enemies.findIndex(u=>living(u)&&u.redesignBossPlacement==='E002');
      const heal=options.find(o=>o.skill.name==='洞鳴きの癒し');
      if(i>=0&&heal&&b.enemies[i].hp/b.enemies[i].maxHp*100<=(heal.skill.when?.targetHpAtMost??55)&&!b.enemies[i].statuses?.curse)
        return [{...heal,friend:i}];
    }
    return e.redesignIndividual?individualPolicy(b,index,options):options;
  }
  const extraD=extraDChoice(b,index,options);if(extraD!==null)return extraD;
  const extraB=extraBChoice(b,index,options);if(extraB!==null)return extraB;
  const extraA=extraAChoice(b,index,options);if(extraA!==null)return extraA;
  const extraC=extraCChoice(b,index,options);if(extraC!==null)return extraC;
  options=bossSpecific(b,index,options);
  const s=state(e),r=b.round;
  // Opening arrows are normal action slots, not extra attacks. If a candidate is
  // unavailable, selection falls back to the legal pool rather than forcing it.
  if(r===1&&e.redesignSpecial?.phase!==2) {
    const opening=e.redesignBossOpening??[],left=remainingSlots(b,index),slot=left===null?(s.round===r?(s.roundCount??0):0):Math.max(0,(e.actionCount??1)-1-left);
    if(slot<opening.length)return only(options,opening[slot]);
  }
  const charge=options.filter(o=>o.skill.kind==='charge');
  if(charge.length)return charge;
  const support=options.filter(o=>['heal','cover','barrier','buff'].includes(o.skill.kind)&&o.skill.priority>0);
  if(support.length)return support;
  const special=options.filter(o=>!o.skill.basic&&o.skill.priority>0);
  if(special.length)return special;
  const immediate=options.filter(o=>strong(o.skill));
  return immediate.length?immediate:options;
}
/** Record only at actual spend/resolution (once for a multi-target action). */
export function recordBossChoice(b,index,skill,{charge=false}={}) {
  extraBRecordChoice(b,index,skill,{charge});
  const e=b.enemies[index];
  if(!e?.redesignBossBattle&&!e?.redesignIndividual)return;
  const s=state(e),r=b.round;
  extraCRecord(b,index,skill,{charge});
  if(charge){
    s.lastResolvedRound=r;s.resolvedSerial=s.serial;
    if(skill?.name)(s.records[skill.name]??={}).resolved=true;
    b.redesignBossLastResolution=r;
    const t=teamRecords(b,r);t.resolved=true;b.redesignBossRound=t;
    return;
  }
  if(!skill)return;
  const n=skill.name;
  extraARecordChoice(b,index,skill,{charge});
  s.serial=(s.serial??0)+1;s.roundCount=s.round===r?(s.roundCount??0)+1:1;s.round=r;
  if(e.redesignBossPlacement==='E137'&&e.redesignSpecial?.phase===2)s.phase2FirstRound??=r;
  if(e.redesignBossPlacement==='E114'&&n==='電撃弾'&&e.redesignSpecial?.lastSummonRound>0&&r>e.redesignSpecial.lastSummonRound&&!b.enemies.some(u=>living(u)&&u.redesignSummoner===index&&u.redesignSummonEffect==='cover'))s.coverExitBasicDone=true;
  if(skill.redesignFollowup)s.followupRound=r;
  if(s.tracking&&!s.tracking.used&&s.tracking.round<r)s.tracking.used=true;
  if(s.orvasMark?.phase==='marked'&&s.orvasMark.round+1<r)delete s.orvasMark;
  s.last=n;
  if(e.redesignBossPlacement==='E127'&&['門守の圧壊','虚空の波'].includes(n))s.lastGateAttack=n;
  if(e.redesignBossPlacement==='E116'&&['皇角の一刺し','灼熱の大突進'].includes(n)){s.lastCarvaSwitch=n;s.lastCarvaSwitchRound=r;}
  if(e.redesignBossPlacement==='E118'&&skill.redesignBurnBonus)s.burnBonusRound=r;
  if(e.redesignBossPlacement==='E136'&&skill.redesignFadingLight)delete s.fadingLight;

  if(skill.kind==='attack'){s.lastAttackTargets=wide(skill)?2:1;if(skill.targets===1)s.lastSingleRound=r;}
  if(e.redesignBossPlacement==='E031'&&skill.kind==='attack'&&skill.element==='light')s.lightAttackCount=(s.lightAttackCount??0)+1;
  if(e.redesignBossPlacement==='E020'&&n==='樹皮の鎧・大技'){delete e.buffs?.def;s.armorDecided=true;}
  if(e.redesignBossPlacement==='E044'&&n==='星門の障壁・大技'){delete e.buffs?.def;s.armorDecided=true;}
  if(e.redesignBossPlacement==='E058'&&n==='城核障壁・大技'){delete e.buffs?.def;s.armorDecided=true;}
  if(e.redesignBossPlacement==='E081'&&n==='大潮崩し')delete e.buffs?.barrier;
  if(e.redesignBossPlacement==='E102'&&n==='峡谷崩し')delete e.buffs?.def;
  if(e.redesignBossPlacement==='E068'&&n==='武王の鉄拳'){delete s.defExposure;delete s.defExposureHit;}
  s.records[n]={count:used(e,n)+1,round:r,charge:skill.kind==='charge'};
  if(e.redesignIndividual==='S26'&&n==='逆鱗砕き'&&s.milgaReady){s.milgaUsed=true;s.milgaReady=false;}
  if(e.redesignIndividual==='S27'&&n==='発火拳')s.gilzaCold=false;
  if(e.redesignIndividual==='S50'&&n==='虚無の光輪'){s.olmeaUsed=true;s.olmeaReady=false;}
  if(e.redesignIndividual==='S56'&&n==='重なる衝波'&&s.balgoaReady){s.balgoaUsed=true;s.balgoaReady=false;}
  if(!e.redesignBossBattle)return;
  b.redesignBossInitialActions??=b.enemies.reduce((sum,u)=>sum+(u.actionCount??1),0);
  const t=teamRecords(b,r);
  if(skill.kind==='attack'&&(wide(skill)||e.redesignBossPlacement==='E108'&&skill.name==='雷竜の咆哮')){t.wide++;if(e.redesignBossPlacement){t.principalWide++;e.redesignBossWideRound=r;}if(skill.targets==='all')t.all++;}
  if(strong(skill))(b.redesignBossStrongRounds??={})[index]=r;
  if(category(skill)&&skill.ailments?.some(a=>hardControls.has(a.id)))t.control++;
  b.redesignBossRound=t;
}

// Action-end effects are distinct from damage components; a multi-hit must never
// consume a one-hit exposure during its own later components.
const physicalExposure={
  E014:['晶殻落とし',.20],E016:['晶殻落とし',.20],E024:['珊瑚槌崩し',.20],
  E037:['黒晶の重撃',.20],E040:['黒晶の重撃',.20],E068:['砕氷の震天撃',.25],
};
export function finishBossChoice(b,index,skill,{performed=false,charge=false,log=()=>{}}={}) {
  extraBFinishChoice(b,index,skill,{performed,charge});
  const enemy=b.enemies[index];
  if(!enemy?.redesignBossPlacement||!skill)return;
  extraAFinishChoice(b,index,skill,{performed,charge});
  extraCFinish(b,index,skill,{charge});
  if(enemy.redesignBossPlacement==='E109'&&charge&&skill.name==='時空断ち'&&enemy.redesignBossState?.orvasMark)delete enemy.redesignBossState.orvasMark;
  if(!performed)return;
  if(enemy.redesignBossPlacement==='E136'&&skill.name==='消えゆく光')state(enemy).fadingLight=true;
  if(enemy.redesignBossPlacement==='E068'&&(enemy.redesignPassives??[]).some(p=>(typeof p==='string'?p:p.id)==='K68'))return;
  const exposure=physicalExposure[enemy.redesignBossPlacement];
  if(exposure&&skill.name===exposure[0]&&(skill.kind!=='charge'||charge)){
    const s=state(enemy);s.defExposure=exposure[1];delete s.defExposureHit;log(enemy.name+'の守りが崩れた');
  }
}
export function bossIncomingDefenseRate(enemy,magic) {
  return !magic?1-(enemy?.redesignBossState?.defExposure??0):1;
}
export function bossRecordDirectPlayerHit(b,target,{element,elements=element?[element]:[],magic,damage=0,landed=true,log=()=>{}}={}) {
  const e=b.enemies[target];
  if(!e?.redesignBossPlacement||!landed)return;
  extraCPlayerHit(b,target,{element,elements,damage,landed});
  const s=state(e);
  if(!magic&&s.defExposure)s.defExposureHit=true;
  if(e.redesignBossPlacement==='E111'&&used(e,'重層結界')&&!e.buffs?.barrier&&!s.barrierBrokenRound)s.barrierBrokenRound=b.round;
  if(damage<=0)return;
  if(e.redesignBossPlacement==='E136'&&elements.includes('light'))delete s.fadingLight;
  if(e.redesignBossPlacement==='E020'&&elements.includes('blunt')&&e.buffs?.def&&used(e,'樹皮の鎧')){
    delete e.buffs.def;s.armorBroken=true;log(e.name+'の装甲が崩れた');
  }
  if(e.redesignBossPlacement==='E044'&&used(e,'星門の障壁')&&!s.armorDecided){
    if(elements.includes('blunt')&&!s.armorBroken){s.armorBroken=true;delete e.buffs?.def;log(e.name+'の装甲が崩れた');}
    if(elements.includes('thunder')&&!s.thunderWeak){s.thunderWeak=true;log(e.name+'の力が弱まった');}
  }
  if(e.redesignBossPlacement==='E058'&&elements.includes('thunder')&&e.buffs?.def&&used(e,'城核障壁')){
    s.armorBroken=true;delete e.buffs.def;log(e.name+'の装甲が崩れた');
  }
}
export function finishBossPlayerAction(b) {
  for(const e of b.enemies){
    const s=e.redesignBossState;
    if(s?.defExposureHit){delete s.defExposure;delete s.defExposureHit;}
  }
}

export function invalidateBossOpportunity(b,index) {
  const e=b.enemies[index];
  if(!e?.redesignBossPlacement)return;
  const s=state(e);
  s.serial=(s.serial??0)+1;
  s.roundCount=s.round===b.round?(s.roundCount??0)+1:1;s.round=b.round;
  if(s.tracking&&!s.tracking.used&&s.tracking.round<b.round)s.tracking.used=true;
}
export function bossChargeResolutionSkill(b,index,skill,targets,eligibleTargets=targets) {
  skill=extraCCharge(b,index,skill);
  const e=b.enemies[index];
  if(e?.redesignBossPlacement==='E082'&&skill.name==='荒波一刀'&&!targets.some(t=>b.allies[t]?.statuses?.bleed)){
    const basic=e.skillProfile.skills.find(s=>s.name==='船刀斬り');
    return basic?{...skill,power:basic.power}:skill;
  }
  if(e?.redesignBossPlacement==='E109'&&skill.name==='時空断ち'){
    const resolved=bossChargeResolutionTargets(b,index,skill,targets.filter(t=>eligibleTargets.includes(t)));
    return {...skill,targets:Math.max(1,resolved.length)};
  }
  return skill;
}

/** Active mark for the companion: a plan is valid until the next R;
 * a successful reservation retains it until resolution/cancellation. */
export function bossActiveOrvasMark(b) {
  for(const e of b.enemies){
    const mark=e.redesignBossState?.orvasMark;
    if(living(e)&&e.redesignBossPlacement==='E109'&&mark&&
       (mark.phase==='charging'||mark.phase==='marked'&&mark.round+1>=b.round))return mark.target;
  }
  return null;
}
export function bossRecordEnemyTargets(b,index,skill,targets) {
  const e=b.enemies[index];
  if(e?.redesignBossPlacement!=='E109'||!skill||!targets?.length)return;
  const s=state(e);
  if(skill.name==='狩人の双刃'&&!s.orvasUsed&&!s.orvasMark){
    s.orvasMark={target:targets[0],round:b.round,phase:'marked',healed:false};
  }
  if(skill.name==='時空断ち'&&s.orvasMark?.phase==='marked'){
    s.orvasMark.phase='charging';s.orvasMark.announcedTargets=[...targets];s.orvasMark.healed=false;
    s.orvasUsed=true;
  }
}
export function bossRecordAllyRecovery(b,i,amount,resource='HP') {
  if(amount<=0||resource!=='HP')return;
  for(const e of b.enemies){
    const mark=e.redesignBossState?.orvasMark;
    if(e.redesignBossPlacement==='E109'&&mark?.phase==='charging'&&mark.target===i)mark.healed=true;
  }
}
export function bossChargeResolutionTargets(b,index,skill,targets) {
  const e=b.enemies[index],mark=e?.redesignBossState?.orvasMark;
  if(e?.redesignBossPlacement!=='E109'||skill.name!=='時空断ち'||mark?.phase!=='charging')return targets;
  // Target disappearance is not a substitute with a fresh victim.
  if(!targets.includes(mark.target))return targets.slice(0,1);
  if(mark.healed||e.statuses?.blind)return [mark.target];
  return targets;
}

/** Explicit first-slot resolution required by E123; not a global charge timing change. */
export function bossFirstSlotCharge(b,index) {
  const e=b.enemies[index],charge=e?.redesignCharge;
  if(e?.redesignBossPlacement!=='E123'||!charge||charge.round>b.round)return null;
  return {charge,broken:!(e.buffs?.barrier?.[0]>0)};
}
