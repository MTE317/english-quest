import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { spriteIcon } from './item-icons.js?v=unique-crystals-extra-1';

const types = new Set(['sword','greatsword','katana','dagger','axe','spear','bow','hammer',
  'fist','staff','tome','instrument','gun','whip','scythe','fan']);
const variableHands = new Set(['katana','axe','spear','hammer','staff','instrument']);
export function weaponIconKey(kind, hands) {
  if (!types.has(kind)) return null;
  return variableHands.has(kind) && Number(hands) === 2 ? kind + '-2h' : kind;
}
export function weaponIcon(kind, hands) {
  return spriteIcon(weaponIconKey(kind, hands), 'weapon-icon')
    ?? el('span', { class: 'weapon-icon weapon-icon-fallback', 'aria-hidden': 'true' }, '◇');
}
