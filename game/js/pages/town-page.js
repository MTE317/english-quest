import { usesEquipmentWeight, weightLabel } from '../equipment-weight.js';
import { availableAp } from '../ap.js?v=skill-growth-2';
// 町をホームにして、施設カードから各施設を開く。
import { loadGameData } from '../gamedata.js?v=starter-gear-schema-3';
import { GameSession } from '../save.js?v=battle-settlement-1';
import { normalizeSessionGame } from '../game-state.js?v=starter-gear-schema-3';
import { currentRank, seededRng } from '../dungeon.js?v=battle-settlement-1';
import {
  calendarOf, nextRankStatus, checkRankUp, queueRankUpNotice,
} from '../town.js?v=late-boss-scope-1';
import { gearDef } from '../character.js?v=status-after-mnd-1';
import { availableJobs, changeJob, jobChangeFee, jobWeightPlan } from '../growth.js?v=status-after-mnd-1';
import { recordStoredMaterials } from '../temple.js?v=town-recovery-1';
import { workshopView, itemShopWithWorkbench, templeExtras } from '../ui/facility-view.js?v=late-boss-scope-1';
import { jobIcon as templeJobIcon } from '../ui/job-icons.js?v=job-sprites-1';
import { equipmentIcon } from '../ui/equipment-icons.js?v=item-pixel-1';
import { sectionTabs } from '../ui/section-tabs.js?v=facility-tabs-1';
import { monsterCatalogView } from '../ui/monster-catalog-view.js?v=status-after-mnd-1';
import { buyGuildHabitat } from '../guild-habitat.js?v=status-after-mnd-1';
import { guildHabitatView } from '../ui/guild-habitat-view.js?v=status-after-mnd-1';
import { uiIcon } from '../ui/pixel-icons.js?v=skill-growth-2';
import { portraitIcon } from '../ui/portrait.js?v=skill-growth-2';
import { el, render } from '../dom.js?v=skill-growth-2';
import { dropRefreshCollectionView } from '../ui/drop-refresh-catalog.js?v=status-after-mnd-1';
import { rankFacilityUnlockList, showReturnNotices } from '../ui/return-notices.js?v=late-boss-scope-1';
import { recoverTownParty } from '../town-recovery.js?v=status-after-mnd-1';
import { setSceneMusic } from '../battle-music.js?v=total-test-1';

import { installGameShell, sceneHeader } from '../ui/game-shell.js?v=study-journal-1';

const view = document.getElementById('view');
const session = new GameSession();
installGameShell('town', session);
session.installAutoSave(window);
let data;
const workshopSelection = {};
const itemShopSelection = {};
const templeUnlockSelection = {};
let flash = null;
let templeMember = 0;
let templeJob = null;
let catalogTab = 'monsters';
const monsterCatalogSelection = {};
const habitatSelection = {};

const pageParams = new URLSearchParams(window.location.search);
const guildAliases = new Set(['inn', 'catalog', 'achievements']);
const facilityParam = pageParams.get('facility');
if (facilityParam === 'items' && pageParams.get('tab') === 'sell') itemShopSelection.mode = 'sell';
const initialTempleTab = pageParams.get('tab');
let templeTab = facilityParam === 'temple' && ['jobs','unlock'].includes(initialTempleTab)
  ? initialTempleTab : 'jobs';
const legacyGuildTab = facilityParam === 'inn' ? 'habitat' : facilityParam === 'manage' ? 'fame' : guildAliases.has(facilityParam) ? facilityParam : null;
const requestedFacility = legacyGuildTab ? 'guild' : facilityParam;
const guildTabs = [['habitat', 'ダンジョンの生息情報'], ['fame', '名声ポイント'],
  ['catalog', '図鑑'], ['achievements', '実績・称号']];
let guildTab = legacyGuildTab ?? (guildTabs.some(([id]) => id === pageParams.get('tab')) ? pageParams.get('tab') : 'habitat');
const rng = () => seededRng({ rng: (Date.now() ^ (Math.random() * 2 ** 32)) >>> 0 });

