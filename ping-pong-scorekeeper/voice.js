export function parseCommand(transcript) {
  const normalized = transcript.toLowerCase().replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const match = normalized.match(/^(?:point (?:for )?player) (one|two|1|2)$/);
  if (!match) return null;
  return match[1] === 'one' || match[1] === '1' ? 0 : 1;
}

export class VoiceScorer {
  constructor(Recognition, { onPoint, onStatus }) {
    this.Recognition = Recognition;
    this.onPoint = onPoint;
    this.onStatus = onStatus;
    this.enabled = false;
    this.recognition = null;
    this.restartTimer = null;
    this.quickEnds = 0;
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
    recognition.interimResults = false;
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
        if (!result.isFinal || processed.has(i)) continue;
        processed.add(i);
        const text = result[0].transcript.trim();
        const player = parseCommand(text);
        if (player === null) {
          this.onStatus(`Didn't understand “${text}”. Try “point player one”.`);
        } else {
          this.onStatus(`Heard “${text}”.`);
          this.onPoint(player);
        }
      }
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

  stop(message = 'Voice scoring is off.') {
    this.enabled = false;
    clearTimeout(this.restartTimer);
    this.restartTimer = null;
    const recognition = this.recognition;
    this.recognition = null;
    if (recognition) recognition.abort();
    this.onStatus(message);
  }
}
