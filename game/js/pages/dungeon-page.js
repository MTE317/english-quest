import { alchemySearchTargets } from '../alchemy-v2.js?v=player-support-1';
import { itemIcon, materialIcon } from '../ui/item-icons.js?v=affix-transfer-1';
import { dropIncenseChoices, dropIncenseLabel } from '../drop-refresh-incense.js?v=rarity-release-1';
import { equipmentIcon } from '../ui/equipment-icons.js?v=affix-transfer-1';
// ダンジョンの画面：行き先とルーンストーンを選ぶ → 階を進む → 戦闘 → 帰還ポイント・ボス → 町へ
import { loadGameData } from '../gamedata.js?v=region-names-1';
import { loadJson } from '../data.js?v=skill-growth-2';
import { loadLearningCatalog } from '../learning-catalog.js?v=battle-vocabulary-examples-2';
import { Scheduler } from '../srs.js?v=adventure-learning-1';
import { LearningStore, now, loadSettings, saveSettings } from '../storage.js?v=adventure-learning-1';
import { QuestionPicker } from '../picker.js?v=adventure-learning-1';
import { BattleSettlementSaveError, GameSession, isRetiredTrialRun } from '../save.js?v=save-v5-2';
import { normalizeGame, normalizeSessionGame } from '../game-state.js?v=ultimate-rarity-2';
import {
  allowedDungeons, allowedStones, expeditionFee, startRun, startNextBattle, chooseWorldBounty, canUseWorldBountyLure, afterBattle, returnToTown, continueRun, resolveLoot,
  lateRestStop, restStopGuide, returnItems, useItemOutsideBattle, FIELD_ITEM_EFFECTS, runFloorCount,
  INCENSE_EFFECTS, useIncense, incenseSlot, incenseLines, flushPendingLoot,
} from '../dungeon.js?v=region-names-1';
import { backpackSummary, addItem } from '../loot.js?v=affix-transfer-1';
import { gearDef, maxHp, maxMp, partyCanAct } from '../character.js?v=ultimate-rarity-2';
import { createBattleView } from '../ui/battle-view.js?v=enemy-affinities-1';
import { createVictoryView, createLootIcons } from '../ui/victory-view.js?v=affix-transfer-1';
import { createExpeditionCarry } from '../ui/expedition-carry.js?v=affix-transfer-1';
import { hasGuildHabitat } from '../guild-habitat.js?v=ultimate-rarity-2';
import { el, render } from '../dom.js?v=skill-growth-2';
import { buildWorldMap, newDiscoveries } from '../world-map.js?v=canyon-public-1';
import { createWorldMapView } from '../ui/world-map-view.js?v=dungeon-display-1';
import { showReturnNotices } from '../ui/return-notices.js?v=ultimate-rarity-2';
import { setSceneMusic } from '../battle-music.js?v=total-test-1';
import { autoRecover, recoverySummary } from '../auto-recovery.js?v=affix-transfer-1';

import { expeditionScene } from '../ui/scenery.js?v=map5-battle-backgrounds-1';
import { installGameShell } from '../ui/game-shell.js?v=study-journal-1';
import { portraitIcon } from '../ui/portrait.js?v=skill-growth-2';
import { playDungeonEntrance } from '../ui/dungeon-entrance.js?v=total-test-1';
import { calendarOf } from '../town.js?v=affix-transfer-1';
import { frontierNotice, worldNode, ensureWorldJourney, worldEntries, exitChoices, worldDataForRun, worldDestinationInfo } from '../world-journey.js?v=region-names-1';
import { chooseWorldExit, travelWorldExit, enterWorldFrontier } from '../dungeon.js?v=region-names-1';
import { createJourneyDeparture, createJourneyMap } from '../ui/world-journey-view.js?v=region-names-1';

const view = document.getElementById('view');
const session = new GameSession();
installGameShell('dungeon', session);
if (!session.run || (session.run.backpack && !session.run.training && !isRetiredTrialRun(session.run))) session.installAutoSave(window);
let data; let lex; let scheduler; let store; let srs;
let advancing = false;
let recoveryReport = null; // 直前の「おまかせ回復」の結果。画面を描き直しても続けて表示する。
const journeySelection = { stoneId: null, dungeonId: null, lessonId: loadSettings().lessonId ?? '00' };

