import { jobMaterials } from '../js/job-materials.js';

// 職業・技能の単独検証用。遠征の収支を測るプレイでは使用しない。
export function supplyJobMaterials(data, game, index, job) {
  const payment = jobMaterials(data, game, game.party[index], job);
  for (const { id, need, owned } of payment?.selected ?? []) {
    if (owned < need) game.storage.materials[id] = need;
  }
}
