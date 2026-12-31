// 個別コンセプト改訂。遠征（闘技場を含む）開始時の世代を保持する。
import {enemyConceptEditsV1} from './enemy-concepts-v1.js';
export function activeEnemyConceptRevision(data) {
  const revision = data.balance.enemy_concept_revision;
  return revision === 1 || revision === 2 ? revision : 0;
}
export function applyEnemyConcepts(run,enemies) {
  if(![1,2].includes(run.enemyConceptRevision)) return;
  for(const enemy of enemies) {
    const edits=enemyConceptEditsV1[enemy.monsterId];
    if(!edits||enemy.skillProfile?.version!==2) continue;
    // 既存の地点別技構成を土台とする。保存済み個体を再利用しても二重加算しない。
    enemy.skillProfile={...enemy.skillProfile,skills:enemy.skillProfile.skills.map(skill=>
      Object.hasOwn(edits,skill.id)?{...skill,...structuredClone(edits[skill.id])}:skill)};
  }
}
