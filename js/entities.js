import { BOMB_FUSE, FLAME_TIME } from './constants.js';

export class Bomb {
  static SLIDE_STEP = 0.16;
  constructor({ c, r, owner, range }) {
    this.c = c;
    this.r = r;
    this.fromC = c;
    this.fromR = r;
    this.owner = owner;
    this.range = range;
    this.fuse = BOMB_FUSE;
    this.exploded = false;
    this.remote = false;
    this.dir = null;
    this.moveT = 0;
    this.ignoredBy = new Set([owner]);
  }
}

export class Blast {
  constructor(cells, owner) {
    this.cells = cells;
    this.owner = owner;
    this.t = FLAME_TIME;
  }
}
