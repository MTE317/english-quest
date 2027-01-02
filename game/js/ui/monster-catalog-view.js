import { revealedUniqueMaterialSites } from './magic-material-disclosure.js?v=level-relative-playtest-5-star1-1';
import { craftRareRewardInfo } from '../crafting-loot-v1.js';
import {previewArenaEnemy} from '../arena-playtest-enemies.js?v=level-relative-playtest-5-star1-1';
import { monsterUniqueDropHint, monsterUniqueDropBadge, craftingMonsterDropsAtSite } from './unique-material-hints.js?v=level-relative-playtest-5-star1-1';
import { displayPercent, displayEffectText } from '../ui-number-format.js';
import { monsterNameParts, monsterCategoryIcon, monsterCategoryLabel } from './monster-type-icons.js?v=enemy-category-icons-1';
import { FIXED_CATALYST_MATERIALS } from '../fixed-equipment-economy.js?v=loot-search-1';
import { magicUniqueSource } from '../magic-stone-economy.js?v=magic-stone-economy-2';
import { rareMaterialImprints } from '../material-economy-a.js?v=magic-stone-economy-2';
import { fixedEquipmentRun } from '../fixed-equipment-acquisition.js?v=loot-search-1';
import { stoneV3Active, luckStone } from '../adventure-stones-v3.js';
import { materialIcon } from './item-icons.js?v=unique-crystals-extra-1';
import { makeRare } from '../rare-species.js';
import { rareRewards, crystalRows } from '../rare-rewards.js?v=collection-xp-d-1';
import { essenceConversionTarget } from '../essences.js?v=loot-search-1';
import { monsterLootSummary, publicMonsterReward } from '../monster-rewards.js?v=step9-debug-cleanup-1';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { catalogMonsters, monsterUnlocks, MONSTER_UNLOCK_THRESHOLDS } from '../monster-catalog.js?v=enemy-category-icons-1';
import { stoneProfileView, dropRefreshMonsterInfo } from './drop-refresh-catalog.js?v=collection-xp-d-1';
import { catalogSites, catalogEnemyProfiles, catalogAction, catalogMonsterActions, enemyAffinityGroups } from '../monster-catalog-details.js?v=level-relative-playtest-5-star1-1';
import { levelBasedEnemyXp, usesLevelBasedExpeditionXp, recordExpeditionBossXpWins, collectionExpeditionXpRate } from '../expedition-experience.js?v=collection-xp-d-1';
import { expeditionBattleAp } from '../battle.js?v=collection-xp-d-1';
import { affinityView } from './enemy-affinity-view.js?v=level-relative-playtest-5-star1-1';
import { monsterSpriteUrl } from './enemy-sprite.js?v=collection-xp-d-1';
import { catalogPagination } from './catalog-pagination.js?v=step9-debug-cleanup-1';

import { observedMonsterPassives } from '../monster-knowledge.js?v=enemy-redesign-runtime-1';

const waiting = (count, threshold) => `未解放（討伐 ${count}/${threshold}）`;

function catalogTitle(data, monster, known) {
  return el('h2', {class:'catalog-monster-title'}, monsterNameParts(data, monster, known));
}

function catalogPortrait(monster, size = 48) {
  const portrait = el('span', { class: 'shop-item-icon monster-catalog-icon', 'aria-hidden': 'true' });
  const src = monster ? monsterSpriteUrl(monster.id) : undefined;
  const fallback = monster?.skillProfile?.strongExpansion ? (monster.icon || '？') : '？';
  if (!src) portrait.textContent = fallback;
  else portrait.append(el('img', {
    src, alt: '', width: size, height: size, decoding: 'async', loading: 'lazy',
    onerror: () => { portrait.textContent = fallback; },
  }));
  return portrait;
}

function revealedEssenceDrops(data,game,monster,loot=null) {
  if (monster.isRare || monster.arenaOnly || !game.catalog?.monsters?.includes(monster.id) ||
      !monsterUnlocks(monster,game.catalog?.defeats?.[monster.id]??0,game.catalog?.affinities?.[monster.id]).drops) return [];
  const materials=data.balance?.loot_refresh?.active===true
    ? catalogSites(data,game,monster).flatMap(site=>dropRefreshMonsterInfo(data,game,monster,site.id)?.rewards.flatMap(r=>r.materials)??[])
    : (loot??monsterLootSummary(data,monster)).materials;
  return [...new Set(materials.map(({id})=>id))].flatMap(id=>{
    const material=data.materials.get(id);
    if (material?.kind === 'essence') return [{ essence: material }];
    const target=material?.kind==='common' ? essenceConversionTarget(data,id):null;
    const essence=data.essenceDefs?.get(target);
    return essence ? [{material,essence}]:[];
  });
}
export function revealedMonsterEssenceIds(data,game,monster) {
  return new Set(revealedEssenceDrops(data,game,monster).map(({essence})=>essence.id));
}

