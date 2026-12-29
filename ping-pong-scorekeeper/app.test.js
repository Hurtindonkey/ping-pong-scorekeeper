import test from 'node:test';
import assert from 'node:assert/strict';

class Element {
  constructor() {
    this.value = '';
    this.textContent = '';
    this.disabled = false;
    this.listeners = {};
  }

  setAttribute(name, value) { this[name] = value; }
  addEventListener(event, callback) { this.listeners[event] = callback; }
  click() { if (!this.disabled) this.listeners.click?.(); }
  replaceChildren() { this.children = []; }
  append(...children) { (this.children ??= []).push(...children); }
}

class Recognition {
  static current;
  constructor() { Recognition.current = this; }
  start() { this.onstart(); }
  abort() { this.onend(); }
}

let appNumber = 0;
async function setup(t, { speech = false } = {}) {
  const elements = new Map();
  const storage = new Map();
  const spoken = [];
  let cancellations = 0;
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  globalThis.window = {
    SpeechRecognition: Recognition,
    confirm: () => true,
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    }
  };
  if (speech) {
    window.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; }
    };
    window.speechSynthesis = {
      speak: (utterance) => spoken.push(utterance),
      cancel: () => { cancellations++; }
    };
  }
  globalThis.document = {
    querySelector: (selector) => {
      if (!elements.has(selector)) elements.set(selector, new Element());
      return elements.get(selector);
    },
    createElement: () => new Element(),
    addEventListener: () => {}
  };
  t.after(() => {
    spoken.at(-1)?.onend();
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
  });
  await import(`./app.js?test=${appNumber++}`);
  return { elements, storage, spoken, getCancellations: () => cancellations };
}

function result(text, isFinal) {
  return Object.assign([{ transcript: text }], { isFinal });
}

test('a provisional score is corrected to the final result and can be canceled', async (t) => {
  const { elements } = await setup(t);
  const get = (id) => elements.get(`#${id}`);
  get('voice-toggle').click();
  const recognition = Recognition.current;
  recognition.onresult({ resultIndex: 0, results: [result('point player one', false)] });
  assert.equal(Number(get('score-one').textContent), 1);
  assert.match(get('game-status').textContent, /pending/i);
  recognition.onresult({ resultIndex: 0, results: [result('point player two', true)] });
  assert.equal(Number(get('score-one').textContent), 0);
  assert.equal(Number(get('score-two').textContent), 1);
  recognition.onresult({ resultIndex: 1, results: [
    result('point player two', true), result('point player one', false)
  ] });
  get('undo').click();
  assert.equal(Number(get('score-one').textContent), 0);
  assert.equal(Number(get('score-two').textContent), 1);
  assert.match(get('voice-status').textContent, /canceled/i);
  recognition.onresult({ resultIndex: 1, results: [
    result('point player two', true), result('point player one', true)
  ] });
  assert.equal(Number(get('score-one').textContent), 0);
  get('undo').click();
  assert.equal(Number(get('score-two').textContent), 0);
});

test('a provisional win is saved and stops listening only after confirmation', async (t) => {
  const { elements, storage } = await setup(t);
  const get = (id) => elements.get(`#${id}`);
  for (let i = 0; i < 20; i++) get('point-one').click();
  get('voice-toggle').click();
  const recognition = Recognition.current;
  recognition.onresult({ resultIndex: 0, results: [result('point player one', false)] });
  assert.equal(Number(get('score-one').textContent), 21);
  assert.match(get('game-status').textContent, /confirming/i);
  assert.equal(storage.has('ping-pong-history-v1'), false);
  assert.equal(get('voice-toggle')['aria-pressed'], 'true');
  recognition.onresult({ resultIndex: 0, results: [result('point player two', true)] });
  assert.equal(Number(get('score-one').textContent), 20);
  assert.equal(Number(get('score-two').textContent), 1);
  assert.equal(storage.has('ping-pong-history-v1'), false);
  recognition.onresult({ resultIndex: 1, results: [
    result('point player two', true), result('point player one', false)
  ] });
  recognition.onresult({ resultIndex: 1, results: [
    result('point player two', true), result('point player one', true)
  ] });
  assert.deepEqual(JSON.parse(storage.get('ping-pong-history-v1'))[0].scores, [21, 1]);
  assert.equal(get('voice-toggle')['aria-pressed'], 'false');
  assert.equal(get('game-status').textContent, 'Player 1 wins!');
});

