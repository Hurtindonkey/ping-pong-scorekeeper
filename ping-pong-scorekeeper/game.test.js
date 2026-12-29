import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, winner } from './game.js';
import { parseCommand, VoiceScorer } from './voice.js';

test('a game is won at 21 only with a two-point lead', () => {
  assert.equal(winner([20, 19]), null);
  assert.equal(winner([21, 19]), 0);
  assert.equal(winner([20, 21]), null);
  assert.equal(winner([21, 21]), null);
  assert.equal(winner([22, 21]), null);
  assert.equal(winner([22, 24]), 1);
});

test('winner locks scoring; undo and reset allow a new point', () => {
  const game = new Game();
  for (let i = 0; i < 21; i++) assert.equal(game.point(0), true);
  assert.equal(game.point(1), false);
  assert.deepEqual(game.scores, [21, 0]);
  assert.equal(game.undo(), true);
  assert.equal(game.point(1), true);
  game.reset();
  assert.deepEqual(game.scores, [0, 0]);
  assert.equal(game.undo(), false);
  assert.equal(game.point(9), false);
  assert.equal(game.point(1), true);
});

test('only explicit player point commands are recognized', () => {
  for (const [command, expected] of [
    ['Point player one.', 0], ['point for player 1', 0],
    ['POINT PLAYER TWO', 1], ['point player 2!', 1],
    ['point player three', null], ['no point player one', null],
    ['point player one point player two', null], ['', null]
  ]) assert.equal(parseCommand(command), expected, command);
});

test('named commands match the current names without guessing ambiguous names', () => {
  const names = ['Alex', 'María'];
  assert.equal(parseCommand('Point Alex!', names), 0);
  assert.equal(parseCommand('point for maria', names), 1);
  assert.equal(parseCommand('point player two', names), 1);
  assert.equal(parseCommand('point somebody', names), null);
  assert.equal(parseCommand('point alex', ['Alex', 'ALEX']), null);
  assert.equal(parseCommand('point player one', ['Player Two', 'Player One']), 0);
});

test('score and point commands are recognized within conversation without guessing ambiguous results', () => {
  const names = ['Alex', 'María'];
  for (const [command, expected] of [
    ['nice shot, score player one, well played', 0],
    ['talking here SCORE player 2! carry on', 1],
    ['okay score alex good shot', 0],
    ['score maria, please', 1],
    ['great shot point player one well done', 0],
    ['and point for player two please', 1],
    ['yes point maria good shot', 1],
    ['score for alex please', 0],
    ['we discussed the score yesterday', null],
    ['score alexander', null],
    ['point alexander', null],
    ['do not point player one', null],
    ["don't score player two", null],
    ['score player one and point player two', null],
    ['score player one and score player two', null],
    ['score player one score player one', null]
  ]) assert.equal(parseCommand(command, names), expected, command);
  assert.equal(parseCommand('score alex', ['Alex', 'ALEX']), null);
  assert.equal(parseCommand('score alex smith please', ['Alex', 'Alex Smith']), null);
  assert.equal(parseCommand('score player one', ['Player Two', 'Player One']), 0);
});

class FakeRecognition {
  static instances = [];
  constructor() { FakeRecognition.instances.push(this); }
  start() { this.onstart(); }
  abort() { this.aborted = true; if (this.onend) this.onend(); }
}

test('waiting for an asynchronous abort prevents overlapping recognition sessions', () => {
  class AsyncRecognition {
    static instances = [];
    constructor() { AsyncRecognition.instances.push(this); }
    start() { this.onstart(); }
    abort() { this.aborted = true; }
  }
  const statuses = [];
  const points = [];
  const voice = new VoiceScorer(AsyncRecognition, {
    onPoint: (player) => points.push(player),
    onStatus: (status) => statuses.push(status)
  });
  voice.start();
  const first = AsyncRecognition.instances[0];
  voice.suspend();
  first.onerror({ error: 'aborted' });
  voice.resume();
  assert.equal(AsyncRecognition.instances.length, 1);
  assert.match(statuses.at(-1), /reconnecting/i);
  first.onresult({ resultIndex: 0, results: [finalResult('point player one')] });
  assert.deepEqual(points, []);
  first.onend();
  assert.equal(AsyncRecognition.instances.length, 2);
  assert.match(statuses.at(-1), /listening/i);
  voice.stop();
  AsyncRecognition.instances[1].onend();
});