const section=(label,...children)=>el('section',{class:'catalog-section'},el('h3',{},label),children);
const note=value=>el('p',{class:'small muted catalog-note'},value);
const rate=value=>value==null?'—':(Math.round(value*1000)/10)+'%';
const pairs=items=>el('dl',{class:'catalog-pairs'},items.map(([label,value])=>el('div',{},el('dt',{},label),el('dd',{},value))));
function observedPassiveSection(game,monster) {
  const passives=observedMonsterPassives(game,monster);
  if(!passives.length)return null;
  return section('確認した特殊能力',el('ul',{class:'catalog-action-list'},passives.map(p=>
    el('li',{},el('strong',{},p.name),p.description?el('small',{},displayEffectText(p.description)):null))),
    note('戦闘で実際に確認した効果のみを表示します。'));
}
const dropRows=items=>items.length?el('ul',{class:'catalog-drop-list'},items.map(({name,detail,chance,id})=>
  el('li',{},el('span',{},id?materialIcon(id):null,name,detail?el('small',{class:'muted'},detail):null),el('strong',{},rate(chance))))):note('なし');
function actionRows(data,skills) {
  return skills.length?el('ul',{class:'catalog-action-list'},skills.map(skill=>{
    const a=catalogAction(data,skill);
    const effect=[a.effect, a.statuses.length?a.statuses.join('・')+'付与':''].filter(Boolean).join('・');
    return el('li',{},el('strong',{},a.name),el('span',{class:'catalog-action-meta'},
      [a.basic?'通常攻撃':a.kind,a.type,a.element,a.target].filter(Boolean).join('・')),
      effect?el('small',{},effect):null);
  })):note('？？？（技を確認すると解放）');
}

function actionSection(data,game,monster,profiles=[]) {
  const count=game.catalog?.defeats?.[monster.id]??0;
  const threshold=MONSTER_UNLOCK_THRESHOLDS.drops;
  return section('攻撃・使用する技',actionRows(data,catalogMonsterActions(data,game,monster,profiles)),
    count<threshold?note('未確認の技は討伐'+threshold+'体で解放（'+count+'/'+threshold+'）'):null);
}

function uniqueDropSection(data,game,monster,known,locked,site) {
  if(data.craftingRecipesV1===true){
    const hint=monsterUniqueDropHint(data,game,monster);
    const rows=known.drops?craftingMonsterDropsAtSite(data,game,monster,site?.id):[];
    const legends=data.craftingNoQualityV1===true&&known.drops?[...new Set([...Object.keys(game.discoveredMaterials??{}),...Object.keys(game.storage?.materials??{})])].flatMap(id=>{
      const legend=data.legendSource?.(id);
      if(!legend||legend.source_enemy_id!==monster.id||!revealedUniqueMaterialSites(data,game,id).some(s=>!site||s.id===site.id))return [];
      return [{id,name:data.materials.get(id).name,chance:legend.drop_rate,detail:'レジェンド素材・指定固定戦のみ'}];
    }):[];
    return section('固有ドロップ',monster.arenaOnly?note('なし'):!known.drops?locked('drops'):[
      rows.length?[note('通常素材・レア素材の独立抽選'),dropRows(rows)]:hint?.status==='material'?[dropRows([hint]),note('通常素材は地点の情報判明後に表示')]:note('なし'),
      legends.length?[note('レジェンド素材（独立抽選）'),dropRows(legends)]:null]);
  }
  const unique=known.drops&&!monster.arenaOnly?magicUniqueSource(monster.id):null;
  return section('固有ドロップ',monster.arenaOnly?note('なし'):!known.drops?locked('drops'):
    dropRows(unique?[{id:unique.id,name:unique.name,chance:unique.chance}]:[]));
}

