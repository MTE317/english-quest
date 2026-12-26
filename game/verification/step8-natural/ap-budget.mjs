// Actual town checkpoint AP and outstanding cost of available experienced-job skills.
// The cost assumes every remaining skill is acquired and raised to MAX, not an
// injected skill/build or a claim that every skill is simultaneously equipped.
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {jobSkills,learnedSkillLevel,skillMaxLevel} from '../../js/growth.js';
const data=await loadLiveData();
const result=[];
for(const path of process.argv.slice(2)){
  const raw=await readFile(path);
  const cp=JSON.parse(path.endsWith('.gz')?gunzipSync(raw):raw);
  const game=JSON.parse(Object.fromEntries(cp.gameStorage)['englishQuest.save.v5']).game;
  const party=game.party.map(m=>{
    const equipped=new Set([...(m.loadout.actions??[]),...(m.loadout.passives??[]),...(m.loadout.ultimate??[])]);
    const jobs=[...new Set([m.job,...(m.visitedJobs??[])])].filter(j=>data.jobsById.has(j)).map(job=>{
      const skills=jobSkills(data,job,m);
      const details=skills.map(s=>{
        const lv=learnedSkillLevel(m,s);
        const outstanding=(lv===0?s.apToLearn:0)+(s.effect?.levels??[]).slice(Math.max(0,lv-1)).reduce((n,l)=>n+l.ap,0);
        return {id:s.id,lv,max:skillMaxLevel(s),outstanding,equipped:equipped.has(s.id)};
      });
      return {job,count:details.length,learned:details.filter(s=>s.lv>0).length,maxed:details.filter(s=>s.lv===s.max).length,maxOutstanding:details.reduce((n,s)=>n+s.outstanding,0),equippedOutstanding:details.filter(s=>s.equipped).reduce((n,s)=>n+s.outstanding,0)};
    });
    return {lv:m.lv,job:m.job,ap:m.ap,activeJobOutstanding:jobs.find(j=>j.job===m.job)?.maxOutstanding??0,experiencedJobOutstanding:jobs.reduce((n,j)=>n+j.maxOutstanding,0),jobs};
  });
  result.push({case:cp.config.incenseMode==='none'?'100-none':cp.config.accuracy,star:cp.star,completed:cp.row===null&&cp.star===13,totalQuestions:cp.totalQuestions,party,totalAP:party.reduce((n,m)=>n+m.ap,0),totalActiveOutstanding:party.reduce((n,m)=>n+m.activeJobOutstanding,0),totalExperiencedOutstanding:party.reduce((n,m)=>n+m.experiencedJobOutstanding,0)});
}
console.log(JSON.stringify(result,null,2));