function dropIncenseField(game, selection) {
  const choices = dropIncenseChoices(data, game);
  if (!choices.some(choice => choice.id === selection.dropIncenseId)) selection.dropIncenseId = '';
  if (!choices.length) return null;
  return el('label', {}, '探索香（1遠征に1個・同じ★の通常装備のみ）',
    el('select', { class: 'select', onchange: event => { selection.dropIncenseId = event.target.value; } },
      el('option', { value: '' }, '使わない'),
      choices.map(choice => el('option', { value: choice.id, selected: choice.id === selection.dropIncenseId },
        `${choice.name}（所持 ${choice.count}）`))));
}

function dropIncenseStatus(run) {
  const label=dropIncenseLabel(run);
  const labels=[label, ...[run?.alchemyReward,run?.alchemyEncounter].filter(x=>x&&x.id!==run?.dropIncense?.id).map(x=>(data.items.get(x.id)?.name??x.id)+(x.used?'（使用済み）':''))].filter(Boolean);
  return labels.length?el('p',{class:'muted small incense-status',role:'status'},labels.join(' ／ ')):null;
}
function alchemyDepartureFields(game,state,node){
 const deck=el('div');const choice=state.alchemySelection??={};
 const owned=Object.keys(game.items).map(id=>data.items.get(id)).filter(item=>item?.alchemyV2&&game.items[item.id]>0);
 function draw(){
  const reward=owned.filter(i=>i.alchemyV2.slot==='reward');
  const encounter=owned.filter(i=>i.alchemyV2.slot==='encounter'&&(i.alchemyV2.key!=='bounty'||(i.alchemyV2.star===node.rank&&canUseWorldBountyLure(node))));
  if(!reward.some(i=>i.id===choice.rewardId)){choice.rewardId='';delete choice.searchTarget;}
  if(!encounter.some(i=>i.id===choice.encounterId))choice.encounterId='';
  const selected=data.items.get(choice.rewardId);
  const targets=selected?.effect==='alchemy_search'?alchemySearchTargets(data,selected.alchemyV2.family==='search_precise',selected.alchemyV2.star):[];
  const targetKey=t=>t[0]+':'+(t[1]??'');
  if(targets.length&&!targets.some(t=>t[0]===choice.searchTarget?.category&&t[1]===choice.searchTarget?.kind)){
   const [category,kind]=targets[0];choice.searchTarget={category,kind};
  }
  if(!targets.length)delete choice.searchTarget;
  const field=(label,items,key)=>el('label',{},label,el('select',{class:'select',onchange:e=>{choice[key]=e.target.value;if(key==='rewardId')delete choice.searchTarget;draw();}},el('option',{value:''},'使わない'),items.map(i=>el('option',{value:i.id,selected:i.id===choice[key]},i.name+'（所持 '+game.items[i.id]+'）'))));
  render(deck,field('探索・報酬の香（1枠）',reward,'rewardId'),
    targets.length?el('label',{},'探索対象',el('select',{class:'select',onchange:e=>{const [category,kind]=targets.find(t=>targetKey(t)===e.target.value);choice.searchTarget={category,kind};}},targets.map(t=>el('option',{value:targetKey(t),selected:t[0]===choice.searchTarget.category&&t[1]===choice.searchTarget.kind},t[2])))):null,
    selected?el('p',{class:'small muted'},selected.description+' ／ 対象★のみ'):null,
    field('遭遇調整の香（1枠）',encounter,'encounterId'));
 }
 draw();return deck;
}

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
  if (data.worldRoutes) return showJourneyDeparture(message);
  const canDepart = partyCanAct(g);
  const dungeons = allowedDungeons(data, g);
  const nextIntro = Object.keys(data.balance.dungeon?.intro_routes ?? {})
    .map(id => dungeons.find(d => d.id === id)).find(d => d && !(g.cleared?.[d.id] > 0));
  const suggested = nextIntro ?? dungeons.find(d => d.kind === '標準' && !(g.cleared?.[d.id] > 0)) ?? dungeons[0];
  const st = { dungeonId: suggested.id, stoneId: loadSettings().lessonId ?? null };
  // 地域の接続線とノードは再設計中。公開ルートだけを一覧で表示する。
  const dungeonLabel = (dungeon) => dungeon.name
    + (g.cleared?.[dungeon.id] ? '（踏破済み）' : '');
  const world = buildWorldMap(data.dungeons, dungeons, g);
  const seen = Array.isArray(g.worldMapSeen) ? g.worldMapSeen : [];
  const discoveries = newDiscoveries(world.dungeons, seen);
  const destinationHeading = el('h3', { tabindex: '-1' });
  const lure = el('input', { type: 'checkbox' });
  const stoneSel = el('select', { class: 'select', 'aria-describedby': 'expedition-study-help', onchange: (e) => { st.stoneId = e.target.value; saveSettings({ ...loadSettings(), lessonId: st.stoneId }); } });
  const info = el('div', { class: 'route-info', 'aria-live': 'polite' });
  const fill = () => {
    const dg = data.dungeons.get(st.dungeonId);
    destinationHeading.textContent = dungeonLabel(dg);
    document.querySelector('.page-heading').className = `bar page-heading scene-${expeditionScene(dg.id)}`;
    const stones = allowedStones(lex);
    st.stoneId = stones.find((s) => s.id === st.stoneId)?.id
      ?? stones.find((s) => s.id === '00')?.id ?? stones[0]?.id ?? null;
    // 教材セットはマスターCSVから自動生成。主カテゴリーと60サブカテゴリーに対応。
    const choose = (set, label = set.name) => el('option', {
      value: set.id, selected: set.id === st.stoneId,
    }, label + `（${lex.wordsByStone.get(set.id)?.length ?? 0}語）`);
    const groups = [
      ...lex.stones.filter((s) => s.kind === 'main').map((main) => el('optgroup', { label: main.name },
        choose(main, 'すべて'),
        stones.filter((s) => s.kind === 'sub' && s.mainId === main.id).map((sub) => choose(sub)),
      )),
    ];
    render(stoneSel, groups);
    const fee = expeditionFee(data, dg);
    departure.disabled = !canDepart || !st.stoneId || g.gold < fee;
    render(info, el('div', { class: 'route-facts' },
      [...(data.seasonCalendarRetired ? [] : [['所要日数', `${dg.days}日`]]), ['遠征費', fee ? `${fee} G` : '無料']]
        .map(([key, value]) => el('div', {}, el('small', {}, key), el('strong', {}, value)))),
      !stones.length ? el('p', { class: 'error' }, '持ち込めるルーンストーンがありません。') : null,
      g.gold < fee ? el('p', { class: 'error' }, '遠征費が足りません。') : null);
  };
  const departure = el('button', {
    class: 'primary',
    onclick: async () => {
      if (!st.stoneId || departure.disabled || session.inDungeon) return;
      departure.disabled = true;
      try {
        const picker = new QuestionPicker({ lex, store, scheduler, stoneId: st.stoneId, nowMs: now() });
        startRun(data, session, { dungeonId: st.dungeonId, stoneId: st.stoneId, quizState: picker.toState(),
          seed: (Date.now() ^ (Math.random() * 2 ** 32)) >>> 0, bountyLure: lure.checked });
        await playDungeonEntrance(data.dungeons.get(st.dungeonId).name, () => showRun());
      } catch (error) {
        console.error(error);
        render(view, el('p', { class: 'error', role: 'alert' }, `入場に失敗：${error.message}`),
          el('button', { onclick: () => session.inDungeon ? showRun() : showDeparture() }, 'もう一度開く'));
      } finally {
        departure.disabled = false;
      }
    },
  }, '出発する');
  const atlas = createWorldMapView({
    world, discoveries, selectedDungeon: st.dungeonId,
    onDungeon: (id) => {
      st.dungeonId = id;
      fill();
      destinationHeading.focus();
      destinationHeading.scrollIntoView({ block: 'nearest' });
    },
  });
  fill();
  render(view,
    el('section', { class: 'departure' },
      el('h2', { class: 'chapter-title' }, '遠征の準備'),
      !canDepart ? el('p', { class: 'panel error', role: 'alert' }, '出発できる仲間がいません。') : null,
      message ? el('p', { class: 'panel error', role: 'alert' }, message) : null,
      atlas,
      el('div', { class: 'panel departure-plan' },
        destinationHeading,
        departure,
        info,
        g.items.bounty_lure > 0 ? el('label', {}, lure, ` おびき寄せ香を1個使う（所持 ${g.items.bounty_lure}）`) : null,
        el('label', {}, '学習する教材', stoneSel),
        el('p', { id: 'expedition-study-help', class: 'muted small' }, '00 最重要・実用英語を初期選択。7メイン・60サブから自由に選べます。出題記録は教材をまたいで共有されます。')),
      el('details', { class: 'panel' }, el('summary', {}, `仲間の状態（${g.party.length}人）`), partyPanel()),
      new URLSearchParams(location.search).has('debug') ? debugTools() : null)
  );
  if (!session.readOnly && discoveries.length) {
    session.update((game) => { game.worldMapSeen = [...new Set([...seen, ...discoveries.map(({ id }) => id)])]; });
  }
}

