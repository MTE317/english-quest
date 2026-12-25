// Optional Node verification acceleration. Never imported by the browser.
// Only immutable equipment / level / skills computations are cached during
// an individual battle; HP, MP, battle buffs, actions and RNG remain live.
import {registerHooks} from 'node:module';
globalThis.__championObservationHook=true;
const rules={
  'character.js':{
    computeStats:{args:'data,member,generation',key:'generation',copy:true},
    maxHp:{args:'data,member,generation',key:'generation'},
    maxMp:{args:'data,member,generation',key:'generation'},
    affixSum:{args:'member,key,data,options',key:'key+":"+String(options?.includeFixed??true)'},
  },
  'growth.js':{memberMods:{args:'data,member',key:'""',copy:true}},
  'job-combat.js':{passiveRules:{args:'data,member',key:'""',copy:false}}
};
registerHooks({load(url,context,next){
  const result=next(url,context),name=new URL(url).pathname.split('/').pop();
  if(!url.includes('/game/js/')||!result.source)return result;
  // Optional observation at the actual action-spend boundary, never used by the game.
  if(name==='monster-skills.js'){
    const source=String(result.source),signature='export function spendEnemySkill(';
    if(!source.includes(signature))throw Error('Champion observation target changed');
    return {...result,source:source.replace(signature,'function __observedSpendEnemySkill(')+
      '\nexport function spendEnemySkill(enemy,skill,round){const result=__observedSpendEnemySkill(enemy,skill,round);globalThis.__championObserver?.(enemy,skill,round);return result;}\n'};
  }
  if(!rules[name])return result;
  let source=String(result.source);
  let wrappers='';
  for(const [fn,opt] of Object.entries(rules[name])){
    const original='export function '+fn+'(';
    if(!source.includes(original))throw Error('Verification cache target changed: '+fn);
    source=source.replace(original,'function __uncached_'+fn+'(');
    const cache='__cache_'+fn;
    wrappers+=`\nconst ${cache}=new WeakMap();\nexport function ${fn}(${opt.args}){
      if(!globalThis.__championMemo)return __uncached_${fn}(${opt.args});
      let byData=${cache}.get(member);
      if(!byData){byData=new WeakMap();${cache}.set(member,byData);}
      if(!data||typeof data!=='object')return __uncached_${fn}(${opt.args});
      let values=byData.get(data);
      if(!values){values=new Map();byData.set(data,values);}
      const keyValue=${opt.key};
      if(!values.has(keyValue))values.set(keyValue,__uncached_${fn}(${opt.args}));
      const value=values.get(keyValue);return ${opt.copy?'{...value}':'value'};
    }\n`;
  }
  return {...result,source:source+wrappers};
}});
