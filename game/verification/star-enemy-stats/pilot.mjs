import {readFileSync} from 'node:fs';
import {installEncounterStatPreview} from '../../js/encounter-stat-preview.js';

export function readEnemyStatPreview(star,revision) {
  return JSON.parse(readFileSync(new URL(`./star${star}${revision===undefined?'':'-v'+revision}.json`,import.meta.url),'utf8'));
}

export function withEnemyStatPreview(data, stars, versions={}) {
  return installEncounterStatPreview({...data},stars.map(star=>({...readEnemyStatPreview(star,versions[star]),enabled:true})));
}
