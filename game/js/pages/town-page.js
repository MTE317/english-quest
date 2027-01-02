import { equipmentCraftingWorkshop } from '../ui/equipment-crafting-view.js';
import { craftingRecipesActive } from '../crafting-recipes-v1.js';
import { backupStatus } from '../save-backup.js?v=collection-xp-d-1';
import { stoneWorkshop } from '../ui/stone-view.js?v=level-relative-playtest-5-star1-1';
import { fixedLootCatalogView } from '../ui/fixed-loot-view.js?v=loot-search-1';
import { fixedCatalogView, magicStoneCatalogView, confirmStoneOperation } from '../ui/new-equipment-view.js?v=level-relative-playtest-5-star1-1';
import { blockedSaveMessage } from '../ui/save-access.js?v=final-step7-1';
import { safeStorage } from '../storage.js?v=learning-variety-1';
import { jobSpecialtyView } from '../ui/job-specialties-view.js?v=material-detail-1';
import { availableAp } from '../ap.js?v=step9-save-1';
import { baseStat, STAT_LABEL } from '../character.js?v=collection-xp-d-1';
import { activeHealingGeneration, memberCombatGeneration, playerStatKeys } from '../combat-rulebook.js?v=mnd-healing-1';
// 町をホームにして、施設カードから各施設を開く。
import { loadGameData } from '../gamedata.js?v=collection-xp-d-1';
import { GameSession } from '../save.js?v=collection-xp-d-1';
import { normalizeSessionGame } from '../game-state.js?v=collection-xp-d-1';
import { availableJobs, jobChangeEquipmentLevelWarnings } from '../growth.js?v=collection-xp-d-1';
import { recordStoredMaterials } from '../temple.js?v=town-recovery-1';
import { itemShopWithWorkbench } from '../ui/facility-view.js?v=level-relative-playtest-5-star1-1';
import { jobIcon as templeJobIcon } from '../ui/job-icons.js?v=material-detail-1';
import { sectionTabs } from '../ui/section-tabs.js?v=step9-debug-cleanup-1';
import { monsterCatalogView } from '../ui/monster-catalog-view.js?v=level-relative-playtest-5-star1-1';
import { buyGuildHabitat } from '../guild-habitat.js?v=loot-search-1';
import { guildHabitatView } from '../ui/guild-habitat-view.js?v=level-relative-playtest-5-star1-1';
import { claimHabitatReward } from '../guild-habitat-rewards.js?v=collection-xp-d-1';
import { uiIcon } from '../ui/pixel-icons.js?v=step9-debug-cleanup-1';
import { portraitIcon } from '../ui/portrait.js?v=step9-debug-cleanup-1';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { materialCatalogView } from '../ui/material-catalog-view.js?v=level-relative-playtest-5-star1-1';
import { showReturnNotices } from '../ui/return-notices.js?v=loot-search-1';
import { recoverTownParty } from '../town-recovery.js?v=collection-xp-d-1';
import { setSceneMusic } from '../battle-music.js?v=final-bgm-1';

import { installGameShell, sceneHeader } from '../ui/game-shell.js?v=step9-debug-cleanup-1';

const view = document.getElementById('view');
const session = new GameSession({storage:safeStorage()});
installGameShell('town', session);
session.installAutoSave(window);
let data;
const workshopSelection = {};
const equipmentWorkshopSelection={};
let workshopTab='magic';
function workshop(){
  if(!craftingRecipesActive(data))return [stoneWorkshop(data,session,workshopSelection,draw)];
  return [sectionTabs({id:'crafting-workshop',label:'工房',tabs:[['equipment','装備制作'],['magic','魔石制作']],active:workshopTab,panelId:'crafting-workshop-panel',onSelect:key=>{workshopTab=key;draw();}}),
    el('div',{id:'crafting-workshop-panel',role:'tabpanel'},workshopTab==='equipment'?equipmentCraftingWorkshop(data,session,equipmentWorkshopSelection,draw):stoneWorkshop(data,session,workshopSelection,draw))];
}
const itemShopSelection = {};
let flash = null;
let templeMember = 0;
let templeJob = null;
let catalogTab = 'monsters';
const monsterCatalogSelection = {};
const equipmentCatalogSelection = {};
const enchantCatalogSelection = {};
const lootCatalogSelection = {};
const materialCatalogSelection = {};
const habitatSelection = {};

