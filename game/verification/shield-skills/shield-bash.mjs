import {writeFileSync} from 'node:fs';
import {fixture,teach,act} from '../../tests/shield-skill-fixtures.js';
import {makeGear} from '../../js/character.js';
import {battleStats} from '../../js/battle.js';
const lines=['stage,lv,star,job,shield,DEF,bashLv1,bashLv5,weaponSkillLv5,bashLv5WithDefBuff'];
for(const [stage,lv,star] of [['early',6,1],['middle',30,6],['late',99,12]])for(const job of ['knight','warrior','white_mage'])for(const type of ['small_shield','shield','great_shield']){
 function measure(id,L,buff=false){const c=fixture(type,job,lv);c.m.equip.weapon=makeGear(c.game,`sword_t${star}`);c.m.equip.offhand=makeGear(c.game,`${type}_t${star}`);
 for(const slot of ['head','body','arm']){const old=c.data.equipment.get(c.m.equip[slot].id);const d=[...c.data.equipment.values()].find(d=>d.star===star&&d.slot===slot&&d.armorWeight===old.armorWeight&&!d.unique&&!d.recipeId);c.m.equip[slot]=makeGear(c.game,d.id);}
 c.enemy.def=lv*3.2+6;if(buff)c.ally.buffs.def=[1,3];teach(c,id,L);const def=battleStats(c.data,c.game,c.b,0).def;act(c,id);return [def,1e7-c.enemy.hp];}
 const a=measure('knight_A03',1),b=measure('knight_A03',5),w=measure('warrior_A01',5),boost=measure('knight_A03',5,true);
 lines.push([stage,lv,star,job,type,a[0],a[1],b[1],w[1],boost[1]].join(','));
}
writeFileSync(new URL('shield-bash.csv',import.meta.url),lines.join('\n')+'\n');console.log(lines.join('\n'));
