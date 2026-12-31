import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {ordinaryPassiveAssignments,bossPassiveAssignments,passiveDefinitions} from '../js/enemy-redesign-passive-data.js';
import {
  assignOrdinaryPassives,assignBossPassives,initEnemyPassives,passiveStat,passiveBeforeRound,passiveBeforeEnemyAction,
  passiveAttackMultiplier,passiveDamageFactor,passiveLimitLethal,passiveTrackHit,passiveEndAction,passiveStatusApplied,
  passiveBeforeStatusChance,passiveStatusAttempted,passiveStatusEnded,passiveEnemyAttackHit,passiveCoverTarget,
  passiveCovered,passiveCoverFactor,passiveEnemyPriority,passiveExtraSlot,passiveEndRound,passiveEnemySkillAllowed,
  passiveEnemySkillVariant,passiveAfterEnemySkill,passiveEnemyTarget,passiveEnemyEvaded,passiveEvasion,passiveSlotSkill,passiveActionCount,
} from '../js/enemy-redesign-passives.js';
const e=(passives=[],opts={})=>({
  name:'dummy',monsterId:'dummy',hp:100,maxHp:100,mp:20,maxMp:20,str:30,mag:20,def:20,res:20,spd:20,
  actionCount:1,types:['beast'],statuses:{},buffs:{},redesignPassives:passives.map(p=>typeof p==='string'?{...passiveDefinitions[p]}:{...passiveDefinitions[p.id],...p}),...opts,
});
const basic={id:'basic',basic:true,targets:1,kind:'attack',name:'通常'};
const g=()=>({party:[{hp:100,maxHp:100},{hp:100,maxHp:100}]});
function battle(...enemies){const b={round:0,actionClock:0,enemyActionClock:0,enemies,allies:[{statuses:{}},{statuses:{}}],log:[]};initEnemyPassives(b);b.round=1;return b;}
const advance=b=>{b.round++;passiveBeforeRound(b);};
function hit(b,e,dealt,opts={}){
  const before=e.hp,damage=passiveLimitLethal(b,e,dealt,{direct:opts.direct!==false});
  e.hp=Math.max(0,e.hp-damage);
  passiveTrackHit(b,e,{actor:0,dealt:before-e.hp,magic:false,elements:['slash'],...opts});
  return before-e.hp;
}
const end=(b,ctx)=>{passiveEndAction(b,g(),ctx);b.actionClock++;};
test('全62能力定義、主能力325出現枠、ボス154主役枠119能力割当は設計CSVと同じ',()=>{
  assert.equal(Object.keys(passiveDefinitions).length,62);
  assert.equal(Object.keys(ordinaryPassiveAssignments).length,325);
  assert.equal(Object.keys(bossPassiveAssignments).length,154);
  assert.equal(Object.values(bossPassiveAssignments).flat().length,119);
  const script=fileURLToPath(new URL('../verification/build-enemy-redesign-passives.py',import.meta.url));
  execFileSync('python3',[script,'--check']);
  const enemy={monsterId:'map13_astel'};
  assert.equal(assignOrdinaryPassives(enemy,8),true);
  assert.deepEqual(enemy.redesignPassives[0].statuses,['sleep']);
  assert.equal(assignOrdinaryPassives(enemy,10),true);
  assert.equal(assignOrdinaryPassives(enemy,9),false);
  assert.equal(enemy.redesignPassives,undefined);
  const copy={monsterId:'map10_noxiam'};
  assert.equal(assignBossPassives(copy,'E089'),true);
  assert.deepEqual(copy.redesignPassives.map(p=>p.id),['E08']);
  assert.deepEqual(copy.redesignPassives[0].partnerIds,['map10_luciam']);
});
test('A01・A06: 初撃は1回のみ、瀕死への単体基本技はR1回、最大値で重複しない',()=>{
  const enemy=e(['A01','A06']),b=battle(enemy);
  const low={targetHp:30,targetMaxHp:100};
  assert.equal(passiveAttackMultiplier(b,enemy,basic,low),1.15);
  assert.equal(passiveAttackMultiplier(b,enemy,basic,low),1);
  advance(b);
  assert.equal(passiveAttackMultiplier(b,enemy,{...basic,basic:false},low),1);
  assert.equal(passiveAttackMultiplier(b,enemy,basic,low),1.15);
  const packed=JSON.parse(JSON.stringify(b));
  assert.equal(passiveAttackMultiplier(packed,packed.enemies[0],basic,low),1);
});
test('A02・A03: 開幕障壁8%、1R1回小再生、最大3回、回復阻害は非消費',()=>{
  const enemy=e(['A02','A03']),b=battle(enemy);
  assert.equal(enemy.buffs.barrier[0],8);
  assert.equal(enemy.buffs.barrier[1],2);
  enemy.hp=80;
  passiveBeforeEnemyAction(b,enemy);
  passiveBeforeEnemyAction(b,enemy);
  assert.equal(enemy.hp,83);
  advance(b);enemy.statuses.curse={turns:2};
  passiveBeforeEnemyAction(b,enemy);assert.equal(enemy.hp,83);
  delete enemy.statuses.curse;
  advance(b);passiveBeforeEnemyAction(b,enemy);
  advance(b);passiveBeforeEnemyAction(b,enemy);
  advance(b);passiveBeforeEnemyAction(b,enemy);
  assert.equal(enemy.hp,89);
});
test('A04・A05: 物理/魔法を独立に判定、外殻は閾値で永久に消失',()=>{
  const enemy=e(['A04','A05']),b=battle(enemy);
  assert.equal(passiveDamageFactor(b,enemy,{magic:false}),.85);
  assert.equal(passiveDamageFactor(b,enemy,{magic:true}),.85);
  assert.equal(passiveDamageFactor(b,enemy,{magic:true,direct:false}),1);
  hit(b,enemy,40);end(b);enemy.hp=90;enemy.mp=9;
  assert.equal(passiveDamageFactor(b,enemy,{magic:false}),1);
  assert.equal(passiveDamageFactor(b,enemy,{magic:true}),1);
});
test('B01〜06: 状態異常＞ダメージの優先、敵陣で行動1件、R上限、同種異常更新なし',()=>{
  const a=e(['B01','B05'],{star:1}),c=e(['B02','B03','B04','B06'],{star:1}),b=battle(a,c);
  let log=[];const ctx={statusPlayer:(i,id,rate)=>log.push([id,rate]),damagePlayer:(i,n)=>log.push(['dmg',n]),counterPlayer:(i,e,m,p)=>log.push([m,p]),maxPlayerHp:()=>100};
  hit(b,a,10);hit(b,c,10);end(b,ctx);
  assert.deepEqual(log,[['poison',.30]]);
  assert.strictEqual(a.redesignPassiveState.used.B01,undefined);
  assert.equal(c.redesignPassiveState.used.B02,1);
  hit(b,a,10);end(b,ctx);assert.equal(log.length,1);
  advance(b);b.allies[0].statuses.poison={};hit(b,c,10);end(b,ctx);
  assert.deepEqual(log.at(-1),['burn',.25]);
  advance(b);b.allies[0].statuses.burn={};hit(b,c,10);end(b,ctx);
  assert.deepEqual(log.at(-1),['paralysis',.15]);
  advance(b);hit(b,c,10);end(b,ctx);assert.equal(log.length,3);
  advance(b);hit(b,c,10,{magic:true,elements:['ice']});end(b,ctx);
  assert.deepEqual(log.at(-1),[true,.50]);
  advance(b);hit(b,a,60);end(b,ctx);assert.deepEqual(log.at(-1),['dmg',5]);
  const only=e(['B05']),bb=battle(only);
  hit(bb,only,10);end(bb,ctx);assert.deepEqual(log.at(-1),[false,.55]);
});
test('B07・B08: 連撃合計25%後に一度だけ障壁、適応は実成分1属性へ、次攻撃だけ',()=>{
  const enemy=e(['B07','B08']),b=battle(enemy);
  hit(b,enemy,10,{elements:['slash','fire'],components:{slash:1,fire:9}});
  hit(b,enemy,20,{elements:['slash','fire'],components:{slash:2,fire:18}});
  assert.equal(enemy.buffs.barrier,undefined);
  end(b);
  assert.equal(enemy.buffs.barrier[0],8);
  assert.equal(passiveDamageFactor(b,enemy,{element:'slash'}),1);
  assert.equal(passiveDamageFactor(b,enemy,{element:'fire'}),.75);
  hit(b,enemy,10,{elements:['fire']});end(b);
  assert.equal(passiveDamageFactor(b,enemy,{element:'fire'}),1);
  assert.equal(enemy.redesignPassiveState.used.B07,1);
});
test('C01〜C10: 実際付与後に発動、継続条件は加算しない、C08解放後、C09次R、C10指定のみ',()=>{
  const enemy=e(['C01','C02','C03','C04','C05','C06','C07','C08','C09',{id:'C10',statuses:['sleep']}]),b=battle(enemy);
  enemy.statuses.poison={turns:2};passiveStatusApplied(b,enemy,'poison');
  assert.deepEqual(passiveStat(b,enemy,'str'),{buff:.2,debuff:0});
  enemy.statuses.burn={};enemy.statuses.seal={};enemy.statuses.bind={};enemy.statuses.silence={};
  assert.equal(passiveStat(b,enemy,'mag').buff,.2);
  assert.equal(passiveStat(b,enemy,'def').buff,.15);
  enemy.hp=80;enemy.statuses.bleed={};passiveEnemyAttackHit(b,enemy,basic,50);passiveEnemyAttackHit(b,enemy,basic,50);
  assert.equal(enemy.hp,83);
  passiveStatusEnded(b,enemy,'sleep',{natural:true});
  assert.equal(passiveAttackMultiplier(b,enemy,basic),1.20);
  assert.equal(passiveBeforeStatusChance(b,enemy,'sleep',.8),.4);
  assert.equal(passiveBeforeStatusChance(b,enemy,'bind',.8),.8);
  passiveStatusAttempted(b,enemy,'sleep',.8);
  assert.equal(passiveBeforeStatusChance(b,enemy,'sleep',.8),.8);
  advance(b);passiveBeforeEnemyAction(b,enemy);
  assert.equal(enemy.statuses.poison,undefined);
  assert.deepEqual(passiveStat(b,enemy,'def'),{buff:.15,debuff:.15});
  assert.equal(enemy.redesignPassiveState.used.C09,1);
});
test('D01〜D08: 閾値は行動末、根性は元行動のみ、追加1枠、開始巡・孤立を独立処理',()=>{
  const enemy=e(['D01','D02','D03','D04','D05','D06','D07','D08'],{actionCount:2}),other=e([], {monsterId:'other'}),b=battle(enemy,other);
  hit(b,enemy,75);assert.equal(passiveStat(b,enemy,'str').buff,0);end(b);
  assert.equal(passiveStat(b,enemy,'str').buff,.15);
  assert.equal(passiveStat(b,enemy,'def').debuff,.25);
  assert.equal(passiveDamageFactor(b,enemy,{}),.8);
  assert.equal(passiveExtraSlot(b,enemy),false);
  advance(b);assert.equal(passiveExtraSlot(b,enemy),true);
  assert.equal(passiveActionCount(b,enemy),3);
  assert.equal(passiveAttackMultiplier(b,enemy,basic,{extra:true}),.60);
  hit(b,enemy,100);assert.equal(enemy.hp,1);hit(b,enemy,100);assert.equal(enemy.hp,1);
  hit(b,other,100);end(b);
  assert.equal(passiveStat(b,enemy,'str').buff,.20);
  advance(b);assert.equal(passiveExtraSlot(b,enemy),false);
  assert.equal(passiveStat(b,enemy,'res').debuff,.2);
  advance(b);assert.equal(passiveStat(b,enemy,'spd').buff,.15);
  hit(b,enemy,100);assert.equal(enemy.hp,0);
});
test('E01〜E08: 相方・種族・指揮、庇う上限、仇討ち・依存、返礼は実際の護衛だけ',()=>{
  const a=e(['E01','E02','E04',{id:'E05',partnerId:'other',skillName:'連携'},{id:'E08',partnerId:'other'}]),
    c=e(['E03','E06',{id:'E07',skillName:'返礼'}],{monsterId:'other'}),b=battle(a,c);
  assert.equal(passiveStat(b,a,'str').buff,.10);
  assert.equal(passiveStat(b,a,'def').buff,.06);
  const combo={...basic,name:'連携',basic:false};
  assert.equal(passiveAttackMultiplier(b,a,combo),1.2);
  assert.equal(passiveAttackMultiplier(b,a,combo),1);
  a.hp=29;assert.equal(passiveCoverTarget(b,0),1);
  assert.equal(passiveCoverTarget(b,0),-1);
  assert.equal(passiveCoverFactor(b,c),.8);
  passiveCovered(b,c,{target:0});
  const ret={...basic,name:'返礼'};
  assert.equal(passiveEnemyPriority(b,c,ret),1);
  assert.equal(passiveAttackMultiplier(b,c,ret),1.25);
  assert.equal(passiveAttackMultiplier(b,c,ret),1);
  c.hp=0;end(b);
  assert.equal(passiveStat(b,a,'str').buff,.10);
  assert.equal(passiveStat(b,a,'res').debuff,.20);
  assert.equal(passiveCoverTarget(b,0),-1);
});
test('F01〜F03: 死亡反応は行動末で各一回、派生体は除外、継続ダメージは断末魔なし',()=>{
  const enemy=e(['F01','F02','F03']),friend=e([], {monsterId:'friend'}),b=battle(enemy,friend),calls=[];
  const ctx={counterPlayer:(actor,e,magic,power,opts)=>calls.push([actor,e.name,magic,power,opts.element,opts.maxShare]),statusPlayer:(actor,id,rate)=>calls.push([actor,id,rate])};
  hit(b,enemy,100);assert.equal(calls.length,0);end(b,ctx);
  assert.deepEqual(calls,[[0,'blind',.30],[0,'dummy',true,.25,'fire',.08],[1,'dummy',true,.25,'fire',.08]]);
  assert.equal(passiveStat(b,friend,'mag').buff,.15);
  end(b,ctx);assert.equal(calls.length,3);
  const dot=e(['F02']),b2=battle(dot);hit(b2,dot,100,{direct:false});end(b2,ctx);assert.equal(calls.length,3);
});
test('K35・41・42: 圧力/充電/点灯が実ダメージ・ラウンドに連動し、予告中の光・土・闇で弱化',()=>{
  const a=e(['K35']),b=battle(a);
  passiveEndRound(b);advance(b);passiveEndRound(b);advance(b);
  const skill={name:'暗海の圧潰',kind:'charge'};
  assert.equal(passiveEnemySkillAllowed(b,a,skill),true);
  a.skillProfile={skills:[basic]};a.redesignCharge={skill};
  hit(b,a,1,{magic:true,elements:['light']});end(b);
  assert.equal(passiveEnemySkillVariant(b,a,skill,{resolving:true}),basic);
  const c=e(['K41','K42']),bb=battle(c);
  passiveAfterEnemySkill(bb,c,{name:'雷角突き'},{hitTargets:[0]});
  hit(bb,c,5,{elements:['earth']});end(bb);advance(bb);
  assert.equal(passiveAttackMultiplier(bb,c,{name:'雷角の震天'}),.72/1.22);
  passiveAfterEnemySkill(bb,c,{name:'光弾'});
  passiveAfterEnemySkill(bb,c,{name:'光弾'});
  assert.equal(c.redesignPassiveState.lamps,1);
  advance(bb);passiveAfterEnemySkill(bb,c,{name:'光弾'});
  hit(bb,c,1,{elements:['dark']});end(bb);
  assert.equal(passiveAttackMultiplier(bb,c,{name:'星泉の光雨'}),.75);
});
test('K39・50・60・61・62・68・115・125・128: 特殊判定・適応は次の行動以降にのみ反映',()=>{
  const a=e(['K39','K50','K60','K61','K62','K68','K115','K125','K128'],{actionCount:3}),b=battle(a);
  passiveAfterEnemySkill(b,a,{name:'星爪'},{hitTargets:[1]});
  advance(b);assert.equal(passiveEnemyTarget(b,a,{name:'星爪の光陣'}),1);
  assert.equal(passiveEnemySkillAllowed(b,a,{name:'星爪の光陣'}),true);
  passiveEnemyEvaded(b,a);assert.equal(passiveEnemyPriority(b,a,{name:'暁天の突進'}),1);
  passiveAfterEnemySkill(b,a,{name:'暁天の突進'});assert.equal(passiveEvasion(b,a,.1),0);
  passiveStatusApplied(b,a,'bleed');assert.equal(passiveStat(b,a,'str').buff,.10);
  assert.equal(passiveEnemySkillAllowed(b,a,{name:'決戦の構え'}),false);
  hit(b,a,61,{magic:true,elements:['ice']});end(b);
  assert.equal(passiveEnemySkillVariant(b,a,{...basic,magic:true}).element,'ice');
  passiveAfterEnemySkill(b,a,{name:'炉心暴走・決戦'});assert.equal(passiveStat(b,a,'def').debuff,.25);
  passiveAfterEnemySkill(b,a,{name:'砕氷の震天撃'},{resolving:true});
  passiveAfterEnemySkill(b,a,{name:'黒翼の嵐'});assert.equal(passiveDamageFactor(b,a,{magic:false,element:'slash'}),.8);
  hit(b,a,1,{magic:false,elements:['slash']});end(b);assert.equal(a.redesignPassiveState.effects.K68,undefined);
  advance(b);assert.equal(passiveActionCount(b,a),2);assert.equal(passiveSlotSkill(b,a,basic,{slot:2}).kind,'passiveWait');
  passiveBeforeEnemyAction(b,a);assert.equal(passiveDamageFactor(b,a,{magic:false,element:'fire'}),1);
  hit(b,a,1,{magic:false,elements:['fire']});end(b);
  hit(b,a,1,{magic:false,elements:['fire']});end(b);
  assert.equal(passiveDamageFactor(b,a,{element:'fire'}),.75);
  hit(b,a,1,{elements:['fire']});end(b);assert.equal(passiveEnemyPriority(b,a,{name:'万象の終章'}),1);
  passiveAfterEnemySkill(b,a,{name:'万象の終章'});
  assert.equal(passiveDamageFactor(b,a,{element:'fire'}),1.10);
});
test('旧敵にはパッシブ処理が作用しない',()=>{
  const enemy=e([],{});delete enemy.redesignPassives;
  const b=battle(enemy);assert.equal(enemy.redesignPassiveState,undefined);
  assert.equal(passiveDamageFactor(b,enemy,{magic:true}),1);
  assert.deepEqual(passiveStat(b,enemy,'str'),{buff:0,debuff:0});
  const snapshot=JSON.stringify(b);
  passiveBeforeRound(b);passiveEndRound(b);passiveEndAction(b,g());
  assert.equal(JSON.stringify(b),snapshot);
});