function showJourneyDeparture(message) {
  const game = session.game;
  ensureWorldJourney(data, game);
  const state = journeySelection;
  if (!game.worldJourney.stones.includes(state.stoneId)) state.stoneId = data.worldRoutes.startStone;
  const entries = worldEntries(data, game, state.stoneId);
  if (!entries.some(n => n.id === state.dungeonId)) state.dungeonId = entries[0]?.id ?? null;
  const lessons = allowedStones(lex);
  if (!lessons.some(s => s.id === state.lessonId)) state.lessonId = lessons[0]?.id ?? null;
  const lessonSelect = el('select', { class: 'select', onchange: event => { state.lessonId = event.target.value; saveSettings({ ...loadSettings(), lessonId: state.lessonId }); } },
    lessons.map(s => el('option', { value: s.id, selected: s.id === state.lessonId }, s.name)));
  const node = worldNode(data, state.dungeonId);
  const incenseChoice = (slot, label) => {
    const ids = Object.keys(game.items).filter((id) => game.items[id] > 0 && incenseSlot(data.items.get(id)) === slot);
    if (!ids.length) return null;
    if (state.incense?.[slot] && !ids.includes(state.incense[slot])) state.incense[slot] = '';
    return el('label', {}, label, el('select', { class: 'select', onchange: (event) => { (state.incense ??= {})[slot] = event.target.value; } },
      el('option', { value: '' }, '使わない'),
      ids.map((id) => el('option', { value: id, selected: state.incense?.[slot] === id }, `${data.items.get(id).name}（所持 ${game.items[id]}）`))));
  };
  const incenseFields = [incenseChoice('element', '属性よけの香（3戦）'), incenseChoice('status', '状態異常よけの香（3戦）')].filter(Boolean);
  const lureCount = game.items.bounty_lure ?? 0;
  if (!lureCount || !canUseWorldBountyLure(node)) state.bountyLure = false;
  const restGuide = restStopGuide(node?.id);
  const lureField = lureCount && canUseWorldBountyLure(node) ? el('label', { class: 'small' },
    el('input', { type: 'checkbox', checked: Boolean(state.bountyLure), onchange: (event) => { state.bountyLure = event.target.checked; } }),
    `賞金首のおびき寄せ香を使う（所持 ${lureCount}・${node.bounties ? 'この入場にのみ有効' : 'この遠征のあいだ賞金首に出会いやすい'}）`) : null;
  const departure = el('button', { class: 'primary', disabled: !node || !state.lessonId || !partyCanAct(game) || session.readOnly,
    onclick: async () => {
      if (advancing || session.inDungeon) return;
      advancing = true; departure.disabled = true;
      try {
        const picker = new QuestionPicker({ lex, store, scheduler, stoneId: state.lessonId, nowMs: now() });
        startRun(data, session, { dungeonId: state.dungeonId, worldStoneId: state.stoneId, stoneId: state.lessonId,
          quizState: picker.toState(), seed: (Date.now() ^ (Math.random() * 2 ** 32)) >>> 0,
          ...(data.balance?.alchemy_v2?.enabled?{alchemySelection:state.alchemySelection}:{bountyLure: Boolean(state.bountyLure), dropIncenseId: state.dropIncenseId}) });
        state.alchemySelection={};
        state.bountyLure = false;
        state.dropIncenseId = '';
        for (const id of Object.values(state.incense ?? {})) if (id && session.game.items[id] > 0) useIncense(data, session, id);
        state.incense = {};
        await playDungeonEntrance(node.name, () => showRun());
      } catch (error) {
        render(view, el('p', { role: 'alert', class: 'error' }, error.message),
          el('button', { onclick: () => session.inDungeon ? showRun() : showDeparture() }, '続ける'));
      } finally { advancing = false; }
    },
  }, '出発する');
  render(view,
    message ? el('p', { role: 'status', class: 'panel' }, message) : null,
    !partyCanAct(game) ? el('p', { class: 'panel error' }, '出発できる仲間がいません。') : null,
    createJourneyDeparture({ data, game, season: calendarOf(data, game.day).season?.id,
      selectedStone: state.stoneId, selectedDungeon: state.dungeonId, departureAction: departure,
      onStone: id => { state.stoneId = id; state.dungeonId = null; showJourneyDeparture(); },
      onDungeon: id => { state.dungeonId = id; showJourneyDeparture(); } }),
    node ? el('div', { class: 'panel departure-plan' },
      restGuide ? el('p', { class: 'small' }, restGuide) : null,
      el('label', {}, '学習する教材', lessonSelect), ...incenseFields, data.balance?.alchemy_v2?.enabled?alchemyDepartureFields(game,state,node):lureField, data.balance?.alchemy_v2?.enabled?null:dropIncenseField(game, state)) : null,
    el('details', { class: 'panel' }, el('summary', {}, '仲間の状態'), partyPanel()),
    new URLSearchParams(location.search).has('debug') ? debugTools() : null);
  session.save();
}

