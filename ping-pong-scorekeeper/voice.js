function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function parseCommand(transcript, names = []) {
  const normalized = normalize(transcript);
  const words = normalized.split(' ');
  const commands = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i] !== 'score' && words[i] !== 'point') continue;
    if (['no', 'not', 'never', 'dont'].includes(words[i - 1]) ||
        (words[i - 2] === 'don' && words[i - 1] === 't')) continue;
    const targetStart = words[i + 1] === 'for' ? i + 2 : i + 1;
    const remaining = words.slice(targetStart).join(' ');
    const startsWith = (target) => remaining === target || remaining.startsWith(`${target} `);
    if (startsWith('player one') || startsWith('player 1')) commands.push(0);
    else if (startsWith('player two') || startsWith('player 2')) commands.push(1);
    else {
      const matches = names.map((name, index) => {
        const target = normalize(name);
        return target && startsWith(target) ? index : -1;
      }).filter((index) => index !== -1);
      if (matches.length > 1) return null;
      if (matches.length === 1) commands.push(matches[0]);
    }
  }
  return commands.length === 1 ? commands[0] : null;
}

export class VoiceScorer {
  constructor(Recognition, { onPoint, onStatus, onPreview = () => {}, getNames = () => [] }) {
    this.Recognition = Recognition;
    this.onPoint = onPoint;
    this.onStatus = onStatus;
    this.onPreview = onPreview;
    this.getNames = getNames;
    this.enabled = false;
    this.recognition = null;
    this.restartTimer = null;
    this.endTimer = null;
    this.ending = false;
    this.quickEnds = 0;
    this.pending = new Map();
    this.suspended = false;
  }

  start() {
    if (this.enabled) return;
    if (!this.Recognition) {
      this.onStatus('Voice recognition is not available here. Use the point buttons instead.');
      return;
    }
    this.enabled = true;
    this.quickEnds = 0;
    if (this.suspended) this.onStatus('Listening will resume after the score is spoken.');
    else if (this.ending) this.onStatus('Reconnecting voice recognition…');
    else this.beginSession();
  }

  beginSession() {
    if (!this.enabled || this.suspended || this.recognition) return;
    const recognition = new this.Recognition();
    this.recognition = recognition;
    const processed = new Set();
    let startedAt = Date.now();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onstart = () => {
      if (!this.enabled || this.ending || this.recognition !== recognition) return;
      startedAt = Date.now();
      this.onStatus('Listening… Say “score player one” or “score player two”.');
    };
    recognition.onresult = (event) => {
      if (!this.enabled || this.ending || this.recognition !== recognition) return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (!this.enabled || this.ending || this.recognition !== recognition) break;
        const result = event.results[i];
        if (processed.has(i)) continue;
        const text = result[0].transcript.trim();
        const player = parseCommand(text, this.getNames());
        if (!result.isFinal) {
          if (player === null) this.pending.delete(i);
          else this.pending.set(i, player);
          continue;
        }
        processed.add(i);
        this.pending.delete(i);
        this.showPreview();
        if (player === null) {
          this.onStatus(`Didn't understand “${text}”. Try “score player one”.`);
        } else {
          this.onStatus(`Heard “${text}”.`);
          this.onPoint(player);
        }
      }
      if (!this.enabled || this.ending || this.recognition !== recognition) return;
      for (const index of this.pending.keys()) {
        if (index >= event.results.length) this.pending.delete(index);
      }
      this.showPreview();
    };
    recognition.onerror = (event) => {
      if (!this.enabled || this.ending || this.recognition !== recognition) return;
      if (event.error === 'no-speech') return;
      const message = event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Microphone or speech permission was denied. Check your iPhone settings and try again.'
        : `Voice recognition stopped (${event.error || 'unknown error'}). Check your connection and try again.`;
      this.stop(message);
    };
    recognition.onend = () => {
      if (this.recognition !== recognition) return;
      this.recognition = null;
      if (this.ending) {
        this.ending = false;
        clearTimeout(this.endTimer);
        this.endTimer = null;
        if (this.enabled && !this.suspended) this.beginSession();
        return;
      }
      if (!this.enabled) return;
      this.pending.clear();
      this.onPreview([]);
      this.quickEnds = Date.now() - startedAt < 2000 ? this.quickEnds + 1 : 0;
      if (this.quickEnds >= 3) {
        this.stop('Continuous listening is unavailable or interrupted. Tap Start listening to try again.');
        return;
      }
      this.onStatus('Reconnecting voice recognition…');
      this.restartTimer = setTimeout(() => this.beginSession(), 500);
    };
    try {
      recognition.start();
    } catch (error) {
      this.recognition = null;
      this.stop(`Could not start voice recognition: ${error.message}. Try again or use the buttons.`);
    }
  }

  showPreview() {
    this.onPreview([...this.pending.entries()]
      .sort(([first], [second]) => first - second)
      .map(([, player]) => player));
  }

  suspend() {
    if (this.suspended) return;
    this.suspended = true;
    clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this.pending.clear();
    this.onPreview([]);
    this.endSession();
    if (this.enabled) this.onStatus('Listening paused while the score is spoken.');
  }

  resume() {
    if (!this.suspended) return;
    this.suspended = false;
    this.quickEnds = 0;
    if (this.enabled) {
      if (this.ending) this.onStatus('Reconnecting voice recognition…');
      else this.beginSession();
    }
  }

  endSession() {
    if (!this.recognition || this.ending) return;
    const recognition = this.recognition;
    this.ending = true;
    this.endTimer = setTimeout(() => {
      if (this.recognition !== recognition || !this.ending) return;
      this.recognition = null;
      this.ending = false;
      this.endTimer = null;
      if (this.enabled) this.stop('Voice recognition did not stop correctly. Tap Start listening to try again.');
    }, 5000);
    recognition.abort();
  }

  stop(message = 'Voice scoring is off.') {
    this.enabled = false;
    clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this.pending.clear();
    this.onPreview([]);
    this.endSession();
    this.onStatus(message);
  }
}
