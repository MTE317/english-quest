import {writeFileSync,readFileSync} from 'node:fs';
import {loadData,rngFor} from '../../../sim/balance.mjs';
import {makeEncounter,planWorldBounty,makeWorldBountyOffer} from '../../../game/js/encounter.js';
import {gearDropCount,isStrongGearEnemy,gearDropProfile,STRONG_RARITY_WEIGHTS} from '../../../game/js/gear-drop-rules.js';
import {rollBattleLoot} from '../../../game/js/loot.js';
import {sellPrice} from '../../../game/js/town.js';
import {dismantlePowder} from '../../../game/verification/legacy-adventure-v3/workshop.js';
import {dismantleFragment,dismantleFragmentCount} from '../../../game/js/workshop-materials.js';
import {roundGold} from '../../../game/js/gold.js';

const data=loadData({worldLayout:'map5'});
const master=JSON.parse(readFileSync(new URL('./results/master.json',import.meta.url)));
const pick=(rows,r)=>rows[Math.floor(r()*rows.length)];
function weighted(entries,r){
  let dart=r()*100;
  return entries.find(([,p])=>(dart-=p)<0)?.[0]??entries.at(-1)[0];
}
const normal=data.rarityTable.map(r=>[r.id,r.weight]), strong=Object.entries(STRONG_RARITY_WEIGHTS);
const economy=new Map(),samples={};
for(const n of data.worldRoutes.nodes.filter(n=>!n.pending)){
  const star=data.dungeons.get(n.id).rank,profile=Object.entries(gearDropProfile(n.id));
  const pool=master.filter(g=>g.group==='generic'&&g.status==='public'&&g.star===star);
  const ids=new Map(pool.map((g,i)=>[g.id,i]));
  const subpools=Object.fromEntries(['armor','cloak','accessory'].map(f=>[f,pool.filter(g=>f==='armor'?['head','body','arm'].includes(g.slot):g.slot===f)]));
  const reference=pool[0].id; // sale and fragment tier depend only on star/rarity
  for(const season of data.seasons){
    const records=[];
    for(let run=0;run<48;run++){
      const seed=211121+Number(n.key)*11717+data.seasons.indexOf(season)*130003+run*257;
      const enc=rngFor(seed), lootRng=rngFor(seed^12345), gearRng=rngFor(seed^189932);
      const game={party:[],storage:{gear:[],materials:{}},nextUid:1};
      const plan=planWorldBounty(data,game,n,enc);
      const route=data.dungeonFloors.filter(r=>r.dungeonId===n.id);
      const record={materials:{},gold:0,battles:[],kills:{},sale:0,powder:0,fragments:[0,0,0,0,0],rarity:Array(7).fill(0)};
      let elites=0;
      for(const row of route)for(let bi=0;bi<row.battles;bi++){
        const bounty=plan?.floor===row.floor&&plan.battle===bi;
        const enemies=bounty?makeWorldBountyOffer(data,n.id,row,plan,season.id,enc).enemies:makeEncounter(data,n.id,row.floor,enc,{boss:row.lastBattleIsBoss&&bi===row.battles-1,season:season.id,elites:true,maxElites:Math.max(0,data.monsterElites.maxPerExpedition-elites),rowOverride:row});
        const loot=rollBattleLoot(data,game,n.id,row.floor,enemies,lootRng,{route});
        record.gold+=roundGold(data,loot.gold)+(bounty?(enemies.find(e=>e.bounty).rewardProfile?.gold??plan.rewardGold):0);
        for(const m of loot.materials)record.materials[m.id]=(record.materials[m.id]??0)+m.count;
        const battle={normal:0,strong:0,ids:[],legend:[]};
        for(const enemy of enemies){
          const role=enemy.bounty?'bounty':enemy.eliteId?'elite':enemy.rewardProfile?.role??(enemy.boss?'boss':'normal');
          record.kills[role]=(record.kills[role]??0)+1;elites+=+Boolean(enemy.eliteId);
          const heavy=isStrongGearEnemy(enemy),count=gearDropCount(enemy,gearRng);
          battle[heavy?'strong':'normal']+=count;
          for(let j=0;j<count;j++){
            const slot=weighted(profile,gearRng),quality=weighted(heavy?strong:normal,gearRng);
            const ri=data.rarityTable.findIndex(r=>r.id===quality);
            const item=subpools[slot]&&pick(subpools[slot],gearRng);
            if(item){battle.ids.push(ids.get(item.id));if(ri>=4)battle.legend.push(ids.get(item.id));}
            record.rarity[ri]++;
            const key=star+'/'+ri;
            if(!economy.has(key)){
              const gear={id:reference,rarity:quality};
              economy.set(key,{sale:sellPrice(data,gear),index:Number(dismantleFragment(data,gear).id.at(-1))-1,count:dismantleFragmentCount(data,gear)});
            }
            const {sale,index,count:frags}=economy.get(key);
            const [lo,hi]=data.affixV2.commonCounts[ri];
            const effectCount=lo+Math.floor(gearRng()*(hi-lo+1));
            record.sale+=sale;record.fragments[index]+=frags;
            record.powder+=dismantlePowder({affixes:Object.fromEntries(Array.from({length:effectCount},(_,k)=>[k,1]))});
          }
        }
        record.battles.push(battle);
      }
      records.push(record);
    }
    samples[n.id+':'+season.id]={items:pool.map(g=>g.id),records};
  }
}
writeFileSync(process.argv[2],JSON.stringify(samples));
