'use strict';

/* ============================== constants ============================== */
const COLS = 15, ROWS = 13, TILE = 48;
const W = COLS * TILE, H = ROWS * TILE;
const FLOOR = 0, WALL = 1, SOFT = 2;
const POWER = { BOMB: 1, FLAME: 2, SPEED: 3 };
const POWER_LABEL = { 1: 'B', 2: 'F', 3: 'S' };
const POWER_COLOR = { 1: '#ff8a3d', 2: '#ffd23d', 3: '#4de0c8' };
const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const BOMB_FUSE = 2.4, FLAME_TIME = 0.55;
const HALF = TILE * 0.34;
const MATCH_TARGET = 5;
const idx = (c, r) => r * COLS + c;
const inGrid = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ============================== audio engine ============================== */
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuf = null;
  }
  init() {
    if (this.ctx) return;
    const AC = typeof AudioContext !== 'undefined' ? AudioContext : null;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { this.ctx = null; }
  }
  tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  noise(dur, vol, freq) {
    if (!this.ctx || this.muted) return;
    if (!this.noiseBuf) {
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.ctx.destination);
    src.start(t0); src.stop(t0 + dur);
  }
  play(name) {
    switch (name) {
      case 'place': this.tone(240, 0.09, 'square', 0.12, 170); break;
      case 'explode': this.noise(0.4, 0.35, 900); this.tone(90, 0.35, 'sine', 0.3, 40); break;
      case 'power':
        this.tone(520, 0.08, 'square', 0.1);
        setTimeout(() => this.tone(780, 0.1, 'square', 0.1), 70);
        break;
      case 'die': this.tone(420, 0.45, 'sawtooth', 0.14, 70); break;
      case 'win':
        [440, 554, 659, 880].forEach((f, i) => setTimeout(() => this.tone(f, 0.12, 'square', 0.09), i * 90));
        break;
    }
  }
}

/* ============================== input ============================== */
class Input {
  constructor() {
    this.keys = { up: false, down: false, left: false, right: false };
    this.handlers = null;
  }
  bind(handlers) {
    this.handlers = handlers;
    const keyMap = {
      ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    };
    window.addEventListener('keydown', e => {
      handlers.onAnyKey();
      if (keyMap[e.code]) { this.keys[keyMap[e.code]] = true; e.preventDefault(); }
      if (e.code === 'Space' && !e.repeat) handlers.onBomb();
      if (e.code === 'Enter' && !e.repeat) handlers.onEnter();
      if (e.code === 'KeyP' && !e.repeat) handlers.onPause();
      if (e.code === 'KeyM' && !e.repeat) handlers.onMute();
    });
    window.addEventListener('keyup', e => { if (keyMap[e.code]) this.keys[keyMap[e.code]] = false; });
    window.addEventListener('blur', () => { for (const k in this.keys) this.keys[k] = false; });
  }
}

