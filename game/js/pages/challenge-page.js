import {horizonAllowance} from '../horizon-skill-refresh.js';
import { assertExpeditionWeight } from '../equipment-weight.js';
import { activeOnHitStacking } from '../on-hit-status.js?v=status-after-mnd-1';
import { recoverTownParty } from '../town-recovery.js?v=status-after-mnd-1';
import { itemIcon } from '../ui/item-icons.js?v=item-pixel-1';
import { loadGameData } from '../gamedata.js?v=starter-gear-schema-3';
import { loadJson, loadOptional } from '../data.js?v=skill-growth-2';
import { splitList } from '../csv.js?v=skill-growth-2';
import { loadLearningCatalog } from '../learning-catalog.js?v=battle-vocabulary-examples-2';
import { Scheduler } from '../srs.js?v=adventure-learning-1';
import { LearningStore } from '../storage.js?v=adventure-learning-1';
import { GameSession } from '../save.js?v=battle-settlement-1';
import { normalizeGame, normalizeSessionGame } from '../game-state.js?v=starter-gear-schema-3';
import { createBattle, makeEnemy, finishBattle } from '../battle.js?v=enemy-tactics-map5-1';
import { returnAfterDefeat, useItemOutsideBattle, FIELD_ITEM_EFFECTS } from '../dungeon.js?v=catalog-detail-1';
import { checkRankUp } from '../town.js?v=late-boss-scope-1';
import { makeGear, partyCanAct } from '../character.js?v=job-change-auto-equipment-2';
import { rollSet } from '../enchantment-roll.js?v=status-after-mnd-1';
import { arenaReviewWords } from '../study.js?v=renown-only-1';
import { createBattleView } from '../ui/battle-view.js?v=enemy-detail-1';
import { el, render } from '../dom.js?v=skill-growth-2';
import { setSceneMusic } from '../battle-music.js?v=total-test-1';

import { installGameShell } from '../ui/game-shell.js?v=study-journal-1';

const view = document.getElementById('view');
const session = new GameSession();
installGameShell('challenge', session);
const store = new LearningStore();
let data; let lex; let scheduler; let config; let tiers; let matches; let shop;
let catalog;
let message;
const button = (label, fn, disabled) => el('button', { disabled, onclick: () => {
  try { fn(); } catch (error) { message = error.message; draw(); }
} }, label);

function shuffled(values) {
  const out = [...values];
  for (let i = out.length - 1; i > 0; i--) {
    const index = Math.floor(Math.random() * (i + 1));
    [out[i], out[index]] = [out[index], out[i]];
  }
  return out;
}

function start(kind, label, battles, pool, extra = {}) {
  if (!pool.length) throw new Error('教材を学習してから挑戦してください。');
  if (!battles.length || battles.some((row) => !row.length || row.some((e) => !data.monsters.has(e.id) || !Number.isFinite(e.lv)))) throw new Error('対戦相手のデータを確認してください。');
  assertExpeditionWeight(data, session.game, session.run);
  recoverTownParty(data, session.game, session.run);
  if (!partyCanAct(session.game)) throw new Error('出発できる仲間がいません。');
  const stoneId = lex.wordsById.get(pool[0]).stoneId;
  const horizonMpBudget=horizonAllowance(data,session.game);
  session.enterDungeon({ ...(horizonMpBudget&&{horizonMpBudget}), challenge: kind, label, battles, questionPool: shuffled(pool), stoneId, onHitStackingGeneration:activeOnHitStacking(data), ...extra });
  draw();
}

function arena(tier, direction, timed) {
  const rows = matches.filter((r) => r.tier_id === tier.id).sort((a, b) => Number(a.battle) - Number(b.battle));
  if (rows.length !== config.battles_per_tier) throw new Error('5戦分の対戦相手が設定されていません。');
  const battles = rows.map((r) => splitList(r.enemies).map((token) => {
    const [id, lvl] = token.split(':');
    return { id, lv: Number(lvl), boss: data.monsters.get(id)?.isBoss ?? false };
  }));
  start('arena', tier.name, battles, arenaReviewWords(lex, store).map((w) => w.id),
    { arenaTier: tier.id, direction, timeLimit: timed ? 10 : 0, arenaReward: {
      medalsFirst: Math.max(0, Number(tier.first_medals) || 0), medalsRepeat: Math.max(0, Number(tier.repeat_medals) || 0),
      title: tier.title, gear: tier.gear_id, timedTitle: tier.timed_title, directionTitle: tier.direction_title,
    } });
}