const pageParams = new URLSearchParams(window.location.search);
const guildAliases = new Set(['inn', 'catalog', 'achievements']);
const facilityParam = pageParams.get('facility');
if (facilityParam === 'items' && ['buy','sell'].includes(pageParams.get('tab'))) itemShopSelection.mode = pageParams.get('tab');
const returnMember = Number(pageParams.get('member'));
const returnJob = pageParams.get('job');
if (facilityParam === 'temple' && Number.isSafeInteger(returnMember) && returnJob) {
  templeMember = returnMember;
  templeJob = returnJob;
}
const legacyGuildTab = facilityParam === 'inn' ? 'habitat' : facilityParam === 'manage' ? 'habitat' : guildAliases.has(facilityParam) ? facilityParam : null;
const requestedFacility = legacyGuildTab ? 'guild' : facilityParam;
const guildTabs = [['habitat', 'ダンジョン情報'],
  ['catalog', '図鑑'], ['achievements', '実績・称号']];
let guildTab = legacyGuildTab ?? (guildTabs.some(([id]) => id === pageParams.get('tab')) ? pageParams.get('tab') : 'habitat');

const facilityCards = [
  { href: 'dungeon.html', name: 'ワールドマップ', icon: 'world-map', detail: '冒険先を選ぶ' },
  { href: 'party.html', name: 'パーティー', icon: 'party', detail: '仲間の装備・スキル・所持品' },
  { id: 'guild', name: 'ギルド酒場', icon: 'guild', detail: 'ダンジョン情報・図鑑・実績', show: guild },
  { id: 'temple', name: '神殿', icon: 'temple', detail: 'ジョブチェンジ', show: temple },
  { id: 'workshop', name: '工房', icon: 'workshop', detail: '魔石の制作',
    show: workshop },
  { id: 'items', name: '道具屋', icon: 'items', detail: '道具の購入・所持品の売却', show: items },
  { href: 'challenge.html', name: '闘技場', icon: 'arena', detail: '勝利で転職先が増える' },
  { href: 'study.html', name: '学習日誌', icon: 'gear', detail: '学習時間の記録・素材ガチャ' },
];
const facility = facilityCards.find((card) => card.id === requestedFacility);

function facilityLink(id) {
  return guildAliases.has(id) ? `index.html?facility=guild&tab=${id}` : `index.html?facility=${id}`;
}

/** 進み具合を変えて保存し、結果を出す。失敗したら理由を出す */
function act(fn, afterSave) {
  try {
    const msg = session.transactTown((g) => { const result = fn(g); recordStoredMaterials(g); recoverTownParty(data, g); return result; });
    flash = { ok: true, text: Array.isArray(msg) ? msg.join('　') : msg };
  } catch (e) { flash = { ok: false, text: e.message }; }
  // 編集を再開するのは、複製への処理と保存が両方成功した後だけ。
  if (flash.ok && afterSave) afterSave();
  draw();
}

function statusBar(g, { showPartyLevel = false } = {}) {
  // 個別Lvから表示専用のパーティーLvを算出する。セーブには追加しない。
  const partyLv = g.party.length ? Math.floor(g.party.reduce((sum, member) => sum + member.lv, 0) / g.party.length) : null;
  return el('dl', { class: 'town-status' },
    el('div', {}, el('dt', {}, '所持金'), el('dd', {}, `${g.gold.toLocaleString('ja-JP')} G`)),
    showPartyLevel ? el('div', { title: '仲間全員の平均Lv（小数点以下切り捨て）' }, el('dt', {}, 'パーティーLv'), el('dd', {}, partyLv == null ? '—' : 'Lv.' + partyLv)) : null);
}

function townCard({ href, id, name, icon }) {
  // The world map has its own PNG rather than a cell in the shared atlas.
  const cardIcon = icon === 'world-map'
    ? el('span', { class: 'pixel-icon pixel-icon--world-map', 'aria-hidden': 'true' })
    : uiIcon(icon);
  return el('a', { class: 'town-card', href: href ?? facilityLink(id) },
    el('span', { class: 'town-card-icon', 'aria-hidden': 'true' }, cardIcon),
    el('span', {}, el('strong', {}, name)));
}

function heroAction(href, label) {
  return el('a', { class: 'btn primary hero-action', href },
    el('span', { 'aria-hidden': 'true' }, '✦'), label);
}

function facilityDirectory() {
  return el('section', { class: 'town-facility-directory', 'aria-label': '施設案内' },
    el('div', { class: 'town-grid facility-grid', id: 'facility-list' }, facilityCards.map(townCard)));
}