/* ============================== game map ============================== */
class GameMap {
  constructor() {
    this.grid = null;
    this.powerUnder = null;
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

/* ============================== player ============================== */
class Player {
  constructor({ id, name, color, dark, isBot }) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.dark = dark;
    this.isBot = isBot;
    this.wins = 0;
    this.reset(0, 0);
  }
  reset(x, y) {
    this.x = x; this.y = y;
    this.alive = true;
    this.maxBombs = 1;
    this.range = 2;
    this.speedUps = 0;
    this.faceX = 1; this.faceY = 0;
    this.walkT = 0;
    this.path = null;
    this.mode = 'roam';
    this.bombCooldown = 1.2 + Math.random();
    this.decisionTimer = 0;
    this.killedBy = undefined;
  }
  get speed() {
    return 150 * (1 + 0.12 * this.speedUps);
  }
  tile() {
    return { c: Math.floor(this.x / TILE), r: Math.floor(this.y / TILE) };
  }
  blocked(c, r, game) {
    if (!inGrid(c, r)) return true;
    const g = game.map.grid[r][c];
    if (g === WALL || g === SOFT) return true;
    const b = game.bombs.get(idx(c, r));
    if (b && !b.ignoredBy.has(this.id)) return true;
    return false;
  }
  tryMoveAxis(d, axis, game) {
    if (!d) return;
    const step = this[axis] + d;
    const half = HALF;
    const x0 = (axis === 'x' ? step : this.x) - half, x1 = (axis === 'x' ? step : this.x) + half;
    const y0 = (axis === 'y' ? step : this.y) - half, y1 = (axis === 'y' ? step : this.y) + half;
    const c0 = Math.floor(x0 / TILE), c1 = Math.floor((x1 - 0.001) / TILE);
    const r0 = Math.floor(y0 / TILE), r1 = Math.floor((y1 - 0.001) / TILE);
    let blocked = null;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (this.blocked(c, r, game)) blocked = { c, r };
    }
    if (blocked) {
      if (axis === 'x') this.x = d > 0 ? Math.min(step, blocked.c * TILE - half - 0.01) : Math.max(step, (blocked.c + 1) * TILE + half + 0.01);
      else this.y = d > 0 ? Math.min(step, blocked.r * TILE - half - 0.01) : Math.max(step, (blocked.r + 1) * TILE + half + 0.01);
    } else {
      this[axis] = step;
    }
  }
  assistAxis(dt, axis, game) {
    const laneCenter = (Math.floor(this[axis] / TILE) + 0.5) * TILE;
    const d = laneCenter - this[axis];
    if (Math.abs(d) < 0.5) return;
    const sp = this.speed * 0.8 * dt;
    this.tryMoveAxis(Math.sign(d) * Math.min(Math.abs(d), sp), axis, game);
  }
  move(dt, mvx, mvy, game) {
    const len = Math.hypot(mvx, mvy);
    if (len > 0) {
      mvx /= len; mvy /= len;
      const sp = this.speed * dt;
      this.walkT += sp;
      if (Math.abs(mvx) > Math.abs(mvy)) { this.faceX = Math.sign(mvx); this.faceY = 0; }
      else if (mvy !== 0) { this.faceX = 0; this.faceY = Math.sign(mvy); }
      this.tryMoveAxis(mvx * sp, 'x', game);
      this.tryMoveAxis(mvy * sp, 'y', game);
      if (mvy === 0 && Math.abs(mvx) > 0.01) this.assistAxis(dt, 'y', game);
      if (mvx === 0 && Math.abs(mvy) > 0.01) this.assistAxis(dt, 'x', game);
    }
    for (const b of game.bombs.values()) {
      if (!b.ignoredBy.has(this.id)) continue;
      const overX = this.x - HALF < (b.c + 1) * TILE && this.x + HALF > b.c * TILE;
      const overY = this.y - HALF < (b.r + 1) * TILE && this.y + HALF > b.r * TILE;
      if (!overX || !overY) b.ignoredBy.delete(this.id);
    }
  }
  applyPower(pw) {
    if (pw === POWER.BOMB) this.maxBombs = Math.min(6, this.maxBombs + 1);
    else if (pw === POWER.FLAME) this.range = Math.min(8, this.range + 1);
    else this.speedUps = Math.min(4, this.speedUps + 1);
  }
}

/* ============================== bombs & blasts ============================== */
class Bomb {
  constructor({ c, r, owner, range }) {
    this.c = c;
    this.r = r;
    this.owner = owner;
    this.range = range;
    this.fuse = BOMB_FUSE;
    this.exploded = false;
    this.ignoredBy = new Set([owner]);
  }
}

class Blast {
  constructor(cells, owner) {
    this.cells = cells;
    this.owner = owner;
    this.t = FLAME_TIME;
  }
}

