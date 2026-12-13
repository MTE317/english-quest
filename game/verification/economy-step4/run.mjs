import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { arms, policies } from './economy-model.mjs';

// The release campaign already uses native battles, UI actions and saves. Use
// scoped, fail-closed hooks in a temporary module (same relative-import root)
// instead of duplicating it or editing any shipped JavaScript.
const [arm, profile, start='1', count='2', limit='300', policy='main', site] = process.argv.slice(2);
assert(arms.includes(arm) && ['beginner','standard','expert'].includes(profile) && policies.includes(policy));
assert([start,count,limit].every(n => /^[1-9]\d*$/.test(n)));
assert.equal(Boolean(site), policy === 'optional');
const source = new URL('../difficulty-design/campaign-play.mjs', import.meta.url);
const identifier = randomUUID();
const temporary = new URL('.economy-step4-'+identifier+'.mjs', source);
const battleSource = new URL('../../js/battle.js', import.meta.url);
const battleTemporary = new URL('.economy-step4-'+identifier+'.mjs', battleSource);
let battleBody = await readFile(battleSource,'utf8');
// The native function clears its ephemeral action state. Read the exact
// local marker before returning; do not add any effects or RNG calls.
const nativeReturn='  return { cm };\n}';
const startResolver=battleBody.indexOf('export function resolvePending(');
const endResolver=battleBody.indexOf(nativeReturn,startResolver);
assert(startResolver>=0&&endResolver>startResolver);
battleBody=battleBody.slice(0,endResolver)
  +"  return { cm, executed:Boolean(performed), actualSkillId:chosenSkill?.id };\n}"
  +battleBody.slice(endResolver+nativeReturn.length);

let body = await readFile(source, 'utf8');
function edit(before, after) {
  assert.equal(body.split(before).length,2,'Review campaign hook: '+before);
  body=body.replace(before,after);
}
edit('prepareQuizAction, resolvePending, setPending','prepareQuizAction, setPending');
body=`import { resolvePending } from '../../js/.economy-step4-${identifier}.mjs';\n`+body;
body="import { prepareBranchAlchemy, branchAction } from '../growth-step2/branches-policy.mjs';\n"+body;
body="import { armData, enhancementData, createEconomy, moreJobs, trainUltimates, chooseUltimate, optionalTargets } from '../economy-step4/economy-model.mjs';\n"+body;
edit("const star2StatsPilot=process.argv.includes('--star2-stat-pilot');", `const econArm=process.env.EQ_ECONOMY_ARM, econPolicy=process.env.EQ_ECONOMY_POLICY;
const star2StatsPilot=process.argv.includes('--star2-stat-pilot');`);
edit("const liveData=await loadLiveData({publishEquipment:!equipmentAudit});",
  "const liveData=armData(await loadLiveData({publishEquipment:!equipmentAudit}),econArm);\nconst enhanceData=enhancementData(liveData,econArm);");
edit("const routeGoals=branchAudit?", `const econSite=process.env.EQ_ECONOMY_SITE;
assert(!econSite||optionalTargets.includes(econSite), 'unknown optional boss');
const routeGoals=econSite?['map1_well',econSite]:branchAudit?`);
edit(" const initGold=s.game.gold, startingAp=s.game.party.map(m=>m.ap);", ` const initGold=s.game.gold, startingAp=s.game.party.map(m=>m.ap);
 const ledger=createEconomy(data,s.game,econArm);
 const at=()=>({battle:a.battles,trip:a.trips,site:s.run?.dungeonId??ledger.site,star:byId.get(s.run?.dungeonId)?.rank??ledger.star});
`);
edit("  const x=fn(), after=stock(s.game);", `  const observation=ledger.before(g,['develop','inheritLearn','changeJob','inheritEquip','trainUltimate'].includes(kind));
  const x=fn(), after=stock(s.game);
  ledger.transaction(at(),kind,observation,s.game);
`);
edit("   develop(data,g,opts.profile,a.trips,a.policy);", `   track('develop',()=>develop(data,g,opts.profile,a.trips,a.policy));
   if(econPolicy==='multi'){
    moreJobs(data,g,ledger.star,track);
    if(ledger.star>=3)track('trainUltimate',()=>trainUltimates(data,g));
   }
`);
edit("    const q=enhanceQuote(data,g,item);", "    const q=enhanceQuote(enhanceData,g,item);");
edit("track('enhance',()=>enhance(data,g,item,workshopRng))","track('enhance',()=>enhance(enhanceData,g,item,workshopRng))");
edit("  let p=plan(g,currentGoal);", `  if (econSite && currentGoal===econSite) prepareBranchAlchemy(data,g,byId.get(econSite).rank,a.branchPrep??={},track);
  let p=plan(g,currentGoal);`);
