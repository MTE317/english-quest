import test from 'node:test';
import assert from 'node:assert/strict';

let imports = 0;
async function setup(t, voices = []) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  class Utterance extends EventTarget {
    constructor(text) { super(); this.text = text; }
    emit(type, error) { const event = new Event(type); event.error = error; this.dispatchEvent(event); }
  }
  const synthesis = new EventTarget();
  synthesis.voices = voices;
  synthesis.calls = [];
  synthesis.paused = false;
  synthesis.voiceReads = 0;
  synthesis.getVoices = () => { synthesis.voiceReads++; return synthesis.voices; };
  synthesis.speak = u => synthesis.calls.push(['speak', u]);
  synthesis.cancel = () => synthesis.calls.push(['cancel']);
  synthesis.resume = () => { synthesis.paused = false; synthesis.calls.push(['resume']); };
  const window = new EventTarget();
  window.speechSynthesis = synthesis;
  window.SpeechSynthesisUtterance = Utterance;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: window });
  const speech = await import(`../js/speech.js?test=${++imports}`);
  t.after(() => {
    window.dispatchEvent(new Event('pagehide'));
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  });
  return { speech, synthesis, window, utterances: () => synthesis.calls.filter(c => c[0] === 'speak').map(c => c[1]) };
}
const local = { name: 'English local', voiceURI: 'local', lang: 'en-US', localService: true };
const remote = { name: 'English network', voiceURI: 'remote', lang: 'en-US', localService: false };

test('通信音声より端末の英語音声を優先し、一時停止状態を解除して再生する', async t => {
  const h = await setup(t, [remote, { lang: 'ja-JP', localService: true }, local]);
  h.synthesis.paused = true;
  let starts = 0;
  h.speech.speak('hello', { onStart: () => starts++ });
  assert.deepEqual(h.synthesis.calls.map(c => c[0]), ['resume', 'speak']);
  const u = h.utterances()[0];
  assert.equal(u.voice, local);
  assert.equal(u.volume, 1);
  u.emit('start'); u.emit('end');
  assert.equal(starts, 1);
});

test('音声に失敗したら別の英語音声を1回試し、旧音声の終了イベントは無視する', async t => {
  const h = await setup(t, [local, remote]);
  const errors = [];
  h.speech.speak('test', { onError: e => errors.push(e) });
  const first = h.utterances()[0];
  first.emit('error', 'synthesis-failed');
  assert.equal(h.utterances().length, 2);
  assert.equal(h.utterances()[1].voice, remote);
  first.emit('end');
  h.utterances()[1].emit('error', 'network');
  assert.deepEqual(errors, ['network']);
  assert.equal(h.utterances().length, 2);
});

test('起動時に空だった音声一覧が読み込まれたら、失敗した読み上げを再試行する', async t => {
  const h = await setup(t);
  h.speech.speak('ready');
  h.utterances()[0].emit('error', 'synthesis-failed');
  h.synthesis.voices = [local];
  h.synthesis.dispatchEvent(new Event('voiceschanged'));
  assert.equal(h.utterances().length, 2);
  assert.equal(h.utterances()[1].voice, local);
});

test('取り消し・次の問題・ページ離脱後に遅れて到着した音声は再生しない', async t => {
  const h = await setup(t);
  h.speech.speak('old');
  const old = h.utterances()[0];
  old.emit('error', 'synthesis-failed');
  h.speech.stopSpeech();
  h.synthesis.voices = [local];
  h.synthesis.dispatchEvent(new Event('voiceschanged'));
  assert.equal(h.utterances().length, 1);
  h.speech.speak('new');
  old.emit('error', 'network');
  assert.equal(h.utterances().length, 2);
  h.window.dispatchEvent(new Event('pagehide'));
  assert.equal(h.synthesis.calls.at(-1)[0], 'cancel');
});

