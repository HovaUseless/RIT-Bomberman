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

/* ============================== state ============================== */
let state = 'menu'; // menu | ready | playing | roundover | matchover
let paused = false;
let grid = null, powerUnder = null;
let powerups = new Map(), bombs = new Map(), blasts = [], particles = [];
let players = [];
let roundNum = 0, roundTimer = 0, bannerTitle = '', bannerSub = '';
let shake = 0, time = 0, explosionsFired = 0;

/* ============================== audio ============================== */
let audioCtx = null, muted = false, noiseBuf = null;
function initAudio() {
  if (audioCtx) return;
  const AC = typeof AudioContext !== 'undefined' ? AudioContext : null;
  if (!AC) return;
  try { audioCtx = new AC(); } catch (e) { audioCtx = null; }
}
function tone(freq, dur, type, vol, slideTo) {
  if (!audioCtx || muted) return;
  const t0 = audioCtx.currentTime;
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g).connect(audioCtx.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(dur, vol, freq) {
  if (!audioCtx || muted) return;
  if (!noiseBuf) {
    noiseBuf = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = audioCtx.currentTime;
  const src = audioCtx.createBufferSource(); src.buffer = noiseBuf;
  const f = audioCtx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(f).connect(g).connect(audioCtx.destination);
  src.start(t0); src.stop(t0 + dur);
}
const sfx = {
  place: () => tone(240, 0.09, 'square', 0.12, 170),
  explode: () => { noise(0.4, 0.35, 900); tone(90, 0.35, 'sine', 0.3, 40); },
  power: () => { tone(520, 0.08, 'square', 0.1); setTimeout(() => tone(780, 0.1, 'square', 0.1), 70); },
  die: () => tone(420, 0.45, 'sawtooth', 0.14, 70),
  win: () => { [440, 554, 659, 880].forEach((f, i) => setTimeout(() => tone(f, 0.12, 'square', 0.09), i * 90)); },
};

/* ============================== players ============================== */
const ROSTER = [
  { name: 'YOU', color: '#f2f2f2', dark: '#9aa0ad', isBot: false },
  { name: 'RUBY', color: '#e6484f', dark: '#8e2226', isBot: true },
  { name: 'AZURE', color: '#4f8df5', dark: '#22498f', isBot: true },
  { name: 'MOSS', color: '#43c05c', dark: '#1f6b31', isBot: true },
];
const SPAWNS = [[1, 1], [COLS - 2, ROWS - 2], [1, ROWS - 2], [COLS - 2, 1]];

createPlayers();

function createPlayers() {
  players = ROSTER.map((d, i) => ({
    id: i, name: d.name, color: d.color, dark: d.dark, isBot: d.isBot,
    x: 0, y: 0, alive: false, wins: 0,
    maxBombs: 1, range: 2, speedUps: 0,
    faceX: 1, faceY: 0, walkT: 0,
    path: null, mode: 'roam', bombCooldown: 1.2, decisionTimer: 0,
  }));
}
const tileOf = p => ({ c: Math.floor(p.x / TILE), r: Math.floor(p.y / TILE) });
const botSpeed = p => 150 * (1 + 0.12 * p.speedUps);

function placePlayerAtSpawn(p, s) {
  p.x = (s[0] + 0.5) * TILE; p.y = (s[1] + 0.5) * TILE;
  p.alive = true; p.maxBombs = 1; p.range = 2; p.speedUps = 0;
  p.path = null; p.mode = 'roam'; p.bombCooldown = 1.2 + Math.random(); p.decisionTimer = 0;
}

/* ============================== map ============================== */
function genMap() {
  grid = [];
  for (let r = 0; r < ROWS; r++) {
    grid.push(new Uint8Array(COLS));
    for (let c = 0; c < COLS; c++) {
      if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1) grid[r][c] = WALL;
      else if (c % 2 === 0 && r % 2 === 0) grid[r][c] = WALL;
      else if (Math.random() < 0.68) grid[r][c] = SOFT;
    }
  }
  for (const [sc, sr] of SPAWNS) {
    grid[sr][sc] = FLOOR;
    for (const [dc, dr] of DIRS) {
      const c = sc + dc, r = sr + dr;
      if (inGrid(c, r) && grid[r][c] !== WALL) grid[r][c] = FLOOR;
    }
  }
  powerUnder = new Uint8Array(COLS * ROWS);
  const soft = [];
  for (let r = 1; r < ROWS - 1; r++)
    for (let c = 1; c < COLS - 1; c++)
      if (grid[r][c] === SOFT) soft.push(idx(c, r));
  soft.sort(() => Math.random() - 0.5);
  const n = Math.floor(soft.length * 0.3);
  for (let i = 0; i < n; i++) {
    const roll = Math.random();
    powerUnder[soft[i]] = roll < 0.38 ? POWER.BOMB : roll < 0.72 ? POWER.FLAME : POWER.SPEED;
  }
}

function newRound() {
  genMap();
  powerups = new Map(); bombs = new Map(); blasts = []; particles = [];
  roundNum++;
  players.forEach((p, i) => placePlayerAtSpawn(p, SPAWNS[i]));
  state = 'ready'; roundTimer = 1.5;
  bannerTitle = 'ROUND ' + roundNum; bannerSub = 'GET READY...';
  setBanner(bannerTitle, bannerSub);
}

function newMatch() {
  players.forEach(p => { p.wins = 0; });
  roundNum = 0;
  newRound();
}

/* ============================== collision / movement ============================== */
function blockedFor(p, c, r) {
  if (!inGrid(c, r)) return true;
  const g = grid[r][c];
  if (g === WALL || g === SOFT) return true;
  const b = bombs.get(idx(c, r));
  if (b && !b.ignoredBy.has(p.id)) return true;
  return false;
}

function tryMoveAxis(p, d, axis) {
  if (!d) return;
  const step = p[axis] + d;
  const half = HALF;
  const x0 = (axis === 'x' ? step : p.x) - half, x1 = (axis === 'x' ? step : p.x) + half;
  const y0 = (axis === 'y' ? step : p.y) - half, y1 = (axis === 'y' ? step : p.y) + half;
  const c0 = Math.floor(x0 / TILE), c1 = Math.floor((x1 - 0.001) / TILE);
  const r0 = Math.floor(y0 / TILE), r1 = Math.floor((y1 - 0.001) / TILE);
  let blocked = null;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (blockedFor(p, c, r)) blocked = { c, r };
  }
  if (blocked) {
    if (axis === 'x') p.x = d > 0 ? Math.min(step, blocked.c * TILE - half - 0.01) : Math.max(step, (blocked.c + 1) * TILE + half + 0.01);
    else p.y = d > 0 ? Math.min(step, blocked.r * TILE - half - 0.01) : Math.max(step, (blocked.r + 1) * TILE + half + 0.01);
  } else {
    p[axis] = step;
  }
}