test('confirmed score changes are spoken, provisional points are not, and recognition pauses', async (t) => {
  const { elements, spoken } = await setup(t, { speech: true });
  const get = (id) => elements.get(`#${id}`);
  get('voice-toggle').click();
  assert.equal(spoken.at(-1).text, 'Player one, 0. Player two, 0.');
  const beforeAnnouncement = Recognition.current;
  assert.match(get('voice-status').textContent, /paused/i);
  spoken.at(-1).onend();
  const recognition = Recognition.current;
  assert.notEqual(recognition, beforeAnnouncement);
  recognition.onresult({ resultIndex: 0, results: [result('point player one', false)] });
  assert.equal(spoken.length, 1);
  recognition.onresult({ resultIndex: 0, results: [result('point player two', true)] });
  await Promise.resolve();
  assert.equal(spoken.at(-1).text, 'Player one, 0. Player two, 1.');
  assert.match(get('voice-status').textContent, /paused/i);
  recognition.onresult({ resultIndex: 1, results: [
    result('point player two', true), result('point player one', true)
  ] });
  assert.equal(Number(get('score-one').textContent), 0);
  spoken.at(-1).onend();
  assert.notEqual(Recognition.current, recognition);
  get('undo').click();
  assert.equal(spoken.at(-1).text, 'Player one, 0. Player two, 0.');
  spoken.at(-1).onend();
});

test('new announcements replace old ones and mute cancels speech without restarting stopped listening', async (t) => {
  const { elements, spoken, getCancellations } = await setup(t, { speech: true });
  const get = (id) => elements.get(`#${id}`);
  get('voice-toggle').click();
  const first = spoken.at(-1);
  get('point-one').click();
  const second = spoken.at(-1);
  assert.equal(getCancellations(), 1);
  first.onend();
  assert.match(get('voice-status').textContent, /paused/i);
  get('voice-toggle').click();
  get('audio-toggle').click();
  assert.equal(getCancellations(), 2);
  assert.equal(get('audio-toggle')['aria-pressed'], 'false');
  assert.equal(get('voice-toggle')['aria-pressed'], 'false');
  second.onend();
  get('point-two').click();
  assert.equal(spoken.length, 2);
  get('audio-toggle').click();
  get('reset').click();
  assert.equal(spoken.at(-1).text, 'Player one, 0. Player two, 0.');
  spoken.at(-1).onend();
});

test('unavailable or failed speech is shown without preventing scoring', async (t) => {
  const { elements } = await setup(t);
  const get = (id) => elements.get(`#${id}`);
  assert.equal(get('audio-toggle').disabled, true);
  assert.match(get('audio-status').textContent, /not available/i);
  get('point-one').click();
  assert.equal(Number(get('score-one').textContent), 1);
});

test('speech errors resume listening and report the failure', async (t) => {
  const { elements, spoken } = await setup(t, { speech: true });
  const get = (id) => elements.get(`#${id}`);
  get('voice-toggle').click();
  const recognition = Recognition.current;
  spoken.at(-1).onerror();
  assert.notEqual(Recognition.current, recognition);
  assert.match(get('audio-status').textContent, /could not speak/i);
});

test('multiple final voice results are all scored before the announcement', async (t) => {
  const { elements, spoken } = await setup(t, { speech: true });
  const get = (id) => elements.get(`#${id}`);
  get('voice-toggle').click();
  spoken.at(-1).onend();
  Recognition.current.onresult({ resultIndex: 0, results: [
    result('point player one', true), result('point player two', true)
  ] });
  await Promise.resolve();
  assert.equal(Number(get('score-one').textContent), 1);
  assert.equal(Number(get('score-two').textContent), 1);
  assert.equal(spoken.at(-1).text, 'Player one, 1. Player two, 1.');
  spoken.at(-1).onend();
});
