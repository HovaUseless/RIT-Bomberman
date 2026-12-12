import { COLS, ROWS, TILE, WALL, SOFT, MATCH_TARGET, DIRS, ROSTER, SPAWNS, idx, inGrid } from './constants.js';
import { GameMap } from './map.js';
import { Player } from './player.js';
import { Bomb, Blast } from './entities.js';
import { BotBrain } from './bot-brain.js';
import { FLOOR } from './constants.js';

export class Game {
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
    const bomb = new Bomb({ c: t.c, r: t.r, owner: p.id, range: p.range });
    if (p.remoteDetonator) {
      bomb.remote = true;
      bomb.fuse = Infinity;
    }
    this.bombs.set(i, bomb);
    this.audio.play('place');
    return true;
  }
  bombButton(p) {
    const t = p.tile();
    const i = idx(t.c, t.r);
    const canPlace = !this.bombs.has(i) && this.countBombs(p) < p.maxBombs;
    if (canPlace) return this.tryPlaceBomb(p) ? 'placed' : 'none';
    if (p.remoteDetonator && this.hasRemoteBombs(p)) {
      this.detonateRemote(p);
      return 'detonated';
    }
    return 'none';
  }
  hasRemoteBombs(p) {
    for (const b of this.bombs.values()) {
      if (b.owner === p.id && b.remote) return true;
    }
    return false;
  }
  detonateRemote(p) {
    let n = 0;
    for (const b of this.bombs.values()) {
      if (b.owner === p.id && b.remote) {
        b.fuse = Math.min(b.fuse, 0.05);
        n++;
      }
    }
    if (n) this.audio.play('place');
    return n;
  }
  tryKick(p, cell, axis, sign) {
    const b = this.bombs.get(idx(cell.c, cell.r));
    if (!b || b.dir || b.exploded) return false;
    const dir = { dc: axis === 'x' ? sign : 0, dr: axis === 'y' ? sign : 0 };
    const nc = b.c + dir.dc, nr = b.r + dir.dr;
    if (!inGrid(nc, nr) || this.map.grid[nr][nc] !== FLOOR || this.bombs.has(idx(nc, nr))) return false;
    b.dir = dir;
    b.fromC = b.c;
    b.fromR = b.r;
    b.moveT = 0;
    return true;
  }
  advanceBomb(b) {
    const nc = b.c + b.dir.dc, nr = b.r + b.dir.dr;
    let stop = !inGrid(nc, nr) || this.map.grid[nr][nc] !== FLOOR || this.bombs.has(idx(nc, nr));
    if (!stop) {
      for (const p of this.players) {
        if (!p.alive) continue;
        const t = p.tile();
        if (t.c === nc && t.r === nr) { stop = true; break; }
      }
    }
    if (stop) {
      b.dir = null;
      b.fromC = b.c;
      b.fromR = b.r;
      b.moveT = 0;
      return;
    }
    this.bombs.delete(idx(b.c, b.r));
    b.fromC = b.c;
    b.fromR = b.r;
    b.c = nc;
    b.r = nr;
    this.bombs.set(idx(nc, nr), b);
  }
  updateBombs(dt) {
    const due = [];
    for (const b of this.bombs.values()) {
      if (b.dir) {
        b.moveT += dt / Bomb.SLIDE_STEP;
        while (b.moveT >= 1 && b.dir) {
          b.moveT -= 1;
          this.advanceBomb(b);
        }
        if (!b.dir) b.moveT = 0;
      }
      if (b.fuse !== Infinity) {
        b.fuse -= dt;
        if (b.fuse <= 0) due.push(b);
      }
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
