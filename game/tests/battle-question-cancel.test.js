import { skillEquipmentBlock } from '../js/skill-equipment.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { cancelBattleQuestion } from '../js/battle-question.js';

const source = readFileSync(new URL('../js/ui/battle-view.js', import.meta.url), 'utf8');
const cut = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
const uiCode = cut('  let asking = false;', '  function actionLabel(action)')
  + cut('  function showQuestion()', '  function pronounce(text, options)');
function harness({ timed = false, review = false, example, direction = 'en-ja', format } = {}) {
  let clock = 1000, nextTimer = 1, currentPanel, retrySave, failSave = false;
  const timers = new Map(), receipts = new Map();
  let answerId=0;
  const calls = { draws: 0, questions: 0, reviews: 0, answers: 0, resolves: 0, saves: 0, commands: 0, bleed: 0, stops: 0 };
  const word = { id: 'word1', en: 'test', ja: 'テスト', battleExample: example };
  const el = (tag, attrs = {}, ...children) => ({ tag, attrs, children: children.flat(Infinity).filter(x => x != null && x !== false) });
  const ctx = vm.createContext({
    cancelBattleQuestion, el, settings: {}, REASON_LABEL: { new: '新規', practice: '練習' },
    Date: { now: () => clock }, now: () => clock,
    b: { turn: { side: 'ally', i: 0 }, pending: null },
    g: { party: [{ name: 'A', hp: 100, mp: 10, ultimateGauge: 100 }] },
    run: { timeLimit: timed ? 10 : 0, ...(review ? { questionPool: ['word1'], challenge: 'arena' } : {}) },
    skillEquipmentBlock, data: { balance: {} }, lex: { wordsById: new Map([[word.id, word]]) },
    picker: { next() { calls.draws++; return { word, reason: 'new' }; }, toState() { return { draws: calls.draws }; }, report() {} },
    scheduler: { isFamiliar: () => false, review() { calls.reviews++; return {}; }, dayOf: () => 1 },
    store: { get: () => ({}), receipt(id) {return receipts.get(id);},
      reviewAnswer(id,scheduler,attempt) {
        if(receipts.has(attempt.id))return receipts.get(attempt.id);
        scheduler.review();calls.answers++;receipts.set(attempt.id,attempt);return attempt;
      } },
    session: {save() { calls.saves++; return true; }, store:{isCurrent:()=>true}},
    persistentBattle:true,newAnswerId:()=>String(++answerId),
    withLearningLock:fn=>Promise.resolve().then(fn),
    checkpoint(next,beforeSave){
      const attempt=()=>{calls.saves++;beforeSave?.();if(failSave){retrySave=attempt;return;}return next();};
      return attempt();
    },
    pauseForSave(error){throw error;},
    questionDirection: direction => direction, DIRECTION: { EN_JA: 'en-ja' },
    questionSpeech: () => ({ prompt: 'test', answer: 'test' }),
    makePracticeQuestion() {
      calls.questions++;
      return { format, direction, prompt: 'test',
        choices: [{ text: '正解' }, { text: 'B' }, { text: 'C' }, { text: 'D' }], answerIndex: 0 };
    },
    collectBattleHits: (_battle, fn) => { fn(); return []; },
    prepareQuizAction(_data, _game, battle) {
      if (!battle.turn.bleedProcessed) { calls.bleed++; battle.turn.bleedProcessed = true; }
      return true;
    },
    setPending: (battle, action, question) => { battle.pending = { actor: battle.turn.i, action, question }; },
    resolvePending(_data, _game, battle) { calls.resolves++; battle.pending = null; battle.turn = null; },
    loop() {}, playHits() {}, drawField() {}, focusPanel() {}, actionLabel: action => action.type,
    stopSpeech() { calls.stops++; }, speak() {}, pronounce: () => null,
    panel: { isConnected: true, querySelector: () => ({ focus() {} }) },
    showPanel: (title, content, options = {}) => { currentPanel = { title, content, options }; },
    showCommand() { calls.commands++; currentPanel = { title: 'command', content: [], options: {} }; },
    setTimeout(fn, delay) { const id = nextTimer++; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(uiCode, ctx);
  return { ctx, calls, timers, time: value => { clock = value; }, panel: () => currentPanel,
    failSave: () => {failSave=true;}, retrySave: () => {failSave=false;return retrySave();},
    answers: () => currentPanel.content.find(node => node?.attrs.class === 'battle-answers').children };
}

test('6コマンドの未回答選択を取り消しても行動順と戦闘状態は変わらない', () => {
  for (const action of [{ type: 'attack' }, { type: 'redesignGuard' }, { type: 'skill', skillId: 'ordinary' }, { type: 'skill', skillId: 'ultimate' }, { type: 'flee' }, { type: 'item' }]) {
    const question = { wordId: 'one', deadline: 123, choices: [1, 2, 3, 4] };
    const battle = { turn: { side: 'ally', i: 0, bleedProcessed: true }, queue: [{ side: 'enemy', i: 0 }],
      allies: [{ buffs: { barrier: [12, 3] } }], pending: { actor: 0, action, question } };
    const before = structuredClone(battle);
    assert.equal(cancelBattleQuestion(battle), true);
    assert.equal(battle.pending, null);
    assert.deepEqual(battle.reservedQuestion, question);
    assert.deepEqual(battle.turn, before.turn);
    assert.deepEqual(battle.queue, before.queue);
    assert.deepEqual(battle.allies, before.allies);
  }
});
test('未回答の問題がないときや他のターン・戦闘終了後は取り消せない', () => {
  for (const battle of [{}, { turn: { side: 'enemy', i: 0 }, pending: { actor: 0 } },
    { turn: { side: 'ally', i: 1 }, pending: { actor: 0 } },
    { result: 'won', turn: { side: 'ally', i: 0 }, pending: { actor: 0 } }]) {
    const before = structuredClone(battle);
    assert.equal(cancelBattleQuestion(battle), false);
    assert.deepEqual(battle, before);
  }
});
test('取り消しはコマンドへ戻り、問題・資源・学習成績を維持し、古い回答操作を無効にする', async () => {
  const h = harness();
  await h.ctx.ask({ type: 'skill' });
  const first = h.ctx.b.pending.question, oldAnswer = h.answers()[0].attrs.onclick;
  assert.equal(h.panel().options.backLabel, '← 取り消し');
  await h.panel().options.back();
  assert.equal(h.calls.commands, 1);
  assert.equal(h.ctx.b.pending, null);
  assert.equal(h.ctx.g.party[0].mp, 10);
  assert.equal(h.ctx.g.party[0].ultimateGauge, 100);
  assert.equal(h.calls.answers, 0);
  assert.equal(h.calls.reviews, 0);
  assert.equal(h.calls.resolves, 0);
  assert.equal(h.calls.stops, 1);
  await h.ctx.ask({ type: 'attack' });
  assert.equal(h.ctx.b.pending.question, first);
  assert.equal(h.calls.draws, 1);
  assert.equal(h.calls.questions, 1);
  assert.equal(h.calls.bleed, 1);
  await oldAnswer();
  assert.equal(h.calls.resolves, 0);
  await h.answers()[0].attrs.onclick();
  assert.equal(h.calls.answers, 1);
  assert.equal(h.calls.resolves, 1);
  assert.equal(h.panel().options.back, undefined, '回答後には取り消しを表示しない');
});
test('時間制限は取り消しや選び直しで延長せず、締切後の取り消しは時間切れとして処理する', async () => {
  const h = harness({ timed: true });
  await h.ctx.ask({ type: 'flee' });
  const deadline = h.ctx.b.pending.question.deadline;
  h.time(1500);
  await h.panel().options.back();
  assert.equal(h.timers.size, 0, '離れた問題画面のタイマーを解除する');
  h.time(2000);
  await h.ctx.ask({ type: 'attack' });
  assert.equal(h.ctx.b.pending.question.deadline, deadline);
  assert.equal(h.timers.size, 1);
  h.time(deadline);
  await h.panel().options.back();
  assert.equal(h.ctx.run.timedOut, true);
  assert.equal(h.calls.answers, 1);
  assert.equal(h.calls.resolves, 1);
  assert.equal(h.calls.commands, 1);
});
test('保存・再読み込み後も保持した問題を使用し、試験の問題数を取り消しで進めない', async () => {
  const h = harness({ timed: true, review: true });
  await h.ctx.ask({ type: 'skill' });
  const before = JSON.stringify(h.ctx.b.pending.question);
  await h.panel().options.back();
  h.ctx.b = JSON.parse(JSON.stringify(h.ctx.b));
  await h.ctx.ask({ type: 'attack' });
  assert.equal(JSON.stringify(h.ctx.b.pending.question), before);
  assert.equal(h.ctx.run.challengeQuestions, 1);
  assert.equal(h.calls.questions, 1);
});

test('例文は英日の意味問題に添え、和訳と答えを示す例文は回答後に表示する', async () => {
  const example = { parts: ["Let's ", 'test', ' it.'], ja: '試してみましょう。' };
  for (const [direction, format, questionShowsExample] of [
    ['en-ja', 'meaning', true], ['en-ja', undefined, true], ['ja-en', 'meaning', false],
    ['ja-en', 'cloze', false], ['ja-en', 'situation', false],
  ]) {
    const h = harness({ example, direction, format });
    await h.ctx.ask({ type: 'attack' });
    const saved = JSON.stringify(h.ctx.b);
    h.ctx.b = JSON.parse(saved);
    h.ctx.showQuestion();
    assert.equal(JSON.stringify(h.ctx.b), saved, '保存済みの問題を描画するときに書き換えない');
    const question = JSON.stringify(h.panel().content);
    assert.equal(question.includes("Let's "), questionShowsExample);
    assert.ok(!question.includes(example.ja));
    await h.answers()[0].attrs.onclick();
    const result = JSON.stringify(h.panel().content);
    assert.ok(result.includes("Let's "));
    assert.ok(result.includes(example.ja));
    assert.ok(result.includes('"tag":"strong","attrs":{},"children":["test"]'));
  }
});


test('盾条件を満たさない操作は出題・出血・保存・資源処理より先に拒否する',async()=>{
 const h=harness();h.ctx.data.skills=new Map([['shield-test',{effect:{offhand_types:['shield']}}]]);
 const before=JSON.stringify(h.ctx.g);await h.ctx.ask({type:'skill',skillId:'shield-test'});
 assert.equal(h.calls.draws,0);assert.equal(h.calls.questions,0);assert.equal(h.calls.bleed,0);assert.equal(h.ctx.b.pending,null);assert.equal(JSON.stringify(h.ctx.g),before);assert.equal(h.panel().title,'装備条件');
});

test('時間制限付きの初回出題の保存失敗中は制限時間を消費しない', async () => {
  const h = harness({ timed: true });
  h.failSave();
  await h.ctx.ask({ type: 'attack' });
  assert.equal(h.panel(), undefined);
  h.time(21000);
  await h.retrySave();
  assert.equal(h.ctx.b.pending.question.deadline, 31000);
  assert.equal(h.calls.questions, 1);
  assert.equal(h.timers.size, 1);
  assert.equal(h.calls.resolves, 0);
});