/* ============================== bot AI ============================== */
class BotBrain {
  update(p, dt, game) {
    p.bombCooldown -= dt;
    p.decisionTimer -= dt;
    if (!p.alive) return;
    const danger = game.danger;
    const t = p.tile();
    const i0 = idx(t.c, t.r);
    const inDanger = !!(danger.bombLine[i0] || danger.lethal[i0]);
    if (inDanger) {
      p.mode = 'flee';
      if (!p.path || !p.path.length || p.path.some(s => danger.lethal[idx(s.c, s.r)])) {
        p.path = game.map.fleePath(p, danger);
      }
    } else if (p.mode === 'flee') {
      p.mode = 'roam';
      p.path = null;
    }
    if (p.mode === 'roam' && (!p.path || !p.path.length || p.decisionTimer <= 0)) {
      this.decideRoam(p, game, danger);
    }
    if (p.path && p.path.length) {
      const next = p.path[0];
      if (p.blocked(next.c, next.r, game) || danger.lethal[idx(next.c, next.r)]) {
        p.path = null;
        p.decisionTimer = 0;
        return;
      }
      const tx = (next.c + 0.5) * TILE, ty = (next.r + 0.5) * TILE;
      p.move(dt, tx - p.x, ty - p.y, game);
      if (Math.abs(tx - p.x) < 2 && Math.abs(ty - p.y) < 2) {
        p.x = tx; p.y = ty; p.path.shift();
      }
    }
  }
  decideRoam(p, game, danger) {
    const t = p.tile();
    if (p.bombCooldown <= 0 && game.countBombs(p) < p.maxBombs) {
      let target = false;
      outer:
      for (const [dx, dy] of DIRS) {
        for (let i = 1; i <= p.range; i++) {
          const c = t.c + dx * i, r = t.r + dy * i;
          if (!inGrid(c, r) || game.map.grid[r][c] === WALL || game.bombs.has(idx(c, r))) break;
          if (game.map.grid[r][c] === SOFT) { target = true; break outer; }
          for (const q of game.players) {
            if (q.alive && q.id !== p.id) {
              const qt = q.tile();
              if (qt.c === c && qt.r === r) { target = true; break outer; }
            }
          }
        }
      }
      if (target && game.map.escapeExists(p, danger)) {
        game.tryPlaceBomb(p);
        p.bombCooldown = 0.5 + Math.random() * 0.8;
        return;
      }
    }
    const { prev } = game.map.bfsGrid(t.c, t.r, danger.bombLine, danger.lethal, false);
    const softAdj = [], enemyAdj = [], anyFloor = [];
    for (let j = 0; j < prev.length; j++) {
      if (prev[j] === -1 || j === idx(t.c, t.r)) continue;
      const c = j % COLS, r = (j / COLS) | 0;
      anyFloor.push(j);
      for (const [dx, dy] of DIRS) {
        const cc = c + dx, rr = r + dy;
        if (!inGrid(cc, rr)) continue;
        if (game.map.grid[rr][cc] === SOFT) { softAdj.push(j); break; }
        for (const q of game.players) {
          if (q.alive && q.id !== p.id) {
            const qt = q.tile();
            if (qt.c === cc && qt.r === rr) { enemyAdj.push(j); break; }
          }
        }
      }
    }
    const pool = (Math.random() < 0.45 && enemyAdj.length) ? enemyAdj
      : softAdj.length ? softAdj : anyFloor;
    if (pool.length) {
      const goal = pool[(Math.random() * pool.length) | 0];
      p.path = game.map.pathFrom(prev, t.c, t.r, goal);
    } else p.path = null;
    p.decisionTimer = 0.6 + Math.random() * 1.0;
  }
}

/* ============================== game ============================== */
const ROSTER = [
  { name: 'YOU', color: '#f2f2f2', dark: '#9aa0ad', isBot: false },
  { name: 'RUBY', color: '#e6484f', dark: '#8e2226', isBot: true },
  { name: 'AZURE', color: '#4f8df5', dark: '#22498f', isBot: true },
  { name: 'MOSS', color: '#43c05c', dark: '#1f6b31', isBot: true },
];
const SPAWNS = [[1, 1], [COLS - 2, ROWS - 2], [1, ROWS - 2], [COLS - 2, 1]];

class Game {
  constructor({ audio, input }) {
    this.audio = audio;
    this.input = input;
    this.ui = null;
    this.map = new GameMap();
    this.map.bombs = this.bombs = new Map();
    this.brain = new BotBrain();
    this.players = ROSTER.map((d, i) => new Player({ id: i, ...d }));
    this.state = 'menu';
    this.paused = false;
    this.powerups = new Map();
    this.blasts = [];
    this.particles = [];
    this.roundNum = 0;
    this.roundTimer = 0;
    this.shake = 0;
    this.time = 0;
    this.explosionsFired = 0;
    this.danger = this.computeDanger();
  }

