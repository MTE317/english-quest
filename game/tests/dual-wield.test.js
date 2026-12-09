import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { canEquip, makeGear, equipFromStorage, equipRecommended, offhandWeapon, computeStats, reconcileOffhand } from '../js/character.js';
import { learnSkill, learnAndEquipSkill, equipSkill, unequipSkill, unequipAllSkills, changeJob, jobSkills, isJobMastered, learnBlock, skillMaxLevel, memberMods, usedCapacity } from '../js/growth.js';
import { dualWieldCheck, weaponHands } from '../js/dual-wield.js';
import { prerequisiteText } from '../js/ui/skill-presentation.js';
import { describeSkillForUI } from '../js/skill-effects.js';
import { createBattle, makeEnemy, setPending, resolvePending } from '../js/battle.js';
import { GameSession } from '../js/save.js';

const data = realGameData();
const entries = [['sword','gladiator'],['katana','samurai'],['dagger','thief'],['axe','berserker'],['hammer','monk'],['gun','gunner']];
const master = 'sword_saint_P06';
const fresh = () => createNewGame(data, defaultPartySpecs(data));
function setSkills(m, ids) {
  m.learned = [...new Set([...m.learned, ...ids])];
  m.loadout = { actions: [], passives: [...ids], ultimate: null };
}
function give(g, m, slot, kind) {
  const gear = makeGear(g, kind + '_t1');
  g.storage.gear.push(gear);
  equipFromStorage(data, g, m, slot, gear.uid);
  return gear;
}
const inventory = g => [...g.storage.gear, ...g.party.flatMap(m => Object.values(m.equip).filter(Boolean))]
  .map(gear => structuredClone(gear)).sort((a,b) => a.uid-b.uid);

for (const [main, jobA] of entries) for (const [sub, jobB] of entries) {
  test(`二刀流36組 ${main} / ${sub}：未習得・習得のみ・片方・両方・マスター`, () => {
    const g=fresh(), m=g.party[0];
    give(g,m,'weapon',main);
    const gear=makeGear(g,sub+'_t1');
    const required=[...new Set([jobA+'_P06',jobB+'_P06'])];
    assert.equal(canEquip(data,m,'offhand',gear).ok,false);
    m.loadout.passives=required; // 未習得の不正なセット記録だけでは許可しない。
    assert.equal(canEquip(data,m,'offhand',gear).ok,false);
    m.learned=required; m.loadout.passives=[];
    assert.equal(canEquip(data,m,'offhand',gear).ok,false);
    m.loadout.passives=[required[0]];
    assert.equal(canEquip(data,m,'offhand',gear).ok,main===sub);
    if(main!==sub) {
      m.loadout.passives=[required[1]];
      assert.equal(canEquip(data,m,'offhand',gear).ok,false);
    }
    m.loadout.passives=required;
    assert.equal(canEquip(data,m,'offhand',gear).ok,true);
    assert.equal(usedCapacity(data,m).passives,main===sub?2:4);
    setSkills(m,[master]);
    assert.equal(canEquip(data,m,'offhand',gear).ok,true);
    assert.equal(usedCapacity(data,m).passives,2);
  });
}