function startBattle() {
  const run = session.run;
  const enemies = run.battles[run.battlesDone].map((e) => makeEnemy(data, e.id, { lv: e.lv, boss: e.boss }));
  session.setBattle(createBattle(data, session.game, { enemies, canFlee: false, healingRulesGeneration: run.healingRulesGeneration ?? 0, onHitStackingGeneration:run.onHitStackingGeneration??0, horizonMpBudget:run.horizonMpBudget??null }));
  draw();
}

function addTitle(game, title) {
  if (title && !game.titles.includes(title)) game.titles.push(title);
}

function completeArena() {
  const { arenaTier, arenaReward, timeLimit, direction, timedOut } = session.run;
  session.leaveDungeon((game) => {
    game.arenaClears ??= {};
    const first = !game.arenaClears[arenaTier];
    game.arenaClears[arenaTier] = (game.arenaClears[arenaTier] ?? 0) + 1;
    game.medals = (game.medals ?? 0) + (first ? arenaReward.medalsFirst : arenaReward.medalsRepeat);
    if (first && data.equipment.has(arenaReward.gear)) {
      const def = data.equipment.get(arenaReward.gear);
      const rolled = rollSet(data, def, 'unique', Math.random);
      game.storage.gear.push(makeGear(game, def.id, { rarity: 'unique', affixes: rolled.affixes, affixOrigins: rolled.origins }));
    }
    addTitle(game, arenaReward.title);
    if (timeLimit && !timedOut) addTitle(game, arenaReward.timedTitle);
    if (direction === 'ja2en') addTitle(game, arenaReward.directionTitle);
    recoverTownParty(data, game);
  });
  message = '闘技場の勝ち抜き達成！';
  draw();
}

function settleDefeat() {
  const wiped = returnAfterDefeat(data, session, (game) => normalizeGame(data, game, null, { weightMigration: false }));
  message = wiped ? '町に帰還し、全員が復活・全回復しました。' : '敗退。挑戦前の状態に戻りました。';
}

function endBattle(result) {
  if (result === 'lose') { draw(); return; }
  session.endBattle((game, run) => { finishBattle(data, game, run.battle); });
  if (session.run.challenge === 'arena' && session.run.battlesDone >= session.run.battles.length) {
    completeArena();
    return;
  }
  draw();
}

function showItems() {
  const game = session.game;
  const items = Object.entries(game.items).filter(([id, count]) => count > 0 && FIELD_ITEM_EFFECTS.includes(data.items.get(id)?.effect));
  render(view, el('h2', {}, '道具を使う'),
    items.map(([id, count]) => el('div', { class: 'panel small' }, itemIcon(data.items.get(id)), ` ${data.items.get(id).name} ×${count}`,
      game.party.map((member, index) => button(`${member.name}に使う（HP ${member.hp} / MP ${member.mp}）`, () => {
        session.update((g) => useItemOutsideBattle(data, g, id, index));
        showItems();
      })))),
    items.length ? null : el('p', {}, '使える道具を持っていません。'),
    button('戻る', draw));
}

