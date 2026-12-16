"""Instrument verification worktree only; per-revision production sources remain intact."""
from pathlib import Path
def replace_once(p,old,new):
    text=p.read_text()
    if text.count(old)!=1: raise ValueError(f'{p}: expected one instrumentation anchor: {old}')
    p.write_text(text.replace(old,new,1))
battle=Path('game/js/battle.js')
replace_once(battle,"if (s.isFinal && !s.effect.jump_landing) { m.ultimateGauge = 0;","if (s.isFinal && !s.effect.jump_landing) { hitCollectors.get(b)?.push({ target: { side: 'ally', i }, telemetry: 'ultimate', exSpent: m.ultimateGauge ?? 0 }); m.ultimateGauge = 0;")
replay=Path('game/verification/difficulty-step5/replay-combat.mjs')
replace_once(replay,"const entry=remaining(data,g,b);","const entry=remaining(data,g,b);\n  const telemetry={allyDamageDealt:0,enemyDamageRecordedUnattributed:0,allyHpRestored:0,ultimateUses:0,exSpent:0};")
replace_once(replay,"for (const hit of collectBattleHits(b,()=>{result=fn();})) {","""for (const hit of collectBattleHits(b,()=>{result=fn();},{recoveries:true})) {
      if (hit.target.side==='enemy' && hit.source?.side==='ally') telemetry.allyDamageDealt+=hit.damage??0;
      if (hit.target.side==='enemy' && hit.source?.side!=='ally') telemetry.enemyDamageRecordedUnattributed+=hit.damage??0;
      if (hit.target.side==='ally' && hit.resource==='HP') telemetry.allyHpRestored+=hit.recovery??0;
      if (hit.telemetry==='ultimate') { telemetry.ultimateUses++; telemetry.exSpent+=hit.exSpent; }""")
replace_once(replay,"return {...cost,enemyActions,","return {...cost,...telemetry,enemyActions,")
runner=Path('game/verification/combat-rev694/stages-run.mjs')
replace_once(runner,"'incapacitations','enemyActions'","'incapacitations','enemyActions','allyDamageDealt','enemyDamageRecordedUnattributed','allyHpRestored','ultimateUses','exSpent','hpBefore','hpAfter','hpMax','mpBefore','mpAfter','mpMax','hpRemainingPct','mpRemainingPct'")
replace_once(runner,"for(const key of stats)t[key]+=a[key]??0;","for(const key of stats){ if(!Number.isFinite(a[key])) throw Error('Missing telemetry '+key); t[key]+=a[key]; }")