  /* ---- match / round flow ---- */
  newMatch() {
    for (const p of this.players) p.wins = 0;
    this.roundNum = 0;
    this.newRound();
  }
  newRound() {
    this.map.generate();
    this.powerups = new Map();
    this.bombs.clear();
    this.blasts = [];
    this.particles = [];
    this.roundNum++;
    this.players.forEach((p, i) => {
      const [c, r] = SPAWNS[i];
      p.reset((c + 0.5) * TILE, (r + 0.5) * TILE);
    });
    this.state = 'ready';
    this.roundTimer = 1.5;
    this.ui?.setBanner('ROUND ' + this.roundNum, 'GET READY...');
  }
  checkRoundEnd() {
    const alive = this.players.filter(p => p.alive);
    if (alive.length > 1) return;
    const winner = alive.length === 1 ? alive[0] : null;
    if (winner) {
      winner.wins++;
      this.audio.play('win');
      let title = winner.name + ' WINS THE ROUND';
      let sub = 'next round starting...';
      if (winner.wins >= MATCH_TARGET) {
        this.state = 'matchover';
        title = winner.name + ' WINS THE MATCH!';
        sub = 'press ENTER for a rematch';
      } else {
        this.state = 'roundover';
      }
      this.roundTimer = this.state === 'matchover' ? 1e9 : 3;
      this.ui?.setBanner(title, sub);
    } else {
      this.state = 'roundover';
      this.roundTimer = 3;
      this.ui?.setBanner('DRAW!', 'next round starting...');
    }
  }

  /* ---- main update ---- */
  update(dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 14);
    if (this.state === 'menu') return;
    if (this.state === 'ready') {
      this.roundTimer -= dt;
      if (this.roundTimer <= 0) {
        this.state = 'playing';
        this.ui?.hideBanner();
      }
      return;
    }
    if (this.state === 'roundover' || this.state === 'matchover') {
      this.updateBlasts(dt);
      this.roundTimer -= dt;
      if (this.state === 'roundover' && this.roundTimer <= 0) this.newRound();
      return;
    }
    if (this.state !== 'playing' || this.paused) return;

