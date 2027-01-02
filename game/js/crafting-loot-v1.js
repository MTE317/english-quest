import { CRAFT_MATERIAL_ROWS, CRAFT_DROP_ROWS, CRAFT_RARE_ROWS } from './crafting-loot-v1-data.js';
import { makeRare, rareHabitatId } from './rare-species.js';
import { magicUniqueSource } from './magic-stone-economy.js?v=magic-stone-economy-2';

const key=(id,star)=>id+':'+star;
// Shared by the reward dispatcher and the disclosed rare-encounter UI.
export const CRAFT_RARE_EQUIPMENT_ROLLS=Object.freeze({commonTrials:4,commonChance:.8,rareTrials:2,rareChance:.6});
const byEnemy=new Map(CRAFT_DROP_ROWS.map(row=>[key(row[0],row[1]),row]));
const bySite=new Map(CRAFT_RARE_ROWS.map(row=>[row[0],row]));
const added=new Map(CRAFT_MATERIAL_ROWS.map(([id,name,rank,kind,sellPrice])=>[id,{
  id,name,rank,kind,sellable:true,sellPrice,description:'装備制作に使用',
}]));
const add=(out,id)=>{out[id]=(out[id]??0)+1;};
const sample=rng=>{
  const value=rng();
  if(!Number.isFinite(value)||value<0||value>=1)throw Error('制作素材の抽選乱数が不正です。');
  return value;
};

// Staging only. Registration is atomic and never changes preexisting magic definitions.
export function installCraftingLootV1(data){
  if(!data.fixedEquipmentPublicRelease||data.craftingLootV1)throw Error('制作素材の登録モードが不正です。');
  if(byEnemy.size!==CRAFT_DROP_ROWS.length||bySite.size!==CRAFT_RARE_ROWS.length||added.size!==CRAFT_MATERIAL_ROWS.length)
    throw Error('制作素材マスターに重複があります。');
  const materials=new Map(data.materials);
  for(const [id,def] of added){
    if(materials.has(id))throw Error('制作素材IDの競合：'+id);
    materials.set(id,def);
  }
  for(const [id,star,common,rare,commonRate,rareRate,shared] of CRAFT_DROP_ROWS){
    if(!data.monsters.has(id)||!materials.has(common)||!materials.has(rare)
      || ![commonRate,rareRate].every(p=>Number.isFinite(p)&&p>=0&&p<=1)
      || (shared ? magicUniqueSource(id)?.id!==rare||added.has(rare) : !added.has(rare)||!!magicUniqueSource(id)))
      throw Error('制作素材の敵報酬が不正：'+key(id,star));
  }
  for(const [site,star,species,type,payload] of CRAFT_RARE_ROWS){
    const rare=makeRare(site);
    const expectedReward=type==='gold'||type==='equipment'?'equipment':type==='magic'?'crystal':'ap';
    if(data.dungeons.get(site)?.rank!==star||rareHabitatId(data,site)!==species
      ||rare?.monsterId!==species||rare?.rare.reward!==expectedReward
      || (type==='equipment'&&(!added.has(payload[0])||!payload[1].length||payload[1].some(id=>!added.has(id))))
      || (type==='magic'&&!materials.has(payload[0])))
      throw Error('希少種の制作報酬が不正：'+site);
  }
  data.materials=materials;
  data.craftingLootV1=true;
  return data;
}

// One common and one rare attempt per defeated individual, including repeated IDs.
// A shared magic ingredient is the ONE rare result, not a second magic drop.
export function rollCraftEnemyMaterials(star,enemies,craftRng,magicRng,{lootSearch=false}={}){
  const out={};
  for(const enemy of enemies){
    if(enemy.fled||(enemy.hp>0&&!enemy.statuses?.petrify))continue;
    const row=byEnemy.get(key(enemy.id,star));
    if(!row)throw Error('制作素材のドロップ対象が未定義：'+key(enemy.id,star));
    const [, ,common,rare,commonRate,rareRate,shared]=row;
    if(sample(craftRng)<commonRate)add(out,common);
    if(sample(shared?magicRng:craftRng)<(lootSearch?Math.min(.9,rareRate*2):rareRate))add(out,rare);
  }
  return out;
}

// The caller passes only a genuinely defeated special rare (not a fleeing one).
// Existing magic imprint/catalyst and AP paths remain separate and unchanged.
export function rollCraftRareBonus(site,star,species,rng){
  const materials={};
  if(!species)return {gold:0,materials};
  const row=bySite.get(site);
  if(!row||row[1]!==star||row[2]!==species)throw Error('希少種の報酬対象が不正：'+site);
  const [, , ,type,payload]=row;
  if(type==='gold')return {gold:payload,materials};
  if(type==='equipment'){
    const [common,pool]=payload;
    const {commonTrials,commonChance,rareTrials,rareChance}=CRAFT_RARE_EQUIPMENT_ROLLS;
    for(let i=0;i<commonTrials;i++)if(sample(rng)<commonChance)add(materials,common);
    for(let i=0;i<rareTrials;i++)if(sample(rng)<rareChance)add(materials,pool[Math.floor(sample(rng)*pool.length)]);
  }else if(type==='magic'){
    const [core,trials,p]=payload;
    for(let i=0;i<trials;i++)if(sample(rng)<p)add(materials,core);
  }
  return {gold:0,materials};
}

export function craftRareRewardInfo(site,star,species){
  const row=bySite.get(site);
  if(row?.[1]!==star||row[2]!==species)return null;
  const [, , ,type,payload]=row;
  if(type==='equipment')return {type,...CRAFT_RARE_EQUIPMENT_ROLLS};
  if(type==='gold')return {type,gold:payload};
  if(type==='ap')return {type,ap:payload};
  if(type==='magic')return {type,materialId:payload[0],trials:payload[1],chance:payload[2]};
  return null;
}
export function craftRareRewardType(site,star,species){return craftRareRewardInfo(site,star,species)?.type??null;}
