import { supplyJobMaterials } from '../verification/job-material-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { changeJob, learnAndEquipSkill, skillWeaponBlock } from '../js/growth.js';
import { JOB_ARENA_TIERS, grantArenaJobs } from '../js/arena-jobs.js';
import { makeGear, equipRecommended, computeStats, equipmentAttackPreview, SLOTS } from '../js/character.js';
import { JOB_ROLES, skillProfile, roleScore } from '../js/recommendation-roles.js';
import { AFFIX_V2 } from '../js/affix-rulebook-v2.js';

const data=await loadLiveData();
function fixture(job) {
  const game=createNewGame(data,defaultPartySpecs(data));
  game.gold=1e6;
  for(const tier of JOB_ARENA_TIERS) grantArenaJobs(data,game,tier.id);
  const member=game.party[0];
  member.lv=55;
  member.ap=500;
  member.equip=Object.fromEntries(SLOTS.map(slot=>[slot,null]));
  supplyJobMaterials(data,game,0,job);
  if(job!==member.job) changeJob(data,game,0,job);
  return {game,member};
}
function scorer(member,skills) {
  const st=computeStats(data,member);
  const preview=equipmentAttackPreview(data,member,st);
  const profile=skillProfile(skills,'none');
  return effects=>roleScore(data,member,st,preview,{profile},effects,0,()=>0);
}

test('全職に役割があり、全技能を1つずつ有限な点数で評価できる',()=>{
  assert.deepEqual(Object.keys(JOB_ROLES).sort(),data.jobs.map(j=>j.id).sort());
  assert.equal(new Set(Object.values(JOB_ROLES)).size,8);
  for(const {id} of data.jobs) {
    const {member}=fixture(id);
    for(const skill of data.skills.values()) if(skill.job===id) {
      assert.ok(Number.isFinite(scorer(member,[skill])({})),skill.id);
    }
  }
});

test('大剣でも鞭技を使用でき、職業優先では得意武器の鞭を装備。APとセットを維持し、再実行で変えない',()=>{
  const {game,member}=fixture('beastmaster');
  const id='V2-beastmaster-A02', skill=data.skills.get(id);
  learnAndEquipSkill(data,member,id);
  const {ap,loadout}=structuredClone(member);
  assert.ok(loadout.actions.includes(id));
  member.equip.weapon=makeGear(game,'greatsword_t6',{enh:10});
  assert.equal(skillWeaponBlock(data,member,skill),'');
  game.storage.gear.push(makeGear(game,'whip_t6'));
  equipRecommended(data,game,member,{prioritizeJobSkills:true});
  assert.equal(member.equip.weapon.id,'whip_t6');
  assert.equal(skillWeaponBlock(data,member,skill),'');
  assert.equal(member.ap,ap);
  assert.deepEqual(member.loadout,loadout);
  assert.equal(equipRecommended(data,game,member,{prioritizeJobSkills:true}),0);
});

for (const [job,code,base,match,other] of [
  ['black_mage','A01','tome_t6','ELEM_DMG:fire','ELEM_DMG:ice'],
  ['thief','A04','dagger_t6','STATUS_RATE:poison','STATUS_RATE:burn'],
  ['bard','A01','instrument_t6','PARTY_BUFF_POWER','DROP'],
  ['white_mage','A01','staff_t6','HEAL_POWER','EXP'],
  ['knight','A01','sword_t6','PHYS_CUT','FLEE'],
]) test(job+' の同一武器で有効な効果を優先 '+match,()=>{
  const {game,member}=fixture(job);
  learnAndEquipSkill(data,member,'V2-'+job+'-'+code);
  const gear=key=>makeGear(game,base,{rarity:'rare',effectSchema:AFFIX_V2,affixes:{[key]:10}});
  member.equip.weapon=gear(other);
  const better=gear(match);
  game.storage.gear.push(better);
  equipRecommended(data,game,member);
  assert.equal(member.equip.weapon?.uid,better.uid);
});

