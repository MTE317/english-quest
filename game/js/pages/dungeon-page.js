import { canResumeWorldExpedition } from '../ui/current-run-view.js?v=step9-ui-2';
import { safeStorage } from '../storage.js?v=step7-safe-learning-1';
import { debugHref } from '../storage.js?v=step7-safe-learning-1';
import { button, note, openSheet, partyStatus, supplies, showFieldItems } from '../ui/expedition-ui.js?v=step9-save-1';
import { fieldIncense, prepareIncense, incenseForDeparture } from '../ui/expedition-incense.js?v=step9-save-1';
import { itemIcon, materialIcon } from '../ui/item-icons.js?v=affix-transfer-1';
import { equipmentIcon } from '../ui/equipment-icons.js?v=affix-transfer-1';
// ダンジョンの画面：行き先とルーンストーンを選ぶ → 階を進む → 戦闘 → 帰還ポイント・ボス → 町へ
import { loadGameData } from '../gamedata.js?v=step9-save-1';
import { loadJson } from '../data.js?v=skill-growth-2';
import { loadWordCatalog } from '../learning-catalog.js?v=step7-word-only-1';
import { Scheduler } from '../srs.js?v=adventure-learning-1';
import { LearningStore, now, loadSettings, saveSettings } from '../storage.js?v=step7-safe-learning-1';
import { QuestionPicker } from '../picker.js?v=adventure-learning-1';
import { BattleSettlementSaveError, GameSession } from '../save.js?v=step9-save-1';
import { normalizeGame, normalizeSessionGame } from '../game-state.js?v=step9-save-1';
import {
  allowedStones, startRun, startNextBattle, chooseWorldBounty, afterBattle, returnToTown, continueRun, resolveLoot,
  runFloorCount,
  flushPendingLoot,
} from '../dungeon.js?v=step9-save-1';
import { backpackSummary, addItem } from '../loot.js?v=step9-save-1';
import { gearDef, maxHp, maxMp, partyCanAct } from '../character.js?v=step9-save-1';
import { createBattleView } from '../ui/battle-view.js?v=step9-save-1';
import { createVictoryView, createLootIcons } from '../ui/victory-view.js?v=step9-save-1';
import { expeditionCarry } from '../ui/expedition-carry.js?v=step9-save-1';
import { hasGuildHabitat } from '../guild-habitat.js?v=dungeon-info-icons-1';
import { el, render } from '../dom.js?v=skill-growth-2';
import { showReturnNotices } from '../ui/return-notices.js?v=champion-combat-2';
import { setSceneMusic } from '../battle-music.js?v=regional-battle-1';
import { autoRecover, recoverySummary } from '../auto-recovery.js?v=step9-save-1';

import { expeditionBattleScene } from '../ui/scenery.js?v=astraea-1';
import { installGameShell } from '../ui/game-shell.js?v=town-nav-1';
import { portraitIcon } from '../ui/portrait.js?v=skill-growth-2';
import { playDungeonEntrance } from '../ui/dungeon-entrance.js?v=total-test-1';
import { frontierNotice, worldNode, ensureWorldJourney, worldEntries, exitChoices, worldDataForRun, worldDestinationInfo } from '../world-journey.js?v=current-battle-2';
import { travelWorldExit, enterWorldFrontier } from '../dungeon.js?v=step9-save-1';
import { createJourneyDeparture, journeyMapDetails } from '../ui/world-journey-view.js?v=ordis-map-1';
import { createDungeonDiscovery } from '../ui/dungeon-discovery.js?v=discovery-1';

const view = document.getElementById('view');
const session = new GameSession({storage:safeStorage()});
const syncNavigation = installGameShell('dungeon', session);
if (!session.run || canResumeWorldExpedition(session.run)) session.installAutoSave(window);
let data; let lex; let scheduler; let store; let srs;
let advancing = false;
const journeySelection = { stoneId: null, dungeonId: null, lessonId: loadSettings().lessonId ?? '00' };

const gearName = (g) => `${gearDef(data,g).name}${g.rarity && g.rarity !== 'common' ? `（${data.rarityTable.find((r) => r.id === g.rarity)?.name ?? '固有'}）` : ''}`;