function rareDetail(data,game,monster,dungeonId) {
  const id=monster.id, book=game.catalog, count=book.defeats?.[id]??0;
  const known=monsterUnlocks(monster,count,book.affinities?.[id]);
  const {groups,statusGroups}=enemyAffinityGroups(data,game,{...monster,monsterId:id},known);
  const locked=key=>note(waiting(count,MONSTER_UNLOCK_THRESHOLDS[key]));
  // 生息情報からは選択した地点だけ、図鑑からは実際に遭遇した地点だけを表示。
  const sites=dungeonId ? [dungeonId] : Object.keys(book.encounterSites?.[id]??{});
  const visits=sites.flatMap(site=>{
    const e=makeRare(site);
    if (e?.monsterId!==id) return [];
    const {weights,ap}=rareRewards(e.star);
    let prize=e.rare.reward==='ap' ? note('対象の仲間ごとに ＋'+ap+' AP') :
      fixedEquipmentRun(game) ? (e.rare.reward==='crystal'
        ? [note('3回独立抽選（重複あり）：刻印石40%・触媒40%・なし20%'),
           el('details',{},el('summary',{},'同じ★の全刻印石候補'),rareMaterialImprints(e.star).map(mid=>el('div',{},materialIcon(data.materials.get(mid),mid),data.materials.get(mid).name))),
           el('details',{},el('summary',{},'触媒候補（全5種）'),FIXED_CATALYST_MATERIALS.map(({id:mid})=>el('div',{},materialIcon(data.materials.get(mid),mid),data.materials.get(mid).name)))]
        : note('同じ★の装備を3点（ボスと同じ品質抽選）')) :
      e.rare.reward==='crystal' ? [note('独立に2回抽選（重複あり）'),dropRows(crystalRows(data,e.star).map((row,i)=>({...row,id:stoneV3Active(data)?luckStone(i):undefined})))] :
      [note('同★の共通装備を3点。各枠エピック以上。'),
        dropRows(['エピック','レジェンダリー','アーティファクト','オリジン']
          .map((name,i)=>({name,chance:weights[i+3]/100})))];
    if(data.craftingRecipesV1===true){
      const row=craftRareRewardInfo(site,e.star,id);
      if(row?.type==='gold')prize=note('追加ゴールド ＋'+row.gold.toLocaleString('ja-JP')+' G');
      else if(row?.type==='equipment')prize=[note('通常素材'+row.commonTrials+'回×'+Math.round(row.commonChance*100)+'%／レア素材'+row.rareTrials+'回×'+Math.round(row.rareChance*100)+'%（独立抽選）'),note('入手候補は該当地点の素材から抽選')];
      else if(row?.type==='magic')prize=[prize,note('追加：'+data.materials.get(row.materialId).name+' '+row.trials+'回×'+Math.round(row.chance*100)+'%')];
      else if(row?.type==='ap')prize=note('対象の仲間ごとに ＋'+row.ap+' AP');
      else prize=note('報酬情報を確認できません。');
    }
    return [section('★'+e.star+' '+data.dungeons.get(site).name,
      known.hp ? pairs([['Lv',e.lv],['HP',e.hp]]) : locked('hp'),
      known.stats ? pairs([['MP',e.mp],['攻撃',e.str],['魔力',e.mag],['防御',e.def],['魔防',e.res],['素早さ',e.spd],['回避率',displayPercent(e.evasion)]]) : locked('stats'),
      el('h4',{},'討伐報酬'),known.drops?[prize,fixedEquipmentRun(game)?null:stoneProfileView(data,id,true)]:locked('drops'))];
  });
  return [
    el('header',{},catalogPortrait(monster,64),el('div',{},catalogTitle(data,monster,known),
      note(known.types?(data.monsterTypes.get(monster.type)?.name??monster.type):waiting(count,MONSTER_UNLOCK_THRESHOLDS.types)))),
    el('div',{class:'catalog-detail-body'},
      section('遭遇記録',pairs([['遭遇',book.rareEncounters?.[id]??0],['討伐',count],['逃走',book.rareEscapes?.[id]??0]]),
        note('逃走は敵が逃げた回数です。報酬は倒して戦闘に勝つと獲得できます。')),
      visits,
      actionSection(data,game,monster),
      observedPassiveSection(game,monster),
      section('属性相性',affinityView(data,groups,known.elements,'element'),known.elements?null:locked('elements')),
      section('状態異常相性',known.statuses?affinityView(data,statusGroups,true,'status'):locked('statuses')))
  ];
}

