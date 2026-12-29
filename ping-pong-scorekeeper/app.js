import { Game, winner } from './game.js';
import { VoiceScorer } from './voice.js';

const game = new Game();
const scoreElements = [document.querySelector('#score-one'), document.querySelector('#score-two')];
const pointButtons = [document.querySelector('#point-one'), document.querySelector('#point-two')];
const nameInputs = [document.querySelector('#name-one'), document.querySelector('#name-two')];
const undo = document.querySelector('#undo');
const gameStatus = document.querySelector('#game-status');
const voiceStatus = document.querySelector('#voice-status');
const voiceToggle = document.querySelector('#voice-toggle');
const audioToggle = document.querySelector('#audio-toggle');
const audioStatus = document.querySelector('#audio-status');
const storageStatus = document.querySelector('#storage-status');
const historyList = document.querySelector('#history-list');
const historyEmpty = document.querySelector('#history-empty');
const disabledStorageKeys = new Set();
const namesKey = 'ping-pong-names-v1';
const historyKey = 'ping-pong-history-v1';
let completedGame = null;
let voicePreview = [];
let audioEnabled = Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
let announcement = null;
let announcementTimer = null;
let announcementQueued = false;

function storageError(key, error) {
  disabledStorageKeys.add(key);
  console.error(`Could not access ${key}:`, error);
  storageStatus.textContent = 'Could not access saved names or history. New changes may be lost when you close the app.';
}

function readStored(key, fallback, valid) {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored === null) return fallback;
    const value = JSON.parse(stored);
    if (!valid(value)) throw new Error('Invalid saved data');
    return value;
  } catch (error) {
    storageError(key, error);
    return fallback;
  }
}

function writeStored(key, value) {
  if (disabledStorageKeys.has(key)) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    storageError(key, error);
  }
}

const isStringPair = (value) => Array.isArray(value) && value.length === 2 && value.every((item) => typeof item === 'string');
const savedNames = readStored(namesKey, ['', ''], isStringPair);
let games = readStored(historyKey, [], (value) => Array.isArray(value) && value.every((entry) =>
  entry && isStringPair(entry.names) && Array.isArray(entry.scores) && entry.scores.length === 2 &&
  entry.scores.every((score) => Number.isSafeInteger(score) && score >= 0) &&
  typeof entry.date === 'string' && !Number.isNaN(Date.parse(entry.date))
));
nameInputs.forEach((input, index) => { input.value = savedNames[index]; });

function playerNames() {
  return nameInputs.map((input, index) => input.value.trim() || `Player ${index + 1}`);
}

function renderHistory() {
  historyList.replaceChildren();
  historyEmpty.hidden = games.length > 0;
  for (const entry of games) {
    const item = document.createElement('li');
    const result = document.createElement('strong');
    result.textContent = `${entry.names[0]} ${entry.scores[0]} – ${entry.scores[1]} ${entry.names[1]}`;
    const date = document.createElement('time');
    date.dateTime = entry.date;
    date.textContent = new Date(entry.date).toLocaleString();
    item.append(result, date);
    historyList.append(item);
  }
}

const voice = new VoiceScorer(window.SpeechRecognition || window.webkitSpeechRecognition, {
  onPoint: (player) => addPoint(player, true),
  onPreview: (players) => {
    voicePreview = players;
    render();
  },
  getNames: playerNames,
  onStatus: (message) => {
    voiceStatus.textContent = message;
    voiceToggle.textContent = voice.enabled ? 'Stop listening' : 'Start listening';
    voiceToggle.setAttribute('aria-pressed', String(voice.enabled));
  }
});

function updateAudioControl(message) {
  audioToggle.disabled = !window.speechSynthesis || !window.SpeechSynthesisUtterance;
  audioToggle.textContent = audioEnabled ? 'Mute score announcements' : 'Enable score announcements';
  audioToggle.setAttribute('aria-pressed', String(audioEnabled));
  audioStatus.textContent = message;
}

function finishAnnouncement(current, error) {
  if (announcement !== current) return;
  announcement = null;
  clearTimeout(announcementTimer);
  announcementTimer = null;
  voice.resume();
  if (error) updateAudioControl('Could not speak the score. Check your device audio or mute announcements.');
}

function cancelAnnouncement() {
  if (!announcement) return;
  announcement = null;
  clearTimeout(announcementTimer);
  announcementTimer = null;
  window.speechSynthesis.cancel();
  voice.resume();
}