function partyPanel() {
  const resource = (label, value, max, kind) => el('span', { class: `expedition-resource ${kind}` },
    el('span', {}, label), el('span', { class: 'expedition-resource-value' }, `${value}/${max}`),
    el('span', { class: 'expedition-meter', 'aria-hidden': 'true' },
      el('span', { style: `width:${max > 0 ? Math.max(0, Math.min(100, value / max * 100)) : 0}%` })));
  return el('div', { class: 'panel expedition-party', role: 'group', 'aria-label': `仲間${session.game.party.length}人の状態` },
    session.game.party.map((m) => {
      const conditions = m.persist?.map((id) => data.statusEffects.get(id)?.name ?? id) ?? [];
      if (m.hp <= 0) conditions.unshift('戦闘不能');
      return el('div', { class: `expedition-member${m.hp <= 0 ? ' error' : ''}`, role: 'group', 'aria-label': `${m.name} Lv${m.lv}` },
        el('div', { class: 'expedition-member-heading' }, portraitIcon(m.icon, { small: true }),
          el('span', { class: 'expedition-member-copy' },
            el('strong', { title: m.name }, m.name), el('small', {}, `Lv${m.lv}`))),
        resource('HP', m.hp, maxHp(data, m), 'hp'),
        resource('MP', m.mp, maxMp(data, m), 'mp'),
        conditions.length ? el('span', { class: 'expedition-conditions' }, conditions.join('・')) : null);
    }));
}

// ---------------- 行き先を選ぶ（町） ----------------
function showDeparture(message = null) {
  syncNavigation();
  setSceneMusic('dungeon');
  if (session.game && !session.readOnly && !session.inDungeon) {
    normalizeSessionGame(data, session);
    session.save();
  }
  const g = session.game;
  if (!g?.party) {
    render(view, el('p', {}, 'まだパーティーがいません。'), el('a', { class: 'btn primary', href: 'party.html' }, 'パーティーを作る'));
    return;
  }
  return showJourneyDeparture(message);
}

function previousButton(game) {
  const last = game.worldJourney?.lastDeparture;
  if (!last) return null;
  const stone = data.worldRoutes.stones.find(s => s.id === last.worldStoneId);
  const node = stone && worldEntries(data, game, stone.id).find(n => n.id === last.dungeonId);
  if (!node) return null;
  return button([el('div', {}, note('前回と同じ行き先'), node.name), note(stone.regionName ?? stone.name), '›'],
    () => prepare(stone.id, node.id), { class: 'ex-repeat' });
}

function prepare(stoneId, dungeonId) {
  Object.assign(journeySelection, { stoneId, dungeonId });
  showJourneyDeparture();
  window.scrollTo(0, 0);
}