const facilityGroups = [
  { title: '冒険の準備', cards: [
    { id: 'guild', name: 'ギルド酒場', icon: 'guild', detail: '生息情報・名声・図鑑・実績', show: guild },
    { href: 'party.html', name: 'パーティー', icon: 'party', detail: '仲間の装備・スキル・所持品' },
    { id: 'temple', name: '神殿', icon: 'temple', detail: 'ジョブチェンジ・解放', show: temple },
  ] },
  { title: '買い物・強化', cards: [
    { id: 'items', name: '道具屋', icon: 'items', detail: '道具の購入・所持品の売却・調合・エッセンス交換', show: items },
    { id: 'workshop', name: '工房', icon: 'workshop', get detail() { return data?.balance?.loot_refresh?.active === true ? '装備の強化・エンチャント・分解' : '装備の制作・強化・分解'; },
      show: () => workshopView(data, session.game, act, rng, workshopSelection) },
    { href: 'study.html', name: '学習日誌', icon: 'gear', detail: '学習時間の記録・素材ガチャ' },
  ] },
  { title: '挑戦', cards: [
    { href: 'challenge.html', name: '闘技場', icon: 'arena', detail: '勝ち抜き戦とメダル交換' },
  ] },
];
const facility = facilityGroups.flatMap(({ cards }) => cards)
  .find((card) => card.id === requestedFacility);

function facilityLink(id) {
  return guildAliases.has(id) ? `index.html?facility=guild&tab=${id}` : `index.html?facility=${id}`;
}

/** 進み具合を変えて保存し、結果を出す。失敗したら理由を出す */
function act(fn) {
  try {
    const msg = session.transactTown((g) => { const result = fn(g); recordStoredMaterials(g); recoverTownParty(data, g); return result; });
    flash = { ok: true, text: Array.isArray(msg) ? msg.join('　') : msg };
  } catch (e) { flash = { ok: false, text: e.message }; }
  draw();
}

function statusBar(g) {
  const cal = calendarOf(data, g.day);
  return el('dl', { class: 'town-status' },
    el('div', {}, el('dt', {}, '所持金'), el('dd', {}, `${g.gold.toLocaleString('ja-JP')} G`)),
    el('div', {}, el('dt', {}, '冒険者ランク'), el('dd', {}, currentRank(data, g).title)),
    el('div', {}, el('dt', {}, '日付'), el('dd', {}, `${cal.season?.name ?? ''} ${cal.dayOfMonth}日`)));
}

function townCard({ href, id, name, icon }) {
  return el('a', { class: 'town-card', href: href ?? facilityLink(id) },
    el('span', { class: 'town-card-icon', 'aria-hidden': 'true' }, uiIcon(icon)),
    el('span', {}, el('strong', {}, name)));
}

function townNotices(g) {
  if (!g.notices?.length) return null;
  return el('details', { class: 'panel small' },
    el('summary', {}, `お知らせ（${g.notices.length}件）`),
    el('ul', {}, g.notices.slice().reverse().map((notice) => el('li', {}, notice))),
    el('button', { class: 'ghost', onclick: () => act((gg) => { gg.notices = []; }) }, 'お知らせを消す'));
}

const townStops = [
  { scene: 'tavern', title: 'ギルド酒場', task: 'ランクを確かめる', href: facilityLink('guild'),
    guide: '遠征で初めての場所を踏破したり、ボスや賞金首を倒したりすると名声ポイントが入る。ランクが上がると施設で使える機能が増える。' },
  { scene: 'wilds', title: '学習日誌', task: '学習時間の記録・素材ガチャ', href: 'study.html',
    guide: '外部で学習した時間を記録し、学習チケットで素材ガチャを引けます。単語の4択は冒険で取り組めます。' },
];

