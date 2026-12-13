import { COLS, TILE, WALL, SOFT, DIRS, CAP, idx, inGrid } from './constants.js';

export class BotBrain {
  update(p, dt, game) {
    p.bombCooldown -= dt;
    p.decisionTimer -= dt;
    if (!p.alive) return;
    const danger = game.danger;
    if (p.can(CAP.REMOTE) && game.hasRemoteBombs(p) && game.time - p.remoteArmT > 2.5) {
      const t = p.tile();
      const i0 = idx(t.c, t.r);
      if (!danger.bombLine[i0] && !danger.lethal[i0]) {
        game.detonateRemote(p);
        p.bombCooldown = Math.max(p.bombCooldown, 0.6);
      }
    }
    const t = p.tile();
    const i0 = idx(t.c, t.r);
    const inDanger = !!(danger.bombLine[i0] || danger.lethal[i0]);
    if (inDanger) {
      p.mode = 'flee';
      if (!p.path || !p.path.length || p.path.some(s => danger.lethal[idx(s.c, s.r)])) {
        p.path = game.map.fleePath(p, danger);
      }
      if (!p.path && game.hasRemoteBombs(p)) {
        game.detonateRemote(p);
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
    if (p.can(CAP.REMOTE) && game.hasRemoteBombs(p) && game.countBombs(p) >= p.maxBombs) {
      const i0 = idx(t.c, t.r);
      if (!danger.bombLine[i0] && !danger.lethal[i0] && Math.random() < 0.4) {
        game.detonateRemote(p);
        p.bombCooldown = 0.6 + Math.random() * 0.6;
        return;
      }
    }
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
      const remoteLike = p.can(CAP.REMOTE) || p.can(CAP.MINE);
      const canEscape = !remoteLike || game.map.escapeExists(p, danger);
      if (target && canEscape) {
        game.tryPlaceBomb(p);
        if (p.can(CAP.REMOTE)) p.remoteArmT = game.time;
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