function assistAxis(p, dt, axis) {
  const laneCenter = (Math.floor(p[axis] / TILE) + 0.5) * TILE;
  const d = laneCenter - p[axis];
  if (Math.abs(d) < 0.5) return;
  const sp = (p.isBot ? botSpeed(p) : 150 * (1 + 0.12 * p.speedUps)) * 0.8 * dt;
  tryMoveAxis(p, Math.sign(d) * Math.min(Math.abs(d), sp), axis);
}

function movePlayer(p, dt, mvx, mvy) {
  const len = Math.hypot(mvx, mvy);
  if (len > 0) {
    mvx /= len; mvy /= len;
    const sp = (p.isBot ? botSpeed(p) : 150 * (1 + 0.12 * p.speedUps)) * dt;
    p.walkT += sp;
    if (Math.abs(mvx) > Math.abs(mvy)) { p.faceX = Math.sign(mvx); p.faceY = 0; }
    else if (mvy !== 0) { p.faceX = 0; p.faceY = Math.sign(mvy); }
    tryMoveAxis(p, mvx * sp, 'x');
    tryMoveAxis(p, mvy * sp, 'y');
    if (mvy === 0 && Math.abs(mvx) > 0.01) assistAxis(p, dt, 'y');
    if (mvx === 0 && Math.abs(mvy) > 0.01) assistAxis(p, dt, 'x');
  }
  for (const b of bombs.values()) {
    if (!b.ignoredBy.has(p.id)) continue;
    const overX = p.x - HALF < (b.c + 1) * TILE && p.x + HALF > b.c * TILE;
    const overY = p.y - HALF < (b.r + 1) * TILE && p.y + HALF > b.r * TILE;
    if (!overX || !overY) b.ignoredBy.delete(p.id);
  }
}

