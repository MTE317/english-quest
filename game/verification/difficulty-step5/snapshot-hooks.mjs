// Shared native-campaign seams for earned-party capture.
export const snapshotHooks=[
 [" s.startNew(createNewGame(data,defaultPartySpecs(data)));", 
  " s.startNew(createNewGame(data,compositionSpecs(data,process.env.EQ5_COMPOSITION)));"],
 [" const ledger=createEconomy(data,s.game,econArm);", 
  " const ledger=createEconomy(data,s.game,econArm); const snap5=createSnapshotCollector(data,s.game,opts.profile,seed,process.env);"],
 ["  ledger.transaction(at(),kind,observation,s.game);",
  "  ledger.transaction(at(),kind,observation,s.game); snap5.transaction(kind,observation,s.game);"],
 ["  gearFlow?.equipped(s.game,{battle:a.battles,trip:a.trips,at:'town'});\n  return true;",
  "  gearFlow?.equipped(s.game,{battle:a.battles,trip:a.trips,at:'town'});\n  snap5.prepare(s.game,track,workshopRng); snap5.town(s.game,a,ledger.site); return true;"],
 ["   ledger.arrive({battle:a.battles+1,trip:a.trips,site:node.id,star},s.game,r);", 
  "   ledger.arrive({battle:a.battles+1,trip:a.trips,site:node.id,star},s.game,r); snap5.arrive(star,node.id,s.game,r,a);"],
 ["   ledger.battle(context,b,res,before,s.game,bounty);",
  "   ledger.battle(context,b,res,before,s.game,bounty); snap5.battle(star,before,s.game,b.result);"],
 ["  if(restocks>0){currentGoal=restockSite(g,lastFail);restocks--;}",
  "  if(restocks>0){currentGoal=restockSite(g,lastFail);restocks--;} currentGoal=snap5.trainingSite(g,currentGoal,plan,firstSuccessfulGrass);"],
 [" a.economyStep4=ledger.finish(at(),s.game,s.run);",
  " a.economyStep4=ledger.finish(at(),s.game,s.run); a.step5Snapshots=snap5.finish(); a.step5Coverage=snap5.coverage();"],
];
