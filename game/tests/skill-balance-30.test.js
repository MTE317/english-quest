import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { effectiveSkill, learnSkill, upgradeSkill, learnedSkillLevel } from '../js/growth.js';
import { createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../js/battle.js';
import { makeGear, maxHp, maxMp } from '../js/character.js';
import { masterDamageBonus } from '../js/job-combat.js';
import { skillDetails } from '../js/ui/skill-details.js';

const data = await loadLiveData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));
// 50職再設計後の固定期待値。実装カタログから生成しない。
const expected = [
  ["V2-hunter-A05",60,[20,60,140,280],[6,6,6,6,6],null],
  ["V2-gunner-A04",20,[20,60,140,280],[8,8,8,8,8],null],
  ["V2-warrior-A02",80,[20,60,140,280],[12,12,12,12,12],null],
  ["V2-thief-A06",60,[],[5],null],
  ["V2-gunner-A06",60,[20,60,140,280],[4,4,4,4,4],null],
  ["V2-samurai-A07",60,[20,60,140,280],[3,3,3,3,3],null],
  ["V2-knight-P05",100,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-gunner-A07",80,[20,60,140,280],[13,13,13,13,13],[1.05,1.155,1.26,1.365,1.575]],
  ["V2-warrior-P08",60,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-white_mage-A12",60,[20,60,140,280],[7,7,7,7,7],null],
  ["V2-summoner-A06",60,[20,60,140,280],[7,7,7,7,7],null],
  ["V2-apothecary-A09",60,[20,60,140,280],[4,4,4,4,4],null],
  ["V2-summoner-A03",80,[20,60,140,280],[18,18,18,18,18],null],
  ["V2-warrior-P03",20,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-thief-P02",80,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-hunter-P01",20,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-black_mage-P03",80,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-samurai-P04",20,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-samurai-P07",80,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-dark_knight-P07",60,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-assassin-P03",60,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-assassin-P06",60,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-gunner-P04",60,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-pirate-P03",20,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-astrologer-P05",60,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-astrologer-P06",60,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-alchemist-P04",60,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-machinist-P07",80,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-archaeologist-P02",80,[20,60,140,280],[0,0,0,0,0],null],
  ["V2-archaeologist-P04",60,[20,60,140,280],[0,0,0,0,0],null],
];

test('承認30件の全段階のAP・MP・威力および実際のAP消費を保証する', () => {
  assert.equal(expected.length, 30);
  assert.equal(new Set(expected.map(r=>r[0])).size, 30);
  const skills = [...data.skills.values()];
  assert.equal(skills.length, 885);
  assert.equal(skills.reduce((sum,s)=>sum+s.apToLearn+s.effect.levels.reduce((a,l)=>a+l.ap,0),0),431700);
  for (const [id,ap,up,mp,power] of expected) {
    const s=data.skills.get(id), member=fresh().party[0];
    assert.equal(s.apToLearn,ap,id);
    assert.deepEqual(s.effect.levels.map(l=>l.ap),up,id);
    const total=ap+up.reduce((a,b)=>a+b,0);
    Object.assign(member,{job:s.job,visitedJobs:[s.job],learned:[],skillLevels:{},loadout:{actions:[],passives:[],ultimate:[]},ap:total});
    learnSkill(data,member,id);
    assert.equal(member.ap,total-ap,id);
    for(let lv=1;lv<=mp.length;lv++){
      const active=effectiveSkill(data,member,s);
      assert.equal(learnedSkillLevel(member,s),lv,id);
      assert.equal(active.mp,mp[lv-1],id);
      if(power)assert.equal(active.effect.m,power[lv-1],id);
      if(lv<mp.length){
        const before=member.ap;
        upgradeSkill(data,member,id);
        assert.equal(before-member.ap,up[lv-1],id);
      }
    }
    assert.equal(member.ap,0,id);
  }
});

test('準備技能の全段階の対象・倍率・表示を保証する', ()=>{
  const member=fresh().party[0];
  for(const [id,scope] of [['V2-gunner-A06',{tag:'gunshot'}],['V2-samurai-A07',{weaponOnly:true}]]){
    const s=data.skills.get(id);
    for(const [i,rate] of [.65,.73,.82,.91,1].entries()){
      Object.assign(member,{job:s.job,learned:[id],skillLevels:{[id]:i+1}});
      const r=effectiveSkill(data,member,s).effect.rules.next_damage;
      assert.deepEqual(r,{...scope,rate,turns:2,voluntaryOnly:true},id);
      const label=scope.tag?'次の銃技ダメージ':'次の武器攻撃ダメージ';
      assert.deepEqual(skillDetails(data,member,s).rows.filter(row=>row.label===label).map(row=>row.value),['+'+Math.round(rate*100)+'%'],id);
    }
  }
  for(const [id,kind,multipliers] of [
    ['V2-summoner-A06','summon',[1.75,1.82,1.89,1.96,2.1]],
    ['V2-apothecary-A09','prescription',[1.65,1.72,1.79,1.86,1.95]]
  ]){
    const s=data.skills.get(id);
    multipliers.forEach((m,i)=>{
      assert.deepEqual(effectiveSkill(data,member,s,{level:i+1}).effect.rules.arcana_prep,{kind,m},id);
    });
  }
});

function fixture(job,weapon,ids,lv=1){
  const game=fresh(), member=game.party[0];
  Object.assign(member,{job,lv:60,visitedJobs:[job],learned:ids,skillLevels:Object.fromEntries(ids.map(id=>[id,lv])),loadout:{actions:ids,passives:[],ultimate:[]}});
  member.equip.weapon=makeGear(game,weapon);
  member.hp=maxHp(data,member);member.mp=maxMp(data,member);
  const b=createBattle(data,game,{enemies:[{...makeEnemy(data,'slime'),hp:100000,maxHp:100000,lv:60,def:75,res:75,weak:[],strongWeak:[],immune:[],resist:[],types:[],evasion:0}],seed:183});
  const act=(action,correct=true)=>{
    b.queue=[{side:'ally',i:0}];
    nextTurn(data,game,b);
    setPending(b,{target:0,...action},null);
    const result=resolvePending(data,game,b,correct);
    assert.ok(!result?.blocked,result?.blocked);
  };
  return {game,member,b,act};
}

test('銃技・武器攻撃の準備効果は対象となる自発攻撃一度だけ、反撃では発動しない', ()=>{
  for(const [job,weapon,prepId,attackId] of [
    ['gunner','gun_t6','V2-gunner-A06','V2-gunner-A01'],
    ['samurai','sword_t6','V2-samurai-A07','V2-samurai-A04']
  ]){
    const {game,member,b,act}=fixture(job,weapon,[prepId,attackId]);
    const a=b.allies[0], key=prepId+':damage';
    const skill=effectiveSkill(data,member,data.skills.get(attackId));
    const before=member.mp;
    act({type:'skill',skillId:prepId});
    assert.equal(before-member.mp,skillMp(data,member,data.skills.get(prepId)));
    assert.equal(a.masterEffects[key].nextDamage.rate,.65);
    assert.equal(a.masterEffects[key].remaining,2);
    b.voluntaryActor=0;
    const selected=masterDamageBonus(data,game,b,0,0,skill);
    const reaction=masterDamageBonus(data,game,b,0,0,skill,[],null,{reaction:true});
    delete b.voluntaryActor;
    assert.ok(Math.abs(selected-reaction-.65)<1e-9);
    assert.equal(masterDamageBonus(data,game,b,0,0,skill),reaction);
    act({type:'skill',skillId:attackId});
    assert.equal(a.masterEffects[key],undefined);
    act({type:'skill',skillId:prepId});
    act({type:'skill',skillId:prepId}); // 同じ効果の張り直し
    assert.equal(a.masterEffects[key].nextDamage.rate,.65);
    act({type:'guard'});
    assert.equal(a.masterEffects[key].remaining,1);
    act({type:'guard'});
    assert.equal(a.masterEffects[key],undefined);
    act({type:'skill',skillId:prepId},false);
    assert.ok(!a.masterEffects[key] || a.masterEffects[key].nextDamage.rate<.65);
  }
});

test('召喚と処方の準備倍率が実戦で付与され次の行動で消費される', ()=>{
  for(const [job,weapon,prep,attack,kind,rate] of [
    ['summoner','staff_t6','V2-summoner-A06','V2-summoner-A02','summon',2.1],
    ['apothecary','dagger_t6','V2-apothecary-A09','V2-apothecary-A01','prescription',1.95]
  ]){
    const {game,member,b,act}=fixture(job,weapon,[prep,attack],5);
    member.hp=1;
    const a=b.allies[0],before=member.mp;
    act({type:'skill',skillId:prep});
    assert.equal(before-member.mp,skillMp(data,member,data.skills.get(prep)));
    assert.equal(a.arcanaPrep.kind,kind);
    assert.equal(a.arcanaPrep.m,rate);
    const hp=kind==='summon'?b.enemies[0].hp:member.hp;
    act({type:'skill',skillId:attack});
    assert.equal(a.arcanaPrep,undefined);
    assert.ok(kind==='summon'?b.enemies[0].hp<hp:member.hp>hp);
    act({type:'skill',skillId:prep});
    act({type:'guard'});
    assert.equal(a.arcanaPrep,undefined);
  }
});

test('現行セーブの習得Lv・セット・残APを差額補填せず維持する', ()=>{
  const game=fresh(), member=game.party[0], id='V2-knight-P05';
  Object.assign(member,{job:'knight',visitedJobs:['knight'],learned:[id],skillLevels:{[id]:3},loadout:{actions:[],passives:[id],ultimate:[]},ap:17});
  const loaded=normalizeGame(data,JSON.parse(JSON.stringify(game)));
  assert.equal(loaded.party[0].ap,17);
  assert.equal(learnedSkillLevel(loaded.party[0],data.skills.get(id)),3);
  assert.deepEqual(loaded.party[0].loadout.passives,[id]);
});