function showJourneyDeparture(message) {
  const game = session.game;
  ensureWorldJourney(data, game);
  const state = journeySelection;
  if (!game.worldJourney.stones.includes(state.stoneId)) state.stoneId = data.worldRoutes.startStone;
  const entries = worldEntries(data, game, state.stoneId);
  const node = entries.find(n => n.id === state.dungeonId);
  const heading = document.querySelector('.page-heading');
  heading.className = 'bar page-heading scene-' + expeditionBattleScene(node?.id ?? entries[0]?.id);
  heading.querySelector('h1').textContent = node?.name ?? 'ワールドマップ';
  const alerts = [
    message ? el('p', { role: 'status', class: 'panel' }, message) : null,
    !partyCanAct(game) ? el('p', { class: 'panel error' }, '出発できる仲間がいません。') : null,
  ];
  if (!node) {
    render(view, alerts, previousButton(game), createJourneyDeparture({
      data, game, selectedStone: state.stoneId,
      onStone: id => prepare(id, null), onDungeon: id => prepare(state.stoneId, id),
    }), new URLSearchParams(location.search).has('debug') ? debugTools() : null);
    return;
  }
  const lessons = allowedStones(lex);
  if (!lessons.some(s => s.id === state.lessonId)) state.lessonId = lessons[0]?.id ?? null;
  const lessonSelect = el('select', { class: 'select', onchange: event => {
    state.lessonId = event.target.value;
    saveSettings({ ...loadSettings(), lessonId: state.lessonId });
  } }, lessons.map(s => el('option', { value: s.id, selected: s.id === state.lessonId }, s.name)));
  const purchased = hasGuildHabitat(game, node.id);
  const depart = button('出発する', async () => {
    if (advancing || session.inDungeon) return;
    advancing = true;
    depart.disabled = true;
    try {
      const picker = new QuestionPicker({ lex, store, scheduler, stoneId: state.lessonId, nowMs: now() });
      const incense = incenseForDeparture(state.plan);
      startRun(data, session, { dungeonId: node.id, worldStoneId: state.stoneId, stoneId: state.lessonId,
        quizState: picker.toState(), seed: (Date.now() ^ (Math.random() * 2 ** 32)) >>> 0,
        ...incense });
      syncNavigation();
      Object.assign(state, { dungeonId: null, plan: {} });
      await playDungeonEntrance(node.name, () => showRun());
    } catch (error) {
      render(view, el('p', { role: 'alert', class: 'error' }, error.message),
        button('続ける', () => session.inDungeon ? showRun() : showDeparture()));
    } finally { advancing = false; }
  }, { class: 'primary', disabled: !state.lessonId || !partyCanAct(game) || session.readOnly });
  const stone = data.worldRoutes.stones.find(s => s.id === state.stoneId);
  render(view, alerts, el('div', { class: 'ex-prep ex-stack' },
    el('div', { class: 'ex-title' }, el('strong', {}, stone.regionName ?? stone.name, purchased ? '　★' + node.rank : null),
      button('行き先変更 ›', () => prepare(stone.id, null), { class: 'ex-link' })),
    el('label', { class: 'ex-box ex-lesson' }, '学習する教材', lessonSelect),
    prepareIncense(data, session, node, state),
    partyStatus(data, game.party, partyPanel, { preparing: true }), supplies(data, session),
    el('div', { class: 'ex-dock' }, depart)));
}

function map1ExitChoices(routes, run) {
  const choices = exitChoices(routes, session.game, run, run.worldSeason);
  const map = session.game.worldJourney;
  const key = worldNode(routes, run.dungeonId).key;
  const label = exit => exit.town ? '町へ戻る道' : exit.target.regionName
    ? `${exit.target.name}（${exit.target.regionName}へ）` : exit.target.name;
  async function act(exit) {
    if (advancing || session.run !== run || session.readOnly) return;
    advancing = true;
    try {
      const pack = summary(run);
      const arrival = travelWorldExit(data, session, exit.direction, run.worldVisit);
      if (!session.run) showReturned(pack, arrival);
      else {
        if (arrival?.stoneId) journeySelection.stoneId = arrival.stoneId;
        showRun();
      }
    } catch (error) {
      alert(error.message);
      session.run ? showRun() : showDeparture();
    } finally { advancing = false; }
  }
  return el('div', {},
    el('div', { class: 'journey-exits', role: 'group', 'aria-label': 'クリア後の行き先' },
    choices.map(exit => {
      const known = map.exits.includes(`${key}:${exit.direction}`);
      const detail = (!exit.target?.pending || known ? exit.reason : '') || (known && exit.target?.key ? worldDestinationInfo(routes, exit.target) : '');
      return el('button', { type: 'button', disabled: !exit.open || session.readOnly, onclick: () => act(exit) },
        el('strong', {}, exit.label), el('span', {}, known ? label(exit) : '未調査'),
        detail ? el('small', {}, detail) : null);
    })));
}

function settleFromButton(run, item = null, { direct = false } = {}) {
  if (session.run !== run) return;
  try {
    const pack = summary(run);
    returnToTown(data, session, item);
    if (direct) location.replace(debugHref('index.html'));
    else showReturned(pack);
  } catch (error) {
    alert(error.message);
  }
}