function townUtilityLinks() {
  const overdue = backupStatus(safeStorage()).overdue;
  return el('nav', { class: 'town-footer town-utility-links', 'aria-label': '補助メニュー' },
    el('a', { href: 'records.html' }, '手帳'),
    el('a', { href: 'debug.html' }, 'デバッグメニュー'),
    el('a', { href: 'backup.html' }, 'バックアップ'),
    overdue ? el('p', {class:'town-backup-reminder small error', role:'status'}, '7日以上バックアップを取っていません。') : null);
}

function showHome(g) {
  if (session.inDungeon) {
    const run = session.run;
    const detail = run.label ?? data.dungeons.get(run.dungeonId)?.name;
    render(view, sceneHeader(run.challenge ? '挑戦の途中' : '遠征の途中', 'wilds',
      { detail, action: heroAction(run.challenge ? 'challenge.html' : 'dungeon.html', '冒険を続ける') }), townUtilityLinks());
    return;
  }
  const header = sceneHeader('冒険者の町', 'town', {
    status: statusBar(g, { showPartyLevel: true }),
  });
  header.classList.add('town-home-hero');
  render(view, el('div', { class: 'town-primary-menu' }, header, facilityDirectory()), townUtilityLinks());
}

function guild() {
  const select = id => {
    guildTab = id; flash = null;
    const url = new URL(location.href);
    url.searchParams.set('facility', 'guild'); url.searchParams.set('tab', id);
    history.replaceState(null, '', url);
    draw();
    document.getElementById(`guild-tab-${id}`)?.focus({ preventScroll: true });
  };
  const content = {
    catalog: () => catalog(id=>{
      if(id){habitatSelection.habitatTab='info';habitatSelection.dungeon=id;habitatSelection.region=String(data.worldRoutes.nodes.find(node=>node.id===id)?.region??1);}
      select('habitat');
    }), achievements,
    habitat: () => guildHabitatView(data, session.game, undefined, habitatSelection,
      id => act(game => buyGuildHabitat(data, game, id) ? 'ダンジョン情報を購入しました。' : 'すでに購入済みです。'),
      (key, choice) => act(game => '調査報酬：' + claimHabitatReward(data, game, key, choice)
        .map(item => item.id === 'gold' ? item.count.toLocaleString('ja-JP') + ' G' : item.name + ' ×' + item.count).join('、') + 'を受け取りました。')),
  }[guildTab];
  return [sectionTabs({ id: 'guild-tab', label: 'ギルドの窓口', tabs: guildTabs, active: guildTab,
    panelId: 'guild-content', onSelect: select }),
    el('section', { id: 'guild-content', class: 'guild-content', role: 'tabpanel', 'aria-labelledby': `guild-tab-${guildTab}` },
      content())];
}

function items() {
  const g = session.game;
  const member = g.party[returnMember];
  const job = data.jobsById.get(returnJob);
  const back = member && job ? el('a', { class: 'btn',
    href: 'index.html?facility=temple&member=' + returnMember + '&job=' + encodeURIComponent(job.id) + '#job-payment' },
    '← 神殿に戻る（' + member.name + '・' + job.name + '）') : null;
  return [back, itemShopWithWorkbench(data, g, itemShopSelection, act)];
}

function templeJobStats(member, job) {
  const generation = memberCombatGeneration(data, member);
  const stats = playerStatKeys(generation, Boolean(activeHealingGeneration(data)));
  const candidate = { ...member, job: job.id };
  const comparing = job.id !== member.job;
  const currentName = data.jobsById.get(member.job).name;
  return el('section', { class: 'temple-job-stats', 'aria-labelledby': 'temple-job-stats-title' },
    el('h3', { id: 'temple-job-stats-title' }, 'ジョブの基礎能力値'),
    el('p', { class: 'muted small' }, `${member.name}の現在レベル（Lv${member.lv}）で計算。装備・パッシブなどの補正は含みません。`),
    el('table', { 'aria-labelledby': 'temple-job-stats-title' },
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col' }, '能力'),
        comparing ? el('th', { scope: 'col' }, currentName) : null,
        el('th', { scope: 'col' }, job.name),
        comparing ? el('th', { scope: 'col' }, '差') : null)),
      el('tbody', {}, stats.map(stat => {
        const before = Math.round(baseStat(data, member, stat, generation));
        const after = comparing ? Math.round(baseStat(data, candidate, stat, generation)) : before;
        const delta = after - before;
        return el('tr', {},
          el('th', { scope: 'row' }, STAT_LABEL[stat]),
          comparing ? el('td', {}, before) : null,
          el('td', {}, after),
          comparing ? el('td', { class: delta > 0 ? 'gain' : delta < 0 ? 'loss' : null },
            delta > 0 ? `+${delta}` : delta) : null);
      }))));
}