function countBombs(p) {
  let n = 0;
  for (const b of bombs.values()) if (b.owner === p.id) n++;
  return n;
}

function tryPlaceBomb(p) {
  const t = tileOf(p);
  const i = idx(t.c, t.r);
  if (bombs.has(i) || countBombs(p) >= p.maxBombs) return false;
  bombs.set(i, { c: t.c, r: t.r, fuse: BOMB_FUSE, owner: p.id, range: p.range, exploded: false, ignoredBy: new Set([p.id]) });
  sfx.place();
  return true;
}

/* ============================== bombs & blasts ============================== */
function explode(bomb) {
  if (bomb.exploded) return;
  bomb.exploded = true;
  bombs.delete(idx(bomb.c, bomb.r));
  explosionsFired++;
  const cells = [{ c: bomb.c, r: bomb.r }];
  for (const [dx, dy] of DIRS) {
    for (let i = 1; i <= bomb.range; i++) {
      const c = bomb.c + dx * i, r = bomb.r + dy * i;
      if (!inGrid(c, r) || grid[r][c] === WALL) break;
      if (grid[r][c] === SOFT) { destroySoft(c, r); cells.push({ c, r }); break; }
      cells.push({ c, r });
      const j = idx(c, r);
      const other = bombs.get(j);
      if (other) other.fuse = Math.min(other.fuse, 0.06);
    }
  }
  blasts.push({ cells, t: FLAME_TIME, owner: bomb.owner });
  spawnParticles(bomb.c, bomb.r);
  shake = Math.min(10, shake + 4);
  sfx.explode();
}

function destroySoft(c, r) {
  grid[r][c] = FLOOR;
  const pw = powerUnder[idx(c, r)];
  if (pw) { powerups.set(idx(c, r), pw); powerUnder[idx(c, r)] = 0; }
}

function updateBombs(dt) {
  const due = [];
  for (const b of bombs.values()) { b.fuse -= dt; if (b.fuse <= 0) due.push(b); }
  for (const b of due) explode(b);
}

function updateBlasts(dt) {
  for (let i = blasts.length - 1; i >= 0; i--) {
    blasts[i].t -= dt;
    if (blasts[i].t <= 0) blasts.splice(i, 1);
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 260 * dt;
    if (pt.life <= 0) particles.splice(i, 1);
  }
}

function spawnParticles(c, r) {
  const cx = (c + 0.5) * TILE, cy = (r + 0.5) * TILE;
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160;
    particles.push({
      x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
      life: 0.3 + Math.random() * 0.3, max: 0.6,
      color: Math.random() < 0.5 ? '#ff9a3d' : '#ffe066',
    });
  }
}

/* ============================== damage & powerups ============================== */
function checkDeaths() {
  for (const p of players) {
    if (!p.alive) continue;
    const t = tileOf(p);
    for (const bl of blasts) {
      if (bl.cells.some(cell => cell.c === t.c && cell.r === t.r)) { kill(p, bl.owner); break; }
    }
  }
}