test('自動再生拒否は通知し、再生ボタンから再試行できる', async t => {
  const h = await setup(t, [local]);
  const errors = [];
  h.speech.speak('test', { onError: e => errors.push(e) });
  h.utterances()[0].emit('error', 'not-allowed');
  assert.deepEqual(errors, ['not-allowed']);
  h.speech.speak('test');
  assert.equal(h.utterances().length, 2);
});

test('英語音声を利用できない環境でもエラーを通知してゲームを継続できる', async t => {
  const h = await setup(t);
  const errors = [];
  h.synthesis.speak = () => { throw new Error('unavailable'); };
  h.speech.speak('test', { onError: e => errors.push(e) });
  delete h.window.speechSynthesis;
  h.speech.speak('test', { onError: e => errors.push(e) });
  assert.deepEqual(errors, ['synthesis-failed', 'unavailable']);
});

function userClick(h, trusted = true) {
  const event = new Event('click');
  Object.defineProperty(event, 'isTrusted', { value: trusted });
  h.window.dispatchEvent(event);
}

test('初回の通常操作で無音の準備を行い、非同期ロック解放後の最初の英文を再生できる', async t => {
  const h = await setup(t, [local]);
  assert.equal(h.synthesis.voiceReads, 1, 'ページの読み込み時点から音声一覧を取得');
  let gesture = false;
  let permitted = false;
  const errors = [];
  h.synthesis.speak = u => {
    h.synthesis.calls.push(['speak', u]);
    if (gesture) permitted = true;
    if (!permitted) u.emit('error', 'not-allowed');
    else { u.emit('start'); u.emit('end'); }
  };
  userClick(h, false);
  assert.equal(h.utterances().length, 0);
  gesture = true;
  userClick(h);
  gesture = false;
  // 戦闘の withLearningLock と同様に、クリック処理の外で問題が確定する。
  await new Promise(resolve => setImmediate(resolve));
  let starts = 0;
  h.speech.speak('The first battle question.', { onError: e => errors.push(e), onStart: () => starts++ });
  userClick(h);
  h.speech.speak('The next question.');
  assert.deepEqual(h.utterances().map(u => [u.text, u.volume]),
    [['ready', 0], ['The first battle question.', 1], ['The next question.', 1]]);
  assert.equal(starts, 1);
  assert.deepEqual(errors, []);
});

test('準備中の重複操作は発話を増やさず、失敗時は次の通常操作で再試行する', async t => {
  const h = await setup(t);
  userClick(h);
  userClick(h);
  const warm = h.utterances()[0];
  assert.equal(h.utterances().length, 1);
  assert.equal(warm.volume, 0);
  warm.emit('error', 'synthesis-failed');
  h.synthesis.voices = [local];
  userClick(h);
  const retry = h.utterances()[1];
  assert.equal(retry.voice, local);
  retry.emit('start');
  retry.emit('end');
  userClick(h);
  assert.equal(h.utterances().length, 2);
  h.speech.speak('question');
  h.utterances()[2].emit('error', 'not-allowed');
  userClick(h);
  assert.equal(h.utterances()[3].volume, 0);
});

test('音声一覧の通知が最初の発話エラーより先でも、英語音声で再試行する', async t => {
  const h = await setup(t);
  h.speech.speak('first');
  h.synthesis.voices = [local];
  h.synthesis.dispatchEvent(new Event('voiceschanged'));
  h.utterances()[0].emit('error', 'synthesis-failed');
  assert.equal(h.utterances().length, 2);
  assert.equal(h.utterances()[1].voice, local);
});

test('準備中にページを離れたら取り消し、復帰後の操作で新たに準備する', async t => {
  const h = await setup(t, [local]);
  userClick(h);
  const stale = h.utterances()[0];
  h.window.dispatchEvent(new Event('pagehide'));
  assert.equal(h.synthesis.calls.at(-1)[0], 'cancel');
  stale.emit('end');
  userClick(h);
  assert.equal(h.utterances().length, 2);
});
