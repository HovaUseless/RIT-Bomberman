import { BOMB_FUSE, DIRS, SOFT, WALL, CAP, idx, inGrid } from './constants.js';

export class CollisionPolicy {
  onBlocked(player, cell, dir, game) {
    if (player.can(CAP.KICK) && game.tryKick(player, cell, dir)) return 'kick';
    return 'block';
  }
}

export class FusePolicy {
  fuse(player) {
    return player.can(CAP.REMOTE) ? Infinity : BOMB_FUSE;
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
          break;
        }
        cells.push({ c, r });
        const other = game.bombs.get(idx(c, r));
        if (other) chain.push({ bomb: other, fuse: 0.06 });
      }
    }
    return { cells, chain };
  }
}
