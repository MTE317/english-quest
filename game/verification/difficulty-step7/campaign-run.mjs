// Reuse #636's native campaign, changing only selected QA policy inputs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [profile='standard',start='1',count='1',limit='300',accuracy='80',diary='0',composition='balanced',arm='A',candidate,focusSite,mode='all'] = process.argv.slice(2);
assert(['standard','beginner','expert'].includes(profile));
assert(['60','80','100'].includes(accuracy)&&['0','1'].includes(diary));
assert(['balanced','physical','magic','defense','control'].includes(composition));
assert([start,count,limit].every(n=>/^[1-9]\d*$/.test(n)));
assert(['A','B','C','D'].includes(arm));
assert.equal(Boolean(candidate&&candidate!=='-'),arm==='C','provide candidate item-value JSON only for C');
assert((mode==='all'||arm==='C'&&['attack','ward','ward-boss','support','spam'].includes(mode)||arm==='D'&&['hp','mp'].includes(mode)||arm==='A'&&mode==='retreat'));
assert(!focusSite||/^map[3-5]_[a-z_]+$/.test(focusSite));
const values=arm==='C'?JSON.stringify(JSON.parse(await readFile(candidate,'utf8'))):'{}';
const ref=execFileSync('git',['rev-parse','HEAD'],{cwd:fileURLToPath(new URL('../../../',import.meta.url)),encoding:'utf8'}).trim();
assert.match(ref,/^[0-9a-f]{40}$/);
if(process.env.EQ_CAMPAIGN_COMMIT)assert.equal(process.env.EQ_CAMPAIGN_COMMIT,ref,'label must match the checked-out engine/data');
const source=new URL('../economy-step4/run.mjs',import.meta.url);
const tmp=new URL('.step6-native-'+randomUUID()+'.mjs',source);
let body=await readFile(source,'utf8');
const battleHook="edit(\"    resolvePending(data,s.game,b,correct);\",";
assert.equal(body.split(battleHook).length,2);
body=body.replace('    const observation=ledger.actionBefore(s.game,b);','    const step7Action=qa7.capture(s.game,b);\n    const observation=ledger.actionBefore(s.game,b);').replace('    const resolved=resolvePending(data,s.game,b,correct);','    const resolved=resolvePending(data,s.game,b,correct);\n    qa7.observe(step7Action,s.game,b,correct,qa7Used,{site:node.id,star,battle:a.battles+1,trip:a.trips});\n    delete b.step7ResolvedItem;');
const oldPrep="  if (econSite && currentGoal===econSite) prepareBranchAlchemy(data,g,byId.get(econSite).rank,a.branchPrep??={},track);";
const oldUse="    if(node.id===econSite) action=branchAction(data,s.game,b,options,action,{guard:true,alchemy:true},branchMetrics);";
for(const seam of [oldPrep,oldUse]){assert.equal(body.split(seam).length,2);body=body.replace(seam,'');}
const focal="optionalTargets.includes(econSite)";
assert.equal(body.split(focal).length,2);
body=body.replace(focal,'Object.hasOwn(focus,econSite)');
// The STEP4 optional-boss short route jumps from the well to the focal map.
// Keep the published natural progression prefix so the party earns intervening gear.
const shortcut="econSite?['map1_well',econSite]:branchAudit?";
assert.equal(body.split(shortcut).length,2);
const progression = ['map1_well','map2_sluice_ruins','map2_white_quarry','map3_wave_shore',
 'map3_seabreeze_cliffs','map4_ash_foothills','map5_transport','map5_autonomous_district','map5_corrosion_lab'];
const insertAt={map3_ocean_palace:5,map5_sealed_corridor:7,map5_abandoned_foundry:7,
 map5_central_elevator:8,map5_ancient_city_heart:9,map5_sector_zero:9};
const focalGoals=Object.fromEntries(Object.entries(insertAt).map(([site,n])=>[site,[...progression.slice(0,n),site]]));
body=body.replace(shortcut,'econSite?('+JSON.stringify(focalGoals)+')[econSite]:branchAudit?');