    this.danger = this.computeDanger();
    for (const p of this.players) {
      if (!p.alive) continue;
      if (p.isBot) this.brain.update(p, dt, this);
      else {
        const k = this.input.keys;
        const mvx = (k.right ? 1 : 0) - (k.left ? 1 : 0);
        const mvy = (k.down ? 1 : 0) - (k.up ? 1 : 0);
        p.move(dt, mvx, mvy, this);
      }
    }
    this.updateBombs(dt);
    this.updateBlasts(dt);
    this.checkPowerups();
    this.checkDeaths();
    this.checkRoundEnd();
  }

  /* ---- bombs ---- */
  countBombs(p) {
    let n = 0;
    for (const b of this.bombs.values()) if (b.owner === p.id) n++;
    return n;
  }
  tryPlaceBomb(p) {
    const t = p.tile();
    const i = idx(t.c, t.r);
    if (this.bombs.has(i) || this.countBombs(p) >= p.maxBombs) return false;
    this.bombs.set(i, new Bomb({ c: t.c, r: t.r, owner: p.id, range: p.range }));
    this.audio.play('place');
    return true;
  }
  updateBombs(dt) {
    const due = [];
    for (const b of this.bombs.values()) {
      b.fuse -= dt;
      if (b.fuse <= 0) due.push(b);
    }
    for (const b of due) this.explode(b);
  }
  explode(bomb) {
    if (bomb.exploded) return;
    bomb.exploded = true;
    this.bombs.delete(idx(bomb.c, bomb.r));
    this.explosionsFired++;
    const cells = [{ c: bomb.c, r: bomb.r }];
    for (const [dx, dy] of DIRS) {
      for (let i = 1; i <= bomb.range; i++) {
        const c = bomb.c + dx * i, r = bomb.r + dy * i;
        if (!inGrid(c, r) || this.map.grid[r][c] === WALL) break;
        if (this.map.grid[r][c] === SOFT) {
          const pw = this.map.destroySoft(c, r);
          if (pw) this.powerups.set(idx(c, r), pw);
          cells.push({ c, r });
          break;
        }
        cells.push({ c, r });
        const j = idx(c, r);
        const other = this.bombs.get(j);
        if (other) other.fuse = Math.min(other.fuse, 0.06);
      }
    }
    this.blasts.push(new Blast(cells, bomb.owner));
    this.spawnParticles(bomb.c, bomb.r);
    this.shake = Math.min(10, this.shake + 4);
    this.audio.play('explode');
  }
  updateBlasts(dt) {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      this.blasts[i].t -= dt;
      if (this.blasts[i].t <= 0) this.blasts.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 260 * dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
  }
  spawnParticles(c, r) {
    const cx = (c + 0.5) * TILE, cy = (r + 0.5) * TILE;
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160;
      this.particles.push({
        x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        life: 0.3 + Math.random() * 0.3, max: 0.6,
        color: Math.random() < 0.5 ? '#ff9a3d' : '#ffe066',
      });
    }
  }

  /* ---- damage & powerups ---- */
  checkPowerups() {
    for (const p of this.players) {
      if (!p.alive) continue;
      const t = p.tile();
      const i = idx(t.c, t.r);
      const pw = this.powerups.get(i);
      if (!pw) continue;
      this.powerups.delete(i);
      p.applyPower(pw);
      this.audio.play('power');
    }
  }
  checkDeaths() {
    for (const p of this.players) {
      if (!p.alive) continue;
      const t = p.tile();
      for (const bl of this.blasts) {
        if (bl.cells.some(cell => cell.c === t.c && cell.r === t.r)) {
          p.alive = false;
          this.audio.play('die');
          if (bl.owner !== undefined && bl.owner !== p.id) p.killedBy = bl.owner;
          break;
        }
      }
    }
  }
  computeDanger() {
    const bombLine = new Uint8Array(COLS * ROWS);
    const lethal = new Uint8Array(COLS * ROWS);
    for (const b of this.bombs.values()) {
      bombLine[idx(b.c, b.r)] = 1;
      for (const [dx, dy] of DIRS) {
        for (let i = 1; i <= b.range; i++) {
          const c = b.c + dx * i, r = b.r + dy * i;
          if (!inGrid(c, r) || this.map.grid[r][c] === WALL) break;
          bombLine[idx(c, r)] = 1;
          if (this.map.grid[r][c] === SOFT) break;
        }
      }
    }
    for (const bl of this.blasts) for (const cell of bl.cells) lethal[idx(cell.c, cell.r)] = 1;
    return { bombLine, lethal };
  }
}