test('役割だけで未セットの歌や無関係な毒を加点せず、上限・全体回復・継承魔法を扱う',()=>{
  const {member}=fixture('bard');
  const value=scorer(member,[data.skills.get('V2-black_mage-A01')]);
  assert.equal(value({}),value({PARTY_BUFF_POWER:25,'STATUS_RATE:poison':40,EXP:40}));
  assert.ok(value({MAGIC_DMG:50})>value({}));
  assert.equal(value({MAGIC_DMG:60}),value({MAGIC_DMG:90}));
  assert.ok(scorer(member,[data.skills.get('V2-white_mage-U01')])({})>scorer(member,[])({}));
});

test('武器種限定のパッシブと防護・継続ダメージの対象を判別する',()=>{
  const sword=data.skills.get('V2-warrior-P05');
  assert.ok(skillProfile([sword],'sword').weaponBonus>0);
  assert.equal(skillProfile([sword],'axe').weaponBonus,0);
  const {member}=fixture('thief');
  const poison=scorer(member,[data.skills.get('V2-thief-A04')]);
  assert.ok(poison({'DOT_POWER:poison':20})>poison({'DOT_POWER:burn':20}));
  assert.equal(poison({SHIELD_POWER:20}),poison({}));
  const barrier=[...data.skills.values()].find(s=>s.effect.rules?.entry_barrier);
  assert.ok(barrier);
  const shield=scorer(member,[barrier]);
  assert.ok(shield({SHIELD_POWER:20})>shield({}));
});

test('V4 grouped ailment synergy is evaluated using individual statuses of the loaded skills',()=>{
  const {game,member}=fixture('thief');
  learnAndEquipSkill(data,member,'V2-thief-A04');
  member.equipmentLocks=Object.fromEntries(SLOTS.map(slot=>[slot,slot!=='weapon']));
  game.storage.gear=[];
  const options={rarity:'rare',effectSchema:AFFIX_V2,affixContext:{designVersion:4},affixOrigins:{STR:'common'}};
  member.equip.weapon=makeGear(game,'dagger_t2',{...options,affixes:{STR:4,'VS_STATUS:lock':6}});
  const poison=makeGear(game,'dagger_t2',{...options,affixes:{STR:4,'VS_STATUS:dot':4}});
  game.storage.gear.push(poison);
  const loadout=structuredClone(member.loadout);
  equipRecommended(data,game,member,{targetStar:1});
  assert.equal(member.equip.weapon.uid,poison.uid);
  assert.deepEqual(member.loadout,loadout);
  assert.equal(equipRecommended(data,game,member,{targetStar:1}),0);
});

test('V4 species resistance recommendation values rolls above legacy cap 20 up to combat cap 40',()=>{
  const {game,member}=fixture('knight');
  member.equipmentLocks=Object.fromEntries(SLOTS.map(slot=>[slot,slot!=='body']));
  game.storage.gear=[];
  const gear=(slot,rate)=>makeGear(game,'heavy_'+slot+'_t2',{rarity:'origin',effectSchema:AFFIX_V2,
    affixContext:{designVersion:4},affixes:{'TYPE_RES:beast':rate},affixOrigins:{'TYPE_RES:beast':'common'}});
  member.equip.head=gear('head',11);member.equip.arm=gear('arm',11);member.equip.body=gear('body',10);
  const better=gear('body',13);game.storage.gear.push(better);
  const score=scorer(member,[]);
  assert.ok(score({'TYPE_RES:beast':35})>score({'TYPE_RES:beast':32}));
  assert.equal(score({'TYPE_RES:beast':40}),score({'TYPE_RES:beast':50}));
  equipRecommended(data,game,member,{targetStar:1});
  assert.equal(member.equip.body.uid,better.uid);
  // Existing historic fixtures still use their own registry caps.
  for(const item of Object.values(member.equip).filter(Boolean))delete item.affixContext;
  const legacy=scorer(member,[]);
  assert.equal(legacy({'TYPE_RES:beast':20}),legacy({'TYPE_RES:beast':35}));
});
