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
async function setup(t) {
  const elements = new Map();
  const storage = new Map();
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
  globalThis.document = {
    querySelector: (selector) => {
      if (!elements.has(selector)) elements.set(selector, new Element());
      return elements.get(selector);
    },
    createElement: () => new Element(),
    addEventListener: () => {}
  };
  t.after(() => {
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
  });
  await import(`./app.js?test=${appNumber++}`);
  return { elements, storage };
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
