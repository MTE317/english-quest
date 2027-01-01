import { displayEffectText } from '../ui-number-format.js';
// 戦闘側が実際に発動・公開した情報のみを表示する。
// パッシブの割当表・特殊行動マスターを参照して先読みしない。
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const labels = {phase:'形態変化',phase2:'形態変化',food:'召喚体',split:'分裂',summon:'召喚体',reinforcement:'増援',fusion:'合体'};

export function visibleEnemyMechanics(enemy, round) {
  if (enemy.hp <= 0 || enemy.redesignRetired) return [];
  const expansion=enemy.skillProfile?.strongExpansion&&enemy.skillProfile.special;
  const active=enemy.strongExpansionState;
  const additional=[];
  if(active&&expansion?.phases&&active.phase){
    additional.push({label:({open:'開膜形態',closed:'骨膜形態',near:'近界',far:'遠界'}[active.phase]),
      description:'属性相性と使用技が変化',remaining:null,count:null});
  }
  if(active&&expansion?.reduction&&active.shieldRemoved==null)
    additional.push({label:expansion.name,description:'対応する攻撃の被ダメージ'+Math.round(expansion.reduction*100)+'%軽減',
      remaining:Number.isFinite(round)?Math.max(1,expansion.expireEndRound-round+1):null,count:null});
  return [...additional,...(enemy.redesignVisibleStates??[]).flatMap(state => {
    if (!state || !nonempty(state.label) ||
        Number.isFinite(round) && Number.isFinite(state.expiresRound) && state.expiresRound < round) return [];
    return [{label:state.label,
      description:nonempty(state.description) ? displayEffectText(state.description) : '',
      remaining:Number.isFinite(round) && Number.isFinite(state.expiresRound)
        ? Math.max(1, state.expiresRound-round+1) : null,
      count:Number.isFinite(state.count) && state.count >= 0 ? state.count : null}];
  })];
}

export function pendingEnemyMechanic(enemy, round) {
  const strong=enemy.skillProfile?.strongExpansion&&enemy.strongExpansionState?.pending;
  if(enemy.hp>0&&!enemy.redesignRetired&&strong){
    const name=strong.special?enemy.skillProfile.special.name:enemy.skillProfile.skills.find(k=>k.id===strong.id)?.name;
    if(name)return {label:name+'の予告',targetNames:[],round:Math.max(strong.round+1,Number.isFinite(round)?round:0)};
  }
  const phase=enemy.skillProfile?.strongExpansion&&enemy.strongExpansionState?.phasePendingRound;
  if(enemy.hp>0&&!enemy.redesignRetired&&Number.isInteger(phase))
    return {label:'形態変化の予告',targetNames:[],round:phase};
  const pending=enemy.redesignSpecialPending;
  if (enemy.hp <= 0 || enemy.redesignRetired || !pending || !nonempty(pending.label)) return null;
  return {
    label:pending.label,
    targetNames:Array.isArray(pending.targetNames) ? pending.targetNames.filter(nonempty) : [],
    round:Number.isInteger(pending.round) && pending.round >= 1 ? pending.round : null,
  };
}

export function enemyAppearanceLabel(enemy) {
  const appearance=enemy.redesignAppearance;
  if (enemy.hp <= 0 || enemy.redesignRetired || !appearance) return '';
  if (nonempty(appearance.name)) return appearance.name;
  if (['split','summon','reinforcement','food'].includes(appearance.kind) && nonempty(enemy.name)) return enemy.name;
  return labels[appearance.kind] ?? '';
}

// 同一DOMインデックスが行動・ダメージ演出の対象になるので、退場カードだけ非表示にし、
// 分裂・増援時には表示中の敵数でレイアウトを更新する（敵配列を詰め直さない）。
export function enemyFieldLayout(enemies, orderVisible) {
  let visible=enemies.flatMap((enemy,index)=>enemy.redesignRetired?[]:[index]);
  // 死亡体も通常は薄く残して表示する。ただし新規個体の追加で見た目の
  // 枠が8を超える時だけ古い死亡体を隠す。生存中・石化中の敵は隠さない。
  if(visible.length>8){
    let remove=visible.length-8;
    visible=visible.filter(index=>{
      if(remove>0&&enemies[index].hp<=0){remove--;return false;}
      return true;
    });
  }
  const orders=orderVisible(visible.map(index=>enemies[index]));
  const byIndex=new Map(visible.map((index,i)=>[index,orders[i]]));
  return {count:visible.length,orders:enemies.map((_,index)=>byIndex.get(index)??-1)};
}