test('7技能のジョブ・AP・容量・Lv・説明と自動セット（容量不足時の通知）', () => {
  assert.equal([...data.skills.values()].filter(s=>s.effect.dual_wield_types).length,7);
  for(const [kind,job] of [...entries,[null,'sword_saint']]) {
    const g=fresh(),m=g.party[0],id=job+'_P06',s=data.skills.get(id);
    assert.equal(s.job,job); assert.equal(s.kind,'passive'); assert.equal(s.cost,2);
    assert.equal(s.apToLearn,kind?15:50); assert.equal(skillMaxLevel(s),1);
    assert.equal(s.name,kind?`二刀流（${data.weaponTypes.get(kind).name}）`:'二刀流マスター');
    assert.equal(jobSkills(data,job).filter(s=>!s.effect.optional_mastery).length,16);
    assert.deepEqual(s.effect.dual_wield_types,kind?[kind]:entries.map(e=>e[0]));
    assert.match(describeSkillForUI(data,s),/セット中/);
    m.ap=100;
    if(!m.visitedJobs.includes(job)) {
      assert.match(learnBlock(data,m,s),/転職/);
      m.visitedJobs.push(job);
    }
    assert.match(learnAndEquipSkill(data,m,id),/自動でセット/);
    assert.equal(m.ap,100-s.apToLearn);
    assert.ok(m.loadout.passives.includes(id));
    assert.deepEqual(memberMods(data,m),memberMods(data,{...m,loadout:{actions:[],passives:[]}}));
    const full=fresh().party[0]; full.ap=100; full.visitedJobs.push(job);
    const limited={...data,basicJobRules:{...data.basicJobRules,capacity:{actions:10,passives:1}}};
    assert.match(learnAndEquipSkill(limited,full,id),/自動セットできませんでした：枠が足りない/);
    assert.ok(full.learned.includes(id)); assert.deepEqual(full.loadout.passives,[]);
  }
});

test('両手・非対応は主副どちらでも不可。盾の条件は全16種類で変わらない', () => {
  const g=fresh(),m=g.party[0];setSkills(m,[master]);
  const sword=data.equipment.get('sword_t1');
  for(const type of data.weaponTypes.values()) {
    const def=data.equipment.get(type.id+'_t1');
    m.equip.weapon=makeGear(g,def.id);
    assert.equal(weaponHands(data,def),type.hands);
    assert.equal(canEquip(data,m,'offhand',makeGear(g,'shield_t1')).ok,type.hands===1);
    const allowed=entries.some(([kind])=>kind===type.id);
    assert.equal(dualWieldCheck(data,m,def,sword).ok,allowed);
    assert.equal(dualWieldCheck(data,m,sword,def).ok,allowed);
  }
  const custom={...data,weaponTypes:new Map(data.weaponTypes)};
  custom.weaponTypes.set('dagger',{...data.weaponTypes.get('dagger'),hands:2});
  assert.match(dualWieldCheck(custom,m,sword,data.equipment.get('dagger_t1')).reason,/両方とも片手/);
  m.equip.weapon=null;
  assert.match(canEquip(data,m,'offhand',makeGear(g,'sword_t1')).reason,/先に武器/);
});

test('解除時は同じ装備実体を返却。マスターが残る場合・盾は外さない', () => {
  const g=fresh(),m=g.party[0];setSkills(m,['gladiator_P06','thief_P06',master]);
  give(g,m,'weapon','sword');const sub=give(g,m,'offhand','dagger');
  Object.assign(sub,{enh:10,rarity:'epic',affixes:{HP:30,'ELEM_RES:fire':10},affixOrigins:{HP:'common'},enchants:[{stat:'STR',value:3}],customMarker:'keep'});
  const owned=inventory(g);
  assert.equal(unequipSkill(data,g,m,'thief_P06'),false);
  assert.equal(m.equip.offhand,sub);
  assert.equal(unequipSkill(data,g,m,master),true);
  assert.equal(m.equip.offhand,null);assert.equal(g.storage.gear.find(x=>x.uid===sub.uid),sub);
  assert.deepEqual(inventory(g),owned);
  assert.equal(unequipSkill(data,g,m,master),false);
  assert.deepEqual(inventory(g),owned);
  const shield=give(g,m,'offhand','shield');
  unequipSkill(data,g,m,'gladiator_P06');assert.equal(m.equip.offhand,shield);
});

test('スキルを一括解除して保存しても習得と副武器を保持する', () => {
  const game = fresh();
  const member = game.party[0];
  const action = data.skills.get('warrior_A01');
  const ultimate = jobSkills(data, 'warrior').find(skill => skill.isFinal);
  setSkills(member, [master]);
  member.learned.push(action.id, ultimate.id);
  equipSkill(data, member, action.id);
  equipSkill(data, member, ultimate.id);
  give(game, member, 'weapon', 'sword');
  const sub = give(game, member, 'offhand', 'dagger');
  const learned = [...member.learned];
  const peerLoadout = structuredClone(game.party[1].loadout);
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  assert.equal(session.startNew(game), true);

  assert.equal(session.transactTown(g => unequipAllSkills(data, g, g.party[0])), true);
  const reloaded = new GameSession({ storage }).game;
  assert.deepEqual(reloaded.party[0].loadout, { actions: [], passives: [], ultimate: null });
  assert.deepEqual(reloaded.party[0].learned, learned);
  assert.deepEqual(reloaded.party[1].loadout, peerLoadout);
  assert.equal(reloaded.party[0].equip.offhand, null);
  assert.deepEqual(reloaded.storage.gear.filter(gear => gear.uid === sub.uid), [sub]);
});