function temple() {
  const g = session.game;
  templeMember = Math.max(0, Math.min(templeMember, g.party.length - 1));
  const member = g.party[templeMember];
  const jobs = availableJobs(data, g);
  const selected = jobs.find(job => job.id === templeJob)
    ?? jobs.find(job => job.id === member.job) ?? jobs[0];
  templeJob = selected?.id ?? null;
  const current = selected?.id === member.job;
  const feeLabel = '無料';
  const chooseMember = el('div', { class: 'temple-members', role: 'group', 'aria-label': '転職する仲間' },
    g.party.map((m, i) => el('button', {
      type: 'button', 'aria-pressed': String(i === templeMember),
      'aria-label': `${m.name}・${data.jobsById.get(m.job).name}`,
      onclick: () => {
        templeMember = i; templeJob = null; flash = null; draw();
        view.querySelector('.temple-members [aria-pressed="true"]')?.focus({ preventScroll: true });
      },
    }, portraitIcon(m.icon, { small: true }),
    el('strong', {}, m.name), el('small', {}, data.jobsById.get(m.job).name))));
  const grid = el('div', { class: 'shop-grid temple-job-grid', role: 'group', 'aria-label': '転職できるジョブ' },
    jobs.map(job => {
      const status = job.id === member.job ? '現在のジョブ' : '無料';
      return el('button', {
        type: 'button', class: 'shop-slot', 'aria-pressed': String(job.id === selected?.id),
        'aria-label': `${job.name}・${status}`,
        onclick: () => {
          templeJob = job.id; draw();
          view.querySelector('.temple-job-grid [aria-pressed="true"]')?.focus({ preventScroll: true });
        },
      }, templeJobIcon(job), el('span', { class: 'shop-slot-name' }, job.name),
      el('span', { class: 'shop-slot-count' }, status));
    }));
  const levelWarnings = !current && selected ? jobChangeEquipmentLevelWarnings(data, member) : [];
  const levelWarning = levelWarnings.length ? `必要Lvに達していないため、転職後は次の装備を付け直せません：${levelWarnings.map(({name,required})=>`${name}（Lv${required}）`).join('、')}` : '';
  const equipmentNotice = '装備枠の固定を解除し、新しいジョブでおまかせ装備を実行します。';
  const submit = el('button', { class: 'primary', disabled: current || !selected, onclick: () => {
    const message = `${member.name}を${selected.name}に転職しますか？（${feeLabel}）\n${equipmentNotice}${levelWarning ? '\n'+levelWarning : ''}`;
    return confirmStoneOperation(session, data, 'changeJob', {memberId:member.id, jobId:selected.id}, message, draw);
  } }, current ? '現在のジョブ' : `このジョブに転職する（${feeLabel}）`);
  const detail = selected ? el('section', { id: 'job-payment', class: 'shop-detail temple-job-detail', 'aria-label': '選んだジョブ' },
    el('header', {}, templeJobIcon(selected), el('h2', {}, selected.name)),
    el('p', { class: 'shop-description' }, selected.role),
    jobSpecialtyView(data, selected),
    selected.weakness ? el('p', { class: 'small muted' }, `苦手：${selected.weakness}`) : null,
    el('p', {}, `${member.name}：${data.jobsById.get(member.job).name} → ${selected.name}`),
    el('p', { class: 'small' }, `残りAP（全ジョブ共通）：${availableAp(data, member)}`),
    !current ? el('p', { class: 'small muted' }, equipmentNotice) : null,
    levelWarning ? el('p', { class: 'small' }, levelWarning) : null,
    submit,
    templeJobStats(member, selected)) : null;
  return [
    el('h2', {}, '転職する仲間'),
    chooseMember,
    el('p',{class:'muted small'},'転職は無料です。',el('a',{href:'challenge.html'},'闘技場'),'で解放したジョブを選べます。習得スキル・セット済みスキル・APは残ります。'),
    el('div', { class: 'shop-layout temple-job-layout' }, grid, detail),
  ];
}

function achievements() {
  return el('section', { class: 'panel' }, el('h2', {}, '実績・称号'),
    el('p', { class: 'muted' }, '実績・称号の内容は準備中です。'));
}

