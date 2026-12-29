function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function parseCommand(transcript, names = []) {
  const normalized = normalize(transcript);
  const match = normalized.match(/^point (?:for )?(.+)$/);
  if (!match) return null;
  const target = match[1];
  if (target === 'player one' || target === 'player 1') return 0;
  if (target === 'player two' || target === 'player 2') return 1;
  const matches = names.map((name, index) => normalize(name) === target ? index : -1)
    .filter((index) => index !== -1);
  return matches.length === 1 ? matches[0] : null;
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
    this.quickEnds = 0;
    this.pending = new Map();
  }

  start() {
    if (this.enabled) return;
    if (!this.Recognition) {
      this.onStatus('Voice recognition is not available here. Use the point buttons instead.');
      return;
    }
    this.enabled = true;
    this.quickEnds = 0;
    this.beginSession();
  }

  beginSession() {
    if (!this.enabled) return;
    const recognition = new this.Recognition();
    this.recognition = recognition;
    const processed = new Set();
    let startedAt = Date.now();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onstart = () => {
      if (!this.enabled || this.recognition !== recognition) return;
      startedAt = Date.now();
      this.onStatus('Listening… Say “point player one” or “point player two”.');
    };
    recognition.onresult = (event) => {
      if (!this.enabled || this.recognition !== recognition) return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (!this.enabled || this.recognition !== recognition) break;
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
          this.onStatus(`Didn't understand “${text}”. Try “point player one”.`);
        } else {
          this.onStatus(`Heard “${text}”.`);
          this.onPoint(player);
        }
      }
      if (!this.enabled || this.recognition !== recognition) return;
      for (const index of this.pending.keys()) {
        if (index >= event.results.length) this.pending.delete(index);
      }
      this.showPreview();
    };
    recognition.onerror = (event) => {
      if (!this.enabled || this.recognition !== recognition) return;
      if (event.error === 'no-speech') return;
      const message = event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Microphone or speech permission was denied. Check your iPhone settings and try again.'
        : `Voice recognition stopped (${event.error || 'unknown error'}). Check your connection and try again.`;
      this.stop(message);
    };
    recognition.onend = () => {
      if (!this.enabled || this.recognition !== recognition) return;
      this.recognition = null;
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
      this.stop(`Could not start voice recognition: ${error.message}. Try again or use the buttons.`);
    }
  }

  showPreview() {
    this.onPreview([...this.pending.entries()]
      .sort(([first], [second]) => first - second)
      .map(([, player]) => player));
  }

  stop(message = 'Voice scoring is off.') {
    this.enabled = false;
    clearTimeout(this.restartTimer);
    this.restartTimer = null;
    const recognition = this.recognition;
    this.recognition = null;
    this.pending.clear();
    this.onPreview([]);
    if (recognition) recognition.abort();
    this.onStatus(message);
  }
}