function stopCards() {
  return el('section', { class: 'town-stops' },
    el('h2', { class: 'chapter-title' }, 'はじめての冒険ガイド'),
    el('div', { class: 'stop-grid' }, townStops.map(({ scene, title, task, guide }) => {
      const face = [
        el('span', { class: `stop-art scene-${scene}`, 'aria-hidden': 'true' }),
        el('span', { class: 'stop-label' }, el('small', {}, title), el('strong', {}, task)),
      ];
      return el('details', { class: 'stop-card' }, el('summary', {}, face), el('p', {}, guide));
    })));
}

function heroAction(href, label) {
  return el('a', { class: 'btn primary hero-action', href },
    el('span', { 'aria-hidden': 'true' }, '✦'), label);
}

function facilityDirectory() {
  return el('section', {}, el('h2', { class: 'chapter-title' }, '施設案内'),
    el('div', { class: 'town-grid facility-grid', id: 'facility-list' },
      facilityGroups.flatMap(({ cards }) => cards).map(townCard)));
}

function showHome(g) {
  if (session.inDungeon) {
    const run = session.run;
    const detail = run.label ?? data.dungeons.get(run.dungeonId)?.name;
    render(view, sceneHeader(run.challenge ? '挑戦の途中' : '遠征の途中', 'wilds',
      { detail, action: heroAction(run.challenge ? 'challenge.html' : 'dungeon.html', '冒険を続ける') }));
    return;
  }
  render(view, sceneHeader('冒険者の町', 'town', {
    action: el('div', { class: 'town-hero-actions' },
      heroAction('dungeon.html', '冒険先を選ぶ'),
      heroAction('party.html', 'パーティー')), status: statusBar(g),
  }), townNotices(g), facilityDirectory());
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
    fame: guildFame, catalog, achievements,
    habitat: () => guildHabitatView(data, session.game, calendarOf(data, session.game.day).season?.id, habitatSelection,
      id => act(game => buyGuildHabitat(data, game, id) ? '生息情報を購入しました。' : 'すでに購入済みです。')),
  }[guildTab];
  return [sectionTabs({ id: 'guild-tab', label: 'ギルドの窓口', tabs: guildTabs, active: guildTab,
    panelId: 'guild-content', onSelect: select }),
    el('section', { id: 'guild-content', class: 'guild-content', role: 'tabpanel', 'aria-labelledby': `guild-tab-${guildTab}` },
      content())];
}

function guildFame() {
  const g = session.game;
  const st = nextRankStatus(data, g);
  const rec = g.guildRecords ?? {};
  const nextUnlocks = st && rankFacilityUnlockList(data, g, g.rank, st.next.id);
  const ways = [
    ['地点を初めて踏破する', '1か所につき1回'],
    ['図鑑の項目を完成させる（ドロップまで判明）', '1種類につき1回'],
    ['ボスを初めて倒す', 'ボスごとに1回'],
    ['ボスを倒す（2回目から）', '何度でも'],
    ['賞金首を倒す', '何度でも'],
  ];
  return [
    el('h2', {}, '冒険者ランク'),
    el('div', { class: 'panel small' },
      el('div', {}, `${g.rank}・${currentRank(data, g).title}（累積名声ポイント ${g.rankPoints}）`),
      st ? el('div', { class: 'muted' }, `次は「${st.next.title}」：${st.needs.length ? st.needs.join('・') : '上がれる'}`) : el('div', {}, '最高のランク')),
    nextUnlocks ? el('section', { class: 'panel small' },
      el('h3', {}, `ランク${st.next.id}で解放`), nextUnlocks) : null,
    el('section', { class: 'panel small', 'aria-labelledby': 'guild-points-title' },
      el('h3', { id: 'guild-points-title' }, '名声ポイントの入り方'),
      el('p', { class: 'small muted' }, '遠征で次のことをすると、その場で名声ポイントが入ります。'),
      el('ul', {}, ways.map(([label, note]) => el('li', {}, `${label}（${note}）`))),
      el('p', { class: 'small' }, `これまで：初踏破 ${rec.clears?.length ?? 0}か所・図鑑の完成 ${rec.bestiary?.length ?? 0}種・討伐したボス ${rec.bosses?.length ?? 0}体`)),
    el('a', { class: 'btn', href: 'study.html' }, 'ギルドの学び舎'),
  ];
}
function items() {
  const g = session.game;
  return [itemShopWithWorkbench(data, g, itemShopSelection, act)];
}

