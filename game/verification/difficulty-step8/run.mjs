// Run native STEP7 instrumentation with STEP8 spending decisions only.
// The caller must place the pinned STEP7 verification directory in this checkout.
import assert from 'node:assert/strict';
import { readFile,writeFile,unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { policies } from './budget-policy.mjs';
const [mode,start='1',count='1',cap='300',rate='80']=process.argv.slice(2);
const policy=policies[mode];
assert(policy&&[start,count,cap].every(x=>/^[1-9]\d*$/.test(x)));
assert(['60','65','80','95'].includes(rate));
const source=new URL('../difficulty-step7/campaign-run.mjs',import.meta.url);
const temporary=new URL('./.step8-budget-'+randomUUID()+'.mjs',source);
let text=await readFile(source,'utf8');
function single(before,after) {
 assert.equal(text.split(before).length,2,'STEP7 seam changed: '+before);
 text=text.replace(before,after);
}
single("['60','80','100'].includes(accuracy)","['60','65','80','95','100'].includes(accuracy)");
single("const hooks=[\n",`const hooks=[
 ["  line.push({trip:a.trips,target:currentGoal,depart:destination.id});",
  "  line.push({trip:a.trips,target:currentGoal,targetStar:byId.get(currentGoal)?.rank??null,depart:destination.id});"],
 ["  const info=guildHabitatOffers(data,g).find(x=>x.id===goalIds[target]&&!x.purchased&&x.price&&g.gold>=5000+x.price);\\n  if(info)track('guildInfo',()=>buyGuildHabitat(data,g,info.id));",
  "  buyMapInfo(data,g,[goalIds[target],lastFail,'map1_grassland'],budget8,track);"],
 ["    const n=Math.min(Math.min(goal,LOOT_FORMULAS.item_max)-(g.items[id]??0),Math.floor((g.gold-500)/price));",
  "    const choice8=stockDecision(budget8,g.gold,price,g.items[id]??0,goal,LOOT_FORMULAS.item_max,['potion','ether'].includes(id));\\n    const n=choice8.quantity;\\n    if(choice8.unaffordable) misses8.push({trip:a.trips,battle:a.battles,star:ledger.star,id,gold:g.gold,price});"],
 ["    if(q?.unlocked&&item.enh<(target>=2?5:3)&&g.gold-q.price>=500&&wanted>=1&&availableStones(g,q.stone)>=q.stone.count",
  "    if(budget8.workshop&&q?.unlocked&&item.enh<(target>=2?5:3)&&g.gold-q.price>=budget8.floor&&wanted>=1&&availableStones(g,q.stone)>=q.stone.count"],
 ["   if(first){", "   if(first&&budget8.roll!=='skip'){"],
`);
single("const nat6=createAcceptance(data,s.game);", "const nat6=createAcceptance(data,s.game); const budget8=policies[process.env.EQ8_POLICY]; const misses8=[]; const wallet8={}; const targetClears8=[];");
// Existing STEP7 rewrites this native roll line, so change the guarded replacement,
// not the anchor in the older campaign source.
single("if(a.trips%3===0){ if(affordableWorkshopRoll(data,g,enchantDefinition(data,first),'full'))",
 "if(a.trips%3===0||budget8.roll==='prioritize'&&a.trips%2===0){ if(affordableWorkshopRoll(data,{...g,gold:Math.max(0,g.gold-budget8.floor)},enchantDefinition(data,first),'full'))");
single("else if(valid&&affordableWorkshopRoll(data,g,definitionForInstance(data,first),'value'))",
 "else if(valid&&affordableWorkshopRoll(data,{...g,gold:Math.max(0,g.gold-budget8.floor)},definitionForInstance(data,first),'value'))");
single("nat6.town(s.game,a); return true;", "nat6.town(s.game,a); wallet8[ledger.star]=s.game.gold; return true;");
single("nat6.clear(a,here,r);",
 "nat6.clear(a,here,r); if(here.id===currentGoal&&(r.bossDefeated||!here.bossId)&&!targetClears8.some(x=>x.target===here.id&&x.trip===a.trips))targetClears8.push({target:here.id,trip:a.trips,battle:a.battles});");
single("a.step7=qa7.ledger;\\n a.censor=a.halt","a.step7=qa7.ledger; a.step8={policy:process.env.EQ8_POLICY,misses:misses8,walletByStar:wallet8,targetClears:targetClears8};\\n a.censor=a.halt");
single("import { affordableWorkshopRoll } from '../difficulty-step7/workshop-budget.mjs';\\n", "import { affordableWorkshopRoll } from '../difficulty-step7/workshop-budget.mjs';\\nimport { policies,buyMapInfo,stockDecision } from '../difficulty-step8/budget-policy.mjs';\\n");
try {
 await writeFile(temporary,text,{flag:'wx'});
 const path=fileURLToPath(temporary);
 const child=spawn(process.execPath,[path,policy.profile,start,count,cap,rate,'0','balanced',policy.alchemy,'-'],{
  stdio:'inherit',env:{...process.env,EQ8_POLICY:mode},
 });
 const status=await new Promise((resolve,reject)=>{child.once('close',resolve);child.once('error',reject)});
 assert.equal(status,0,'STEP8 native campaign failed');
} finally { await unlink(temporary).catch(e=>{if(e.code!=='ENOENT')throw e;}); }