function journeyExitActions(run) {
  const visit = run.worldVisit;
  const routes = worldDataForRun(data, run);
  const frontier = routes.worldRoutes.stones.find(stone => stone.id === run.worldFrontier);
  const entries = frontier ? worldEntries(routes, session.game, frontier.id, { includeWarps: routes.worldRoutes.layout !== 'map1' }) : [];
  const entryActions = entries.length ? el('section', { class: 'panel', 'aria-label': '次の地域へ入場' }, entries.map(node => {
    const detail = worldDestinationInfo(routes, node);
    return el('div', {}, el('h3', {}, node.name), detail ? el('p', {}, detail) : null,
      el('button', { type: 'button', class: 'primary', disabled: session.readOnly, onclick: async () => {
        if (advancing || session.run !== run) return;
        advancing = true;
        try {
          enterWorldFrontier(data, session, node.id, visit);
          await playDungeonEntrance(node.name, () => showRun());
        } catch (error) {
          alert(error.message);
          showRun();
        } finally { advancing = false; }
      } }, entries.length === 1 ? '先に進む' : `${node.name}へ進む`));
    })) : null;
  const message = frontier ? frontierNotice(frontier, run.worldEntryNotice)
    : run.worldEntryNotice ?? 'ダンジョンを踏破した！';
  return [el('div', { class: 'panel', role: 'status' }, el('p', {}, message),
    frontier && !entries.length && !frontier.nextArea ? el('p', { class: 'muted small' }, 'この地域の続きは準備中です。') : null,
    frontier?.nextArea ? el('p', { class: 'muted small' }, `次の入口（予定）：${frontier.nextArea.name}（${frontier.nextArea.description}）`) : null),
    !frontier && run.warpShardGained ? el('p', { class: 'panel', role: 'status' },
      `転移石の欠片を手に入れた。次は町から${worldNode(routes, run.dungeonId).name}へ直接出発できる。`) : null,
    frontier ? entryActions : map1ExitChoices(routes, run)];
}

function debugTools() {
  return el('details', { class: 'panel' },
    el('summary', {}, '動作確認用'),
    el('a', { class: 'btn', href: 'status-debug.html' }, '全員の状態異常を試す'),
    el('p', { class: 'muted small' }, '動作確認専用です。通常の遠征・報酬には影響しません。'),
    el('button', {
      onclick: () => {
        session.update((game) => { for (const id of ['potion', 'ether', 'revive_salts', 'antidote', 'panacea', 'return_feather']) if (data.items.has(id) && (id !== 'return_feather' || data.worldRoutes?.layout === 'map1' || data.worldRoutes?.version !== 2)) addItem(game, id, 3); });
        showDeparture('道具を足した');
      },
    }, '道具を3つずつ足す'),
    el('button', {
      onclick: () => { session.update((game) => { for (const m of game.party) { m.hp = maxHp(data, m); m.mp = maxMp(data, m); m.persist = []; delete m.persistState; } }); showDeparture('全員を全回復した'); },
    }, '全員を全回復'),
  );
}

// ---------------- ダンジョンの中 ----------------
function dungeonFloorLabel(run) {
  if (run.worldFrontier || !hasGuildHabitat(session.game, run.dungeonId)) return null;
  const total = runFloorCount(worldDataForRun(data, run), run);
  return total ? `${run.floor} / ${total}階` : null;
}

function explorationNotices(run) {
  const notices = run.explorationNotices ?? [];
  if (!notices.length) return null;
  const labels = { chest: '宝箱', gather: '採集', rest: '休憩', discover: '隠し通路の発見', investigate: '調査地点' };
  return el('div', { class: 'panel small', role: 'status' }, notices.map((notice) => {
    const destinationId = notice.discovery?.startsWith('dungeon:') ? notice.discovery.slice('dungeon:'.length) : null;
    const destinationName = data.dungeons.get(destinationId)?.name;
    const rewards = [
      notice.gold ? `${notice.gold} G` : null,
      ...(notice.materials ?? []).map(({ id, count }) => `${data.materials.get(id)?.name ?? id}×${count}`),
      ...(notice.gear ?? []).map(gearName),
      notice.item ? data.items.get(notice.item)?.name : null,
    ].filter(Boolean);
    const message = {
      chest: rewards.join(' ／ '),
      gather: rewards.join(' ／ ') || '持ち帰れる素材はなかった。',
      rest: `HP +${notice.hp} ／ MP +${notice.mp}`,
      discover: destinationName ? `「${destinationName}」への手がかりを見つけた。` : '新しい場所への手がかりを見つけた。',
      investigate: '調査の手がかりを記録した。',
    }[notice.type];
    return el('div', {}, el('b', {}, notice.first ? '初回の宝箱' : labels[notice.type]), '　', message);
  }));
}