function temple() {
  const g = session.game;
  const switcher = el('div', { class: 'district-switch temple-tabs', role: 'group', 'aria-label': '神殿の窓口' },
    [['jobs', 'ジョブチェンジ'], ['unlock', 'ジョブ解放']].map(([id, title]) => el('button', {
      type: 'button', 'aria-pressed': String(templeTab === id), onclick: () => {
        templeTab = id; flash = null; draw();
        view.querySelector('.temple-tabs [aria-pressed="true"]')?.focus({ preventScroll: true });
      },
    }, title)));
  if (templeTab === 'unlock') return [switcher,
    el('h2', {}, 'ジョブ解放'),
    templeExtras(data, g, act, templeUnlockSelection, templeJobIcon),
  ];

  templeMember = Math.max(0, Math.min(templeMember, g.party.length - 1));
  const member = g.party[templeMember];
  const jobs = availableJobs(data, g);
  const selected = jobs.find(job => job.id === templeJob)
    ?? jobs.find(job => job.id === member.job) ?? jobs[0];
  templeJob = selected?.id ?? null;
  const current = selected?.id === member.job;
  const fee = selected ? jobChangeFee(data, member, selected.id) : 0;
  const feeLabel = fee ? `${fee.toLocaleString('ja-JP')} G` : '無料';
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
    jobs.map(job => el('button', {
      type: 'button', class: 'shop-slot', 'aria-pressed': String(job.id === selected?.id),
      'aria-label': `${job.name}${job.id === member.job ? '・現在のジョブ' : ''}`,
      onclick: () => {
        templeJob = job.id; draw();
        view.querySelector('.temple-job-grid [aria-pressed="true"]')?.focus({ preventScroll: true });
      },
    }, templeJobIcon(job), el('span', { class: 'shop-slot-name' }, job.name),
    job.id === member.job ? el('span', { class: 'shop-slot-count' }, '現在のジョブ') : null)));
  const mass = selected ? jobWeightPlan(data, member, selected.id) : null;
  const detail = selected ? el('section', { class: 'shop-detail temple-job-detail', 'aria-label': '選んだジョブ' },
    el('header', {}, templeJobIcon(selected), el('h2', {}, selected.name)),
    el('p', { class: 'shop-description' }, selected.role),
    selected.weakness ? el('p', { class: 'small muted' }, `苦手：${selected.weakness}`) : null,
    el('p', {}, `${member.name}：${data.jobsById.get(member.job).name} → ${selected.name}`),
    el('p', { class: 'small' }, `残りAP（全ジョブ共通）：${availableAp(data, member)}`),
    mass ? el('p',{class:'small'},`装備重量：${weightLabel(mass.before)} → ${weightLabel(mass.target)}`) : null,
    mass?.removed.length ? el('p',{class:'equipment-warning'},`外して所持品に戻す：${mass.removed.map(x=>x.name).join('、')}。変更後：${weightLabel(mass.after)}`) : null,
    mass?.blocked.length ? el('p',{class:'equipment-warning'},`使えなくなる技能：${mass.blocked.join('、')}`) : null,
    mass && !mass.after ? el('p',{class:'error'},'固定している装備を見直すか、先に装備を外してください。') : null,
    el('button', { class: 'primary', disabled: current || g.gold < fee || Boolean(mass && !mass.after), onclick: () => {
      const index = templeMember;
      if (!confirm(`${member.name}を${selected.name}に転職しますか？（${feeLabel}）${mass?.removed.length ? '\n所持品に戻す装備：'+mass.removed.map(x=>x.name).join('、') : ''}`)) return;
      act(gg => {
        const paid = changeJob(data, gg, index, selected.id, {removeUids:mass?.removed.map(x=>x.uid) ?? []});
        return `${member.name}は${selected.name}になった${paid ? `（-${paid} G）` : ''}`;
      });
    } }, current ? '現在のジョブ' : `このジョブに転職する（${feeLabel}）`),
    g.gold < fee ? el('p', { class: 'error small' }, '転職に必要なゴールドが足りません。') : null) : null;
  return [switcher,
    el('h2', {}, '転職する仲間'),
    chooseMember,
    el('p', { class: 'muted small' }, usesEquipmentWeight(member) ? '初回だけ転職料がかかります。重量を超える場合は、装備を外してから転職します。習得スキルとAPは残ります。' : '仲間ごとに、初めて就くジョブだけ転職料がかかります。装備できなくなる物は所持品へ戻り、習得スキルとAPは残ります。'),
    el('div', { class: 'shop-layout temple-job-layout' }, grid, detail),
  ];
}