function kill(p, killerId) {
  p.alive = false;
  sfx.die();
  if (killerId !== undefined && killerId !== p.id) p.killedBy = killerId;
}

function checkPowerups() {
  for (const p of players) {
    if (!p.alive) continue;
    const t = tileOf(p);
    const i = idx(t.c, t.r);
    const pw = powerups.get(i);
    if (!pw) continue;
    powerups.delete(i);
    if (pw === POWER.BOMB) p.maxBombs = Math.min(6, p.maxBombs + 1);
    else if (pw === POWER.FLAME) p.range = Math.min(8, p.range + 1);
    else p.speedUps = Math.min(4, p.speedUps + 1);
    sfx.power();
  }
}

/* ============================== AI ============================== */
function computeDanger() {
  const bombLine = new Uint8Array(COLS * ROWS);
  const lethal = new Uint8Array(COLS * ROWS);
  for (const b of bombs.values()) {
    bombLine[idx(b.c, b.r)] = 1;
    for (const [dx, dy] of DIRS) {
      for (let i = 1; i <= b.range; i++) {
        const c = b.c + dx * i, r = b.r + dy * i;
        if (!inGrid(c, r) || grid[r][c] === WALL) break;
        bombLine[idx(c, r)] = 1;
        if (grid[r][c] === SOFT) break;
      }
    }
  }
  for (const bl of blasts) for (const cell of bl.cells) lethal[idx(cell.c, cell.r)] = 1;
  return { bombLine, lethal };
}

function bfsGrid(startC, startR, bombLine, lethal, throughDanger) {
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
      if (grid[rr][cc] !== FLOOR) continue;
      if (bombs.has(j)) continue;
      if (lethal[j]) continue;
      if (!throughDanger && bombLine[j]) continue;
      prev[j] = i;
      dist[j] = dist[i] + 1;
      q.push(j);
    }
  }
  return { prev, dist };
}

function pathFrom(prev, fromC, fromR, toI) {
  const path = [];
  let i = toI;
  const start = idx(fromC, fromR);
  while (i !== start && i !== -1) {
    path.unshift({ c: i % COLS, r: (i / COLS) | 0 });
    i = prev[i];
  }
  return path;
}

function fleePath(bot, danger) {
  const t = tileOf(bot);
  const { prev, dist } = bfsGrid(t.c, t.r, danger.bombLine, danger.lethal, true);
  const start = idx(t.c, t.r);
  const timePerTile = TILE / botSpeed(bot);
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
  return best === -1 ? null : pathFrom(prev, t.c, t.r, best);
}

function escapeExists(bot, danger) {
  const t = tileOf(bot);
  const line = Uint8Array.from(danger.bombLine);
  line[idx(t.c, t.r)] = 1;
  for (const [dx, dy] of DIRS) {
    for (let i = 1; i <= bot.range; i++) {
      const c = t.c + dx * i, r = t.r + dy * i;
      if (!inGrid(c, r) || grid[r][c] === WALL) break;
      line[idx(c, r)] = 1;
      if (grid[r][c] === SOFT) break;
    }
  }
  const { prev, dist } = bfsGrid(t.c, t.r, line, danger.lethal, true);
  const start = idx(t.c, t.r);
  const timePerTile = TILE / botSpeed(bot);
  for (let j = 0; j < prev.length; j++) {
    if (j === start || prev[j] === -1) continue;
    if (line[j]) continue;
    if (dist[j] * timePerTile > BOMB_FUSE * 0.7) continue;
    return true;
  }
  return false;
}