// ---------------- 道具を使う・おまかせ回復 ----------------
let useItems = loadSettings().fieldRecoveryItems !== false;

function confirmReturn(run, id) {
  const free = !id;
  const cleared = free && run.state === 'cleared';
  const pack = summary(run);
  const sheet = openSheet('町に帰りますか？');
  sheet.show([
    cleared ? null : el('p', {}, free ? '羽を使わずに帰還できます。' :
      `${data.items.get(id).name}を1個使います（残り${session.game.items[id] - 1}個）。この地点の攻略は途中で終了します。`),
    el('h3', {}, '持ち帰る戦利品'), el('strong', {}, pack.gold + ' G'),
    createLootIcons(data, pack, gearName, session.game),
  ], [button('探索に戻る', sheet.close), button(cleared ? '町へ戻る' : free ? '無料で帰還' : '使って帰還', () => {
    if (advancing || session.readOnly || run !== session.run || run.battle) return;
    sheet.close();
    settleFromButton(run, id, { direct: cleared });
  }, { class: 'primary' })]);
}

function fieldReturnButtons(run) {
  const { feather, returnIds } = expeditionCarry(data, session.game, run, session.readOnly);
  const free = run.state === 'cleared';
  return free ? button([itemIcon('return_town'), '無料帰還'], () => confirmReturn(run, null), { disabled: session.readOnly })
    : (returnIds.length ? returnIds : ['return_feather']).map(id => button([itemIcon('return_town'),
      id === 'return_feather' ? '帰還 ×' + feather : data.items.get(id).name], () => confirmReturn(run, id),
    { disabled: !returnIds.includes(id), 'aria-label': id === 'return_feather' ? `帰還の羽で帰る（所持${feather}個）` : null }));
}

function recoveryButtons(result, { returnBelowExits = false } = {}) {
  const run = session.run;
  const refresh = () => showRun(result, { recovered: true });
  const incense = fieldIncense(data, session, data.dungeons.get(run.dungeonId), refresh);
  const choices = el('div', { class: 'ex-tabs', role: 'group', 'aria-label': 'おまかせ回復の方法' });
  const choose = value => {
    useItems = value;
    saveSettings({ ...loadSettings(), fieldRecoveryItems: value });
    for (const child of choices.children) child.setAttribute('aria-pressed', String(child.dataset.items === String(value)));
  };
  for (const value of [true, false]) {
    choices.append(button(value ? '道具を使用' : '道具を未使用', () => choose(value),
      { 'data-items': String(value), 'aria-label': value ? '道具を使用' : '道具を未使用', 'aria-pressed': String(value === useItems) }));
  }
  const controls = el('section', { class: 'ex-recover ex-stack' }, choices,
    button('おまかせ回復', event => {
      if (advancing || session.readOnly || session.run !== run || run.battle) return;
      const selected = useItems;
      controls.querySelectorAll('button').forEach(b => { b.disabled = true; });
      event.currentTarget.textContent = '回復中…';
      advancing = true;
      setTimeout(() => {
        try {
          if (session.run !== run || run.battle || session.readOnly) return;
          const report = session.updateRun((_, game) => autoRecover(data, game, { useItems: selected }));
          refresh();
          openSheet('おまかせ回復の結果').show([
            recoverySummary(report).map(line => el('div', {}, line)),
            report.steps.length ? el('details', {}, el('summary', {}, `使った順番（${report.steps.length}回）`),
              el('ol', {}, report.steps.map(step => el('li', {}, step.text)))) : null,
          ]);
        } catch (error) { refresh(); alert(error.message); }
        finally { advancing = false; }
      }, 30);
    }, { class: 'auto-recovery', disabled: session.readOnly }));
  return [controls, el('div', { class: 'ex-tools' },
    button([itemIcon('heal_hp'), '道具'], () => showFieldItems(data, session, refresh), { 'aria-label': '道具を使う' }),
    button([incense.icon, 'お香'], incense.open), returnBelowExits ? null : fieldReturnButtons(run)), incense.panel];
}

