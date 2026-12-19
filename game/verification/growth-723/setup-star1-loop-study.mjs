import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';

const order=process.argv[2];
assert.ok(['hard-early','hard-late'].includes(order));
const ids=['map1_grassland','map1_field','map1_woods','map1_well','map1_highway','map1_hill'];
ids.splice(order==='hard-early'?1:ids.length,0,'map1_old_road');

const file='game/verification/difficulty-design/campaign-play.mjs';
let source=readFileSync(file,'utf8');
const once=(before,after)=>{
 assert.equal(source.split(before).length,2,before);
 source=source.replace(before,after);
};
once(' let firstSuccessfulGrass=false;',` const studySites=${JSON.stringify(ids)};
 const loopStudy={order:'${order}',budget:66,cleared:{},fights:[],targets:[]};
 a.starOneLoop=loopStudy;
 let firstSuccessfulGrass=false;`);
once('  town();\n  a.trips++;',`  if(a.battles>=loopStudy.budget||studySites.every(id=>(loopStudy.cleared[id]??0)>=3))break;
  town();
  a.trips++;`);
once('  let p=plan(g,currentGoal);',`  currentGoal=studySites.find(id=>{
   const p=plan(g,id);
   return (loopStudy.cleared[id]??0)<3&&p?.path.every(key=>nodes.get(key)?.rank===1);
  });
  if(!currentGoal){a.halt='no remaining legal star-one route';break;}
  loopStudy.targets.push({trip:a.trips,currentGoal,fights:a.battles});
  let p=plan(g,currentGoal);`);
once("   if(r.state==='cleared'){\n    const here=byId.get(r.dungeonId);",`   if(a.battles>=loopStudy.budget&&r.state!=='cleared')break;
   if(r.state==='cleared'){
    const here=byId.get(r.dungeonId);
    assert.equal(here.rank,1);
    loopStudy.cleared[here.id]=(loopStudy.cleared[here.id]??0)+1;
    if(a.battles>=loopStudy.budget)currentGoal=here.id;`);
once('   const res=afterBattle(appliedRewards,s);',`   assert.equal(star,1);
   const beforeLevel=s.game.party[0].lv;
   const res=afterBattle(appliedRewards,s);
   loopStudy.fights.push({battle:a.battles,site:node.id,beforeLevel,level:s.game.party[0].lv,
    xp:res.growth.map(m=>m.xp),result:b.result});`);
writeFileSync(file,source);

