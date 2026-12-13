import { BOMB_FUSE, MINE_FUSE, DIRS, SOFT, WALL, CAP, idx, inGrid } from './constants.js';

export class CollisionPolicy {
  onBlocked(player, cell, dir, game) {
    if (player.can(CAP.PUNCH) && game.canPunch(player, cell, dir)) return 'punch';
    if (player.can(CAP.KICK) && game.canKick(player, cell, dir)) return 'kick';
    return 'block';
  }
}

export class FusePolicy {
  fuse(player) {
    if (player.can(CAP.REMOTE)) return Infinity;
    if (player.can(CAP.MINE)) return MINE_FUSE;
    return BOMB_FUSE;
  }
}

export class BombPolicy {
  update(bomb, game, dt) {
    if (bomb.mine) {
      for (const q of game.players) {
        if (!q.alive || q.id === bomb.owner) continue;
        const t = q.tile();
        if (Math.abs(t.c - bomb.c) <= 1 && Math.abs(t.r - bomb.r) <= 1) {
          bomb.fuse = Math.min(bomb.fuse, 0.05);
          break;
        }
      }
    }
    if (bomb.fuse !== Infinity) {
      bomb.fuse -= dt;
      return bomb.fuse <= 0;
    }
    return false;
  }
}

export class BlastPolicy {
  propagate(bomb, game) {
    const cells = [{ c: bomb.c, r: bomb.r }];
    const chain = [];
    for (const [dx, dy] of DIRS) {
      for (let i = 1; i <= bomb.range; i++) {
        const c = bomb.c + dx * i, r = bomb.r + dy * i;
        if (!inGrid(c, r) || game.map.grid[r][c] === WALL) break;
        if (game.map.grid[r][c] === SOFT) {
          cells.push({ c, r });
          if (!bomb.pierce) break;
          continue;
        }
        cells.push({ c, r });
        const other = game.bombs.get(idx(c, r));
        if (other) chain.push({ bomb: other, fuse: 0.06 });
      }
    }
    return { cells, chain };
  }
}