function advanceButton(result) {
  const danger = session.game.party.filter(m => m.hp <= 0 || m.hp < maxHp(data, m) * .3);
  const fallen = danger.filter(m => m.hp <= 0).length;
  const warning = [fallen && `戦闘不能 ${fallen}人`, danger.length > fallen && `瀕死 ${danger.length - fallen}人`].filter(Boolean).join(' ・ ');
  return el('div', { class: 'ex-dock' }, warning ? el('small', { class: 'error' }, warning) : null,
    button(result?.result === 'fled' ? '再挑戦する' : '先へ進む', () => {
      if (!warning) return moveToNextBattle();
      const sheet = openSheet('傷ついた仲間がいます');
      sheet.show(warning + '。このまま進みますか？', [button('準備に戻る', sheet.close),
        button('先へ進む', () => { sheet.close(); moveToNextBattle(); }, { class: 'primary' })]);
    }, { class: 'primary', disabled: session.readOnly }));
}

function showRun(result = null, { recovered = false } = {}) {
  syncNavigation();
  const run = session.run;
  if (!run) return showDeparture();
  // Automatic transitions also need a retry path when storage is full.
  try {
    if (run.worldArrival) {
      const pack = summary(run), arrival = run.worldArrival;
      returnToTown(data, session);
      return showReturned(pack, arrival);
    }
    if (run.battle) return battleView().start();
    if (run.state === 'bounty_choice') {
      // 逃走後だけは回復できる通常の戦闘間画面に戻す。
      if (run.bountyEncounter.state === 'retry') {
        session.updateRun(current => {
          current.bounty.state = current.bountyEncounter.state = 'challenge';
          current.state = 'ready';
        });
        return showRun(result, { recovered });
      }
      chooseWorldBounty(data, session, 'challenge', run.bountyEncounter.instanceId);
      return battleView().start();
    }
    if (run.state === 'ready' && run.battlesDone === 0 && !run.worldEntryNotice && !run.bountyEncounter) return beginBattle();
    if (run.state === 'loot' || run.pendingLoot?.length) {
      flushPendingLoot(data, session);
      return showRun(result, { recovered });
    }
  } catch (error) {
    render(view, el('p', { class: 'error', role: 'alert' }, error.message),
      button('もう一度開く', () => showRun(result, { recovered })));
    return;
  }
  setSceneMusic('dungeon');
  if (run.state === 'loot') {
    render(view, explorationNotices(run), lootActions(result));
    return;
  }
  const dg = data.dungeons.get(run.dungeonId);
  const g = session.game;
  const backpack = backpackSummary(run.backpack);
  const frontier = run.worldFrontier && worldDataForRun(data,run).worldRoutes.stones.find(stone=>stone.id===run.worldFrontier);
  const floorLabel = dungeonFloorLabel(run);
  const discovery = createDungeonDiscovery(run, floorLabel);
  const head = [
    discovery ?? (frontier?.regionName ? el('h2', { class: 'choice-title' }, frontier.regionName)
      : el('div', { class: 'choice-title' }, dg.name, floorLabel ? el('small', { class: 'muted' }, `　${floorLabel}`) : null)),
    el('div', { class: 'muted small' }, `拾った物 ${backpack}・稼いだお金 ${run.earned.gold}`),
  ];
  let actions = [];
  let primaryActions = [];
  let dock = null;
  const status = partyStatus(data, g.party, partyPanel, { growth: result?.growth });
  if (run.state === 'ready') {
    dock = advanceButton(result);
    actions = [
      run.worldEntryNotice && !discovery ? el('p', { class: 'panel', role: 'status' }, run.worldEntryNotice) : null,
      recoveryButtons(result),
    ];
  } else if (run.state === 'cleared') {
    primaryActions = journeyExitActions(run);
    const returnBelowExits = !run.worldFrontier;
    if (returnBelowExits) {
      primaryActions.push(button('町に帰る', () => confirmReturn(run, null), {
        class: 'ex-town-return', disabled: session.readOnly, 'aria-label': '町に帰る', 'aria-description': '帰還の羽は不要です',
      }));
    }
    actions = recoveryButtons(result, { returnBelowExits });
  }
  const routes = worldDataForRun(data, run);
  const map = journeyMapDetails({
    data: routes, game: g, season: run.worldSeason,
    currentKey: run.worldFrontier ?? worldNode(routes, run.dungeonId).key,
  }, 'journey-map-toggle');
  const notices = [explorationNotices(run)];
  if (result?.result === 'win') {
    render(view, createVictoryView({
      data, game: g, dungeon: dg, party: g.party, result, backpack,
      totalGold: run.earned.gold, gearName, floorLabel, primaryActions, actions, status, dock, extras: [notices, map],
    }));
    if (!recovered) view.querySelector('h2').focus({ preventScroll: true });
  } else {
    const escaped = result?.result === 'fled' ? el('div', { class: 'panel small' }, '逃げ切った。同じ戦闘から再挑戦します。') : null;
    render(view, run.state === 'cleared'
      ? el('div', { class: 'ex-stack ex-field ex-cleared' }, head,
        el('div', { class: 'victory-primary-actions' }, primaryActions), actions, notices, map, status)
      : el('div', { class: 'ex-stack ex-field' }, head, escaped, status, primaryActions, actions, notices, map, dock));
  }
  if (!recovered) window.scrollTo(0, 0);
}