function catalog(onHabitat) {
  const tabs = [
    ['monsters', 'モンスター図鑑'],
    ['items', '装備図鑑'],
    ['enchant','魔石図鑑'],
    ['materials','素材図鑑'],
    ['loot','戦利品図鑑'],
  ];
  if(!tabs.some(([key])=>key===catalogTab))catalogTab=tabs[0][0];
  const content = el('section', { class: 'panel', id: 'catalog-content', role: 'region', 'aria-label': '図鑑の内容' });
  const nav = el('div', { class: 'district-switch', role: 'group', 'aria-label': '図鑑の種類' });
  function select(id) {
    catalogTab = id;
    for (const button of nav.children) button.setAttribute('aria-pressed', String(button.dataset.catalog === id));
    render(content, id === 'monsters'
      ? monsterCatalogView(data, session.game, monsterCatalogSelection)
      : id === 'enchant' ? magicStoneCatalogView(data,session,enchantCatalogSelection)
      : id === 'materials' ? materialCatalogView(data,session.game,materialCatalogSelection,onHabitat,monsterId=>{
        Object.assign(monsterCatalogSelection,{selected:monsterId,page:undefined,star:'',region:'',essence:'',uniqueDrop:'',discoveredOnly:true});
        select('monsters');
      })
      : id === 'loot' ? fixedLootCatalogView(data,session.game,lootCatalogSelection,onHabitat)
      : fixedCatalogView(data,session.game,equipmentCatalogSelection));
  }
  for (const [id, label] of tabs) {
    nav.append(el('button', {
      type: 'button', 'data-catalog': id, 'aria-controls': content.id,
      onclick: () => select(id),
    }, label));
  }
  select(catalogTab);
  return el('div', { class: 'catalog-view' }, nav, content);
}

function draw() {
  const g = session.game;
  const inFacility = g?.party && facility && !session.inDungeon && !session.readOnly;
  view.classList.toggle('facility-view', !!inFacility);
  view.classList.toggle('guild-view', !!inFacility && facility.id === 'guild');
  setSceneMusic(inFacility ? (facility.id === 'guild' ? 'tavern' : 'facility') : 'town');
  const blocked = blockedSaveMessage(session);
  if (blocked) {
    render(view, sceneHeader('冒険者の町', 'town'), el('p', { class: 'panel error', role:'alert' }, blocked),
      el('a',{class:'btn',href:'save.html'},'セーブ管理へ'), townUtilityLinks());
    return;
  }
  if (!g?.party) {
    render(view, sceneHeader('冒険者の町', 'town', {
      detail: '仲間を編成してダンジョンへ。英語の4択に正解すると、仲間が攻撃やスキルを繰り出します。',
      action: heroAction('party.html', 'パーティーを作る'),
    }), townUtilityLinks());
    return;
  }
  if (!facility || session.inDungeon) return showHome(g);

  document.title = `${facility.name} - English Quest`;
  const scene = { guild: 'tavern', temple: 'temple', workshop: 'forge' }[facility.id] ?? 'town';
  render(view, sceneHeader(facility.name, scene, { detail: facility.detail, returnToTown: true, status: statusBar(g) }),
    flash?.text ? el('div', { class: `action-feedback ${flash.ok ? '' : 'error'}`, role: 'status' }, flash.text, el('button', { 'aria-label': '通知を閉じる', onclick: (e) => { flash = null; e.currentTarget.parentNode.remove(); } }, '×')) : null,
    facility.show());
}

async function refresh() {
  if (blockedSaveMessage(session) || (!session.game && !session.run)) { draw(); return; }
  data ??= await loadGameData({fixedEquipmentPublicRelease:true});
  if (session.game) {
    normalizeSessionGame(data, session);
    if (!session.readOnly && (session.inDungeon || session.store.isCurrent())) session.save();
  }
  draw();
  showReturnNotices(view, data, session);
}

(async () => {
  try {
    if (pageParams.get('facility') === 'storage') {
      location.replace('party.html?tab=storage');
      return;
    }
    if (legacyGuildTab) {
      const url = new URL(location.href);
      url.searchParams.set('facility', 'guild'); url.searchParams.set('tab', legacyGuildTab);
      history.replaceState(null, '', url);
    }
    if (blockedSaveMessage(session)) { draw(); return; }
    await refresh();
    if (location.hash === '#job-payment') document.getElementById('job-payment')?.scrollIntoView({block:'nearest'});
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      session.load();
      flash = null;
      refresh().catch(error => render(view, el('p', { class: 'error' }, `読み込みに失敗：${error.message}`)));
    });
  } catch (e) {
    render(view, el('p', { class: 'error' }, `読み込みに失敗：${e.message}`), session.loadStatus === 'unsupported' ? el('a', {class:'btn', href:'save.html'}, 'セーブ管理へ') : null);
    console.error(e);
  }
})();

