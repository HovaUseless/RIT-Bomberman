import { COLS, ROWS, TILE, FLOOR, WALL, SOFT, POWER, BOMB_FUSE, DIRS, SPAWNS, idx, inGrid } from './constants.js';

export class GameMap {
  constructor() {
    this.grid = null;
    this.powerUnder = null;
    this.bombs = null;
  }
  at(c, r) { return this.grid[r][c]; }
  generate() {
    this.grid = [];
    for (let r = 0; r < ROWS; r++) {
      this.grid.push(new Uint8Array(COLS));
      for (let c = 0; c < COLS; c++) {
        if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1) this.grid[r][c] = WALL;
        else if (c % 2 === 0 && r % 2 === 0) this.grid[r][c] = WALL;
        else if (Math.random() < 0.68) this.grid[r][c] = SOFT;
      }
    }
    for (const [sc, sr] of SPAWNS) {
      this.grid[sr][sc] = FLOOR;
      for (const [dc, dr] of DIRS) {
        const c = sc + dc, r = sr + dr;
        if (inGrid(c, r) && this.grid[r][c] !== WALL) this.grid[r][c] = FLOOR;
      }
    }
    this.powerUnder = new Uint8Array(COLS * ROWS);
    const soft = [];
    for (let r = 1; r < ROWS - 1; r++)
      for (let c = 1; c < COLS - 1; c++)
        if (this.grid[r][c] === SOFT) soft.push(idx(c, r));
    soft.sort(() => Math.random() - 0.5);
    const n = Math.floor(soft.length * 0.3);
    for (let i = 0; i < n; i++) {
      const roll = Math.random();
      this.powerUnder[soft[i]] = roll < 0.38 ? POWER.BOMB : roll < 0.72 ? POWER.FLAME : POWER.SPEED;
    }
  }
  destroySoft(c, r) {
    this.grid[r][c] = FLOOR;
    const pw = this.powerUnder[idx(c, r)];
    if (pw) this.powerUnder[idx(c, r)] = 0;
    return pw;
  }
  bfsGrid(startC, startR, bombLine, lethal, throughDanger) {
    const prev = new Int32Array(COLS * ROWS).fill(-1);
    const dist = new Int16Array(COLS * ROWS).fill(-1);
    const start = idx(startC, startR);
    prev[start] = start;
    dist[start] = 0;
    const q = [start];
    let head = 0;
    while (head < q.length) {
      const i = q[head++];
      const c = i % COLS, r = (i / COLS) | 0;
      for (const [dx, dy] of DIRS) {
        const cc = c + dx, rr = r + dy;
        if (!inGrid(cc, rr)) continue;
        const j = idx(cc, rr);
        if (prev[j] !== -1) continue;
        if (this.grid[rr][cc] !== FLOOR) continue;
        if (this.bombs && this.bombs.has(j)) continue;
        if (lethal[j]) continue;
        if (!throughDanger && bombLine[j]) continue;
        prev[j] = i;
        dist[j] = dist[i] + 1;
        q.push(j);
      }
    }
    return { prev, dist };
  }
  pathFrom(prev, fromC, fromR, toI) {
    const path = [];
    let i = toI;
    const start = idx(fromC, fromR);
    while (i !== start && i !== -1) {
      path.unshift({ c: i % COLS, r: (i / COLS) | 0 });
      i = prev[i];
    }
    return path;
  }
  fleePath(p, danger) {
    const t = p.tile();
    const { prev, dist } = this.bfsGrid(t.c, t.r, danger.bombLine, danger.lethal, true);
    const start = idx(t.c, t.r);
    const timePerTile = TILE / p.speed;
    let best = -1, bestDist = 1e9;
    for (let j = 0; j < prev.length; j++) {
      if (j === start || prev[j] === -1) continue;
      if (danger.bombLine[j] || danger.lethal[j]) continue;
      if (dist[j] * timePerTile > BOMB_FUSE * 0.8) continue;
      if (dist[j] < bestDist) { bestDist = dist[j]; best = j; }
    }
    if (best === -1) {
      for (let j = 0; j < prev.length; j++) {
        if (j === start || prev[j] === -1) continue;
        if (danger.lethal[j]) continue;
        if (dist[j] < bestDist) { bestDist = dist[j]; best = j; }
      }
    }
    return best === -1 ? null : this.pathFrom(prev, t.c, t.r, best);
  }
  escapeExists(p, danger) {
    const t = p.tile();
    const line = Uint8Array.from(danger.bombLine);
    line[idx(t.c, t.r)] = 1;
    for (const [dx, dy] of DIRS) {
      for (let i = 1; i <= p.range; i++) {
        const c = t.c + dx * i, r = t.r + dy * i;
        if (!inGrid(c, r) || this.grid[r][c] === WALL) break;
        line[idx(c, r)] = 1;
        if (this.grid[r][c] === SOFT) break;
      }
    }
    const { prev, dist } = this.bfsGrid(t.c, t.r, line, danger.lethal, true);
    const start = idx(t.c, t.r);
    const timePerTile = TILE / p.speed;
    for (let j = 0; j < prev.length; j++) {
      if (j === start || prev[j] === -1) continue;
      if (line[j]) continue;
      if (dist[j] * timePerTile > BOMB_FUSE * 0.7) continue;
      return true;
    }
    return false;
  }
}