export function catalogExperienceRows(data, enemy, site) {
  const base = Math.round(levelBasedEnemyXp(data,enemy,site.id,{campaignBalance:false}));
  const first = Math.round(levelBasedEnemyXp(data,enemy,site.id));
  const replayGame = {catalog:{},cleared:{}};
  recordExpeditionBossXpWins(data,replayGame,site.id,[enemy]);
  const replay = Math.round(levelBasedEnemyXp(data,enemy,site.id,{game:replayGame}));
  const rows = [['基礎経験値',base]];
  if (enemy.boss && !enemy.bounty) rows.push(['初回討伐',first],['再戦',replay]);
  else if (first !== base) rows.push(['遠征時の基準',first]);
  const rate=collectionExpeditionXpRate(data,site.id);
  if (rate!==1) rows.push(['地点経験値補正',pct(rate)]);
  return rows;
}
const pct = value => Math.round(value*1000)/10+'%';
export function catalogDropNotes(data, info, rr) {
  if (!info || !rr) return [];
  const notes=[];
  if (info.ordinary?.length) {
    notes.push('通常戦：共通装備'+info.ordinary[0]+'〜'+info.ordinary.at(-1)+'点（戦闘単位）');
    notes.push('ボス等の取り巻き：装備抽選 '+pct(info.equipmentChance)+'（敵1体）');
  } else {
    notes.push('装備抽選 '+pct(info.equipmentChance)+'（敵1体）');
    if (rr.bonusCommon) notes.push('共通装備1点、固有抽選成功時は固有装備も追加');
    else if(rr.commonFallback) notes.push('固有抽選に外れると共通装備1点');
    else if(!rr.named.length) notes.push('共通装備');
  }
  if(rr.extraNamed) notes.push('固有装備は共通装備とは独立した抽選');
  if(rr.bountyEpicRate!=null) notes.push('固有装備が出た場合：エピック以上 '+pct(rr.bountyEpicRate));
  const powder=data.balance.loot_refresh?.essenceRefresh?.powder;
  if(info.battlePowder && powder && powder[info.role]!=null) notes.push('エンチャント粉 '+powder[info.role]+'個（戦闘単位・最上位分類のみ）');
  return notes;
}