test('a late abort cannot restart recognition after listening is stopped', () => {
  class AsyncRecognition {
    static instances = [];
    constructor() { AsyncRecognition.instances.push(this); }
    start() { this.onstart(); }
    abort() {}
  }
  const voice = new VoiceScorer(AsyncRecognition, { onPoint: () => {}, onStatus: () => {} });
  voice.start();
  const first = AsyncRecognition.instances[0];
  voice.suspend();
  voice.resume();
  voice.stop();
  first.onend();
  assert.equal(AsyncRecognition.instances.length, 1);
  assert.equal(voice.enabled, false);
});

test('a recognition session that never ends reports a failure instead of hanging', (t) => {
  let endTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback) => {
    endTimeout = callback;
    return 1;
  });
  t.mock.method(globalThis, 'clearTimeout', () => {});
  class StuckRecognition {
    start() { this.onstart(); }
    abort() {}
  }
  let status = '';
  const voice = new VoiceScorer(StuckRecognition, {
    onPoint: () => {},
    onStatus: (message) => { status = message; }
  });
  voice.start();
  voice.suspend();
  voice.resume();
  endTimeout();
  assert.equal(voice.enabled, false);
  assert.match(status, /did not stop correctly/i);
});

function finalResult(transcript) {
  return Object.assign([{ transcript }], { isFinal: true });
}

function interimResult(transcript) {
  return Object.assign([{ transcript }], { isFinal: false });
}

test('embedded point and score commands preview and commit once when the result changes', () => {
  const points = [];
  let preview = [];
  const voice = new VoiceScorer(FakeRecognition, {
    onPoint: (player) => points.push(player),
    onPreview: (players) => { preview = players; },
    onStatus: () => {}
  });
  voice.start();
  const recognition = FakeRecognition.instances.at(-1);
  recognition.onresult({ resultIndex: 0, results: [interimResult('nice shot point player one')] });
  assert.deepEqual(preview, [0]);
  const event = { resultIndex: 0, results: [finalResult('nice shot score player two well done')] };
  recognition.onresult(event);
  recognition.onresult(event);
  assert.deepEqual(preview, []);
  assert.deepEqual(points, [1]);
  voice.stop();
});

test('interim voice points change with recognition and commit only the final result', () => {
  const previews = [];
  const points = [];
  const voice = new VoiceScorer(FakeRecognition, {
    onPoint: (player) => points.push(player),
    onPreview: (players) => previews.push(players),
    onStatus: () => {}
  });
  voice.start();
  const recognition = FakeRecognition.instances.at(-1);
  assert.equal(recognition.interimResults, true);
  recognition.onresult({ resultIndex: 0, results: [interimResult('point player one')] });
  assert.deepEqual(previews.at(-1), [0]);
  assert.deepEqual(points, []);
  recognition.onresult({ resultIndex: 0, results: [interimResult('point player two')] });
  assert.deepEqual(previews.at(-1), [1]);
  recognition.onresult({ resultIndex: 0, results: [finalResult('point player one')] });
  recognition.onresult({ resultIndex: 0, results: [finalResult('point player one')] });
  assert.deepEqual(previews.at(-1), []);
  assert.deepEqual(points, [0]);
  voice.stop();
});

