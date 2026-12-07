// STEP3–5 の設計を公開MAPに接続する。旧版の戦闘と遠征は元のデータを保持する。
import { installWorldData } from './world-journey.js?v=enemy-redesign-step6';
const statKeys=['hp','mp','str','mag','def','res','spd'];
const icons={beast:'🐾',insect:'🐛',amorphous:'🟢',aquatic:'🐟',plant:'🌿',spirit:'✨',undead:'👻',dragon:'🐉',machine:'⚙️',demon:'👹',humanoid:'🗡️',bird:'🦅'};
export function installWorldEnemyRedesign(old, config) {
  if(!config || !old.worldRoutes || old.worldRoutes.nodes.length!==45) return old;
  if(config.version!=='world-enemy-v2' || Object.keys(config.nodes).length!==45 || Object.keys(config.enemies).length!==236)
    throw Error('敵再設計マスターが不正です');
  const data={...old,previousEnemyRedesignWorld:old,worldEnemyRedesign:config,
    monsters:new Map([...old.monsters].map(([id,m])=>[id,{...m,dungeons:[...m.dungeons]}])),
    dungeons:new Map(old.dungeons),dropTables:new Map(old.dropTables),materials:new Map(old.materials),
    dungeonFloors:[...old.dungeonFloors],essences:{...old.essences,conversions:{...old.essences.conversions}}};
  if(old.affixV2) data.affixV2={...old.affixV2,conversions:{...old.affixV2.conversions}};
  const locations=new Map();
  for(const [id,n] of Object.entries(config.nodes)) {
    for(const mid of new Set([...n.sections.flatMap(s=>s.pool),...Object.values(n.fixedBattles).flatMap(f=>f.enemies),...n.bounties.map(b=>b.id)])) {
      if(!config.enemies[mid]) throw Error('未定義の編成ID: '+mid);
      const list=locations.get(mid)??[];list.push(id);locations.set(mid,list);
    }
  }
  for(const [id,m] of Object.entries(config.enemies)) {
    const base=data.monsters.get(id);
    if(!base&&!m.newRewards || !locations.has(id) || !statKeys.every(k=>Number.isFinite(m.stats[k])&&m.stats[k]>0)
      || !Number.isInteger(m.level)||m.actions.length<1||m.actions.length>6||m.actions.some(a=>(a.ailments??[]).length>3
      ||(a.element&&!data.elements.has(a.element))||(a.ailments??[]).some(s=>!data.statusEffects.has(s.id)||s.rate<0||s.rate>1)))
      throw Error('敵再設計の値が不正: '+id);
    if(base&&base.fixedStats?.level!==m.level) throw Error('敵Lv変更は禁止: '+id);
    const common=m.material;
    if(!base) {
      if(data.materials.has(common.id)||!data.essenceDefs.has('essence_'+common.essence)) throw Error('追加敵の素材が不正: '+id);
      data.materials.set(common.id,{id:common.id,name:common.name,rank:common.star,kind:'common',sourceMonster:id,season:m.season,element:''});
    }
    // 既存素材ID/報酬/装備/画像は引き継ぐ。変換先の7候補と新規素材だけ反映する。
    if(common.id&&common.essence&&data.materials.get(common.id)?.kind==='common'
      &&(!base||common.previousEssence!==common.essence)) {
      const target='essence_'+common.essence,mat=data.materials.get(common.id),def=data.essenceDefs.get(target);
      if(!def||Math.ceil(mat.rank/3)!==def.essenceStage) throw Error('変換先段階が不正: '+common.id);
      data.essences.conversions[common.id]=target;
      if(data.affixV2) data.affixV2.conversions[common.id]=target;
    }
    const skills=m.actions.map((a,i)=>({...a,id:id+'_'+a.id,basic:i===0,magic:a.type==='magic',
      ...(a.kind==='heal'?{rate:a.rate??a.effect?.maxHpRate}:{}),
      ...(a.kind==='buff'?{stat:a.stat??a.effect?.stat,rate:a.rate??a.effect?.rate,turns:a.turns??a.effect?.duration}:{}),
      ...(a.ailments?.length?{status:a.ailments[0].id,statusRate:a.ailments[0].rate}:{})}));
    data.monsters.set(id,{...base,id,name:m.name,icon:base?.icon??icons[m.types[0]]??'◆',rank:base?.rank??common.star,
      dungeons:[...new Set([...(base?.dungeons??[]),...locations.get(id)])],types:m.types,
      weak:m.weak,resist:m.resist,strongWeak:m.strongWeak,immune:m.immune,statusAffinity:m.statusAffinity,
      season:m.season,role:base?.role??'normal',isBoss:base?.isBoss??false,eliteEligible:base?.eliteEligible??false,
      hpMul:base?.hpMul??1,atkMul:base?.atkMul??1,defMul:base?.defMul??1,resMul:base?.resMul??1,spdMul:base?.spdMul??1,
      magicRate:skills[0].magic?1:0,attackElement:skills[0].element,status:skills[0].status??null,statusRate:skills[0].statusRate??0,
      tactics:null,materialCommon:base?.materialCommon??common.id,materialRare:base?.materialRare??null,
      ...(m.newRewards?{baseExp:m.newRewards.exp,baseAp:m.newRewards.ap}:{}),
      fixedStats:{level:m.level,...m.stats},statsReview:'step6-provisional',skillProfile:{version:2,level:m.level,role:m.role,skills}});
  }
  const ids=new Set(Object.keys(config.nodes));
  for(const id of ids){data.dungeons.delete(id);data.dropTables.delete(id);}
  data.dungeonFloors=data.dungeonFloors.filter(f=>!ids.has(f.dungeonId));
  const next={...old.worldRoutes,encounterRevision:config.version,bountyMaterials:undefined,nodes:old.worldRoutes.nodes.map(node=>{
    const n=config.nodes[node.id];
    if(!n||node.rank!==n.rank||node.level!==n.level||node.battles!==n.battles)throw Error('地点の★/Lv/戦数を変更できません: '+node.id);
    return {...node,name:n.name,sections:structuredClone(n.sections),fixedBattles:structuredClone(n.fixedBattles),
      bounties:structuredClone(n.bounties)};
  })};
  installWorldData(data,next);
  return data;
}