export function monsterCatalogDetail(data, game, monster, {dungeonId} = {}) {
  if (!game.catalog?.monsters?.includes(monster.id)) return [];
  if (monster.isRare) return rareDetail(data,game,monster,dungeonId);
  const count = game.catalog?.defeats?.[monster.id] ?? 0;
  const known = monsterUnlocks(monster, count, game.catalog?.affinities?.[monster.id]);
  const threshold = MONSTER_UNLOCK_THRESHOLDS;
  const locked=key=>note(waiting(count,threshold[key]));
  const sites=catalogSites(data,game,monster,dungeonId);
  const body=el('div',{class:'catalog-detail-body'});
  const fallback=monster.fixedStats?{...monster.fixedStats,lv:monster.fixedStats.level}:game.catalog?.sightings?.[monster.id];
  function draw(site) {
    const profiles=(count>=1||known.hp)&&site?catalogEnemyProfiles(data,monster,site):[];
    const enemy=profiles[0]?.enemy??(monster.arenaOnly&&(count>=1||known.hp)?previewArenaEnemy(data,monster):undefined);
    // A hit can reveal an element before the first victory/HP disclosure.
    // Use the current placement affinity, but keep all other unlocks unchanged.
    const affinityEnemy=enemy??(site?.star===1&&
      (known.elements||game.catalog?.affinities?.[monster.id]?.elements?.length)
      ?catalogEnemyProfiles(data,monster,site)[0]?.enemy:undefined);
    const {groups,statusGroups}=enemyAffinityGroups(data,game,affinityEnemy??{...monster,boss:monster.isBoss},known);
    const reward=publicMonsterReward(data,monster);
    const byLevel = site && usesLevelBasedExpeditionXp(data, site.id);
    // 旧記録で遭遇地点が不明な場合も、現行遠征の戦闘APは敵の区分から分かる。
    const useEncounterAp = site ? byLevel : data.balance.rewards.level_based_xp &&
      data.worldRoutes?.version === 2 && !data.worldRoutes.legacyMap1Encounter;
    const battleAp = !monster.arenaOnly && useEncounterAp
      ? expeditionBattleAp(data, [enemy ?? {monsterId:monster.id, boss:monster.isBoss, bounty:monster.role==='bounty'}])
      : null;
    const xpRows=enemy&&byLevel ? catalogExperienceRows(data,enemy,site) : [['基礎経験値',reward?.exp??'—']];
    const exp=enemy&&byLevel?xpRows[0][1]:reward?.exp;
    const sample=enemy?{lv:enemy.lv,hp:enemy.maxHp,mp:enemy.maxMp,str:enemy.str,mag:enemy.mag,def:enemy.def,res:enemy.res,spd:enemy.spd}:fallback;
    const stat=(key,label)=>[label,known.stats?(Number.isFinite(sample?.[key])?Math.round(sample[key]):'—'):waiting(count,threshold.stats)];
    // 回避率は配置先の★に依存するため、選択した地点の戦闘用能力を使う。
    // 闘技場は新規挑戦時の敵生成と同じ能力を参照する。
    const evasion=enemy?.evasion;
    const basic=pairs([['HP',known.hp?(sample?.hp??'—'):waiting(count,threshold.hp)],
      ...[['mp','MP'],['str','攻撃'],['mag','魔力'],['def','防御'],['res','魔防'],['spd','素早さ']].map(([key,label])=>stat(key,label)),
      ['回避率',known.stats?(Number.isFinite(evasion)?displayPercent(evasion):'—'):waiting(count,threshold.stats)]]);
    const dropInfo=known.drops&&site?dropRefreshMonsterInfo(data,game,monster,site.id):null;
    const refresh=data.balance?.loot_refresh?.active===true;
    const loot=known.drops&&!refresh?monsterLootSummary(data,monster,dungeonId):null;
    const rr=dropInfo?.rewards?.find(r=>r.star===site?.star);
    const materialRows=(rr?.materials??loot?.materials??[]).map(m=>({id:m.id,name:data.materials.get(m.id)?.name??m.id,
      detail:m.max>1?'×'+(m.min===m.max?m.min:m.min+'〜'+m.max):null,chance:m.chance}));
    const namedRows=(rr?.named??[]).map(n=>({name:n.name,detail:rr.rareMinimum?'レア以上':null,chance:n.rate}));
    if(loot)for(const id of loot.unique??[])if(data.equipment.has(id))namedRows.push({name:data.equipment.get(id).name});
    const rewardMissing=refresh&&!rr;
    render(body,
      section('基本情報',pairs([['★・Lv',count>=1?(site?'★'+site.star+' ／ ': '')+'Lv '+(sample?.lv??'—'):waiting(count,1)],
        ['種族',known.types?monster.types.map(id=>data.monsterTypes.get(id)?.name??id).join('・'):waiting(count,threshold.types)]]),
        site&&count>=1?note(site.name+(site.observed?'':'（参考情報・この地点の遭遇記録なし）')):null,
        !site?note(monster.arenaOnly?'闘技場':'地点記録なし・基礎値の参考表示'):null),
      section('基礎能力',basic,note('通常個体の基礎値。強敵補正・戦闘中の変化を除く。')),
      actionSection(data,game,monster,profiles),
      observedPassiveSection(game,monster),
      section('属性相性',affinityView(data,groups,known.elements,'element'),known.elements?null:locked('elements')),
      section('状態異常相性',known.statuses?affinityView(data,statusGroups,true,'status'):locked('statuses')),
      monster.arenaOnly ? section('討伐報酬', note(monster.arenaKind==='champion'?'初回勝利報酬のみ（再戦報酬なし）':'初回勝利によるジョブ解放のみ')) : section('討伐報酬',
        !known.stats ? locked('stats') : exp != null || reward || battleAp != null
          ? pairs([...xpRows, battleAp != null ? ['戦闘AP', battleAp] : ['基礎AP', reward?.ap ?? '—']])
          : note('基礎報酬の記録なし'),
        known.stats && battleAp != null ? note('APは敵の中で最も高い区分を1戦につき1回付与。戦闘不能・石化中の仲間は対象外です。') : null,
        known.stats && (exp != null || reward) ? note('基礎経験値は遠征補正前。初回・再戦・地点補正と、各仲間のLv・装備・回答条件によって獲得量は変動。') : null),
      fixedEquipmentRun(game)?uniqueDropSection(data,game,monster,known,locked,site):section('ドロップアイテム',monster.arenaOnly?note('なし'):!known.drops?locked('drops'):rewardMissing?note('地点別のドロップは未確認です。'):dropRows(materialRows),
        !fixedEquipmentRun(game)&&known.drops&&rr?note('敵1体あたりの基礎ドロップ率（戦闘報酬は別）。'):null,
        !fixedEquipmentRun(game)&&known.drops&&rr?catalogDropNotes(data,dropInfo,rr).map(note):null),
      !fixedEquipmentRun(game)&&known.drops&&!monster.arenaOnly?stoneProfileView(data,monster.id,true):null,
      fixedEquipmentRun(game)?null:section('固有装備',monster.arenaOnly?note('なし'):!known.drops?locked('drops'):rewardMissing?note('地点別の固有装備は未確認です。'):dropRows(namedRows)),
      !fixedEquipmentRun(game)&&known.drops&&!refresh&&loot?section('通常素材の変換先',revealedEssenceDrops(data,game,monster,loot).filter(r=>r.material).map(({material,essence})=>note(material.name+' → '+essence.name))):null
    );
  }
  draw(sites[0]);
  return [
    el('header',{},catalogPortrait(monster,64),el('div',{},catalogTitle(data,monster,known),
      el('p',{class:'small muted'},'討伐 '+count+'体'))),
    el('div',{class:'catalog-progress'},el('progress',{max:5,value:Math.min(5,count),'aria-label':'討伐による図鑑解放進捗'}),
      el('span',{},'討伐解放 '+Math.min(5,count)+'/5')),
    count>=1&&sites.length>1?el('label',{class:'catalog-site-picker'},'出現地点・★',
      el('select',{class:'select',onchange:e=>draw(sites.find(s=>s.id===e.target.value))},
        sites.map(s=>el('option',{value:s.id},'★'+s.star+' '+s.name+(s.observed?'':'（参考）'))))):null,
    body
  ];
}