function decideRoam(bot, danger) {
  const t = tileOf(bot);
  if (bot.bombCooldown <= 0 && countBombs(bot) < bot.maxBombs) {
    let target = false;
    outer:
    for (const [dx, dy] of DIRS) {
      for (let i = 1; i <= bot.range; i++) {
        const c = t.c + dx * i, r = t.r + dy * i;
        if (!inGrid(c, r) || grid[r][c] === WALL || bombs.has(idx(c, r))) break;
        if (grid[r][c] === SOFT) { target = true; break outer; }
        for (const p of players)
          if (p.alive && p.id !== bot.id) {
            const pt = tileOf(p);
            if (pt.c === c && pt.r === r) { target = true; break outer; }
          }
      }
    }
    if (target && escapeExists(bot, danger)) {
      tryPlaceBomb(bot);
      bot.bombCooldown = 0.5 + Math.random() * 0.8;
      return;
    }
  }
  const { prev } = bfsGrid(t.c, t.r, danger.bombLine, danger.lethal, false);
  const softAdj = [], enemyAdj = [], anyFloor = [];
  for (let j = 0; j < prev.length; j++) {
    if (prev[j] === -1 || j === idx(t.c, t.r)) continue;
    const c = j % COLS, r = (j / COLS) | 0;
    anyFloor.push(j);
    for (const [dx, dy] of DIRS) {
      const cc = c + dx, rr = r + dy;
      if (!inGrid(cc, rr)) continue;
      if (grid[rr][cc] === SOFT) { softAdj.push(j); break; }
      for (const p of players) {
        if (p.alive && p.id !== bot.id) {
          const pt = tileOf(p);
          if (pt.c === cc && pt.r === rr) { enemyAdj.push(j); break; }
        }
      }
    }
  }
  const pool = (Math.random() < 0.45 && enemyAdj.length) ? enemyAdj
    : softAdj.length ? softAdj : anyFloor;
  if (pool.length) {
    const goal = pool[(Math.random() * pool.length) | 0];
    bot.path = pathFrom(prev, t.c, t.r, goal);
  } else bot.path = null;
  bot.decisionTimer = 0.6 + Math.random() * 1.0;
}

function botThink(bot, dt, danger) {
  bot.bombCooldown -= dt;
  bot.decisionTimer -= dt;
  if (!bot.alive) return;
  const t = tileOf(bot);
  const i0 = idx(t.c, t.r);
  const inDanger = !!(danger.bombLine[i0] || danger.lethal[i0]);
  if (inDanger) {
    bot.mode = 'flee';
    if (!bot.path || !bot.path.length || bot.path.some(s => danger.lethal[idx(s.c, s.r)])) {
      bot.path = fleePath(bot, danger);
    }
  } else if (bot.mode === 'flee') {
    bot.mode = 'roam';
    bot.path = null;
  }
  if (bot.mode === 'roam' && (!bot.path || !bot.path.length || bot.decisionTimer <= 0)) {
    decideRoam(bot, danger);
  }
  if (bot.path && bot.path.length) {
    const next = bot.path[0];
    if (blockedFor(bot, next.c, next.r) || danger.lethal[idx(next.c, next.r)]) {
      bot.path = null;
      bot.decisionTimer = 0;
      return;
    }
    const tx = (next.c + 0.5) * TILE, ty = (next.r + 0.5) * TILE;
    movePlayer(bot, dt, tx - bot.x, ty - bot.y);
    if (Math.abs(tx - bot.x) < 2 && Math.abs(ty - bot.y) < 2) {
      bot.x = tx; bot.y = ty; bot.path.shift();
    }
  }
}

/* ============================== game flow ============================== */
function checkRoundEnd() {
  const alive = players.filter(p => p.alive);
  if (alive.length > 1) return;
  const winner = alive.length === 1 ? alive[0] : null;
  if (winner) {
    winner.wins++;
    sfx.win();
    bannerTitle = winner.name + ' WINS THE ROUND';
    if (winner.wins >= MATCH_TARGET) {
      state = 'matchover';
      bannerTitle = winner.name + ' WINS THE MATCH!';
      bannerSub = 'press ENTER for a rematch';
    } else {
      state = 'roundover';
      bannerSub = 'next round starting...';
    }
  } else {
    state = 'roundover';
    bannerTitle = 'DRAW!'; bannerSub = 'next round starting...';
  }
  roundTimer = state === 'matchover' ? 1e9 : 3;
  setBanner(bannerTitle, bannerSub);
}

