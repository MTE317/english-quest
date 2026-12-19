"""Apply experiment to a scratch checkout only. Refuse to touch an unmarked checkout."""
import pathlib, sys
root=pathlib.Path(sys.argv[1])
assert (root/'.status-design-scratch').is_file(), 'scratch marker missing'
p=root/'game/js/battle.js'
s=p.read_text()
def replace(a,b,n=1):
 global s
 assert s.count(a)==n, (a[:120],s.count(a),n)
 s=s.replace(a,b)
replace("const STATUS_TIERS = Object.freeze", """// Experiment only: the source is patched in a disposable copy; baseline/fixed arms share this file.
export const statusValueFor = (data,id,side) => data.statusDesign?.values[id]?.[side] ?? data.statusEffects.get(id)?.value ?? 0;
export function statusBaseRateFor(data,id,rate) {
  const c=data.statusDesign;
  if(!c)return rate;
  if(id==='fear')return rate*c.fearRateMultiplier;
  if(id==='stun')return Math.max(rate,Math.min(c.stunBoostCap,rate*c.stunRateMultiplier));
  return rate;
}
const STATUS_TIERS = Object.freeze""")
replace('battleAffix(data,game.party[i], `STATUS_RES:${id}`) / 100','battleAffix(data,game.party[i], `STATUS_RES:${id}`, data.statusDesignFixedResistance ? data : null) / 100')
replace("return clamp(p, 0, f(data, 'status_rate_cap'));","return clamp(p, 0, Math.min(f(data, 'status_rate_cap'), id==='fear' && data.statusDesign ? data.statusDesign.fearEnemyFinalCap[enemy.boss?'boss':'normal'] : id==='stun'&&data.statusDesign?.stunEnemyFinalCap ? data.statusDesign.stunEnemyFinalCap[enemy.boss?'boss':'normal'] : 1));")
replace("(k === 'str' && has(a, 'dot_strdown', data) ? OLD_DOWN_RATE : 0);","(k === 'str' && has(a, 'dot_strdown', data) ? data.statusDesign?.burnStrDown.ally ?? OLD_DOWN_RATE : 0)\n      + (k==='spd' && a.statuses.bind ? data.statusDesign?.bindSpdDown.ally ?? 0 : 0);")
replace("(enemy.statuses.statdown ? OLD_DOWN_RATE : 0));","(enemy.statuses.statdown ? OLD_DOWN_RATE : 0) + (key==='spd' && enemy.statuses.bind ? data.statusDesign?.bindSpdDown.enemy ?? 0 : 0));")
replace("function blockedAction(data, b, unit) {","function blockedAction(data, b, unit) {\n  const side=b.enemies.includes(unit)?'enemy':'ally';")
replace("chance(b, st.value)) skip = st;","chance(b, statusValueFor(data,id,side))) skip = st;")
replace("chance(b, confusion.value) ? confusion : null;","chance(b, statusValueFor(data,confusion.id,b.enemies.includes(unit)?'enemy':'ally')) ? confusion : null;")
replace("function updateMp(data, statuses, resources, maximum, regen) {","function updateMp(data, statuses, resources, maximum, regen, side) {")
replace("maximum * leak.value","maximum * statusValueFor(data,leak.id,side)")
replace("bval(b.partyBuffs, 'mp_regen'));","bval(b.partyBuffs, 'mp_regen'), 'ally');")
replace("enemy.mpRegen ?? 0);","enemy.mpRegen ?? 0, 'enemy');")
replace("mx * st.value * (state.n ?? 1)","mx * statusValueFor(data,id,'ally') * (state.n ?? 1)")
replace("state.n = (state.n ?? 1) + 1;","state.n = data.statusDesign ? Math.min(3,(state.n ?? 1)+1) : (state.n ?? 1)+1;")
replace("maxHp(data, m) * bleed.value","maxHp(data, m) * statusValueFor(data,bleed.id,'ally')")
replace("data.statusEffects.get(blind).value*(traits.blind_miss_mul??1)","statusValueFor(data,blind,'ally')*(traits.blind_miss_mul??1)")
replace("data.statusEffects.get(blind).value * (traits.blind_miss_mul ?? 1)","statusValueFor(data,blind,'ally') * (traits.blind_miss_mul ?? 1)")
replace("data.statusEffects.get('blind').value))","statusValueFor(data,'blind','enemy')))")
replace("rate * cm * (1 + statRate), control","statusBaseRateFor(data,key,rate) * cm * (1 + statRate), control")
replace("const current = enemy.statuses[st.id];","""if(data.statusDesign?.poisonToxicExclusive && st.id==='poison' && enemy.statuses.toxic)return false;
    if(data.statusDesign?.poisonToxicExclusive && st.id==='toxic')delete enemy.statuses.poison;
    const current = enemy.statuses[st.id];""")
