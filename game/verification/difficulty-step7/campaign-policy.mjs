// Verification only. All changes to inventory use the same APIs as the game.
import { itemShopStock,buyItem } from '../../js/town.js';
import { isBossBattle,useIncense,useItemOutsideBattle } from '../../js/dungeon.js';
const oldWorkshop = await import('../../js/workshop.js');
const { brew,canBrew,availableAlchemyRecipes } = oldWorkshop.brew ? oldWorkshop : await import('../legacy-adventure-v3/workshop.js');
import { maxHp,maxMp } from '../../js/character.js';

export const focus=Object.freeze({
 map3_ocean_palace:['water','limit'],
 map5_sealed_corridor:['light','limit'],
 map5_abandoned_foundry:['fire','dot'],
 map5_central_elevator:['thunder','lock'],
 map5_ancient_city_heart:['dark','limit'],
 map5_sector_zero:['dark','weak'],
});
// These are strategy inputs, not edits to enemy affinities.
const families=['attack_single','attack_aoe','debuff_mag','debuff_str','buff_res','buff_def','eres','sres'];
const familyOf=id=>families.find(k=>id.startsWith(k+'_'));
const alive=(b)=>b.enemies.flatMap((e,i)=>e.hp>0?[{e,i}]:[]);
export const resistanceRecipeFits=(item,group)=>Boolean(group&&item?.effect==='resist_status_all'&&item.alchemyV2?.family==='sres_'+group);
const shopIds=['hi_ether','hi_potion','revive_salts','ether','potion'];
const fallbackActions=new Set(['attack','skill']);
const damageKinds=new Set(['attack','damage','fixed_damage']);
const sum=(xs)=>xs.reduce((a,b)=>a+b,0);
export function step7Policy(data,game,arm,candidate={},mode="all"){
 const prep=arm==='B'||arm==='C', ledger={arm,mode,spend:[],applications:[],wardEncounters:[],wardExposures:[],actions:[],unaffordable:0};
 if(arm==='C'){
  data={...data,items:new Map(data.items)};
  for(const [id,value] of Object.entries(candidate)){
   const old=data.items.get(id);
   if(old?.effect!=='alchemy_attack'||!Number.isFinite(value)||value<=0)throw Error('invalid damage candidate '+id);
   data.items.set(id,{...old,value});
  }
 }
 const snapshot=(game,item)=>({gold:game.gold,n:game.items[item]??0,materials:{...game.storage.materials}});
 const rank=(item,goal)=>{
  const hint=focus[goal], f=familyOf(item.id);
  const [el,key]=hint??[];
  if(f==='eres')return el===item.alchemyV2.key||item.valueText?.startsWith(el+':')?10:-1;
  if(f==='sres')return resistanceRecipeFits(item,key)?9:-1;
  return {'attack_single':5,'attack_aoe':6,'debuff_mag':8,'debuff_str':7,'buff_def':5,'buff_res':6}[f]??-1;
 };
 const selects=family=>['attack','spam'].includes(mode)?family?.startsWith('attack_'):['ward','ward-boss'].includes(mode)?family==='eres'||family==='sres':
  mode==='support'?family?.startsWith('buff_')||family?.startsWith('debuff_'):true;
 function prepare(g,goal,star,battle,trip,track){
  if(!prep&&arm!=='D')return;
  const recipes=availableAlchemyRecipes(data,g).filter(r=>{
   const it=data.items.get(r.result);
   return (it?.alchemyV2?.star??Infinity)<=star&&rank(it,goal)>=0&&selects(familyOf(it.id));
  }).sort((a,b)=>{
   const ia=data.items.get(a.result),ib=data.items.get(b.result);
   return rank(ib,goal)-rank(ia,goal)||ib.alchemyV2.star-ia.alchemyV2.star||a.result.localeCompare(b.result);
  });
  // Stop stocking an effect family once one recipe batch is still carried.
  const owned=new Set(Object.entries(g.items).filter(([id,n])=>n>0).map(([id])=>familyOf(id)).filter(Boolean));
  const cap=Math.max(0,Math.min(g.gold-500,Math.floor(g.gold*(mode==='spam'?0.5:0.25))));
  const r=recipes.find(r=>!owned.has(familyOf(r.result))&&Number(r.gold)<=cap&&canBrew(data,g,r));
  if(!r){ledger.unaffordable++;return;}
  if(prep){
   let remaining=cap;
   for(let batch=0;batch<(mode==='spam'?3:1)&&Number(r.gold)<=remaining&&canBrew(data,g,r);batch++){
    const before=snapshot(g,r.result);
    track('step7Brew',()=>brew(data,g,r));
    const materials=Object.fromEntries(Object.entries(before.materials).map(([id,n])=>[id,n-(g.storage.materials[id]??0)]).filter(([,n])=>n>0));
    const cost=before.gold-g.gold;
    remaining-=cost;
    ledger.spend.push({goal,star,battle,trip,id:r.result,produced:(g.items[r.result]??0)-before.n,cost,materials});
   }
  }else{
   // Same per-departure G ceiling as a craftable recipe; do not assume
   // that this alternative also consumes the alchemy ingredients.
   let remaining=Number(r.gold);
   for(const id of shopIds.filter(id=>mode==='mp'?id.includes('ether'):mode==='hp'?!id.includes('ether'):true)){
    const row=itemShopStock(data,g).find(x=>x.item.id===id);
    if(!row)continue;
    const n=Math.max(0,Math.min(3,10-(g.items[id]??0),Math.floor(remaining/row.price)));
    if(!n)continue;
    const before=snapshot(g,id);
    track('step7Buy',()=>buyItem(data,g,id,n));
    const cost=before.gold-g.gold;
    remaining-=cost;
    ledger.spend.push({goal,star,battle,trip,id,produced:(g.items[id]??0)-before.n,cost,benchmarkBudget:Number(r.gold),materials:{}});
   }
  }
 }
 function beforeBattle(session,site,battle,trip,track){
  const r=session.run, g=session.game, hint=focus[site]; if(!hint||r.battle)return;
  const last=Math.max(...r.route.map(x=>x.floor));
  if(mode==='ward-boss'){
   if(!isBossBattle(data,r))return;
  }else if(r.floor<last-2||r.floor===last-2&&r.battleIndex>0)return;
  if(prep)for(const [j,prefix] of ['eres','sres'].entries()){
   const slot=j===0?'element':'status';
   if(r.incense?.[slot]?.battles>0)continue;
   const id=Object.keys(g.items).filter(id=>g.items[id]>0&&id.startsWith(prefix+'_'+hint[j]+'_'))
    .sort((a,b)=>data.items.get(b).alchemyV2.star-data.items.get(a).alchemyV2.star)[0];
   if(id){
    track('step7Incense',()=>useIncense(data,session,id));
    ledger.applications.push({site,battle,trip,id,slot,battles:session.run.incense[slot].battles});
   }
  }
  if(arm==='D')for(const [i,m] of g.party.entries())if(m.hp>0){
   for(const [id,v] of [['hi_ether',m.mp/maxMp(data,m)],['hi_potion',m.hp/maxHp(data,m)]])if(g.items[id]&&v<.55&&(mode==='all'||mode==='mp'&&id==='hi_ether'||mode==='hp'&&id==='hi_potion')){
    track('step7Field',()=>useItemOutsideBattle(data,g,id,i));
    ledger.applications.push({site,battle,trip,id,target:i});
   }
  }
 }
 function recordEntry(run,b,meta){
  if(!focus[meta.site]||!b.enemies.some(e=>e.boss&&!e.bounty))return;
  const wards=Object.fromEntries(Object.entries(run.incense??{}).filter(([,v])=>v.battles>0).map(([k,v])=>[k,{id:v.itemId,battles:v.battles}]));
  ledger.wardEncounters.push({...meta,foes:b.enemies.map(e=>e.monsterId),wards});
 }
 function recordEnemyAction(run,b,i,name,meta){
  if(!focus[meta.site]||!b.enemies.some(e=>e.boss&&!e.bounty))return;
  const e=b.enemies[i], skill=e.skillProfile?.skills?.find(x=>x.name===name);
  const ailments=skill?.ailments?.map(e=>e.id)??[];
  const item=data.items.get(run.incense?.status?.battles>0?run.incense.status.itemId:null);
  const group=item?.alchemyV2?.family?.slice(5);
  const match=ailments.filter(id=>({
   dot:['poison','deadly_poison','burn','bleed'],
   lock:['sleep','paralyze','freeze','stun','petrify','bind'],
   limit:['fear','silence','seal','blind','confuse','charm','taunt'],
   weak:['curse','mp_leak','doom'],
  }[group]??[]).includes(id));
  if(ailments.length)ledger.wardExposures.push({...meta,foe:e.monsterId,name,ailments,ward:item?.id??null,match});
 }
 function choose(g,b,options,base,used){
  if(!prep||!fallbackActions.has(base.type)||base.type==='skill'&&!damageKinds.has(data.skills.get(base.skillId)?.kind))return base;
  const enemies=alive(b), boss=enemies.find(({e})=>e.boss||e.eliteId);
  if(!enemies.length||mode!=='spam'&&used.total>=2)return base;
  const ready=options.items.filter(x=>!x.reason&&x.item.alchemyV2&&(mode==='spam'||!used[x.item.alchemyV2.key])).map(x=>x.item);
  const actor=g.party[b.turn.i];
  let chosen, target;
  if(boss&&b.round<=2&&used.total===0&&boss.e.hp/boss.e.maxHp>.45){
   chosen=ready.filter(it=>it.effect==='alchemy_debuff'&&it.alchemyV2.key===(boss.e.mag>boss.e.str?'mag':'str')||
    it.effect==='alchemy_buff'&&it.alchemyV2.key===(boss.e.mag>boss.e.str?'res':'def'))
    .sort((a,b)=>Number(b.effect==='alchemy_debuff')-Number(a.effect==='alchemy_debuff')||b.value-a.value)[0];
   if(chosen?.effect==='alchemy_debuff')target=boss.i;
  }
  if(!chosen){
   // No perfect knowledge of hidden weaknesses. Avoid a known immunity or
   // resistance, favor low MP / finishing, or hit at least three enemies.
   const known=(it,e)=>g.catalog?.affinities?.[e.monsterId]?.elements?.includes(it.alchemyV2.key);
   const estimate=(it,e)=>{
    const el=it.alchemyV2.key;
    const m=known(it,e)?(e.immune?.includes(el)?0:e.resist?.includes(el)?0.5:e.weak?.includes(el)?1.5:e.strongWeak?.includes(el)?2:1):1;
    return it.value*m*100/(100+e[['slash','pierce','blunt'].includes(el)?'def':'res']);
   };
   const rows=ready.filter(it=>it.effect==='alchemy_attack').flatMap(it=>it.target==='enemies'?
     [{it,score:sum(enemies.map(({e})=>Math.min(e.hp,estimate(it,e)))),ok:enemies.length>=3&&base.type==='attack'}]:
     enemies.map(({e,i})=>({it,target:i,score:Math.min(e.hp,estimate(it,e)),ok:base.type==='attack'&&(actor.mp<maxMp(data,actor)*.3||estimate(it,e)>=e.hp&&e.hp>it.value*.25)})));
   const row=rows.filter(x=>(mode==='spam'||x.ok)&&x.score>0).sort((a,b)=>b.score-a.score)[0];
   if(row){chosen=row.it;target=row.target;}
  }
  return chosen?{type:'item',itemId:chosen.id,...(target===undefined?{}:{target})}:base;
 }
 function capture(g,b){
  const id=b.pending?.action.itemId, item=data.items.get(id);
  if(!prep||!item?.alchemyV2||!['alchemy_attack','alchemy_buff','alchemy_debuff'].includes(item.effect))return null;
  return {id,actor:b.pending.actor,count:g.items[id]??0,mp:g.party[b.pending.actor].mp,hp:b.enemies.map(e=>e.hp)};
 }
 function observe(c,g,b,which,used,meta){
  if(!c||b.step7ResolvedItem!==c.id)return;
  const it=data.items.get(c.id), key=it.alchemyV2.key;
  used[key]=true;used.total++;
  const effect=it.effect==='alchemy_buff'?b.allies:it.effect==='alchemy_debuff'?b.enemies:[];
  const values=effect.map(x=>x.alchemyEffects?.[key]?.value??0);
  if(values.some(value=>value!==0))ledger.applications.push({...meta,id:c.id,values});
  ledger.actions.push({...meta,id:c.id,correct:which,preserved:c.count===(g.items[c.id]??0),
    hpRemoved:sum(c.hp.map((hp,i)=>Math.max(0,hp-b.enemies[i].hp))),
    mpDelta:g.party[c.actor].mp-c.mp,values});
 }
 return {data,prepare,beforeBattle,recordEntry,recordEnemyAction,choose,capture,observe,ledger};
}