function summary(run) {
  return { gold: run.earned.gold, gear: [...run.backpack.gear],
    materials: Object.entries(run.backpack.materials).map(([id, count]) => ({ id, count })) };
}

function showReturned(pack, arrival) {
  setSceneMusic('town');
  const heading = document.querySelector('.page-heading');
  heading.className = 'bar page-heading scene-town';
  heading.querySelector('h1').textContent = '冒険者の町';
  normalizeSessionGame(data, session);
  session.save();
  const arrivalNotice = arrival?.stoneId ? arrival.message?.replace(/町に(?:到着|帰還)した。$/, '') : '';
  render(view,
    el('div', { class: 'row' },
      el('a', { class: 'btn primary', href: 'index.html' }, '町へ'),
      el('button', { type: 'button', onclick: () => { showDeparture(); window.scrollTo(0, 0); } }, '冒険先一覧へ')),
    data.worldRoutes ? previousButton(session.game) : null,
    arrivalNotice ? el('p', { role: 'status', class: 'panel' }, arrivalNotice) : null,
    el('div', { class: 'panel small' },
      el('div', {}, `稼いだお金：${pack.gold}`),
      pack.gear?.length ? [
        el('h3', {}, '持ち帰った装備'),
        createLootIcons(data, { gear: pack.gear }, gearName, session.game),
      ] : null,
      el('h3', {}, '持ち帰った素材'),
      createLootIcons(data, { materials: pack.materials }, gearName),
      el('div', { class: 'muted' }, '拾った物は町の所持品に入った。')));
  window.scrollTo(0, 0);
  showReturnNotices(view, data, session);
}

function lootActions(result) {
  const run = session.run;
  const entry = run.pendingLoot[0];
  const label = entry.type === 'gear' ? gearName(entry.gear) : `${data.materials.get(entry.id)?.name}×${entry.count}`;
  return [
    el('h2', {}, 'バックパックがいっぱい'),
    el('div', { class: 'panel' }, '拾った物：', entry.type === 'gear' ? equipmentIcon(data.equipment.get(entry.gear.id), data) : materialIcon(data.materials.get(entry.id), entry.id), el('b', {}, label)),
    el('p', { class: 'muted small' }, '中の何かと入れ替えるか、あきらめるかを選んでください。'),
    el('ul', { class: 'choice-list' },
      run.backpack.gear.map((x) => el('li', {}, el('button', { onclick: () => { resolveLoot(data, session, { type: 'gear', uid: x.uid }); showRun(result); } }, `捨てる：${gearName(x)}`))),
      Object.entries(run.backpack.materials).map(([id, n]) => el('li', {}, el('button', { onclick: () => { resolveLoot(data, session, { type: 'material', id }); showRun(result); } }, `捨てる：${data.materials.get(id)?.name}×${n}`)))),
    el('button', { class: 'ghost', onclick: () => { resolveLoot(data, session, null); showRun(result); } }, 'あきらめる'),
  ];
}