function update(dt) {
  time += dt;
  shake = Math.max(0, shake - dt * 14);
  if (state === 'menu') return;
  if (state === 'ready') {
    roundTimer -= dt;
    if (roundTimer <= 0) { state = 'playing'; hideBanner(); }
    return;
  }
  if (state === 'roundover' || state === 'matchover') {
    updateBlasts(dt);
    roundTimer -= dt;
    if (state === 'roundover' && roundTimer <= 0) newRound();
    return;
  }
  if (state !== 'playing' || paused) return;

  const danger = computeDanger();
  for (const p of players) {
    if (!p.alive) continue;
    if (p.isBot) botThink(p, dt, danger);
    else {
      const mvx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const mvy = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
      movePlayer(p, dt, mvx, mvy);
    }
  }
  updateBombs(dt);
  updateBlasts(dt);
  checkPowerups();
  checkDeaths();
  checkRoundEnd();
}

/* ============================== rendering ============================== */
function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawTileBase(c, r, cc, fill, hi, lo) {
  const x = cc * TILE, y = r * TILE;
  c.fillStyle = fill;
  c.fillRect(x, y, TILE, TILE);
  c.fillStyle = hi;
  c.fillRect(x, y, TILE, 4);
  c.fillStyle = lo;
  c.fillRect(x, y + TILE - 4, TILE, 4);
  c.fillStyle = lo;
  c.fillRect(x + TILE - 3, y + 4, 3, TILE - 8);
}