test('E133 専用指揮官の強化先は本人が召喚した兵のみ、初期同行者・別召喚者を除く',()=>{
  const commander=e(['E03'],{redesignBossPlacement:'E133'});
  const initial=e([]);
  const soldier=e([],{redesignDerived:true,redesignSummonEffect:'soldier',redesignSummoner:0});
  const other=e([],{redesignDerived:true,redesignSummonEffect:'soldier',redesignSummoner:1});
  commander.monsterId='map18_rigva';
  assert.equal(assignBossPassives(commander,'E133'),true);
  assert.equal(commander.redesignPassives[0].description,'自身が召喚した兵の物攻・魔攻＋10%');
  const b=battle(commander,initial,soldier,other);
  soldier.hp=0;
  end(b);
  assert.ok(!commander.redesignPassiveSeen?.includes('E03'),'no actual beneficiary');
  soldier.hp=100;
  end(b);
  assert.ok(commander.redesignPassiveSeen.includes('E03'));
  assert.equal(passiveStat(b,commander,'str').buff,0);
  assert.equal(passiveStat(b,initial,'str').buff,0);
  assert.equal(passiveStat(b,soldier,'str').buff,.10);
  assert.equal(passiveStat(b,other,'str').buff,0);
});
test('同優先度の反応は主対象を優先し、異なる優先度は順序を維持する',()=>{
  const first=e(['B01']),chosen=e(['B01']),b=battle(first,chosen);
  const log=[];
  hit(b,first,10);hit(b,chosen,20,{mainTarget:true});
  end(b,{damagePlayer:(_i,_amount,enemy)=>log.push(enemy)});
  assert.deepEqual(log,[chosen]);
  assert.equal(first.redesignPassiveState.used.B01,undefined);
  assert.equal(chosen.redesignPassiveState.used.B01,1);
});

test('パッシブ説明が配置限定条件と実際の被／与ダメージ方向を区別する',()=>{
  const boss=e([],{monsterId:'map8_cavalry',redesignBossPlacement:'E078'});
  assert.equal(assignBossPassives(boss,'E078'),true);
  assert.equal(boss.redesignPassives[0].description,'次の単体通常攻撃の与ダメージ＋20%');
  const bt=battle(boss);
  passiveStatusEnded(bt,boss,'sleep',{natural:true});
  assert.equal(passiveAttackMultiplier(bt,boss,{...basic,basic:false}),1);
  assert.equal(passiveAttackMultiplier(bt,boss,basic),1.2);
  assert.equal(passiveDefinitions.E01.description,'同種族の仲間1体ごとに物攻＋8%（最大2体）');
  assert.equal(passiveDefinitions.E02.description,'同種族の仲間1体ごとに物防・魔防＋6%（最大2体）');
  assert.match(passiveDefinitions.K115.description,/次に受ける直撃＋10%/);
});