// ---------------- 戦闘 ----------------
async function moveToNextBattle() {
  const run = session.run;
  if (advancing || !run || run.battle || !['ready', 'return_point'].includes(run.state)) return;
  advancing = true;
  try {
    const name = data.dungeons.get(run.dungeonId).name;
    await playDungeonEntrance(name, () => {
      if (run.state === 'return_point') continueRun(session);
      beginBattle();
    });
  } catch (error) {
    console.error(error);
    render(view, el('p', { class: 'error', role: 'alert' }, `移動に失敗：${error.message}`),
      el('button', { onclick: () => showRun() }, 'もう一度開く'));
  } finally {
    advancing = false;
  }
}

function beginBattle() {
  if (startNextBattle(data, session)) battleView().start();
  else showRun();
}

function settleBattleResult() {
  let result;
  try {
    // Keep the completed battle available across reloads even when only the
    // larger checkpoint with rewards and progress no longer fits.
    if (!session.save()) throw new BattleSettlementSaveError();
    result = afterBattle(data, session);
  } catch (error) {
    if (!(error instanceof BattleSettlementSaveError)) throw error;
    render(view, el('h2', {}, '戦闘結果を確定できませんでした'),
      el('p', { role: 'alert' }, error.message),
      el('p', {}, '空き容量を確認してください。別の画面で進行した場合は、この画面を再読み込みしてください。'),
      el('button', { class: 'primary', onclick: settleBattleResult }, '戦闘結果の保存を再試行'));
    return;
  }
  showRun(result);
}

function battleView() {
  let defeat;
  return createBattleView({
    view, data, lex, scheduler, store, session,
    floorLabel: dungeonFloorLabel(session.run),
    settings: loadSettings(),
    onDefeat: () => { defeat = afterBattle(data, session, (game) => normalizeGame(data, game, null, { weightMigration: false })); },
    onEnd: (result) => {
      if (result === 'lose') {
        render(view,
          el('h2', {}, defeat.wiped ? 'パーティーは全滅した…' : '遠征に失敗した…'),
          defeat.wiped ? [
            el('p', {}, '遠征で拾った素材は種類ごとに半分を持ち帰りました（端数は50%の確率で持ち帰り）。獲得ゴールド・装備・道具はすべて失いました。仲間は町で復活・全回復しました。'),
            el('p', { class: 'muted small' }, '経験値・AP・図鑑・学習の記録は残ります。'),
          ] : el('p', {}, '戦闘が長引いたため、遠征前の状態に戻りました。'),
          el('a', { class: 'btn primary', href: 'index.html' }, '町へ'));
        showReturnNotices(view, data, session);
        return;
      }
      settleBattleResult();
    },
  });
}

(async () => {
  try {
    if (session.run?.challenge) { location.replace(debugHref('challenge.html')); return; }
    if (session.inDungeon && !canResumeWorldExpedition(session.run)) {
      location.replace(debugHref('save.html')); return;
    }
    const [gd, srsFile, catalog] = await Promise.all([
      loadGameData(), loadJson('srs.json'), loadWordCatalog(),
    ]);
    data = gd;
    srs = srsFile.data;
    scheduler = new Scheduler(srs);
    lex = catalog.lexicon;
    store = new LearningStore();
    if (session.game && !session.readOnly) { normalizeSessionGame(data, session);
      session.save(); }
    if (session.inDungeon) showRun();
    else {
      showDeparture();
      showReturnNotices(view, data, session);
    }
  } catch (e) {
    render(view, el('p', { class: 'error' }, `読み込みに失敗：${e.message}`), session.loadStatus === 'unsupported' ? el('a', {class:'btn', href:debugHref('save.html')}, 'セーブ管理へ') : null);
    console.error(e);
  }
})();