function render(ctx) {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    ctx.fillStyle = (c + r) % 2 === 0 ? '#1d222b' : '#20262f';
    ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const g = grid[r][c];
    const x = c * TILE, y = r * TILE;
    if (g === WALL) {
      drawTileBase(ctx, r, c, '#39404f', '#4d5568', '#262c38');
      ctx.fillStyle = '#2c323f';
      ctx.fillRect(x + 8, y + 10, TILE - 16, TILE - 20);
    } else if (g === SOFT) {
      drawTileBase(ctx, r, c, '#7c4f2a', '#96613a', '#5b3a1e');
      ctx.fillStyle = '#5b3a1e';
      for (let i = 1; i < 3; i++) ctx.fillRect(x + 4, y + i * (TILE / 3), TILE - 8, 3);
      ctx.fillRect(x + TILE / 2 - 1, y + 6, 3, TILE / 3 - 8);
      ctx.fillRect(x + TILE / 3, y + TILE / 3 + 8, 3, TILE / 3 - 8);
    }
  }
  for (const [i, pw] of powerups) {
    const c = i % COLS, r = (i / COLS) | 0;
    const x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
    const pulse = 1 + Math.sin(time * 5 + i) * 0.08;
    ctx.fillStyle = '#12151c';
    ctx.beginPath(); ctx.arc(x, y, 15 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = POWER_COLOR[pw];
    ctx.beginPath(); ctx.arc(x, y, 12 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#12151c';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(POWER_LABEL[pw], x, y + 1);
  }
  for (const b of bombs.values()) {
    const x = (b.c + 0.5) * TILE, y = (b.r + 0.5) * TILE;
    const pulse = 1 + Math.sin(time * 14) * 0.06 * (2 - b.fuse / BOMB_FUSE);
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
    ctx.fillStyle = Math.sin(time * 25) > 0 ? '#ffd23d' : '#ff5c3d';
    ctx.beginPath(); ctx.arc(x + 10, y - 18, 3 + Math.random() * 2, 0, Math.PI * 2); ctx.fill();
  }
  const alpha = blasts.length ? clamp(blasts[blasts.length - 1].t / FLAME_TIME, 0, 1) : 1;
  for (const bl of blasts) {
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
  for (const pt of particles) {
    ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
    ctx.globalAlpha = 1;
  }
  for (const p of players) if (p.alive) drawPlayer(ctx, p);
  ctx.restore();
}

function drawPlayer(ctx, p) {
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

/* ============================== input & DOM ============================== */
const keys = { up: false, down: false, left: false, right: false };
let canvas, ctx, elMenu, elBanner, elBannerTitle, elBannerSub, elHud;
let DPR = 1;

function setBanner(title, sub) {
  bannerTitle = title; bannerSub = sub;
  if (!elBannerTitle) return;
  elBannerTitle.textContent = title;
  elBannerSub.textContent = sub || '';
  elBanner.classList.remove('hidden');
}
function hideBanner() { if (elBanner) elBanner.classList.add('hidden'); }

function updateHUD() {
  if (!elHud) return;
  let html = '';
  for (const p of players) {
    const dot = `<span class="dot" style="background:${p.color}"></span>`;
    const cls = 'chip' + (p.alive ? ' alive' : '') + (p.wins >= MATCH_TARGET ? ' champ' : '');
    html += `<div class="${cls}">${dot}<span class="name">${p.name}</span><span class="wins">${p.wins}</span></div>`;
  }
  html += `<div class="chip info">first to ${MATCH_TARGET} &middot; [M] sound</div>`;
  elHud.innerHTML = html;
}

function startGame() {
  if (elMenu) elMenu.classList.add('hidden');
  newMatch();
}

function bindInput() {
  const keyMap = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  };
  window.addEventListener('keydown', e => {
    initAudio();
    if (keyMap[e.code]) { keys[keyMap[e.code]] = true; e.preventDefault(); }
    if (e.code === 'Space' && !e.repeat && state === 'playing' && !paused) {
      tryPlaceBomb(players[0]);
      e.preventDefault();
    }
    if (e.code === 'Enter' && !e.repeat) {
      if (state === 'menu') startGame();
      else if (state === 'matchover') { hideBanner(); newMatch(); }
    }
    if (e.code === 'KeyP' && (state === 'playing')) {
      paused = !paused;
      if (paused) setBanner('PAUSED', 'press P to resume');
      else hideBanner();
    }
    if (e.code === 'KeyM' && !e.repeat) muted = !muted;
  });
  window.addEventListener('keyup', e => { if (keyMap[e.code]) keys[keyMap[e.code]] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
}

let lastT = 0;
function frame(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
  lastT = t;
  update(dt);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  render(ctx);
  updateHUD();
  requestAnimationFrame(frame);
}

function boot() {
  canvas = document.getElementById('game');
  ctx = canvas.getContext('2d');
  DPR = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * DPR; canvas.height = H * DPR;
  elMenu = document.getElementById('menu');
  elBanner = document.getElementById('banner');
  elBannerTitle = document.getElementById('banner-title');
  elBannerSub = document.getElementById('banner-sub');
  elHud = document.getElementById('hud');
  document.getElementById('play-btn').addEventListener('click', () => { initAudio(); startGame(); });
  createPlayers();
  genMap();
  players.forEach((p, i) => placePlayerAtSpawn(p, SPAWNS[i]));
  bindInput();
  updateHUD();
  requestAnimationFrame(frame);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.getElementById('game')) {
  boot();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    newMatch, newRound, update, render,
    getState: () => state, getPlayers: () => players, getGrid: () => grid, getKeys: () => keys,
    getBombs: () => bombs, getBlasts: () => blasts,
    getExplosionsFired: () => explosionsFired, tryPlaceBomb, computeDanger,
    _internals: { idx, inGrid, genMap, tileOf, bfsGrid, fleePath, escapeExists, blockedFor, tryMoveAxis, movePlayer },
  };
}