edit("   let asked=0,ticks=0;", "   const branchMetrics={}, rejectedFinals=new Set();\n   let asked=0,ticks=0;");
edit("    if(pairedEntry)add(pairedEntry.commands,", `    if(econPolicy==='multi') action=chooseUltimate(data,s.game,b,options,action,rejectedFinals);
    if(node.id===econSite) action=branchAction(data,s.game,b,options,action,{guard:true,alchemy:true},branchMetrics);
    if(pairedEntry)add(pairedEntry.commands,`);
edit("  if(!opts.hours)return;", "  const hours=econPolicy==='diary'?1:opts.hours; if(!hours)return;");
edit("minutes:60*opts.hours","minutes:60*hours");
edit("  returnToTown(data,s,item);", `  const context=at(), beforeBank=ledger.before(s.game);
  returnToTown(data,s,item);
  ledger.settle(context,beforeBank,s.game,item?'feather':'return',bag.gear.length);
`);
edit("   const node=byId.get(r.dungeonId), star=node.rank;", `   const node=byId.get(r.dungeonId), star=node.rank;
   ledger.arrive({battle:a.battles+1,trip:a.trips,site:node.id,star},s.game,r);
`);
edit("   if(r.state==='cleared'){\n    const here=byId.get(r.dungeonId);", `   if(r.state==='cleared'){
    const here=byId.get(r.dungeonId);
    ledger.clear({battle:a.battles,trip:a.trips,site:here.id,star:here.rank},s.game,r,Boolean(r.bossDefeated));
`);
edit("    resolvePending(data,s.game,b,correct);", `    const observation=ledger.actionBefore(s.game,b);
    const resolved=resolvePending(data,s.game,b,correct);
    if(econPolicy==='multi'&&resolved.blocked&&data.skills.get(action.skillId)?.isFinal)rejectedFinals.add(action.skillId);
    ledger.action({battle:a.battles+1,trip:a.trips,site:node.id,star},observation,s.game,b,resolved);
`);
edit("   const res=afterBattle(appliedRewards,s);", `   const before=ledger.before(s.game);
   const bounty=(b.encounterKind==='bounty' && r.bountyEncounter?.instanceId===b.encounterInstanceId
     &&r.bountyEncounter.state==='fighting')
      ?(b.enemies.find(e=>e.bounty)?.rewardProfile?.gold??r.bounty.rewardGold):0;
   const res=afterBattle(appliedRewards,s);
   const context={battle:a.battles,trip:a.trips,site:node.id,star,rounds:b.round,questions:asked};
   if(ledger.adjustAp(star,res,s.game))assert.ok(s.save(),'workshop simulation AP save failed');
   ledger.battle(context,b,res,before,s.game,bounty);
   if(!s.run)ledger.settle(context,before,s.game,res.wiped?'wipe':'timeout-return',0);
`);
edit("  assert.equal(a.growth.diaryDraws,0,'growth campaigns must not draw study-journal rewards');", `  assert.equal(a.growth.diaryDraws>0,econPolicy==='diary','study diary sensitivity must be isolated');`);
edit(" a.censor=a.halt", " a.economyStep4=ledger.finish(at(),s.game,s.run);\n a.censor=a.halt");
edit("const results={limit,perCase,seedStart,", "const results={limit,perCase,seedStart,economyStep4:{arm:econArm,policy:econPolicy,optional:econSite??null},");
try {
  await writeFile(battleTemporary,battleBody,{flag:'wx'});
  await writeFile(temporary,body,{flag:'wx'});
  const child=spawn(process.execPath,[fileURLToPath(temporary),'--public-audit','--public-branches',
    '--trace-entry','--progress','--case='+profile,'--samples='+count,'--battles='+limit,'--seed-start='+start],
    {stdio:'inherit',env:{...process.env,EQ_ECONOMY_ARM:arm, EQ_ECONOMY_POLICY:policy, ...(site?{EQ_ECONOMY_SITE:site}:{})}});
  const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
  assert.equal(code,0,'native campaign failed');
} finally {
  for(const file of [temporary,battleTemporary])
    await unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error;});
}
