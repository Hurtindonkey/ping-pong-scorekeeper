export function winner(scores) {
  const [one, two] = scores;
  if (Math.max(one, two) < 21 || Math.abs(one - two) < 2) return null;
  return one > two ? 0 : 1;
}

export class Game {
  scores = [0, 0];
  history = [];

  point(player) {
    if ((player !== 0 && player !== 1) || winner(this.scores) !== null) return false;
    this.history.push(player);
    this.scores[player]++;
    return true;
  }

  undo() {
    if (!this.history.length) return false;
    this.scores[this.history.pop()]--;
    return true;
  }

  reset() {
    this.scores = [0, 0];
    this.history = [];
  }
}