test('主武器変更と転職は共通判定を通り、習得・セット・適性と旧セーブの記録を維持', () => {
  const g=fresh(),m=g.party[0];setSkills(m,['gladiator_P06']);
  give(g,m,'weapon','sword');const sub=give(g,m,'offhand','sword');
  m.mastery={sword:90};const loadout=structuredClone(m.loadout),learned=[...m.learned];
  changeJob(data,g,0,'black_mage');
  assert.equal(m.equip.offhand,sub);assert.deepEqual(m.loadout,loadout);assert.deepEqual(m.learned,learned);
  assert.deepEqual(m.mastery,{sword:90});assert.ok(computeStats(data,m).offhandAttack>0);
  give(g,m,'weapon','dagger');assert.equal(m.equip.offhand,null);
  assert.equal(g.storage.gear.filter(x=>x.uid===sub.uid).length,1);
  m.equip.offhand=g.storage.gear.splice(g.storage.gear.indexOf(sub),1)[0];
  changeJob(data,g,0,'knight');assert.equal(m.equip.offhand,null);
});

test('ロード移行・繰返し保存・遠征前の写し・全滅復元で装備を消失/複製しない', () => {
  const g=fresh(),m=g.party[0];
  const sub=makeGear(g,'sword_t2',{enh:7,rarity:'rare',affixes:{STR:5},affixOrigins:{STR:'common'}});
  sub.enchants=[{stat:'HP',value:20}];m.equip.offhand=sub;
  const owned=inventory(g), learned=structuredClone(g.party.map(m=>m.learned));
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(g);session.enterDungeon({dungeonId:'map1_grassland'});
  const loaded=new GameSession({storage});
  normalizeGame(data,loaded.game,loaded.run);
  for(const game of [loaded.game,loaded.run.snapshot]) {
    assert.equal(game.party[0].equip.offhand,null);assert.deepEqual(inventory(game),owned);
    assert.deepEqual(game.party.map(m=>m.learned),learned);
  }
  const noticeCount=loaded.game.notices.length;
  normalizeGame(data,loaded.game,loaded.run);loaded.save();
  const again=new GameSession({storage});normalizeGame(data,again.game,again.run);
  assert.equal(again.game.notices.length,noticeCount);
  assert.deepEqual(inventory(again.game),owned);
  again.wipe();normalizeGame(data,again.game);assert.deepEqual(inventory(again.game),owned);
});

test('有効な二刀流は保存・ロードで維持。不正な未習得/容量超過セットは正規化後に返却', () => {
  for(const state of ['valid','unlearned','over-capacity']) {
    const g=fresh(),m=g.party[0];setSkills(m,[master]);give(g,m,'weapon','sword');give(g,m,'offhand','gun');
    if(state==='unlearned') m.learned=[];
    if(state==='over-capacity') {
      const fillers=[...data.skills.values()].filter(s=>s.kind==='passive'&&!s.effect.dual_wield_types&&s.cost===2).slice(0,5).map(s=>s.id);
      m.learned.push(...fillers);m.loadout.passives=[...fillers,master];
    }
    const before=inventory(g),storage=new MemoryStorage(),session=new GameSession({storage});session.startNew(g);
    const loaded=new GameSession({storage});normalizeGame(data,loaded.game);
    assert.equal(!!loaded.game.party[0].equip.offhand,state==='valid');assert.deepEqual(inventory(loaded.game),before);
  }
});

