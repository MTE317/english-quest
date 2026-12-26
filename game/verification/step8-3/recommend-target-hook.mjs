// Load-time verification-only candidate; public game modules remain unchanged.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({load(url,context,next){
 const result=next(url,context);
 if(!url.includes('/game/js/')||!result.source)return result;
 const name=new URL(url).pathname.split('/').pop();
 if(!['character.js','recommendation-roles.js'].includes(name))return result;
 let source=String(result.source);
 const replace=(before,after)=>{assert(source.includes(before),'candidate signature changed: '+before);source=source.replace(before,after);};
 if(name==='character.js'){
  replace('function makeRoleEvaluator(data, member, skills) {','function makeRoleEvaluator(data, member, skills, targetStar) {');
  replace('profile: skillProfile(ready, kind','targetStar, profile: skillProfile(ready, kind');
  replace('{ prioritizeJobSkills = false, forJobChange = false } = {})','{ prioritizeJobSkills = false, forJobChange = false, targetStar = null } = {})');
  replace('  const before = { ...member.equip };\n  // 旧セーブ','  if(targetStar!==null&&(!Number.isInteger(targetStar)||targetStar<1||targetStar>12))throw Error("target star");\n  const before = { ...member.equip };\n  // 旧セーブ');
  replace('makeRoleEvaluator(data,probe,evaluationSkills)','makeRoleEvaluator(data,probe,evaluationSkills,targetStar)');
 }else{
  replace('const band = Math.ceil(member.lv/10);','const band = context.targetStar ?? Math.ceil(member.lv/10);');
  replace("Math.max(.12, weaponStarFactor(band,star('weapon')))","context.targetStar==null ? Math.max(.12, weaponStarFactor(band,star('weapon'))) : weaponStarFactor(band,star('weapon'))");
  replace("Math.min(3, armorStarFactor(band,star('body'),star('head'),star('arm')))","context.targetStar==null ? Math.min(3, armorStarFactor(band,star('body'),star('head'),star('arm'))) : armorStarFactor(band,star('body'),star('head'),star('arm'))");
 }
 return {...result,source};
}});