/* ============================== renderer ============================== */
function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (canvas) {
      canvas.width = W * this.dpr;
      canvas.height = H * this.dpr;
    }
    this.lastT = 0;
  }
  loop(game, ui) {
    const step = t => {
      const dt = Math.min(0.05, (t - this.lastT) / 1000 || 0.016);
      this.lastT = t;
      game.update(dt);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.render(this.ctx, game);
      ui?.updateHUD(game);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  render(ctx, game) {
    ctx.save();
    if (game.shake > 0) ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    this.drawArena(ctx, game);
    this.drawPowerups(ctx, game);
    this.drawBombs(ctx, game);
    this.drawBlasts(ctx, game);
    this.drawParticles(ctx, game);
    for (const p of game.players) if (p.alive) this.drawPlayer(ctx, p);
    ctx.restore();
  }
  drawArena(ctx, game) {
    const grid = game.map.grid;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      ctx.fillStyle = (c + r) % 2 === 0 ? '#1d222b' : '#20262f';
      ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
    }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const g = grid[r][c];
      const x = c * TILE, y = r * TILE;
      if (g === WALL) {
        this.drawBlock(ctx, x, y, '#39404f', '#4d5568', '#262c38');
        ctx.fillStyle = '#2c323f';
        ctx.fillRect(x + 8, y + 10, TILE - 16, TILE - 20);
      } else if (g === SOFT) {
        this.drawBlock(ctx, x, y, '#7c4f2a', '#96613a', '#5b3a1e');
        ctx.fillStyle = '#5b3a1e';
        for (let i = 1; i < 3; i++) ctx.fillRect(x + 4, y + i * (TILE / 3), TILE - 8, 3);
        ctx.fillRect(x + TILE / 2 - 1, y + 6, 3, TILE / 3 - 8);
        ctx.fillRect(x + TILE / 3, y + TILE / 3 + 8, 3, TILE / 3 - 8);
      }
    }
  }
  drawBlock(ctx, x, y, fill, hi, lo) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = hi;
    ctx.fillRect(x, y, TILE, 4);
    ctx.fillStyle = lo;
    ctx.fillRect(x, y + TILE - 4, TILE, 4);
    ctx.fillStyle = lo;
    ctx.fillRect(x + TILE - 3, y + 4, 3, TILE - 8);
  }
  drawPowerups(ctx, game) {
    for (const [i, pw] of game.powerups) {
      const c = i % COLS, r = (i / COLS) | 0;
      const x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
      const pulse = 1 + Math.sin(game.time * 5 + i) * 0.08;
      ctx.fillStyle = '#12151c';
      ctx.beginPath(); ctx.arc(x, y, 15 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = POWER_COLOR[pw];
      ctx.beginPath(); ctx.arc(x, y, 12 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#12151c';
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(POWER_LABEL[pw], x, y + 1);
    }
  }
  drawBombs(ctx, game) {
    for (const b of game.bombs.values()) {
      const x = (b.c + 0.5) * TILE, y = (b.r + 0.5) * TILE;
      const pulse = 1 + Math.sin(game.time * 14) * 0.06 * (2 - b.fuse / BOMB_FUSE);
      ctx.fillStyle = '#0d0f14';
      ctx.beginPath(); ctx.ellipse(x, y + 4, 15, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#22262e';
      ctx.beginPath(); ctx.arc(x, y - 2, 15 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3b4250';
      ctx.beginPath(); ctx.arc(x - 5, y - 7, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y - 15 * pulse);
      ctx.quadraticCurveTo(x + 6, y - 22, x + 10, y - 18);
      ctx.stroke();
      ctx.fillStyle = Math.sin(game.time * 25) > 0 ? '#ffd23d' : '#ff5c3d';
      ctx.beginPath(); ctx.arc(x + 10, y - 18, 3 + Math.random() * 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  drawBlasts(ctx, game) {
    for (const bl of game.blasts) {
      const a = clamp(bl.t / FLAME_TIME, 0, 1);
      for (const cell of bl.cells) {
        const x = cell.c * TILE, y = cell.r * TILE;
        ctx.globalAlpha = a;
        ctx.fillStyle = '#ff6a2a';
        roundRect(ctx, x + 3, y + 3, TILE - 6, TILE - 6, 8); ctx.fill();
        ctx.fillStyle = '#ffb23d';
        roundRect(ctx, x + 9, y + 9, TILE - 18, TILE - 18, 6); ctx.fill();
        ctx.fillStyle = '#fff3b0';
        roundRect(ctx, x + 16, y + 16, TILE - 32, TILE - 32, 5); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
  drawParticles(ctx, game) {
    for (const pt of game.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
      ctx.globalAlpha = 1;
    }
  }
  drawPlayer(ctx, p) {
    const bob = Math.sin(p.walkT / 6) * 2;
    const x = p.x, y = p.y + bob;
    const R = 17;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 21, 13, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    const step = Math.sin(p.walkT / 4) * 3.5;
    ctx.fillStyle = p.dark;
    roundRect(ctx, x - 11, y + 13 + step, 9, 7, 3); ctx.fill();
    roundRect(ctx, x + 2, y + 13 - step, 9, 7, 3); ctx.fill();
    ctx.beginPath(); ctx.arc(x - R - 1, y + 5, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + R + 1, y + 5, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.ellipse(x - 5, y + 3, 6.5, 8.5, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = p.dark;
    ctx.beginPath(); ctx.arc(x, y - 1, R, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = p.dark;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - R - 1); ctx.lineTo(x, y - R - 6); ctx.stroke();
    ctx.fillStyle = '#ffd23d';
    ctx.beginPath(); ctx.arc(x, y - R - 8, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y - 1, R - 3, Math.PI * 1.15, Math.PI * 1.5); ctx.stroke();
    const ex = p.faceX * 3.5, ey = p.faceY * 3.5;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x - 6 + ex * 0.5, y + 6 + ey * 0.5, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 6 + ex * 0.5, y + 6 + ey * 0.5, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#14171d';
    ctx.beginPath(); ctx.arc(x - 6 + ex, y + 6 + ey, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 6 + ex, y + 6 + ey, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = p.dark;
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(x, y + 9, 3.4, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  }
}

/* ============================== ui ============================== */
class UI {
  constructor(els) {
    this.menu = els.menu;
    this.banner = els.banner;
    this.bannerTitle = els.bannerTitle;
    this.bannerSub = els.bannerSub;
    this.hud = els.hud;
  }
  setBanner(title, sub) {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub || '';
    this.banner.classList.remove('hidden');
  }
  hideBanner() {
    this.banner.classList.add('hidden');
  }
  updateHUD(game) {
    let html = '';
    for (const p of game.players) {
      const dot = `<span class="dot" style="background:${p.color}"></span>`;
      const cls = 'chip' + (p.alive ? ' alive' : '') + (p.wins >= MATCH_TARGET ? ' champ' : '');
      html += `<div class="${cls}">${dot}<span class="name">${p.name}</span><span class="wins">${p.wins}</span></div>`;
    }
    html += `<div class="chip info">first to ${MATCH_TARGET} &middot; [M] sound</div>`;
    this.hud.innerHTML = html;
  }
}

/* ============================== boot ============================== */
const audio = new AudioEngine();
const input = new Input();
const game = new Game({ audio, input });

function boot() {
  const canvas = document.getElementById('game');
  const ui = new UI({
    menu: document.getElementById('menu'),
    banner: document.getElementById('banner'),
    bannerTitle: document.getElementById('banner-title'),
    bannerSub: document.getElementById('banner-sub'),
    hud: document.getElementById('hud'),
  });
  game.ui = ui;
  const renderer = new Renderer(canvas);

  const startGame = () => {
    ui.menu.classList.add('hidden');
    game.newMatch();
  };
  input.bind({
    onAnyKey: () => audio.init(),
    onBomb: () => { if (game.state === 'playing' && !game.paused) game.tryPlaceBomb(game.players[0]); },
    onEnter: () => {
      if (game.state === 'menu') startGame();
      else if (game.state === 'matchover') { ui.hideBanner(); game.newMatch(); }
    },
    onPause: () => {
      if (game.state !== 'playing') return;
      game.paused = !game.paused;
      if (game.paused) ui.setBanner('PAUSED', 'press P to resume');
      else ui.hideBanner();
    },
    onMute: () => { audio.muted = !audio.muted; },
  });
  document.getElementById('play-btn').addEventListener('click', () => {
    audio.init();
    startGame();
  });

  game.map.generate();
  game.players.forEach((p, i) => {
    const [c, r] = SPAWNS[i];
    p.reset((c + 0.5) * TILE, (r + 0.5) * TILE);
  });
  ui.updateHUD(game);
  renderer.loop(game, ui);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.getElementById('game')) {
  boot();
}

if (typeof module !== 'undefined' && module.exports) {
  const headlessRenderer = new Renderer(null);
  module.exports = {
    newMatch: () => game.newMatch(),
    newRound: () => game.newRound(),
    update: dt => game.update(dt),
    render: (ctx) => headlessRenderer.render(ctx, game),
    getState: () => game.state,
    getPlayers: () => game.players,
    getGrid: () => game.map.grid,
    getBombs: () => game.bombs,
    getBlasts: () => game.blasts,
    getExplosionsFired: () => game.explosionsFired,
    tryPlaceBomb: p => game.tryPlaceBomb(p),
    computeDanger: () => game.computeDanger(),
    getKeys: () => input.keys,
    _internals: {
      idx, inGrid,
      tileOf: p => p.tile(),
      genMap: () => game.map.generate(),
      bfsGrid: (...a) => game.map.bfsGrid(...a),
      fleePath: (p, d) => game.map.fleePath(p, d),
      escapeExists: (p, d) => game.map.escapeExists(p, d),
      blockedFor: (p, c, r) => p.blocked(c, r, game),
      tryMoveAxis: (p, d, axis) => p.tryMoveAxis(d, axis, game),
      movePlayer: (p, dt, mvx, mvy) => p.move(dt, mvx, mvy, game),
    },
  };
}
