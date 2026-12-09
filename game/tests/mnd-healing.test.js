import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { readJson, MemoryStorage } from './helpers.js';
import { installCombatRulebook } from '../js/combat-rulebook.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { baseStat, equipmentAttackPreview, maxHp, makeGear } from '../js/character.js';
import { battleStats, createBattle, makeEnemy, resolvePending, setPending } from '../js/battle.js';
import { effectiveSkill } from '../js/growth.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle } from '../js/dungeon.js';
import { healingSkillReference } from '../js/skill-effects.js';

const data = loadData({worldLayout:'map5'});
data.balance.battle_formulas.ally_rand=[1,1];
function scene(job='white_mage', generation=1, level=15) {
  const specs=defaultPartySpecs(data);specs[0].job=job;
  const game=createNewGame(data,specs),member=game.party[0], target=game.party[1];
  member.lv=level;member.mp=999;member.learned=[];member.loadout={actions:[],passives:[],ultimate:null};
  target.lv=50;target.hp=1;
  member.equip.weapon=makeGear(game,job==='black_mage'?'tome_t1':'staff_t1');
  const battle=createBattle(data,game,{enemies:[makeEnemy(data,'goblin')],seed:17,healingRulesGeneration:generation});
  return {game,member,target,battle};
}
function cast(c,id,correct=true) {
  if(!c.member.learned.includes(id)){c.member.learned.push(id);c.member.loadout.actions.push(id);}
  c.battle.turn={side:'ally',i:0,bleedProcessed:true};c.battle.round=2;c.battle.queue=[];
  const before=c.target.hp;
  setPending(c.battle,{type:'skill',skillId:id,target:1},{});
  const result=resolvePending(data,c.game,c.battle,correct);
  assert.equal(result.blocked,undefined);
  return c.target.hp-before;
}

test('設計50職の成長を検査し、Lv15はA122・B93・C65・D36',()=>{
  const config=readJson('combat_rules.json'), groups={A:[],B:[],C:[],D:[]};
  for(const [id,mnd] of config.healing.jobGrades) {
    groups[mnd].push(id);
    assert.equal(baseStat(data,{job:id,lv:15},'mnd'),{A:122,B:93,C:65,D:36}[mnd]);
  }
  assert.equal(config.jobGrades.length,50);
  assert.deepEqual(groups.A.sort(),['apothecary','saint','white_mage']);
  assert.deepEqual(groups.B.sort(),['druid','hero','paladin','shrine_maiden']);
  assert.deepEqual(groups.C.sort(),['astrologer','bard','cook','dancer','merchant','onmyoji','summoner','warrior_monk']);
  assert.equal(groups.D.length,35);
  config.healing.jobGrades.pop();
  assert.throws(()=>installCombatRulebook(data,config),/MND職能力が不足/);
});
test('同じ癒しの光を継承しても現在の職とLvで変わり、装備比較の値と戦闘が一致する',()=>{
  const white=scene(), black=scene('black_mage');
  const id='white_mage_A01', mult=data.skills.get(id).effect.m;
  const w=cast(white,id), b=cast(black,id);
  assert.equal(w,Math.round(equipmentAttackPreview(data,white.member).heal*mult));
  assert.equal(b,Math.round(equipmentAttackPreview(data,black.member).heal*mult));
  assert.ok(b<=w*.50,`${b}/${w}`);
  assert.match(healingSkillReference(data,data.skills.get(id),white.battle),/MND/);
  assert.match(healingSkillReference(data,data.skills.get(id),scene('white_mage',0).battle),/MAG/);
});
test('MAG単独低下は新回復に影響せず、全能力ダウンではMNDも低下する',()=>{
  const baseline=scene(), mag=scene(), all=scene();
  mag.battle.allies[0].buffs['down:mag']=[.3,3];
  all.battle.allies[0].statuses.statdown={turns:3};
  assert.ok(battleStats(data,mag.game,mag.battle,0).mag<battleStats(data,baseline.game,baseline.battle,0).mag);
  assert.equal(battleStats(data,mag.game,mag.battle,0).mnd,122);
  assert.ok(battleStats(data,all.game,all.battle,0).mnd<122);
  const a=cast(baseline,'white_mage_A01');
  assert.equal(cast(mag,'white_mage_A01'),a);
  assert.ok(cast(all,'white_mage_A01')<a);
});
test('再生の祈りはMNDで量を保存し、守りの祝福は新旧で同じ防護を付ける',()=>{
  const now=scene(), old=scene('white_mage',0), curse=scene();
  cast(now,'white_mage_A05');
  const stored=now.battle.allies[1].masterEffects.white_mage_A05.regen.amount;
  const regen = effectiveSkill(data,now.member,data.skills.get('white_mage_A05')).effect.rules.regen;
  assert.ok(Math.abs(stored - equipmentAttackPreview(data,now.member).heal*regen.m)<1e-9);
  const restored=JSON.parse(JSON.stringify(now.battle));
  now.member.lv=1;
  assert.equal(restored.allies[1].masterEffects.white_mage_A05.regen.amount,stored);
  const direct=scene();
  cast(direct,'white_mage_A06');cast(old,'white_mage_A06');
  assert.equal(direct.battle.allies[1].masterEffects.white_mage_A06.shield,old.battle.allies[1].masterEffects.white_mage_A06.shield);
  curse.battle.allies[1].statuses.curse={turns:3};
  assert.equal(cast(curse,'white_mage_A01'),0);
});
test('旧遠征は再読込と次戦も旧式、帰還して新たに出発した遠征だけ新式',()=>{
  const storage=new MemoryStorage();
  let session=new GameSession({storage}); const {game}=scene();
  delete game.healingRulesGeneration;
  session.startNew(game);
  const dungeonId=data.worldRoutes.nodes[0].id;
  startRun(data,session,{dungeonId,stoneId:'00',seed:2});
  startNextBattle(data,session);
  session=new GameSession({storage});
  normalizeGame(data,session.game,session.run);
  assert.equal(session.run.battle.healingRulesGeneration,undefined);
  session.endBattle((_,run)=>{run.floor=2;});
  startNextBattle(data,session);
  assert.equal(session.run.battle.healingRulesGeneration,undefined);
  session.endBattle();
  session.leaveDungeon();
  normalizeGame(data,session.game);
  assert.equal(session.game.healingRulesGeneration,1);
  startRun(data,session,{dungeonId,stoneId:'00',seed:2});
  startNextBattle(data,session);
  session=new GameSession({storage});
  assert.equal(session.run.battle.healingRulesGeneration,1);
});