function draw() {
  if (session.game && !session.readOnly && !session.inDungeon) {
    normalizeSessionGame(data, session);
    session.save();
  }
  const game = session.game;
  const run = session.run;
  if (!game?.party || (run && !run.challenge)) {
    render(view, el('p', {}, game?.party ? '町に戻ってから挑戦できます。' : '先にパーティーを作ってください。'),
      el('a', { href: game?.party ? 'dungeon.html' : 'party.html', class: 'btn' }, game?.party ? 'ダンジョンへ' : 'パーティーを作る'));
    return;
  }
  if (run?.battle) { createBattleView({ view, data, lex, store, scheduler, session, onDefeat: settleDefeat, onEnd: endBattle }).start(); return; }
  setSceneMusic(run ? 'dungeon' : 'facility');
  const banner = message ? el('p', { role: 'status' }, message) : null;
  if (run) {
    if (run.challenge === 'arena' && run.battlesDone >= run.battles.length) { completeArena(); return; }
    const action = button(`第${run.battlesDone + 1}戦へ`, startBattle);
    render(view, banner, el('h2', {}, run.label), action,
      run.battlesDone ? button('道具を使う', showItems) : null,
      button('挑戦を中止', () => { session.rollbackRun(); message = '挑戦を中止しました。'; draw(); }));
    return;
  }
  const mode = el('select', { class: 'select', 'aria-label': '挑戦条件' },
    el('option', { value: '' }, '通常'), el('option', { value: 'ja2en' }, '日→英だけ'), el('option', { value: 'timed' }, '1問10秒'));
  const canChallenge = partyCanAct(game);
  render(view, banner,
    !canChallenge ? el('p', { class: 'error' }, '全員が死亡または石化しています。', '　',
      el('a', { href: 'index.html?facility=temple' }, '神殿へ')) : null,
    el('h2', {}, '闘技場'),
    el('p', { class: 'muted small' }, '同じ階級の5連戦です。HP・MPは持ち越し、戦闘の合間に道具を使えます。回復薬とエーテルを用意し、最後のチャンピオンに合わせて装備を整えましょう。'),
    el('p', { class: 'muted small' }, '問題はこれまで学んだ単語を総復習。確認テストを受けていなくても挑戦できます。'),
    tiers.length ? [mode, tiers.map((tier) => {
      const previous = tiers[tiers.indexOf(tier) - 1];
      const locked = Boolean(previous && !(game.arenaClears?.[previous.id] > 0));
      const suggested = Number(tier.recommended_level) || 0;
      const label = `${tier.name}${suggested ? `（推奨Lv${suggested}〜）` : ''}`;
      return button(label, () => arena(tier, mode.value === 'ja2en' ? 'ja2en' : null, mode.value === 'timed'), !canChallenge || locked);
    })] : el('p', { class: 'muted' }, '対戦データが登録された階級から遊べます。'),
    el('h2', {}, `メダル交換（所持 ${game.medals ?? 0}枚）`),
    shop.filter((row) => data.equipment.has(row.gear_id)).map((row) => button(`${data.equipment.get(row.gear_id).name}（${row.medals}枚）`, () => {
      session.update((g) => {
        const cost = Number(row.medals);
        if (!Number.isSafeInteger(cost) || cost <= 0 || (g.medals ?? 0) < cost) throw new Error('交換に必要なメダルが足りません。');
        const def = data.equipment.get(row.gear_id);
        g.medals -= cost;
        const rolled = rollSet(data, def, 'unique', Math.random);
        g.storage.gear.push(makeGear(g, def.id, { rarity: 'unique', affixes: rolled.affixes, affixOrigins: rolled.origins }));
      });
      message = 'メダルを交換しました。';
      draw();
    })));
}

(async () => {
  const [gd, learning, srs, arenaFile, t, m, s] = await Promise.all([
    loadGameData(), loadLearningCatalog(), loadJson('srs.json'), loadJson('arena.json'),
    loadOptional('arena_tiers.csv'), loadOptional('arena_battles.csv'), loadOptional('arena_shop.csv'),
  ]);
  data = gd; catalog = learning; lex = catalog.lexicon; scheduler = new Scheduler(srs.data); config = arenaFile.data;
  tiers = t?.rows ?? []; matches = m?.rows ?? []; shop = s?.rows ?? [];
  if (session.game && !session.readOnly) {
    normalizeSessionGame(data, session);
    if (session.run?.challenge === 'final') {
      session.rollbackRun(game => checkRankUp(data, game));
      message = '昇格試験の廃止に伴い、挑戦前の状態に戻りました。冒険者ランクは名声ポイントで自動的に上がります。';
    }
    session.save();
  }
  draw();
})().catch((error) => render(view, el('p', { class: 'error' }, error.message)));