const itemMarker="const nativeReturn=";
assert.equal(body.split(itemMarker).length,2);
const activeItem="  const preserve = partyPassive(data, game, b, 'save');";
const markerCode="assert.equal(battleBody.split("+JSON.stringify(activeItem)+").length,2);\nbattleBody=battleBody.replace("+JSON.stringify(activeItem)+","+JSON.stringify("  b.step7ResolvedItem=it.id;\n"+activeItem)+");\n";
body=body.replace(itemMarker,markerCode+itemMarker);
const nativeFlag="'--trace-entry','--progress'";
assert.equal(body.split(nativeFlag).length,2);
if(mode==='retreat')body=body.replace(nativeFlag,nativeFlag+",'--step2-gear-flow=early-feather'");
const anchor='try {\n  await writeFile(battleTemporary,battleBody';
assert.equal(body.split(anchor).length,2,'STEP4 runner seam changed');
const hooks=[
 ["    if(a.trips%3===0)track('enchant',()=>enchant(data,g,first,null,workshopRng));",
  "    if(a.trips%3===0){ if(affordableWorkshopRoll(data,g,enchantDefinition(data,first),'full'))track('enchant',()=>enchant(data,g,first,null,workshopRng)); }"],
 ["    else if(valid)track('reroll',()=>reroll(data,g,first,valid,workshopRng));",
  "    else if(valid&&affordableWorkshopRoll(data,g,definitionForInstance(data,first),'value'))track('reroll',()=>reroll(data,g,first,valid,workshopRng));"],
 ["   let b=s.run.battle;","   let b=s.run.battle;\n   qa7.recordEntry(s.run,b,{site:r.dungeonId,battle:a.battles+1,trip:a.trips});"],
 ["    if(!nextTurn(data,s.game,b,observedEnemyAction?{onEnemyAction:observedEnemyAction}:undefined))break;","    if(!nextTurn(data,s.game,b,{onEnemyAction:(i,name)=>{observedEnemyAction?.(i,name);qa7.recordEnemyAction(r,b,i,name,{site:r.dungeonId,battle:a.battles+1,trip:a.trips});}}))break;"],
 [" ...growthCases,"," ...Object.fromEntries(Object.entries(growthCases).map(([k,v])=>[k,{...v,rate:Number(process.env.EQ6_RATE)/100}])), "],
 [" s.startNew(createNewGame(data,defaultPartySpecs(data)));", 
  " s.startNew(createNewGame(data,compositionSpecs(data,process.env.EQ6_COMPOSITION)));"],
 [" const ledger=createEconomy(data,s.game,econArm);", 
  " const ledger=createEconomy(data,s.game,econArm); const nat6=createAcceptance(data,s.game);"],
 ["  gearFlow?.equipped(s.game,{battle:a.battles,trip:a.trips,at:'town'});\n  return true;",
  "  gearFlow?.equipped(s.game,{battle:a.battles,trip:a.trips,at:'town'});\n  nat6.town(s.game,a); return true;"],
 ["   ledger.arrive({battle:a.battles+1,trip:a.trips,site:node.id,star},s.game,r);",
  "   ledger.arrive({battle:a.battles+1,trip:a.trips,site:node.id,star},s.game,r); nat6.entry(a,node,s.game,r,b);"],
 ["   const before=ledger.before(s.game);\n   const bounty=",
  "   nat6.finishFight(a,s.game,b,asked); const before=ledger.before(s.game);\n   const bounty="],
 ["    const here=byId.get(r.dungeonId);\n    ledger.clear(", 
  "    const here=byId.get(r.dungeonId); nat6.clear(a,here,r);\n    ledger.clear("],
 [" a.economyStep4=ledger.finish(at(),s.game,s.run);",
  " a.economyStep4=ledger.finish(at(),s.game,s.run); a.naturalAcceptance={...nat6.complete(a.economyStep4.events),composition:process.env.EQ6_COMPOSITION};"],
 ["function campaign(opts, seed) {","function campaign(opts, seed, baseData=data) {\n const qa7=step7Policy(baseData,null,process.env.EQ7_ARM,JSON.parse(process.env.EQ7_VALUES),process.env.EQ7_MODE),data=qa7.data;"],
 ["  let p=plan(g,currentGoal);","  qa7.prepare(g,currentGoal,byId.get(currentGoal)?.rank??1,a.battles,a.trips,track);\n  let p=plan(g,currentGoal);"],
 ["   startNextBattle(data,s);","   qa7.beforeBattle(s,r.dungeonId,a.battles+1,a.trips,track);\n   startNextBattle(data,s);"],
 ["   let asked=0,ticks=0;","   const qa7Used={total:0};\n   let asked=0,ticks=0;"],
 ["    if(pairedEntry)add(pairedEntry.commands,","    action=qa7.choose(s.game,b,options,action,qa7Used);\n    if(pairedEntry)add(pairedEntry.commands,"],
 [" a.censor=a.halt"," a.step7=qa7.ledger;\n a.censor=a.halt"],
];
body=body.replace(anchor,[
 'body='+JSON.stringify("import { createAcceptance } from '../difficulty-step6-acceptance/natural-observe.mjs';\nimport { step7Policy, focus } from '../difficulty-step7/campaign-policy.mjs';\nimport { compositionSpecs } from '../difficulty-step5/snapshot-catalog.mjs';\nimport { affordableWorkshopRoll } from '../difficulty-step7/workshop-budget.mjs';\nconst historicalWorkshop = await import('../../js/workshop.js');\nconst { enchantDefinition } = historicalWorkshop.enchantDefinition ? historicalWorkshop : await import('../legacy-adventure-v3/workshop.js');\nimport { definitionForInstance } from '../../js/individual-equipment.js';\n")+'+body;',
 ...hooks.map(([a,b])=>"edit("+JSON.stringify(a)+","+JSON.stringify(b)+");"),
 anchor
].join('\n'));
try {
 await writeFile(tmp,body,{flag:'wx'});
 const child=spawn(process.execPath,[fileURLToPath(tmp),'A',profile,start,count,limit,diary==='1'?'diary':focusSite?'optional':'main',...(focusSite?[focusSite]:[])],
  {stdio:'inherit',env:{...process.env,EQ7_ARM:arm,EQ7_VALUES:values,EQ7_MODE:mode,EQ6_RATE:accuracy,EQ6_COMPOSITION:composition,EQ_CAMPAIGN_COMMIT:ref}});
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)});
 assert.equal(code,0,'native campaign failed');
} finally { await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;}); }