function announceScore() {
  if (!audioEnabled) return;
  if (announcement) {
    announcement = null;
    clearTimeout(announcementTimer);
    window.speechSynthesis.cancel();
  }
  voice.suspend();
  updateAudioControl('Score announcements are on.');
  try {
    const utterance = new window.SpeechSynthesisUtterance(
      `Player one, ${game.scores[0]}. Player two, ${game.scores[1]}.`
    );
    announcement = utterance;
    utterance.onend = () => finishAnnouncement(utterance);
    utterance.onerror = () => finishAnnouncement(utterance, true);
    announcementTimer = setTimeout(() => {
      if (announcement !== utterance) return;
      cancelAnnouncement();
      updateAudioControl('Could not speak the score. Check your device audio or mute announcements.');
    }, 15000);
    window.speechSynthesis.speak(utterance);
  } catch (error) {
    console.error('Could not speak the score:', error);
    if (announcement) finishAnnouncement(announcement, true);
    else {
      voice.resume();
      updateAudioControl('Could not speak the score. Check your device audio or mute announcements.');
    }
  }
}

function scheduleVoiceAnnouncement() {
  if (announcementQueued) return;
  announcementQueued = true;
  queueMicrotask(() => {
    announcementQueued = false;
    if (!document.hidden) announceScore();
  });
}

function render() {
  const winningPlayer = winner(game.scores);
  const displayedScores = [...game.scores];
  for (const player of voicePreview) {
    if (winner(displayedScores) !== null) break;
    displayedScores[player]++;
  }
  const previewWinner = winner(displayedScores);
  scoreElements.forEach((element, index) => {
    element.textContent = displayedScores[index];
    element.setAttribute('aria-label', `${playerNames()[index]} score`);
    pointButtons[index].disabled = winningPlayer !== null;
    pointButtons[index].setAttribute('aria-label', `Add point to ${playerNames()[index]}`);
    nameInputs[index].disabled = winningPlayer !== null;
  });
  undo.disabled = !game.history.length && !voicePreview.length;
  gameStatus.textContent = winningPlayer !== null ? `${playerNames()[winningPlayer]} wins!`
    : voicePreview.length ? (previewWinner === null ? 'Voice point pending confirmation.'
      : `${playerNames()[previewWinner]} may win — confirming voice point.`)
    : 'Game on!';
}

function addPoint(player, fromVoice = false) {
  if (!game.point(player)) return;
  if (winner(game.scores) !== null) {
    completedGame = { names: playerNames(), scores: [...game.scores], date: new Date().toISOString() };
    games.unshift(completedGame);
    writeStored(historyKey, games);
    renderHistory();
  }
  render();
  if (winner(game.scores) !== null && voice.enabled) voice.stop('Game over. Voice scoring stopped.');
  if (fromVoice) scheduleVoiceAnnouncement();
  else announceScore();
}

pointButtons.forEach((button, player) => button.addEventListener('click', () => addPoint(player)));
undo.addEventListener('click', () => {
  if (voicePreview.length) {
    voice.stop('Pending voice point canceled. Tap Start listening to resume.');
    return;
  }
  if (completedGame) {
    games = games.filter((entry) => entry !== completedGame);
    completedGame = null;
    writeStored(historyKey, games);
    renderHistory();
  }
  game.undo();
  render();
  announceScore();
});
document.querySelector('#reset').addEventListener('click', () => {
  if (!window.confirm('Start a new game? The current score will be cleared.')) return;
  if (voice.enabled) voice.stop('New game started. Tap Start listening to use voice scoring.');
  completedGame = null;
  const scoreChanged = game.scores.some((score) => score !== 0);
  game.reset();
  render();
  if (scoreChanged) announceScore();
});
nameInputs.forEach((input) => input.addEventListener('input', () => {
  writeStored(namesKey, nameInputs.map((field) => field.value));
  render();
}));
voiceToggle.addEventListener('click', () => {
  if (voice.enabled) voice.stop();
  else if (winner(game.scores) !== null) voiceStatus.textContent = 'Start a new game or undo the winning point first.';
  else {
    voice.start();
    if (voice.enabled) announceScore();
  }
});
audioToggle.addEventListener('click', () => {
  audioEnabled = !audioEnabled;
  if (!audioEnabled) cancelAnnouncement();
  updateAudioControl(audioEnabled ? 'Score announcements are on.' : 'Score announcements are off.');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && voice.enabled) {
    voice.stop('Listening stopped while the app was away. Tap Start listening to resume.');
  }
  if (document.hidden) cancelAnnouncement();
});
updateAudioControl(audioEnabled ? 'Score announcements are on.' : 'Spoken scores are not available in this browser.');
render();
renderHistory();
