import test from 'node:test';
import assert from 'node:assert/strict';
import { roundDisplay, displayPercent, displayPercentPoints, displayMultiplier, displaySignedPoints, displayEffectText } from '../js/ui-number-format.js';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { effectiveSkill, skillMaxLevel } from '../js/growth.js';
import { skillDetails } from '../js/ui/skill-details.js';
import { upgradePreview } from '../js/ui/skill-upgrade.js';
import { magicStoneCatalog } from '../js/magic-stone-catalog.js';
import { stoneEffectText } from '../js/ui/stone-effect-text.js';

test('表示専用: 四捨五入、浮動小数点、負数、0、倍率と百分率を統一する',()=>{
  assert.equal(displayMultiplier(1.567),'1.57倍');
  assert.equal(displayMultiplier(1.155),'1.16倍');
  assert.equal(displayMultiplier(1.7667),'1.77倍');
  assert.equal(displayPercent(1.723/1.567),'110%');
  assert.equal(displayPercentPoints(9.5),'10%');
  assert.equal(displaySignedPoints(-7.5),'-8%');
  assert.equal(displaySignedPoints(0,'%',{zeroSign:'±'}),'±0%');
  assert.equal(roundDisplay(-.01),0);
  assert.equal(displayEffectText('威力1.567倍。付与率28.53%。命中＋6pt、会心率+12ポイント。耐性＋15pt'),
    '威力1.57倍。付与率29%。命中＋6%、会心率+12%。耐性＋15pt');
});
const data=await loadPublicGameData();
test('荒薙ぎの全Lvで威力表示を丸め、強化比を整数化しても実際の倍率は不変',()=>{
  const skill=data.skills.get('V2-berserker-A02'), master=structuredClone(skill);
  const member=createNewGame(data,defaultPartySpecs(data)).party[0];
  Object.assign(member,{job:skill.job,learned:[skill.id],skillLevels:{}});
  const expected=[1.567,1.723,1.88,2.037,2.35], labels=['1.57倍','1.72倍','1.88倍','2.04倍','2.35倍'];
  for(let level=1;level<=skillMaxLevel(skill);level++){
    member.skillLevels[skill.id]=level;
    const before=structuredClone(member);
    assert.equal(effectiveSkill(data,member,skill).effect.m,expected[level-1]);
    const rows=skillDetails(data,member,skill).rows;
    assert.equal(rows.find(r=>r.label==='基礎威力').value,labels[level-1]);
    assert.equal(rows.find(r=>r.label==='命中補正').value,'-8%');
    if(level<5) assert.equal(upgradePreview(data,member,skill).rows.find(r=>r.label==='基本威力※').after,['110%','120%','130%','150%'][level-1]);
    assert.deepEqual(member,before);
  }
  assert.deepEqual(skill,master);
});
test('魔石の命中率表示だけを%に統一し、元の加算単位は保持',()=>{
  const definition=magicStoneCatalog.listItems().find(x=>x.effectId==='atk_hit');
  assert.equal(definition.unit,'pt');
  assert.deepEqual(stoneEffectText(definition),['命中率 +'+definition.value+'%']);
  assert.equal(definition.unit,'pt');
});
