import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const base='b99eade1c20dd2aff9f20362ba7b5ed94a986522';
const [file]=process.argv.slice(2), j=JSON.parse(readFileSync(file,'utf8'));
assert.equal(j.commit,base);
assert.equal(j.publicAudit,true);
assert.equal(j.economyStep4.arm,'A');
const sum=xs=>xs.reduce((x,y)=>x+y,0);
const amount=(obj,rx)=>sum(Object.entries(obj??{}).filter(([k])=>rx.test(k)).map(([,n])=>n));
const stone=/^enhancement_stone_star_/;
const crystals=/^rarity_(?:crystal_|promotion_crystal$|transfer_crystal$)/;
const out=[];
for(const r of j.results.standard.runs){
  const e=r.economyStep4, events=e.events, model=r.economy760;
  const accepted=kind=>events.filter(z=>z.kind===kind);
  const journal=accepted('study'), claims=accepted('habitatReward');
  assert.equal(journal.length,r.growth.diaryDraws,'journal draws must appear once in the town ledger');
  assert.equal(model.journal?.length,journal.length,'journal callback was duplicated or missed');
  for(let i=0;i<journal.length;i++) {
    const draw=model.journal[i];
    assert.match(draw.rank,/^star[1-7]$/);
    assert.equal(journal[i].materials[draw.id],draw.count);
  }
  assert.equal(new Set(model.claims.map(x=>x.key)).size,model.claims.length);
  assert.equal(claims.length,model.claims.length,'missing or duplicated habitat grants');
  for(const z of claims){
    assert.equal(z.gold,0);
    assert(Object.keys(z.materials).every(id=>crystals.test(id)));
  }
  const totalGold=sum(events.map(z=>z.gold??0));
  assert.equal(e.initial.gold+totalGold,e.final.gold,'gold did not reconcile');
  assert.equal(accepted('wipe').length,r.wipes);
  for(const w of accepted('wipe')){
    assert.equal(w.loot.bankedGold,0);
    assert.equal(w.loot.keptGear,0);
    assert.equal(w.loot.lostGold,w.loot.battleGold+w.loot.bountyGold);
    for(const id of new Set([...Object.keys(w.materials),...Object.keys(w.loot.lostMaterials)])){
      assert(Math.abs((w.materials[id]??0)-(w.loot.lostMaterials[id]??0))<=1,'odd-count wipe rounding');
    }
  }
  for(const x of accepted('dismantle'))assert.equal(x.gold,0,'disassembly paid both currencies');
  for(const x of accepted('sellGear'))assert.deepEqual(x.materials,{},'sale paid both currencies');
  const byStar={};
  for(const at of model.town){
    const row=byStar[at.star]??={visits:0,replacement:0,upgrade:0,reroll:0,brew:0,allFour:0,stoneBlocked:0,goldBlocked:0,powderBlocked:0};
    row.visits++; row.replacement+=Number(at.carry>0);row.upgrade+=Number(at.upgrade.available>0);row.reroll+=Number(at.rolls.available>0);row.brew+=Number(at.brew>0);
    row.allFour+=Number(at.carry>0&&at.upgrade.available>0&&at.rolls.available>0&&at.brew>0);
    row.stoneBlocked+=at.upgrade.stoneBlocked;row.goldBlocked+=at.upgrade.goldBlocked;row.powderBlocked+=at.rolls.powderBlocked;
  }
  out.push({seed:r.seedIndex,arm:model.arm,fights:r.battles,win:r.wins,wipes:r.wipes,questions:r.asked,level:r.final.level,
    reachedStars:Object.keys(r.naturalAcceptance.arrival).map(Number),
    income:sum(accepted('battleRewards').map(z=>z.gold)),lostGold:sum(accepted('wipe').map(z=>z.loot.lostGold)),
    pendingGold:e.final.pending.gold, gold:e.final.gold, stone:r.final.stock.stone, mana:r.final.stock.mana,
    powder:r.final.stock.powder, essence:r.final.stock.essence, sales:sum(accepted('sellGear').map(x=>x.gold)),
    salvageStones:sum(accepted('dismantle').map(x=>amount(x.materials,stone))),
    journalDraws:journal.length,journalRanks:[...new Set(model.journal.map(d=>d.rank))],journalStones:sum(journal.map(x=>amount(x.materials,stone))),
    habitatClaims:claims.length,habitatCrystals:sum(claims.map(x=>amount(x.materials,crystals))),byStar});
}
console.log(JSON.stringify({base,out},null,2));
