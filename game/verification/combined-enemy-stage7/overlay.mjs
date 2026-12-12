// Offline-only overlay. No production imports, flags or save writes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>JSON.parse(readFileSync(new URL('../../../docs/design/'+p,import.meta.url),'utf8'));
const aff=read('enemy-affinity-20261212/proposed-affinity.json').enemies;
const actions=read('formation-tactics-20261212/proposed-actions.json');
const sections=Array.from({length:5},(_,i)=>read('formation-tactics-20261212/map'+(i+1)+'-formation-design.json')).flatMap(x=>x.sections);
const bySection=new Map(sections.map(s=>[s.site+':'+s.section,s]));
export const modes=['live','affinity','actions','formation','combined'];
export function overlay(base,mode){
  assert(modes.includes(mode));
  if(mode==='live')return base;
  assert(base.worldEnemyRedesign && Object.keys(base.worldEnemyRedesign.enemies).length===236);
  const affinityOn=['affinity','combined'].includes(mode), actionOn=['actions','combined'].includes(mode), formationOn=['formation','combined'].includes(mode);
  const monsters=new Map(base.monsters);
  const manifest={affinity:0,actions:0,formations:0,unsupported:[]};
  for(const [id,old] of Object.entries(base.worldEnemyRedesign.enemies)){
    const m=base.monsters.get(id);assert(m,id);
    const n={...m};
    if(affinityOn){const a=aff[id];assert(a,id);for(const k of ['weak','resist','strongWeak','immune'])n[k]=structuredClone(a[k]);n.statusAffinity=structuredClone(a.status);manifest.affinity++;}
    if(actionOn&&actions[id]){
      // Structured ordinary/seasonal/strong proposals only. Natural-language boss/bounty proposals are never executed.
      const candidate=actions[id];
      const allowedWhen=new Set(['fromRound','selfHpAtMost','minOtherEnemies','minPlayerTargets','excludeEnemyIds','targetHpAtMost','unbuffedStat','targetNotBuffed','uncoveredTarget','targetLacks','targetHas','targetHasAny','afterPlayerActionSinceStatus','afterPlayerCommandSinceAilment']);
      const allowedEffects=new Set(['intercepts','maxHpRate','powerIfHitTargetHasAny','stat','rate','duration']);
      const allowedKeys=new Set(['id','name','kind','type','element','targets','power','weight','mp','cooldown','when','selector','effect','ailments','maxUses','release','chargeGroup','stat','rate','turns','conditionalPower','designNote']);
      const unsupported=candidate.some(a=>!['attack','heal','buff','cover','charge'].includes(a.kind)||Object.keys(a).some(k=>!allowedKeys.has(k))||Object.keys(a.when??{}).some(k=>!allowedWhen.has(k))||Object.keys(a.effect??{}).some(k=>!allowedEffects.has(k)));
      if(unsupported){manifest.unsupported.push(id); }
      else{
        const skills=candidate.map((a,i)=>({...structuredClone(a),id:id+'_'+a.id,basic:i===0,magic:a.type==='magic',
          ...(a.kind==='heal'?{rate:a.rate??a.effect?.maxHpRate}:{}),
          ...(a.kind==='buff'?{stat:a.stat??a.effect?.stat,rate:a.rate??a.effect?.rate,turns:a.turns??a.effect?.duration}:{}),
          ...(a.ailments?.length?{status:a.ailments[0].id,statusRate:a.ailments[0].rate}:{})}));
        assert(skills.length&&skills[0].mp===0,id);
        n.skillProfile={...m.skillProfile,skills};
        n.magicRate=skills[0].magic?1:0;n.attackElement=skills[0].element;n.status=skills[0].status??null;n.statusRate=skills[0].statusRate??0;
        manifest.actions++;
      }
    }
    monsters.set(id,n);
  }
  const adapt=(site,s)=>{const row=bySection.get(site+':'+s.id);if(!row||!formationOn)return s;return {...s,counts:Object.keys(row.next.counts).map(Number),formation:{...s.formation,counts:structuredClone(row.next.counts),patterns:structuredClone(row.next.patterns)}};};
  const dungeonFloors=base.dungeonFloors.map(f=>f.worldEncounter?.formation?{...f,worldEncounter:adapt(f.dungeonId,f.worldEncounter)}:f);
  const worldRoutes={...base.worldRoutes,nodes:base.worldRoutes.nodes.map(n=>({...n,sections:n.sections?.map(s=>adapt(n.id,s))}))};
  if(formationOn){manifest.formations=sections.reduce((a,s)=>a+s.next.patterns.length,0);assert.equal(dungeonFloors.filter(f=>f.worldEncounter?.formation).length,base.dungeonFloors.filter(f=>f.worldEncounter?.formation).length);}
  return {...base,monsters,dungeonFloors,worldRoutes,verificationEnemyOverlay:manifest};
}
