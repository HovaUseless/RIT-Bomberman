export const COLS = 15, ROWS = 13, TILE = 48;
export const W = COLS * TILE, H = ROWS * TILE;
export const FLOOR = 0, WALL = 1, SOFT = 2;
export const POWER = { BOMB: 1, FLAME: 2, SPEED: 3, KICK: 4, REMOTE: 5, PUNCH: 6, PIERCE: 7, MINE: 8, SKULL: 9 };
export const CAP = { KICK: 'kick', REMOTE: 'remote', PUNCH: 'punch', PIERCE: 'pierce', MINE: 'mine' };
export const EFFECT = { SLOW: 'slow' };
export const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
export const BOMB_FUSE = 2.4, FLAME_TIME = 0.55, MINE_FUSE = 30, SLOW_TIME = 6;
export const HALF = TILE * 0.34;
export const MATCH_TARGET = 5;
export const idx = (c, r) => r * COLS + c;
export const inGrid = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const SPAWNS = [[1, 1], [COLS - 2, ROWS - 2], [1, ROWS - 2], [COLS - 2, 1]];
export const ROSTER = [
  { name: 'YOU', color: '#f2f2f2', dark: '#9aa0ad', isBot: false },
  { name: 'RUBY', color: '#e6484f', dark: '#8e2226', isBot: true },
  { name: 'AZURE', color: '#4f8df5', dark: '#22498f', isBot: true },
  { name: 'MOSS', color: '#43c05c', dark: '#1f6b31', isBot: true },
];