replace("enemy.boss && control ? 1 : st.turns,","enemy.boss && control ? 1 : st.id==='fear'&&data.statusDesign ? (enemy.boss?data.statusDesign.enemyBossFearTurns:data.statusDesign.enemyFearTurns) : st.turns,")
replace("function finishEnemyTurn(enemy, data, b) {","""function finishEnemyTurn(enemy, data, b) {
  if(data.statusDesign&&enemy.statuses.fear)enemy.statuses.fear.turns=Math.min(enemy.statuses.fear.turns,enemy.boss?data.statusDesign.enemyBossFearTurns:data.statusDesign.enemyFearTurns);""")
replace("enemy.maxHp * st.value * (enemy.boss","enemy.maxHp * statusValueFor(data,id,'enemy') * (enemy.boss")
replace("enemy.maxHp * bleed.value * (state.potency","enemy.maxHp * statusValueFor(data,bleed.id,'enemy') * (state.potency")
replace("enemy.statuses.burn ? 1 - OLD_DOWN_RATE : 1","enemy.statuses.burn ? 1 - (data.statusDesign?.burnStrDown.enemy ?? OLD_DOWN_RATE) : 1")
replace("st.id, attackStatusRate, ts))","st.id, statusBaseRateFor(data,st.id,attackStatusRate), ts))")
replace("const cur = ta.statuses[st.id];","""if(data.statusDesign?.poisonToxicExclusive && st.id==='poison' && ta.statuses.toxic)continue;
          if(data.statusDesign?.poisonToxicExclusive && st.id==='toxic')delete ta.statuses.poison;
          const cur = ta.statuses[st.id];""")
replace("cur.n = Math.min(3, cur.n + 1); cur.turns = duration;","cur.n = data.statusDesign?1:Math.min(3, cur.n + 1); cur.turns = duration;")
replace("{ turns: duration, n: 1, ...(battleOnly ? {battleOnly:true} : {}) }","{ turns: duration, n: data.statusDesign&&st.id==='toxic' ? Math.min(3,cur?.n??1) : 1, ...(data.statusDesign&&st.id==='taunt'?{actor:e}:{}), ...(battleOnly ? {battleOnly:true} : {}) }")
replace("  if (p.action.type === 'skill') {\n","""  if(data.statusDesign && a.statuses.taunt && enemyCanAct(b.enemies[a.statuses.taunt.actor]??{hp:0})
    && ['attack','skill','item','landing'].includes(p.action.type)
    && targetKind(data,p.action,m,b)==='enemy')p.action={...p.action,target:a.statuses.taunt.actor};
  if (p.action.type === 'skill') {
""")
p.write_text(s)
s=p.read_text()
a="  if (!chance(b, p)) { log(b, `${enemy.name}には効かなかった`); return false; }"
assert s.count(a)==1
s=s.replace(a,"  data.statusDesignObserveChance?.(p,key);\n"+a)
s+="\nexport { inflictByActor as statusProbeInflict, allyTurnStart as statusProbeAllyStart, allyBleed as statusProbeBleed, blockedAction as statusProbeBlocked, forcedAction as statusProbeForced, tickStatuses as statusProbeTick, enemyTurn as statusProbeEnemyTurn, attackDamage as statusProbeAttackDamage, expireDoom as statusProbeDoom, healAlly as statusProbeHeal, enemyStatDebuff as statusProbeEnemyDebuff };\n"
p.write_text(s)
# Keep original fixture logic; only use the current six jobs and add bard preferences to this lab.
p=root/'game/verification/star-winrate/measure.mjs'
s=p.read_text()
s=s.replace("const useful={warrior:", "const useful={bard:['SPD','MP','MP_SAVE','ALL_STATUS_RES','HP'],warrior:")
s=s.replace("const preferredKinds={warrior:", "const preferredKinds={bard:['party_buff','ally_buff','cure','attack','passive'],warrior:")
s=s.replace("function makeFixtureGear(", "export function makeFixtureGear(")
p.write_text(s)
