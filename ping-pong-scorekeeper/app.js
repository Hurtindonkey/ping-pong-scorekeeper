import { Game, winner } from './game.js';
import { VoiceScorer } from './voice.js';

const game = new Game();
const scoreElements = [document.querySelector('#score-one'), document.querySelector('#score-two')];
const pointButtons = [document.querySelector('#point-one'), document.querySelector('#point-two')];
const undo = document.querySelector('#undo');
const gameStatus = document.querySelector('#game-status');
const voiceStatus = document.querySelector('#voice-status');
const voiceToggle = document.querySelector('#voice-toggle');

const voice = new VoiceScorer(window.SpeechRecognition || window.webkitSpeechRecognition, {
  onPoint: (player) => addPoint(player),
  onStatus: (message) => {
    voiceStatus.textContent = message;
    voiceToggle.textContent = voice.enabled ? 'Stop listening' : 'Start listening';
    voiceToggle.setAttribute('aria-pressed', String(voice.enabled));
  }
});

function render() {
  const winningPlayer = winner(game.scores);
  scoreElements.forEach((element, index) => {
    element.textContent = game.scores[index];
    pointButtons[index].disabled = winningPlayer !== null;
  });
  undo.disabled = !game.history.length;
  gameStatus.textContent = winningPlayer === null ? 'Game on!' : `Player ${winningPlayer + 1} wins!`;
}

function addPoint(player) {
  if (!game.point(player)) return;
  render();
  if (winner(game.scores) !== null && voice.enabled) voice.stop('Game over. Voice scoring stopped.');
}

pointButtons.forEach((button, player) => button.addEventListener('click', () => addPoint(player)));
undo.addEventListener('click', () => {
  game.undo();
  render();
});
document.querySelector('#reset').addEventListener('click', () => {
  if (!window.confirm('Start a new game? The current score will be cleared.')) return;
  if (voice.enabled) voice.stop('New game started. Tap Start listening to use voice scoring.');
  game.reset();
  render();
});
voiceToggle.addEventListener('click', () => {
  if (voice.enabled) voice.stop();
  else if (winner(game.scores) !== null) voiceStatus.textContent = 'Start a new game or undo the winning point first.';
  else voice.start();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && voice.enabled) {
    voice.stop('Listening stopped while the app was away. Tap Start listening to resume.');
  }
});
