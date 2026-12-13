import { TILE, HALF, WALL, SOFT, EFFECT, idx, inGrid } from './constants.js';
import { POWER_TYPES } from './powerups.js';
import { CollisionPolicy, FusePolicy, BombPolicy } from './policies.js';

const LIMITS = { bombs: 6, range: 8, speedUps: 4 };

export class Player {
  #caps;
  constructor({ id, name, color, dark, isBot, policies = {} }) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.dark = dark;
    this.isBot = isBot;
    this.collisionPolicy = policies.collision ?? new CollisionPolicy();
    this.fusePolicy = policies.fuse ?? new FusePolicy();
    this.bombPolicy = policies.bomb ?? new BombPolicy();
    this.wins = 0;
    this.reset(0, 0);
  }
  reset(x, y) {
    this.x = x; this.y = y;
    this.alive = true;
    this.maxBombs = 1;
    this.range = 2;
    this.speedUps = 0;
    this.#caps = new Set();
    this.effects = [];
    this.remoteArmT = -1e9;
    this.faceX = 1; this.faceY = 0;
    this.walkT = 0;
    this.path = null;
    this.mode = 'roam';
    this.bombCooldown = 1.2 + Math.random();
    this.decisionTimer = 0;
    this.killedBy = undefined;
  }
  can(cap) {
    return this.#caps.has(cap);
  }
  grantCapability(cap) {
    this.#caps.add(cap);
  }
  addEffect(type, duration) {
    const e = this.effects.find(e => e.type === type);
    if (e) e.t = Math.max(e.t, duration);
    else this.effects.push({ type, t: duration });
  }
  hasEffect(type) {
    return this.effects.some(e => e.type === type);
  }
  updateEffects(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      this.effects[i].t -= dt;
      if (this.effects[i].t <= 0) this.effects.splice(i, 1);
    }
  }
  addBombCapacity() {
    this.maxBombs = Math.min(LIMITS.bombs, this.maxBombs + 1);
  }
  addFlameRange() {
    this.range = Math.min(LIMITS.range, this.range + 1);
  }
  addSpeed() {
    this.speedUps = Math.min(LIMITS.speedUps, this.speedUps + 1);
  }
  get speed() {
    const slow = this.hasEffect(EFFECT.SLOW) ? 0.5 : 1;
    return 150 * (1 + 0.12 * this.speedUps) * slow;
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
      const s = Math.sign(d);
      const dir = axis === 'x' ? { dc: s, dr: 0 } : { dc: 0, dr: s };
      game.respondBlocked(this, blocked, dir);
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
  applyPower(id) {
    POWER_TYPES[id].apply(this);
  }
}
