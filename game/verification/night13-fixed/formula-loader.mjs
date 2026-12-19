import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const star=Number(process.argv[2]),arm=process.env.NIGHT13_FORMULA??'current';
assert(Number.isInteger(star)&&star>=1&&star<=4&&['current','level','equipment','combined'].includes(arm));
const level=arm==='level'||arm==='combined', equipment=arm==='equipment'||arm==='combined';
registerHooks({
  load(url,context,next){
   const r=next(url,context);
   const path=new URL(url).pathname;
   if(path.endsWith('/night13-fixed/measure.mjs')) {
    const body=String(r.source);
    const variants='const variants=armConfig(role,node.id);';
    const row='ap:budget(lv),...r}));';
    assert.equal(body.split(variants).length,2);assert.equal(body.split(row).length,2);
    return {...r,source:body.replace(variants,"const variants=[['current',{}]];")
      .replace(row, 'ap:budget(lv),formula:process.env.NIGHT13_FORMULA??\'current\',trace:battle.night13Trace,...r}));')};
   }
   if(path.endsWith('/game/js/battle.js')){
    let code=String(r.source);
    const once=(a,b)=>{assert.equal(code.split(a).length,2,'native battle seam: '+a.slice(0,70));code=code.replace(a,b);};
    const logic=`
    const N13_LEVEL=${star<=3&&level}, N13_GEAR=${star<=3&&equipment}, N13_STAR=${star};
    const n13clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
    const n13Level=(a,b)=>N13_LEVEL?1.025**n13clamp(a-b,-15,15):1;
    function n13Gear(data,member,weapon,outgoing) {
      if(!N13_GEAR)return 1;
      // Offensive gear and armor are independent. No jewelry, statuses, healing or HP modification.
      const tier=slot=>member.equip?.[slot]?gearDef(data,member.equip[slot]).star:undefined;
      const torso=tier('body');
      let rating;
      if(outgoing)rating=weapon?gearDef(data,weapon)?.star:undefined;
      else if(Number.isFinite(torso)){
       const head=tier('head')??torso, arm=tier('arm')??torso;
       rating=.6*torso+.2*head+.2*arm;
      }
      if(!Number.isFinite(rating))return 1;
      const gap=n13clamp(N13_STAR-rating,0,2);
      return outgoing ? .88**(gap**1.5) : 1.17**(gap**1.5);
    }
    const n13Damage=(data,member,enemy,weapon,outgoing)=>n13clamp(n13Level(outgoing?member.lv:enemy.lv,outgoing?enemy.lv:member.lv)*n13Gear(data,member,weapon,outgoing),.58,1.75);
    `;
    once('function attackDamage(data, game, b, i, e, skill, cm,',logic+'\nfunction attackDamage(data, game, b, i, e, skill, cm,');
    once('total += h * (split ? splitDamage(attackBase * criticalFactor * variance, els,','total += h * n13Damage(data,m,enemy,weapon,true) * (split ? splitDamage(attackBase * criticalFactor * variance, els,');
    once('    const df = magic ? ts.res : ts.def;','    const nightAttackScale=n13Damage(data,target,enemy,null,false);\n    const df = magic ? ts.res : ts.def;');
    once('splitDamage(atk,incomingElements,(el,physical)=>factor(el,physical,guardReduction))','splitDamage(atk*nightAttackScale,incomingElements,(el,physical)=>factor(el,physical,guardReduction))');
    once("dmg = evaluate(f(data, 'enemy_damage'), { atk, df, r: variance })", "dmg = evaluate(f(data, 'enemy_damage'), { atk:atk*nightAttackScale, df, r: variance })");
    once('function startRound(data, game, b) {', 'function startRound(data, game, b) {\n  b.night13Trace??={rounds:{},normal:[],incoming:[]};');
    once('function recordRecovery(b, side, i, amount, resource = \'HP\') {', 'function recordRecovery(b, side, i, amount, resource = \'HP\') {\n  if(b.night13Trace&&side===\'ally\'&&resource===\'HP\'&&amount>0)(b.night13Trace.rounds[b.round]??={damage:0,received:0,healed:0}).healed+=amount;');
    once('  legendaryAttackUsed(b,i);\n  return { damage: Math.round(total * outgoingPenalty', '  legendaryAttackUsed(b,i);\n  if(b.night13Trace&&selectedNormal&&!skill&&!reaction&&!offhand&&total>0)b.night13Trace.normal.push({fraction:100*Math.round(total*outgoingPenalty*(split?1:finalDamageMultiplier(data,game,b,i,skill,kind)))/enemy.maxHp,round:b.round});\n  return { damage: Math.round(total * outgoingPenalty');
    once('  enemy.hp = Math.max(0, enemy.hp - damage);', '  if(b.night13Trace)(b.night13Trace.rounds[b.round]??={damage:0,received:0,healed:0}).damage+=Math.min(enemy.hp,damage);\n  enemy.hp = Math.max(0, enemy.hp - damage);');
    once('  m.hp = Math.max(0, m.hp - dmg);', '  if(b.night13Trace){(b.night13Trace.rounds[b.round]??={damage:0,received:0,healed:0}).received+=Math.min(m.hp,dmg);if(source?.side===\'enemy\'&&source.direct&&m.hp>0){const full=battleMaxHp(data,game,b,i);b.night13Trace.incoming.push({fraction:100*dmg/full,full:m.hp>=full,guarded:Boolean(activeCommandGuard(b,i)),startedHp:m.hp,slot:i,round:b.round});}}\n  m.hp = Math.max(0, m.hp - dmg);');
    return {...r,source:code};
   }
   return r;
  }
});