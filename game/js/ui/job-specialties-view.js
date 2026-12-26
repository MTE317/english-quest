import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { weaponIcon } from './weapon-icons.js?v=step9-debug-cleanup-1';
import { jobSpecialties } from '../job-specialties.js?v=job-specialties-1';
const physical = new Set(['slash','pierce','blunt']);
const row = (label, values) => el('div', {style:'display:grid;grid-template-columns:5em minmax(0,1fr);gap:.4em;align-items:start'},
  el('dt',{class:'muted'},label),el('dd',{style:'margin:0;display:flex;flex-wrap:wrap;gap:.25em .65em;align-items:center'},values));
const item = (label, icon) => el('span',{style:'display:inline-flex;gap:.2em;align-items:center;white-space:nowrap'},icon,label);
export function jobSpecialtyView(data, job) {
  const profile = jobSpecialties(data,job);
  const weapons = profile.weapons.map(id=>item(id==='unarmed'?'素手':data.weaponTypes.get(id)?.name??id,
    id==='unarmed'?null:weaponIcon(id)));
  const elements = profile.elements.map(id=>item(data.elements.get(id)?.name??id,el('img',{
    src:new URL(`../../art/skills/${physical.has(id)?'physical':'magic'}-${id}.png`,import.meta.url).href,
    width:20,height:20,alt:'','aria-hidden':'true',draggable:'false'})));
  if(profile.weaponDependent) elements.push(item('武器依存'));
  return el('dl',{class:'job-specialties small','aria-label':'ジョブの得意分野',style:'display:grid;gap:.35em;margin:.5em 0 1em'},
    row('得意武器',weapons.length?weapons:'武器指定なし'),
    row('得意属性',elements.length?elements:'―'),
    row('得意戦術',profile.tactics));
}
