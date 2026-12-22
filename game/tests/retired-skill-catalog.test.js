import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadGameData } from '../js/gamedata.js';
import { dataPath, MemoryStorage, realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { jobSkills, learnSkill, equipSkill, upgradeSkill, skillMaxLevel, effectiveSkill } from '../js/growth.js';
import { jobSpecialties } from '../js/job-specialties.js';
import { GameSession } from '../js/save.js';
import { LEARNING_KEY } from '../js/storage.js';
import { startRun, startNextBattle } from '../js/dungeon.js';
import { setPending, resolvePending } from '../js/battle.js';

const obsoleteFiles = ['skills.csv', 'skill_migration.json', 'skill_retuning.json'];
const fetched = [];
const previousFetch = globalThis.fetch;
let data;
try {
  globalThis.fetch = async url => {
    const file = new URL(url).pathname.split('/').at(-1);
    fetched.push(file);
    assert.ok(!obsoleteFiles.includes(file), '旧技能ファイルを要求: ' + file);
    try { return new Response(await readFile(dataPath(file))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; return new Response(null, { status:404 }); }
  };
  data = await loadGameData();
} finally { globalThis.fetch = previousFetch; }

const fresh = () => createNewGame(data, defaultPartySpecs(data));
const legacyKeys = ['jobMasterVersion','skillGrowthVersion','skillGrowthRefund','skillAcquisitionVersion',
  'legacyJobHistory','jobMasterMigration','retiredManaAfterglow','warriorSkillVersion'];

test('公開起動は旧3マスターなしで全50職・850刷新技能を構築する', () => {
  assert.ok(obsoleteFiles.every(file => !fetched.includes(file)));
  assert.equal(data.currentSkillCatalogOnly, true);
  assert.equal(data.skillRefresh.version,15);
  assert.equal(data.skillRefresh.jobs.size,50);
  assert.equal(data.skills.size,850);
  assert.ok([...data.skills.values()].every(s => s.skillRefreshVersion && s.id.startsWith('V2-')));
  assert.equal(data.skillRulebook, undefined);
  assert.deepEqual(data.skillMigration, {});
  const g = fresh();
  for (const job of data.jobs) {
    const member = {...g.party[0], job:job.id};
    const skills = jobSkills(data,job.id,member);
    assert.ok(skills.length>0,job.id);
    assert.deepEqual(jobSkills(data,job.id),skills);
    assert.ok(jobSpecialties(data,job).tactics);
    for (const skill of skills) {
      assert.equal(effectiveSkill(data,member,skill).id,skill.id);
      for (const p of skill.effect.prerequisites ?? []) assert.ok(data.skills.has(p.id),p.id);
    }
  }
});

test('明示的な旧比較fixtureは旧763技能と212件の返還定義を保持する', () => {
  const historical = realGameData();
  assert.equal(historical.currentSkillCatalogOnly,undefined);
  assert.equal(historical.skills.size,763);
  assert.equal(historical.skillMigration.retired_skills.length,212);
});

test('現行v5の旧管理記録のみ整理し、学習済技能・強化・AP・装着・実績は保持する', () => {
  const g = fresh(),m = g.party[0];
  assert.ok(legacyKeys.every(k=>!Object.hasOwn(m,k)));
  assert.equal(g.legacyUnlockedJobs,undefined);
  m.ap=1000;
  const skill=jobSkills(data,m.job,m).find(s=>!s.isFinal && s.kind==='attack' && skillMaxLevel(s)>1 && !s.effect.prerequisites.length);
  assert.ok(skill);
  learnSkill(data,m,skill.id);
  upgradeSkill(data,m,skill.id);
  equipSkill(data,m,skill.id);
  m.common=['vit1'];
  m.masteredJobs=[m.job];
  normalizeGame(data,g); // 町でのHP/MP回復を先に反映して比較する。
  const expected = {ap:m.ap, learned:[...m.learned], skillLevels:{...m.skillLevels},loadout:structuredClone(m.loadout),common:[...m.common],masteredJobs:[...m.masteredJobs],hp:m.hp,mp:m.mp};
  for (const key of legacyKeys) m[key]=key==='skillGrowthVersion'?1:true;
  m.learned.push('warrior_p1_s1','common_mana_afterglow');
  m.common.push('mana_afterglow');
  m.visitedJobs.push('stormcaster');
  m.masteredJobs.push('stormcaster');
  m.skillLevels.warrior_p1_s1=5;
  m.loadout.actions.push('warrior_p1_s1');
  g.legacyUnlockedJobs=['stormcaster'];
  g.jobMasterVersion=1;
  g.contentUpdates={build36:true,dualWield:true};
  for(let i=0;i<2;i++){
    normalizeGame(data,g);
    assert.ok(legacyKeys.every(k=>!Object.hasOwn(m,k)));
    assert.equal(g.legacyUnlockedJobs,undefined);
    assert.equal(g.jobMasterVersion,undefined);
    assert.equal(g.contentUpdates,undefined);
    assert.ok(!m.visitedJobs.includes('stormcaster'));
    for(const key of Object.keys(expected))assert.deepEqual(m[key],expected[key],key);
  }
});

test('現行遠征の正本と入場時写しを整理しても戦闘・技能・学習記録を保持する',()=>{
  const storage=new MemoryStorage(), open=()=>new GameSession({storage,now:()=>1000});
  const learning=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
  storage.setItem(LEARNING_KEY,learning);
  const session=open(),g=fresh();
  g.studyJournal={version:1,entries:[{id:1,date:'2026-12-01',minutes:30}]};
  const m=g.party[0],skill=jobSkills(data,m.job,m).find(s=>!s.isFinal&&s.kind==='attack'&&!s.effect.prerequisites.length);
  m.ap=500;learnSkill(data,m,skill.id);equipSkill(data,m,skill.id);
  assert.ok(session.startNew(g));
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:192});
  startNextBattle(data,session);
  session.run.battle.turn={side:'ally',i:0};
  setPending(session.run.battle,{type:'skill',skillId:skill.id,target:0},{answerIndex:0});
  session.game.party[0].legacyJobHistory=['stormcaster'];
  session.run.snapshot.party[0].skillGrowthRefund=500;
  assert.ok(session.save());
  const resumed=open(),battle=structuredClone(resumed.run.battle),ap=resumed.game.party[0].ap;
  normalizeGame(data,resumed.game,resumed.run);
  assert.deepEqual(resumed.run.battle,battle);
  assert.equal(resumed.game.party[0].ap,ap);
  assert.ok(resumed.game.party[0].loadout.actions.includes(skill.id));
  assert.ok(resumed.run.snapshot.party[0].loadout.actions.includes(skill.id));
  assert.equal(resumed.game.party[0].legacyJobHistory,undefined);
  assert.equal(resumed.run.snapshot.party[0].skillGrowthRefund,undefined);
  assert.ok(resumed.save());
  const after=open();
  assert.deepEqual(after.run.battle,battle);
  assert.deepEqual(after.game.studyJournal,g.studyJournal);
  assert.equal(after.run.battle.pending.action.skillId,skill.id);
  assert.equal(resolvePending(data,after.game,after.run.battle,true)?.blocked,undefined);
  assert.equal(storage.getItem(LEARNING_KEY),learning);
});

test('刷新前の進行は旧技能を失った状態で動かさない',()=>{
  const g=fresh();
  g.party[0].skillRefreshVersion=14;
  const original=structuredClone(g);
  assert.throws(()=>normalizeGame(data,g),/現行の刷新技能に対応していません/);
  assert.deepEqual(g,original);
});