export const MONSTER_PAGE_SIZE=48;
export function monsterCatalogView(data, game, state) {
  const monsters = catalogMonsters(data);
  const encountered = new Set(game.catalog?.monsters ?? []);
  // Compute only unlocked facts; filtering never derives options from unseen enemies.
  const discovered = monsters.filter(m=>encountered.has(m.id));
  const uniqueDropFilter=data.fixedEquipmentPublicRelease===true&&fixedEquipmentRun(game);
  if(!uniqueDropFilter)state.uniqueDrop='';
  const discoveredEssences=new Map(discovered.map(m=>[m.id,revealedMonsterEssenceIds(data,game,m)]));
  const essenceOptions=[...new Set([...discoveredEssences.values()].flatMap(ids=>[...ids]))]
    .map(id=>data.essenceDefs?.get(id)??data.materials.get(id)).filter(Boolean).sort((a,b)=>a.essenceStage-b.essenceStage||a.name.localeCompare(b.name,'ja'));
  const nodes = new Map((data.worldRoutes?.nodes??[]).map(n=>[n.id,n]));
  const knownSites=new Map(discovered.map(m=>{
    if(!(game.catalog?.defeats?.[m.id]>0))return [m.id,[]];
    const ids=new Set([...Object.keys(game.catalog?.encounterSites?.[m.id]??{}),...catalogSites(data,game,m).map(s=>s.id)]);
    return [m.id,[...ids].map(id=>nodes.get(id)).filter(n=>n&&!n.pending)];
  }));
  const stars=[...new Set([...knownSites.values()].flat().map(n=>n.rank))].filter(Boolean).sort((a,b)=>a-b);
  const regions=[...new Set([...knownSites.values()].flat().map(n=>n.region??1))].sort((a,b)=>a-b);
  if(!essenceOptions.some(e=>e.id===state.essence))state.essence='';
  if(!stars.includes(Number(state.star)))state.star='';
  if(!regions.includes(Number(state.region)))state.region='';
  const grid = el('div', { class: 'shop-grid monster-catalog-grid', role: 'group', 'aria-label': 'モンスター一覧' });
  const panel = el('section', { class: 'shop-detail', 'aria-label': 'モンスターの詳細' });
  const pages=el('div');
  const total=el('p',{class:'small muted','aria-live':'polite'});
  const buttons = new Map();
  function select(monster) {
    state.selected = monster.id;
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === monster.id));
    render(panel, monsterCatalogDetail(data, game, monster));
  }
  function draw() {
    // Known entries first, followed by anonymous placeholders. The known-only
    // filters never reveal undiscovered regions, names or drops.
    const visible=[...discovered,...monsters.filter(m=>!encountered.has(m.id))].filter(m=>{
      const seen=encountered.has(m.id);
      if((state.discoveredOnly||state.essence||state.star||state.region||state.uniqueDrop)&&!seen)return false;
      if(state.uniqueDrop&&monsterUniqueDropHint(data,game,m)?.status!==state.uniqueDrop)return false;
      if(state.essence&&!discoveredEssences.get(m.id)?.has(state.essence))return false;
      if((state.star||state.region)&&!knownSites.get(m.id)?.some(n=>
        (!state.star||n.rank===Number(state.star))&&(!state.region||(n.region??1)===Number(state.region))))return false;
      return true;
    });
    const pageCount=Math.max(1,Math.ceil(visible.length/MONSTER_PAGE_SIZE));
    const selectedIndex=visible.findIndex(m=>m.id===state.selected&&encountered.has(m.id));
    const page=Math.max(0,Math.min(pageCount-1,Number.isInteger(state.page)?state.page:selectedIndex<0?0:Math.floor(selectedIndex/MONSTER_PAGE_SIZE)));
    state.page=page;
    const window=visible.slice(page*MONSTER_PAGE_SIZE,(page+1)*MONSTER_PAGE_SIZE);
    const selected=window.find(m=>m.id===state.selected&&encountered.has(m.id))??window.find(m=>encountered.has(m.id));
    state.selected=selected?.id??null;
    buttons.clear();
    render(grid,window.map(monster=>{
      const seen=encountered.has(monster.id);
      const count=game.catalog?.defeats?.[monster.id]??0;
      const known=monsterUnlocks(monster,seen?count:0);
      const types=known.types ? monster.types : [];
      const roleLabel=monsterCategoryLabel(data,monster,known);
      const typeLabel=types.map(id=>'・'+(data.monsterTypes.get(id)?.name??id)).join('');
      const portrait=catalogPortrait(seen?monster:null);
      const button=el('button',{type:'button',class:'shop-slot',disabled:!seen,
        'aria-pressed':String(selected?.id===monster.id),
        'aria-label':seen?`${monster.name}・討伐${count}体${typeLabel}${roleLabel?'・'+roleLabel:''}`:'未発見のモンスター',
        onclick:()=>select(monster)},portrait,
        el('span',{class:'shop-slot-name catalog-monster-name'},
          monsterCategoryIcon(data,monster,known),el('span',{},seen?monster.name:'未発見')),
        seen?monsterUniqueDropBadge(data,game,monster):null);
      buttons.set(monster.id,button);
      return button;
    }));
    total.textContent=`発見 ${discovered.length} / ${monsters.length}種　表示対象 ${visible.length}種`;
    render(pages,catalogPagination({page,pages:pageCount},'モンスター一覧のページ',index=>{state.page=index;draw();}));
    if(selected)select(selected);
    else render(panel,el('p',{class:'muted'},visible.length?'ダンジョンで出会ったモンスターの情報がここに記録されます。':'条件に合うモンスターがいません。'));
  }
  const filter=(key,value)=>{state[key]=value;state.page=0;draw();};
  const selectFilter=(key,label,options)=>el('label',{class:'small'},label,
    el('select',{class:'select','aria-label':label,onchange:e=>filter(key,e.target.value)},
      el('option',{value:''},'すべて'),options.map(({value,label})=>el('option',{value,selected:state[key]===String(value)},label))));
  const controls=el('div',{class:'catalog-filters'},
    el('label',{class:'small'},el('input',{type:'checkbox',checked:state.discoveredOnly,onchange:e=>filter('discoveredOnly',e.target.checked)}),'発見済みのみ'),
    stars.length?selectFilter('star','★',stars.map(n=>({value:String(n),label:'★'+n}))):null,
    regions.length?selectFilter('region','地域',regions.map(n=>({value:String(n),label:'MAP '+n}))):null,
    uniqueDropFilter?selectFilter('uniqueDrop','固有素材',[{value:'material',label:'固有素材あり'},{value:'none',label:'固有素材なし'},{value:'unknown',label:'ドロップ未解放'}]):null,
    essenceOptions.length?selectFilter('essence','判明したエッセンスで絞る',essenceOptions.map(e=>({value:e.id,label:e.name}))):null);
  draw();
  return el('section',{class:'monster-catalog'},controls,total,pages,
    el('div',{class:'shop-layout'},grid,panel));
}