function map1ExitChoices(routes, run) {
  const choices = exitChoices(routes, session.game, run, run.worldSeason);
  const map = session.game.worldJourney;
  const key = worldNode(routes, run.dungeonId).key;
  const label = exit => exit.town ? '町へ戻る道' : exit.target.regionName
    ? `${exit.target.name}（${exit.target.regionName}へ）` : exit.target.name;
  const lure = session.game.items.bounty_lure > 0 ? el('input', { type: 'checkbox' }) : null;
  async function act(exit) {
    if (advancing || session.run !== run || session.readOnly) return;
    advancing = true;
    try {
      const pack = summary(run);
      const bountyLure = Boolean(lure?.checked && exit.target?.bounties && canUseWorldBountyLure(exit.target, run));
      const arrival = travelWorldExit(data, session, exit.direction, run.worldVisit, { bountyLure });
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
    lure ? el('label', { class: 'small' }, lure, ' 次のダンジョンでおびき寄せ香を1個使う（対象の賞金首がいる場合のみ）') : null,
    el('div', { class: 'journey-exits', role: 'group', 'aria-label': 'クリア後の行き先' },
    choices.map(exit => {
      const known = map.exits.includes(`${key}:${exit.direction}`);
      const detail = (!exit.target?.pending || known ? exit.reason : '') || (known && exit.target?.key ? worldDestinationInfo(routes, exit.target) : '');
      return el('button', { type: 'button', disabled: !exit.open || session.readOnly, onclick: () => act(exit) },
        el('strong', {}, exit.label), el('span', {}, known ? label(exit) : '未調査'),
        detail ? el('small', {}, detail) : null);
    })));
}

function settleFromButton(run, item = null) {
  if (session.run !== run) return;
  try {
    const pack = summary(run);
    returnToTown(data, session, item);
    showReturned(pack);
  } catch (error) {
    alert(error.message);
  }
}

function journeyExitActions(run, result) {
  const visit = run.worldVisit;
  const routes = worldDataForRun(data, run);
  const revamped = run.worldVersion === 2;
  const key = worldNode(routes, run.dungeonId).key;
  const choices = run.worldFrontier || routes.worldRoutes.layout ? [] : exitChoices(routes, session.game, run, run.worldSeason).map(exit => ({
    ...exit, known: session.game.worldJourney.paths.includes(`${key}:${exit.direction}`)
      || session.game.worldJourney.visited.includes(exit.to) || session.game.worldJourney.stones.includes(exit.to),
  }));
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
    : run.worldEntryNotice ?? (choices.length || routes.worldRoutes.layout ? 'ダンジョンを踏破した。次の道を選ぼう。' : 'ダンジョンを踏破した。');
  return [el('div', { class: 'panel', role: 'status' }, el('p', {}, message),
    frontier && !entries.length && !frontier.nextArea ? el('p', { class: 'muted small' }, 'この地域の続きは準備中です。') : null,
    frontier?.nextArea ? el('p', { class: 'muted small' }, `次の入口（予定）：${frontier.nextArea.name}（${frontier.nextArea.description}）`) : null),
    !frontier && run.warpShardGained ? el('p', { class: 'panel', role: 'status' },
      `転移石の欠片を手に入れた。次は町から${worldNode(routes, run.dungeonId).name}へ直接出発できる。`) : null,
    routes.worldRoutes.layout ? (frontier ? entryActions : map1ExitChoices(routes, run)) : choices.length ? el('div', { class: 'journey-exits', role: 'group', 'aria-label': 'クリア後の行き先' },
      choices.map(exit => el('button', { type: 'button', disabled: !exit.open,
        onclick: async event => {
          if (advancing) return;
          advancing = true;
          event.currentTarget.closest('.journey-exits').querySelectorAll('button').forEach(button => { button.disabled = true; });
          try {
            const pack = summary(run);
            const arrival = chooseWorldExit(data, session, exit.direction, visit);
            if (arrival && !session.run) showReturned(pack, arrival);
            else if (arrival) showRun();
            else await playDungeonEntrance(data.dungeons.get(session.run.dungeonId).name, () => showRun());
          } catch (error) { alert(error.message); session.run ? showRun() : showDeparture(); }
          finally { advancing = false; }
        },
      }, el('strong', {}, exit.label), el('span', {}, !exit.known ? '？？？' : exit.to === routes.worldRoutes.startStone ? '町へ' : exit.target.name),
      el('small', {}, [exit.known && exit.target?.key && !exit.target.pending ? worldDestinationInfo(routes, exit.target) : '',
        exit.reason || (!revamped && exit.known && !exit.target.level ? '到着後、町に帰還' : ''),
        !exit.reason && exit.seasonLabel ? `${exit.seasonLabel}のみ` : ''].filter(Boolean).join('・'))))) : null,
    revamped ? el('div', { class: 'journey-utilities', role: 'group', 'aria-label': '町への帰還' },
      el('button', { type: 'button', onclick: () => {
        if (advancing || session.run !== run) return;
        settleFromButton(run);
      } }, '町に帰る（拾った物は持ち帰る）')) : null,
    el('div', { class: 'journey-utilities' }, recoveryButtons(result)),
    recoveryPanel()];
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
    el('button', {
      onclick: () => { session.update((game) => { const i = data.ranks.findIndex((r) => r.id === game.rank); game.rank = data.ranks[Math.min(i + 1, data.ranks.length - 1)].id; }); showDeparture('ランクを1つ上げた'); },
    }, 'ランクを1つ上げる'),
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
function recoveryButtons(result) {
  const active = incenseLines(data, session.run);
  return [active.length ? el('p', { class: 'muted small incense-status', role: 'status' }, `焚いている香：${active.join('・')}`) : null,
    el('div', { class: 'field-recovery-row' },
    el('button', { type: 'button', onclick: () => showFieldItems(result) }, '道具を使う'),
    el('button', { type: 'button', class: 'auto-recovery', 'aria-describedby': 'auto-recovery-help',
      disabled: session.readOnly, onclick: (event) => {
        // 計算の間も押したことが分かるようにしてから実行する。
        const button = event.currentTarget;
        if (button.disabled) return;
        button.disabled = true;
        button.textContent = '回復中…';
        setTimeout(() => runAutoRecovery(result), 30);
      } }, 'おまかせ回復'))];
}

function recoveryPanel() {
  const help = el('p', { id: 'auto-recovery-help', class: 'muted small auto-recovery-help' },
    'おまかせ回復：回復魔法を優先し、足りない分は道具で回復（蘇生→状態異常→HP→MP）。HP・MPには店で今買える道具だけを使います。');
  if (!recoveryReport) return help;
  const { steps } = recoveryReport;
  return el('div', { class: 'panel small auto-recovery-result', role: 'status', tabindex: '-1' },
    el('strong', {}, 'おまかせ回復の結果'),
    recoverySummary(recoveryReport).map(line => el('div', {}, line)),
    steps.length ? el('details', {}, el('summary', {}, `使った順番（${steps.length}回）`),
      el('ol', {}, steps.map(step => el('li', {}, step.text)))) : null);
}

function runAutoRecovery(result) {
  if (!session.run || session.run.battle || session.readOnly) return;
  let report;
  session.update(game => { report = autoRecover(data, game); });
  recoveryReport = report;
  showRun(result, { recovered: true });
}

function showRun(result = null, { recovered = false } = {}) {
  if (!recovered) recoveryReport = null;
  const run = session.run;
  if (!run) return showDeparture();
  if (run.worldArrival) {
    const pack = summary(run), arrival = run.worldArrival;
    returnToTown(data, session);
    return showReturned(pack, arrival);
  }
  if (run.battle) return battleView().start();
  if (run.state === 'bounty_choice') {
    // 旧セーブの発見待ちも自動で戦闘へ。逃走後だけは回復できる通常の戦闘間画面に戻す。
    if (run.bountyEncounter.state === 'retry') {
      session.updateRun(current => {
        current.bounty.state = current.bountyEncounter.state = 'challenge';
        current.state = 'ready';
      });
    } else {
      chooseWorldBounty(data, session, 'challenge', run.bountyEncounter.instanceId);
      return battleView().start();
    }
  }
  if (run.state === 'ready' && run.battlesDone === 0 && !run.worldEntryNotice && !run.bountyEncounter) return beginBattle();
  setSceneMusic('dungeon');
  if (run.state === 'loot' || run.pendingLoot?.length) { flushPendingLoot(data, session); return showRun(result, { recovered }); }
  if (run.state === 'loot') {
    render(view, explorationNotices(run), lootActions(result));
    return;
  }
  const dg = data.dungeons.get(run.dungeonId);
  const g = session.game;
  const backpack = backpackSummary(run.backpack);
  const carry = createExpeditionCarry(data, g, run, {
    readOnly:session.readOnly,
    onReturn:id => {
      if (advancing || session.readOnly || session.run !== run || !returnItems(data,g,run).includes(id)) return;
      if (confirm(`${data.items.get(id).name}で町に帰りますか？`)) settleFromButton(run,id);
    },
  });
  const frontier = run.worldFrontier && worldDataForRun(data,run).worldRoutes.stones.find(stone=>stone.id===run.worldFrontier);
  const floorLabel = dungeonFloorLabel(run);
  const head = [
    frontier?.regionName ? el('h2', { class: 'choice-title' }, frontier.regionName)
      : el('div', { class: 'choice-title' }, dg.name, floorLabel ? el('small', { class: 'muted' }, `　${floorLabel}`) : null),
    el('div', { class: 'muted small' }, `拾った物 ${backpack}・稼いだお金 ${run.earned.gold}`),
  ];
  let actions = [];
  let primaryActions = [];
  if (run.state === 'ready') {
    actions = [
      run.worldEntryNotice ? el('p', { class: 'panel', role: 'status' }, run.worldEntryNotice) : null,
      el('button', { class: 'primary', onclick: moveToNextBattle }, result?.result === 'fled' ? '再挑戦する' : '先へ進む'),
      recoveryButtons(result),
      recoveryPanel(),

    ];
  } else if (run.state === 'return_point') {
    actions = [
      el('div', { class: 'panel small' }, run.worldVersion === 2 ? '帰還ポイントに着いた。羽を使わずに町へ帰れる。帰還した場合、次の挑戦は入口からになる。' : '帰還ポイントに着いた。ここから町に帰れる。'),
      el('button', { class: 'primary', onclick: moveToNextBattle }, '先へ進む'),
      el('button', { onclick: () => { settleFromButton(run); } }, '町に帰る（拾った物は持ち帰る）'),
      recoveryButtons(result),
      recoveryPanel(),
    ];
  } else if (run.state === 'cleared' && run.worldVersion) {
    const [message, shard, choices, ...utilities] = journeyExitActions(run, result);
    primaryActions = [message, shard, choices];
    actions = utilities;
  } else if (run.state === 'cleared') {
    actions = [
      el('div', { class: 'panel small' }, run.training ? '育成探索を完了した！' : '最後の戦闘を終えた！ 道具なしで町へ帰れます。'),
      el('button', { class: 'primary', onclick: () => { settleFromButton(run); } }, '町に帰る'),
    ];
  }
  const routes = worldDataForRun(data, run);
  const map = run.worldVersion ? el('details', { class: 'journey-map-toggle' }, el('summary', {}, '探索の地図を見る'),
    createJourneyMap({ data: routes, game: g, season: run.worldSeason, currentKey: run.worldFrontier ?? worldNode(routes, run.dungeonId).key })) : null;
  const rest = lateRestStop(run);
  const notices = [dropIncenseStatus(run), explorationNotices(run)];
  if (rest && (run.state === 'return_point' || result?.result === 'win')) {
    notices.push(el('p', { class: 'panel small', role: 'status' },
      `休息をとった。戦闘不能でない仲間のHPが最大値の${rest.hp}%、MPが${rest.mp}%回復した。`));
  }
  if (result?.result === 'win') {
    render(view, createVictoryView({
      data, game: g, dungeon: dg, party: g.party, result, backpack,
      totalGold: run.earned.gold, gearName, floorLabel, primaryActions, actions, carry, extras: [notices, map],
    }));
    if (!recovered) view.querySelector('h2').focus({ preventScroll: true });
  } else {
    const escaped = result?.result === 'fled' ? el('div', { class: 'panel small' }, '逃げ切った。同じ戦闘から再挑戦します。') : null;
    render(view, head, carry, primaryActions, escaped, actions, notices, partyPanel(), map);
  }
  if (recovered) {
    // 押したボタンの近くに結果を出し、画面の先頭へは戻さない。
    view.querySelector('.auto-recovery-result')?.focus({ preventScroll: true });
    return;
  }
  window.scrollTo(0, 0);
}

function summary(run) {
  return { gold: run.earned.gold, gear: [...run.backpack.gear],
    materials: Object.entries(run.backpack.materials).map(([id, count]) => ({ id, count })) };
}

function showReturned(pack, arrival) {
  setSceneMusic('town');
  normalizeSessionGame(data, session);
  session.save();
  const arrivalNotice = arrival?.stoneId ? arrival.message?.replace(/町に(?:到着|帰還)した。$/, '') : '';
  render(view,
    el('div', { class: 'row' },
      el('a', { class: 'btn primary', href: 'index.html' }, '町へ'),
      el('button', { type: 'button', onclick: () => { showDeparture(); window.scrollTo(0, 0); } }, '冒険先一覧へ')),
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

function showFieldItems(result) {
  const g = session.game;
  const owned = Object.keys(g.items).filter((id) => FIELD_ITEM_EFFECTS.includes(data.items.get(id)?.effect));
  const incense = session.run ? Object.keys(g.items).filter((id) => INCENSE_EFFECTS.includes(data.items.get(id)?.effect)) : [];
  const active = incenseLines(data, session.run);
  const floorLabel = session.run && dungeonFloorLabel(session.run);
  render(view,
    el('h2', {}, '道具を使う', floorLabel ? el('small', { class: 'muted' }, `　${floorLabel}`) : null),
    partyPanel(),
    dropIncenseStatus(session.run),
    active.length ? el('p', { class: 'panel small incense-status', role: 'status' }, `焚いている香：${active.join('・')}`) : null,
    owned.length || incense.length ? null : el('p', { class: 'muted' }, '使える道具を持っていない'),
    incense.map((id) => {
      const it = data.items.get(id);
      return el('div', { class: 'panel small' },
        el('div', { class: 'choice-title' }, itemIcon(it), ` ${it.name} ×${g.items[id]}`), el('div', { class: 'muted' }, it.description),
        el('button', { type: 'button', disabled: session.readOnly, onclick: () => {
          try { useIncense(data, session, id); showFieldItems(result); } catch (e) { alert(e.message); }
        } }, '焚く'));
    }),
    owned.map((id) => {
      const it = data.items.get(id);
      return el('div', { class: 'panel small' },
        el('div', { class: 'choice-title' }, itemIcon(it), ` ${it.name} ×${g.items[id]}`), el('div', { class: 'muted' }, it.description),
        el('div', { class: 'field-item-targets', role: 'group', 'aria-label': `${it.name}を使う仲間` }, g.party.map((m, i) => el('button', {
          'aria-label': `${m.name}に${it.name}を使う`,
          onclick: () => {
            try { session.update((game) => useItemOutsideBattle(data, game, id, i)); showFieldItems(result); } catch (e) { alert(e.message); }
          },
        }, m.name))));
    }),
    el('button', { onclick: () => showRun(result) }, 'もどる'));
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
    if (session.run.worldVersion === 2 && !session.save()) throw new BattleSettlementSaveError();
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
    if (session.run?.challenge) { location.replace('challenge.html'); return; }
    if (isRetiredTrialRun(session.run) || session.run?.training || (session.inDungeon && !session.run.backpack)) {
      location.replace('save.html'); return;
    }
    const [gd, srsFile, catalog] = await Promise.all([
      loadGameData(), loadJson('srs.json'), loadLearningCatalog(),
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
    render(view, el('p', { class: 'error' }, `読み込みに失敗：${e.message}`));
    console.error(e);
  }
})();






