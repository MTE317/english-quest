import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {makeEnemy,createBattle,nextTurn} from '../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {applyEnemyTacticsForRun,currentEnemyTacticsRevision} from '../js/enemy-tactics-rollout.js';
import {individualPlacements} from '../js/enemy-redesign-boss-data.js';
import {applyIndividualRedesign,individualChoicePolicy} from '../js/enemy-redesign-bosses.js';
import {redesignChoices,conditionalPower} from '../js/enemy-actions-v2.js';
import {specialRoundStart,applySpecialPlacement,initEnemySpecial,specialActionChoice,performEnemySpecial} from '../js/enemy-redesign-special.js';
import {applyIndividualExtra,individualExtraPolicy,individualExtraReleaseReady,beginIndividualExtraOpportunity,
  recordIndividualExtraEnemySkill,recordIndividualExtraEnemyHit,recordIndividualExtraPlayerHit,
  recordIndividualExtraPlayerSkill,recordIndividualExtraStatus,recordIndividualExtraPredationMark,individualExtraStatBonus} from '../js/enemy-redesign-individual-extra.js';

const data=await loadPublicGameData();
const lookup=Object.entries(individualPlacements);
function unit(id){
  const [key]=lookup.find(([,p])=>p.id===id);
  const [monsterId,star]=key.split('@');
  const site=data.worldRoutes.nodes.find(s=>s.rank===+star&&s.habitat?.some(h=>h.id===monsterId));
  const e=makeEnemy(data,monsterId,{dungeonId:site.id});
  applyEnemyTacticsForRun({dungeonId:site.id,enemyTacticsRevision:currentEnemyTacticsRevision},[e]);
  const before=structuredClone(e);
  applyIndividualRedesign({},[e],Number(star));
  assert.ok(applyIndividualExtra(e),id);
  for(const k of ['hp','maxHp','mp','maxMp','str','mag','def','res','spd','actionCount','weak','resist','immune','physicalHit','evasion'])assert.deepEqual(e[k],before[k],id+' '+k);
  return e;
}
function fixture(id,partnerId=null){
  const e=unit(id),friends=partnerId?[unit(partnerId)]:[];
  const g={party:Array.from({length:3},()=>({hp:100,maxHp:100}))};
  const b={round:1,actionClock:0,enemyActionClock:0,enemies:[e,...friends],allies:g.party.map(()=>({statuses:{}})),redesignPlayerActions:0};
  const op=(r=b.round,index=0)=>{b.round=r;beginIndividualExtraOpportunity(b,index)};
  const choose=(index=0)=>individualExtraPolicy(b,index,redesignChoices(data,g,b,index,[0,1,2],(_data,m)=>m.maxHp),individualChoicePolicy);
  const option=(name,index=0)=>choose(index).find(o=>o.skill.name===name);
  const selected=(name,index=0)=>{
    const o=option(name,index);assert.ok(o,id+' unavailable '+name);
    recordIndividualExtraEnemySkill(b,index,o.skill);return o.skill;
  };
  const hit=(skill,t=0,more={},index=0)=>recordIndividualExtraEnemyHit(b,index,skill,t,{landed:true,damage:10,...more});
  const received=(more={},index=0)=>recordIndividualExtraPlayerHit(b,index,{landed:true,damage:10,element:'slash',magic:false,...more});
  return {e,g,b,op,choose,option,selected,hit,received};
}
const names=opts=>opts.map(x=>x.skill.name);
const one=(f,name,index=0)=>assert.deepEqual(names(f.choose(index)),[name]);
test('S02 / S48: 魔攻選択、単体・拡散の排他と開幕制限',()=>{
  const f=fixture('S02');f.op();assert.ok(!f.option('深淵の囁き・拡散'));
  assert.equal(f.option('深淵の囁き').skill.selector,'highestMagic');
  f.op(2);f.selected('深淵の囁き');f.op(2);assert.ok(!f.option('深淵の囁き・拡散'));
  f.op(3);assert.ok(f.option('深淵の囁き・拡散'));f.selected('深淵の囁き・拡散');f.op(3);assert.ok(!f.option('深淵の囁き'));
  const x=fixture('S48');x.op();assert.equal(x.option('水鏡の狙撃').skill.selector,'highestMagic');
});
test('S03: 前兆の実命中・味方の操作機会・同じ対象の毒に限り1.2倍',()=>{
  const f=fixture('S03');f.op();assert.ok(!f.option('深海の追牙'));
  const p=f.selected('深海の追牙・前兆');f.hit(p,1);f.b.allies[1].statuses.poison={};
  f.op();assert.ok(!f.option('深海の追牙'));
  f.selected('深溝の牙');f.b.redesignPlayerActions++;f.op(2);
  one(f,'深海の追牙');const o=f.option('深海の追牙');assert.deepEqual(o.targets,[1]);assert.equal(conditionalPower(o.skill,f.b.allies[1],f.b,f.e),1.2);
  f.selected('深海の追牙');f.op(3);assert.ok(!f.option('深海の追牙'));
});
test('S11: 物攻強化の次枠のみ、単独時は強化技を使わない',()=>{
  const f=fixture('S11','S15');f.op();assert.ok(!f.option('日輪の一閃'));
  f.e.buffs.str=[.22,2];f.op(2);one(f,'日輪の一閃');f.selected('日輪の一閃');f.op(2);assert.ok(!f.option('日輪の一閃'));
  f.e.buffs.str=[.22,3];f.op(3);one(f,'日輪の一閃');
  const x=fixture('S11');x.e.buffs.str=[.22,3];x.op();assert.ok(!x.option('日輪の一閃'));
});
test('S14: 実際に使われた物理技の対象を優先、失敗後の次Rだけ拡散',()=>{
  const f=fixture('S14');f.op();recordIndividualExtraPlayerSkill(f.b,2,{physicalSkill:true});
  const action=f.selected('侵蝕の封印');assert.deepEqual(f.option('侵蝕の封印').targets,[2]);
  f.hit(action,2,{statusApplied:[]});f.op(2);one(f,'侵蝕の封印・拡散');f.op(3);assert.ok(!f.option('侵蝕の封印・拡散'));
  const g=fixture('S14');g.op();const a=g.selected('侵蝕の封印');g.hit(a,0,{statusApplied:['seal']});g.op(2);assert.ok(!g.option('侵蝕の封印・拡散'));
});
test('S15: 残滓は命中の次枠・同一対象の暗闇だけ。外れ、別枠経過で失効',()=>{
  const f=fixture('S15');f.op();assert.ok(!f.option('変異毒棘・残滓'));const a=f.selected('変異毒棘');
  f.hit(a,1,{landed:false});f.op();assert.ok(!f.option('変異毒棘・残滓'));
  f.selected('変異毒棘');f.hit(a,1);f.op(2);one(f,'変異毒棘・残滓');
  const o=f.option('変異毒棘・残滓');assert.deepEqual(o.targets,[1]);assert.deepEqual(o.skill.ailments,[{id:'blind',rate:.22}]);
  f.op(3);assert.ok(!f.option('変異毒棘・残滓'));
});
test('S16: 弱体対象への残滓は原案の毒22%を維持し弱体を重複しない',()=>{
  const f=fixture('S16');f.op();assert.ok(!f.option('侵蝕パルス・残滓'));
  f.b.allies[1].statuses.weaken={};
  const o=f.option('侵蝕パルス・残滓');assert.deepEqual(o.targets,[1]);assert.deepEqual(o.skill.ailments,[{id:'poison',rate:.22}]);
});
test('S18: 初手封縛、仲間の撃破後のみ拡散、1回上限を保持',()=>{
  const f=fixture('S18','S16');f.op();one(f,'零界封縛');f.selected('零界封縛');f.op(2);assert.ok(!f.option('零界封縛・拡散'));
  f.b.enemies[1].hp=0;f.op(3);one(f,'零界封縛・拡散');assert.equal(f.option('零界封縛・拡散').skill.maxUses,1);
});
test('S20: 実回避の後の穿孔のみ命中+10pt。強化攻撃の回避でも消費',()=>{
  const f=fixture('S20');f.g.party[0].hp=10;f.op();
  const a=f.selected('異光の穿孔');assert.equal(a.physicalHitBonus,undefined);
  f.hit(a,0,{landed:false,evaded:true});f.op(2);assert.equal(f.option('異光の穿孔').skill.physicalHitBonus,.1);
  const boosted=f.selected('異光の穿孔');f.hit(boosted,0,{landed:false,evaded:true});f.op(3);assert.equal(f.option('異光の穿孔').skill.physicalHitBonus,undefined);
});
test('S23: 次の直撃1行動だけ物防+20%、多段の途中で消滅しない。魔法でも消費',()=>{
  const f=fixture('S23');f.op();f.received();assert.equal(individualExtraStatBonus(f.b,f.e,'def'),0);
  f.b.actionClock++;assert.equal(individualExtraStatBonus(f.b,f.e,'def'),.2);
  f.received({magic:true});assert.equal(individualExtraStatBonus(f.b,f.e,'def'),.2);
  f.received({magic:false});f.b.actionClock++;assert.equal(individualExtraStatBonus(f.b,f.e,'def'),0);
});
test('S24: 腕の次R・束縛を維持した対象に槍、解除で消える',()=>{
  const f=fixture('S24');f.op();assert.ok(!f.option('束ねた槍'));
  const a=f.selected('絡みつく腕');f.hit(a,1);f.b.allies[1].statuses.bind={};f.op(2);
  one(f,'束ねた槍');assert.deepEqual(f.option('束ねた槍').targets,[1]);
  delete f.b.allies[1].statuses.bind;assert.ok(!f.option('束ねた槍'));
});
test('S26 / S56: 行動単位で被害を集計し逆鱗20%・衝波15%を戦闘1回だけ',()=>{
  const f=fixture('S26');f.op();f.received({damage:f.e.maxHp*.15});assert.notDeepEqual(names(f.choose()),['逆鱗砕き']);
  f.received({damage:f.e.maxHp*.10});f.op(2);one(f,'逆鱗砕き');
  const base=f.e.skillProfile.skills.find(s=>s.name==='逆鱗砕き').power;
  assert.equal(f.option('逆鱗砕き').skill.power,base*1.2);f.selected('逆鱗砕き');f.b.actionClock++;f.received({damage:f.e.maxHp*.3});f.op(3);assert.equal(f.option('逆鱗砕き').skill.power,base);
  const x=fixture('S56');x.op();x.received({element:'ice'});assert.notDeepEqual(names(x.choose()),['重なる衝波']);
  x.received({element:'blunt'});x.op(2);one(x,'重なる衝波');const baseline=x.e.skillProfile.skills.find(s=>s.name==='重なる衝波').power;assert.equal(x.option('重なる衝波').skill.power,baseline*1.15);
  x.selected('重なる衝波');x.received();x.op(3);assert.equal(x.option('重なる衝波').skill.power,baseline);
});
test('S27: 発火拳の次枠の爆炎は氷直撃で単体拳へ変化',()=>{
  const f=fixture('S27');f.op();f.selected('発火拳');f.op(2);one(f,'爆炎の抱擁');
  const x=fixture('S27');x.op();x.selected('発火拳');x.received({element:'ice'});x.op(2);one(x,'束ね拳');
});
test('S28: 水牙→岩殻→双頭、スタンで順序リセット',()=>{
  const f=fixture('S28');f.op();one(f,'水牙');f.selected('水牙');f.op(2);one(f,'岩殻突き');f.selected('岩殻突き');f.op(3);one(f,'双頭の波');f.selected('双頭の波');f.op(4);one(f,'水牙');
  f.selected('水牙');f.e.statuses.stun={};f.op(5);delete f.e.statuses.stun;f.op(6);one(f,'水牙');
});
test('S29: そのR最初の実命中のみ、同じ相手への断片が解禁',()=>{
  const f=fixture('S29');f.op();one(f,'裂時突き');const a=f.selected('裂時突き');f.hit(a,1);f.op();one(f,'断片の刃');assert.deepEqual(f.option('断片の刃').targets,[1]);
  f.op(2);one(f,'裂時突き');f.selected('裂時突き');f.hit(a,2,{landed:false});f.op(2);one(f,'裂時突き');f.selected('裂時突き');f.hit(a,0);f.op(2);one(f,'裂時突き');
});
test('S33: 沈黙の初解除後は文字の渦。紙片は次Rまで停止',()=>{
  const f=fixture('S33');f.op();recordIndividualExtraStatus(f.e,'silence',{ended:true});
  f.op(2);one(f,'文字の渦');f.selected('文字の渦');f.op(2);assert.ok(!f.option('紙片の嵐'));f.op(3);assert.ok(f.option('紙片の嵐'));
  recordIndividualExtraStatus(f.e,'silence',{ended:true});f.op(4);assert.notDeepEqual(names(f.choose()),['文字の渦']);
});
test('S35/S36: 実回避の次の隙間抜けのみ貫通、相方の命中先だけ波動優先',()=>{
  const f=fixture('S35');f.op();f.received({landed:false,evaded:true});f.op(2);assert.equal(f.option('隙間抜け').skill.penetration,.15);f.selected('隙間抜け');f.received({landed:false,evaded:true});f.op(3);assert.equal(f.option('隙間抜け').skill.penetration,undefined);
  const x=fixture('S36','S35');x.op(2,1);const a=x.selected('隙間抜け',1);x.hit(a,2,{},1);x.op(2,0);one(x,'虚ろな波動');assert.deepEqual(x.option('虚ろな波動').targets,[2]);x.selected('虚ろな波動');x.op(3);assert.notDeepEqual(names(x.choose()),['虚ろな波動']);
});
test('S37/S57: 特殊機構の展開と期限/雷反射を実行。同Rの天地逆転も候補外',()=>{
  const f=fixture('S37');applySpecialPlacement(f.e);initEnemySpecial(f.b);f.op(2);
  const a=specialActionChoice(f.b,0);assert.ok(a);assert.equal(a.kind,'special');performEnemySpecial(f.b,0,a);
  assert.equal(f.e.redesignReflect?.magic,true);assert.ok(!f.option('天地逆転'));assert.equal(specialActionChoice(f.b,0),null);
  f.b.round=3;specialRoundStart(f.b);assert.equal(f.e.redesignReflect,undefined);
  const x=fixture('S57');applySpecialPlacement(x.e);initEnemySpecial(x.b);assert.deepEqual(x.e.redesignReflect?.reflect,['thunder']);
});
test('S40/S42/S44: 初手、印、回避の次枠限定。対象への追加凍結なし',()=>{
  const f=fixture('S40');f.op();one(f,'閃光突き');const a=f.selected('閃光突き');f.hit(a);f.op();one(f,'暁の角');f.op(2);assert.ok(!f.option('閃光突き'));
  const x=fixture('S42');x.op();assert.ok(!x.option('紋章の光'));const mark=x.selected('氷紋の印');x.hit(mark,1);x.op(2);one(x,'紋章の光');assert.deepEqual(x.option('紋章の光').targets,[1]);assert.ok(!x.option('紋章の光').skill.ailments.some(s=>s.id==='freeze'));
  const y=fixture('S44');y.op();const arrow=y.selected('霜羽の矢');y.hit(arrow,0,{landed:false,evaded:true});y.op();one(y,'白翼の閃光');y.op(2);assert.ok(y.option('氷羽の雨'));
});
test('S50: 最初の魔法被弾後の光輪は無属性、沈黙した枠で消費し再発動なし',()=>{
  const f=fixture('S50');f.op();assert.ok(!f.option('虚無の光輪'));f.received({magic:true});f.op(2);one(f,'虚無の光輪');assert.equal(f.option('虚無の光輪').skill.element,'none');f.selected('虚無の光輪');f.received({magic:true});f.op(3);assert.ok(!f.option('虚無の光輪'));
  const x=fixture('S50');x.received({magic:true});x.e.statuses.silence={};x.op();delete x.e.statuses.silence;x.op(2);assert.ok(!x.option('虚無の光輪'));
});
test('S51/S52: 命中確認に従う連携優先、外れを成功扱いしない',()=>{
  const f=fixture('S51');f.op();one(f,'冥星');let a=f.selected('冥星');f.hit(a);f.op(2);one(f,'星眼の光条');a=f.selected('星眼の光条');f.hit(a);f.op(3);one(f,'黒星の雨');
  const x=fixture('S51');x.op();a=x.selected('冥星');x.hit(a,0,{landed:false});x.op(2);a=x.selected('星眼の光条');x.hit(a);x.op(3);assert.ok(!x.option('黒星の雨'));
  const y=fixture('S52');y.op();a=y.selected('雷胞子');y.hit(a);y.op(2);one(y,'星屑散らし');assert.ok(!y.option('星屑散らし').skill.ailments.some(s=>s.id==='paralysis'));
});
test('S53: 闇弾後の波動、初封印の渦候補を一度失う',()=>{
  const f=fixture('S53');f.op();f.selected('暗弾');f.op(2);one(f,'異孔の波動');f.selected('異孔の波動');
  recordIndividualExtraStatus(f.e,'seal');f.op(3);assert.ok(!f.option('虚空の渦'));f.op(4);assert.ok(f.option('虚空の渦'));
  recordIndividualExtraStatus(f.e,'seal');f.op(5);assert.ok(f.option('虚空の渦'));
});
test('S60/S61: 実際の恐怖・混乱・操作クロックと対象管理',()=>{
  const f=fixture('S60');f.op(2);f.b.allies[1].statuses.fear={};f.b.allies[1].redesignStatusClock={fear:0};
  assert.equal(conditionalPower(f.option('歪音').skill,f.b.allies[1],f.b,f.e),1);f.b.redesignPlayerActions++;
  assert.equal(conditionalPower(f.option('歪音').skill,f.b.allies[1],f.b,f.e),1.2);f.selected('歪音');f.op(2);
  assert.equal(conditionalPower(f.option('歪音').skill,f.b.allies[1],f.b,f.e),1);
  const x=fixture('S61');x.op(4);const a=x.selected('狂い鐘');x.hit(a,1,{statusApplied:['confusion']});x.op(4);assert.ok(!x.option('怯えの残響'));x.op(5);
  assert.ok(!x.option('狂い鐘').targets.includes(1));
});
test('全extra候補のID・正常保存と旧配置優先',()=>{
  assert.equal(individualExtraReleaseReady.size,31);
  for(const id of individualExtraReleaseReady){
    const e=unit(id);assert.equal(e.redesignIndividualExtra,true);
    const snapshot=JSON.parse(JSON.stringify(e));assert.equal(snapshot.redesignIndividualExtra,true);
    assert.equal(applyIndividualExtra(snapshot),false);
  }
  const e=unit('S48');delete e.redesignIndividualExtra;e.redesignBossPlacement='E999';assert.equal(applyIndividualExtra(e),false);
});

test('S54/S55: 捕食予告の実イベントで護衛解除と狙撃当R停止',()=>{
  for(const id of ['S54','S55']){
    const x=fixture(id);const target=x.e;
    if(id==='S54'){target.redesignCover={target:1,remaining:1,expiresRound:3};}
    // The accepted boss special module emits the target index at reservation.
    const pred=makeEnemy(data,'map20_xenova',{dungeonId:'map20_starfall'});
    const b={...x.b,round:2,enemies:[pred,target]};
    applySpecialPlacement(pred,'E142');initEnemySpecial(b);
    pred.redesignSpecial.foodIndex=1;
    performEnemySpecial(b,0,{op:'predationWarn',name:'捕食の予告'},{onPredationMark:t=>recordIndividualExtraPredationMark(b,t)});
    const state=target.redesignIndividualExtraState;
    assert.ok(state);
    if(id==='S54'){assert.equal(target.redesignCover,undefined);assert.equal(state.graselMarked,true);x.op(3);one(x,'殻突き');}
    else {assert.equal(state.nexaMarkedRound,2);x.op(2);assert.ok(!x.option('星間狙撃'));x.op(3);assert.ok(x.option('星間狙撃'));}
  }
});