test('invalid, removed, and interrupted interim results clear the preview', () => {
  let preview = [];
  const voice = new VoiceScorer(FakeRecognition, {
    onPoint: () => assert.fail('Unexpected point'),
    onPreview: (players) => { preview = players; },
    onStatus: () => {}
  });
  voice.start();
  const recognition = FakeRecognition.instances.at(-1);
  recognition.onresult({ resultIndex: 0, results: [interimResult('point player one')] });
  recognition.onresult({ resultIndex: 0, results: [interimResult('point player')] });
  assert.deepEqual(preview, []);
  recognition.onresult({ resultIndex: 0, results: [interimResult('point player one')] });
  recognition.onresult({ resultIndex: 0, results: [] });
  assert.deepEqual(preview, []);
  recognition.onresult({ resultIndex: 0, results: [interimResult('point player one')] });
  recognition.onerror({ error: 'network' });
  assert.deepEqual(preview, []);
  assert.equal(voice.enabled, false);
});

test('an unrecognized final result and a stopped session discard provisional points', () => {
  let preview = [];
  const voice = new VoiceScorer(FakeRecognition, {
    onPoint: () => assert.fail('Unexpected point'),
    onPreview: (players) => { preview = players; },
    onStatus: () => {}
  });
  voice.start();
  const recognition = FakeRecognition.instances.at(-1);
  recognition.onresult({ resultIndex: 0, results: [interimResult('point player one')] });
  recognition.onresult({ resultIndex: 0, results: [finalResult('point player three please')] });
  assert.deepEqual(preview, []);
  recognition.onresult({ resultIndex: 1, results: [
    finalResult('point player three please'), interimResult('point player two')
  ] });
  assert.deepEqual(preview, [1]);
  voice.stop();
  assert.deepEqual(preview, []);
});

test('final results are counted once and stopped sessions ignore late results', () => {
  const points = [];
  const statuses = [];
  const voice = new VoiceScorer(FakeRecognition, {
    onPoint: (player) => points.push(player),
    onStatus: (message) => statuses.push(message)
  });
  voice.start();
  const recognition = FakeRecognition.instances.at(-1);
  const event = { resultIndex: 0, results: [finalResult('point player one')] };
  recognition.onresult(event);
  recognition.onresult(event);
  recognition.onresult({ resultIndex: 1, results: [event.results[0], finalResult('point player two')] });
  voice.stop();
  recognition.onresult({ resultIndex: 2, results: [...event.results, finalResult('point player two')] });
  assert.deepEqual(points, [0, 1]);
  assert.equal(recognition.aborted, true);
  assert.equal(statuses.at(-1), 'Voice scoring is off.');
});

test('recognition errors stop listening and explain permission failures', () => {
  let status = '';
  const voice = new VoiceScorer(FakeRecognition, {
    onPoint: () => assert.fail('Unexpected point'),
    onStatus: (message) => { status = message; }
  });
  voice.start();
  FakeRecognition.instances.at(-1).onerror({ error: 'not-allowed' });
  assert.equal(voice.enabled, false);
  assert.match(status, /permission was denied/i);
});

test('voice recognition uses updated player names', () => {
  const points = [];
  let names = ['Alex', 'Sam'];
  const voice = new VoiceScorer(FakeRecognition, {
    onPoint: (player) => points.push(player),
    onStatus: () => {},
    getNames: () => names
  });
  voice.start();
  const recognition = FakeRecognition.instances.at(-1);
  const first = finalResult('point Alex');
  recognition.onresult({ resultIndex: 0, results: [first] });
  names = ['Alex', 'Taylor'];
  recognition.onresult({ resultIndex: 1, results: [first, finalResult('point Taylor')] });
  voice.stop();
  assert.deepEqual(points, [0, 1]);
});

test('unsupported voice recognition leaves listening disabled', () => {
  let status = '';
  const voice = new VoiceScorer(undefined, { onPoint: () => {}, onStatus: (message) => { status = message; } });
  voice.start();
  assert.equal(voice.enabled, false);
  assert.match(status, /not available/i);
});