test('予兆は回答・回復効果込みで保存し、再開後の使用者の能力で再計算しない',()=>{
  const c=scene('astrologer'), incorrect=scene('astrologer');
  const id='astrologer_A04';
  cast(c,id);cast(incorrect,id,false);
  const record=c.battle.allies[0].forecasts[0];
  assert.ok(record.snapshot.healingStrength>0);
  assert.ok(incorrect.battle.allies[0].forecasts[0].snapshot.healingStrength<=record.snapshot.healingStrength*.5);
  const s=new GameSession({storage:new MemoryStorage()});
  s.startNew(c.game);s.enterDungeon({dungeonId:'trial', worldVersion:2});
  s.setBattle(c.battle);
  const loaded=new GameSession({storage:s.store.storage});
  loaded.game.party[0].lv=1;
  loaded.game.party[0].equip.weapon=null;
  const b=loaded.run.battle;
  b.turn={side:'ally',i:0,bleedProcessed:true};b.queue=[];
  const before=loaded.game.party[1].hp;
  setPending(b,{type:'attack',target:0},{});
  resolvePending(data,loaded.game,b,true);
  assert.equal(loaded.game.party[1].hp-before,Math.round(record.snapshot.healingStrength*record.power));
});

test('白魔道士の割合による蘇生はMNDや回復効果が変わっても同じ',()=>{
  const revive = generation => {
    const c=scene('white_mage',generation);
    c.target.hp=0;
    c.member.equip.weapon.affixes.HEAL_POWER=generation===1?100:0;
    const id=[...data.skills.values()].find(s=>s.job==='white_mage'&&s.kind==='revive').id;
    const amount=cast(c,id);
    assert.ok(amount>0&&amount<maxHp(data,c.target));
    return amount;
  };
  assert.equal(revive(0),revive(1));
});
