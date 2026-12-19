import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const replaceOnce=(file, before, after)=>{
 const source=readFileSync(file,'utf8');
 assert.equal(source.split(before).length,2,'unexpected seam '+file);
 writeFileSync(file,source.replace(before,after));
};
// Instrument only a disposable workflow checkout. Actual reward settlement, thresholds,
// saved level and XP, scaling for answers, and AP all still use the game engine.
const d='game/js/dungeon.js';
replaceOnce(d,'        const xp = r.xp[i];',`        const arm=process.env.EQ_OPENING_XP_TEST;
        let xp = r.xp[i];
        if (arm&&arm!=='control'&&!run.training&&data.dungeons.get(run.dungeonId)?.rank===1) {
          const remainingTwo=xpToNext(data,m.lv)+xpToNext(data,m.lv+1)-m.xp-1;
          if(m.lv===1) xp=Math.min(xp,Math.max(0,remainingTwo));
          if(arm==='ramp'&&m.lv>=1&&m.lv<=3) xp=Math.round(xp*[0,.70,.85,.95][m.lv]);
        }`);
replaceOnce(d,'import { gainXp, maxHp,','import { gainXp, xpToNext, maxHp,');
const p='game/verification/difficulty-design/campaign-play.mjs';
replaceOnce(p,'   const res=afterBattle(appliedRewards,s);',`   const traceOpening=a.battles<=22;
   const beforeOpening=traceOpening?s.game.party.map(m=>({lv:m.lv,xp:m.xp})):null;
   const res=afterBattle(appliedRewards,s);
   if(traceOpening)(a.openingXpTrace??=[]).push({battle:a.battles,star,foes:b.enemies.length,outcome:b.result,questions:a.asked,
     before:beforeOpening,after:s.game.party.map(m=>({lv:m.lv,xp:m.xp})),delta:res.growth.map(m=>m.xp)});`);