function achievements() {
  return el('section', { class: 'panel' }, el('h2', {}, '実績・称号'),
    el('p', { class: 'muted' }, '実績・称号の内容は準備中です。'));
}

function catalog() {
  const tabs = [
    ['monsters', 'モンスター図鑑', '出会ったモンスターの記録は、ここに表示します。'],
    ['items', data.balance?.loot_refresh?.active === true ? '装備収集' : 'アイテム図鑑', '武器・防具・道具・素材などの記録は、ここに表示します。'],
  ];
  const content = el('section', { class: 'panel', id: 'catalog-content', role: 'region', 'aria-label': '図鑑の内容' });
  const nav = el('div', { class: 'district-switch', role: 'group', 'aria-label': '図鑑の種類' });
  function select(id) {
    catalogTab = id;
    for (const button of nav.children) button.setAttribute('aria-pressed', String(button.dataset.catalog === id));
    const [, title, description] = tabs.find(([key]) => key === id);
    render(content, id === 'monsters'
      ? monsterCatalogView(data, session.game, monsterCatalogSelection)
      : data.balance?.loot_refresh?.active === true ? dropRefreshCollectionView(data,session.game)
      : [el('h2', {}, title), el('p', { class: 'muted' }, description)]);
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
  if (session.readOnly) {
    render(view, sceneHeader('冒険者の町', 'town'), el('p', { class: 'panel' }, 'このセーブは、より新しいバージョンのゲームで作成されています。'));
    return;
  }
  if (!g?.party) {
    render(view, sceneHeader('冒険者の町', 'town', {
      detail: '仲間を編成してダンジョンへ。英語の4択に正解すると、仲間が攻撃やスキルを繰り出します。',
      action: heroAction('party.html', 'パーティーを作る'),
    }), session.loadStatus === 'broken'
      ? el('p', { class: 'panel error', role: 'alert' }, 'セーブを読み込めませんでした。元のデータは自動で上書きしていません。')
      : null, stopCards());
    return;
  }
  if (!facility || session.inDungeon) return showHome(g);

  document.title = `${facility.name} - English Quest`;
  const scene = { guild: 'tavern', temple: 'temple', workshop: 'forge' }[facility.id] ?? 'town';
  render(view, sceneHeader(facility.name, scene, { detail: facility.detail, returnToTown: true, status: statusBar(g) }),
    flash?.text ? el('div', { class: `action-feedback ${flash.ok ? '' : 'error'}`, role: 'status' }, flash.text, el('button', { 'aria-label': '通知を閉じる', onclick: (e) => { flash = null; e.currentTarget.parentNode.remove(); } }, '×')) : null,
    facility.show());
}

function refresh() {
  if (session.game && !session.readOnly) {
    normalizeSessionGame(data, session);
    if (session.game.party && !session.inDungeon) {
      const previous = session.game.rank;
      checkRankUp(data, session.game);
      queueRankUpNotice(data, session.game, previous);
    }
    if (session.inDungeon || session.store.isCurrent()) session.save();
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
    data = await loadGameData();
    refresh();
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      session.load();
      flash = null;
      refresh();
    });
  } catch (e) {
    render(view, el('p', { class: 'error' }, `読み込みに失敗：${e.message}`));
    console.error(e);
  }
})();