test('おすすめは未セットの二刀流を選ばず、有効時だけ採用。固定した不適合サブも返却', () => {
  const g=fresh(),m=g.party[0];
  give(g,m,'weapon','sword');const sub=makeGear(g,'sword_t2',{enh:5});g.storage.gear.push(sub);
  m.equipmentLocks={weapon:true};
  const owned=inventory(g);
  equipRecommended(data,g,m);assert.equal(m.equip.offhand,null);
  setSkills(m,['gladiator_P06']);equipRecommended(data,g,m);
  assert.equal(m.equip.offhand,sub);assert.deepEqual(inventory(g),owned);
  m.loadout.passives=[];m.equipmentLocks.offhand=true;
  assert.equal(equipRecommended(data,g,m),1);assert.equal(m.equip.offhand,null);
  assert.deepEqual(inventory(g),owned);assert.equal(equipRecommended(data,g,m),0);
  const shield=give(g,m,'offhand','shield');equipRecommended(data,g,m);assert.equal(m.equip.offhand,shield);
});

test('ジョブマスターは新規16技能、旧15技能達成は移行時だけ保持。奥義は10種類のまま', () => {
  for(const job of [...entries.map(e=>e[1]),'sword_saint']) {
    const g=fresh(),m=g.party[0];m.visitedJobs.push(job);m.ap=1000;
    const old=jobSkills(data,job).filter(s=>!s.effect.dual_wield_types);
    m.learned=old.map(s=>s.id);assert.equal(isJobMastered(data,m,job),false);
    normalizeGame(data,g);assert.equal(isJobMastered(data,m,job),false);
    learnSkill(data,m,job+'_P06');assert.equal(isJobMastered(data,m,job),true);
    const legacy=fresh(),lm=legacy.party[0];lm.learned=old.map(s=>s.id);delete legacy.contentUpdates.dualWield;
    normalizeGame(data,legacy);assert.equal(isJobMastered(data,lm,job),true);assert.ok(!lm.learned.includes(job+'_P06'));
    const freshMember=fresh().party[0];freshMember.visitedJobs.push(job);freshMember.ap=1000;
    const ultimate=old.find(s=>s.isFinal);
    freshMember.learned=old.filter(s=>!s.isFinal).slice(0,9).map(s=>s.id);
    assert.match(learnBlock(data,freshMember,ultimate),/9\/10/);
    freshMember.learned.push(job+'_P06');
    assert.doesNotMatch(learnBlock(data,freshMember,ultimate),/種類修得/);
    assert.match(prerequisiteText(data,freshMember,ultimate),/10\/10/);
  }
});

test('通常攻撃だけ二刀目を出し、スキル攻撃・倍率・不正解時の処理を維持', () => {
  function act(enabled, skill=false, correct=true) {
    const g=fresh(),m=g.party[0];setSkills(m,enabled?['gladiator_P06']:[]);
    give(g,m,'weapon','sword');
    m.equip.offhand=makeGear(g,'sword_t1'); // 不適合でも戦闘側の判定で二刀目を抑止。
    m.learned.push('warrior_A01');m.loadout.actions=['warrior_A01'];
    const b=createBattle(data,g,{enemies:[makeEnemy(data,'slime',{lv:1})],seed:529});
    b.enemies[0].hp=10000;b.turn={side:'ally',i:0};
    setPending(b,skill?{actor:0,type:'skill',skillId:'warrior_A01',target:0}:{actor:0,type:'attack',target:0},{});
    resolvePending(data,g,b,correct);
    return {damage:10000-b.enemies[0].hp,log:b.log.join('\n'),g,m};
  }
  const single=act(false),dual=act(true);
  assert.doesNotMatch(single.log,/二刀目/);assert.match(dual.log,/二刀目/);
  assert.ok(dual.damage>single.damage);
  assert.equal(act(false,true).damage,act(true,true).damage);
  assert.ok(act(false,false,false).damage<single.damage);
  assert.ok(act(true,false,false).damage<dual.damage);
  assert.match(act(true,false,false).log,/二刀目/);
  assert.equal(offhandWeapon(data,single.m),null);
  assert.equal(reconcileOffhand(data,single.g,single.m),true);
});
