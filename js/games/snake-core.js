// Snake rules (no drawing here, so they can be tested on their own).
export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

export function placeFood(game, rng = Math.random) {
  const taken = new Set(game.snake.map(s => s.x + ',' + s.y));
  const free = [];
  for (let y = 0; y < game.rows; y++) for (let x = 0; x < game.cols; x++) if (!taken.has(x + ',' + y)) free.push({ x, y });
  return free.length ? free[Math.floor(rng() * free.length)] : null;
}
export function createGame(cols = 20, rows = 20, rng = Math.random) {
  const cx = Math.floor(cols / 2), cy = Math.floor(rows / 2);
  const game = { cols, rows, snake: [{ x: cx, y: cy }, { x: cx - 1, y: cy }, { x: cx - 2, y: cy }], dir: 'right', queue: [], score: 0, alive: true, won: false, food: null };
  game.food = placeFood(game, rng);
  return game;
}
// Remembers up to two quick turns so fast swipes are not lost, and never allows turning back on yourself.
export function turn(game, dir) {
  if (!DIRS[dir] || game.queue.length >= 2) return false;
  const last = game.queue.length ? game.queue[game.queue.length - 1] : game.dir;
  if (dir === last || OPPOSITE[dir] === last) return false;
  game.queue.push(dir);
  return true;
}
// Moves one square. Returns what happened: move, eat, wall, self or won.
export function step(game, rng = Math.random) {
  if (!game.alive) return { type: 'dead' };
  if (game.queue.length) game.dir = game.queue.shift();
  const [dx, dy] = DIRS[game.dir];
  const head = { x: game.snake[0].x + dx, y: game.snake[0].y + dy };
  if (head.x < 0 || head.y < 0 || head.x >= game.cols || head.y >= game.rows) { game.alive = false; return { type: 'wall' }; }
  const eating = Boolean(game.food) && head.x === game.food.x && head.y === game.food.y;
  const body = eating ? game.snake : game.snake.slice(0, -1);
  if (body.some(s => s.x === head.x && s.y === head.y)) { game.alive = false; return { type: 'self' }; }
  game.snake.unshift(head);
  if (!eating) { game.snake.pop(); return { type: 'move' }; }
  game.score += 1;
  game.food = placeFood(game, rng);
  if (!game.food) { game.won = true; game.alive = false; return { type: 'won' }; }
  return { type: 'eat' };
}
// Milliseconds per step: starts relaxed, gets quicker as you score, never impossible.
export const tickMs = score => Math.max(70, 150 - score * 3);
