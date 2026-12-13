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
    this.mine = false;
    this.pierce = false;
    this.hop = false;
    this.dir = null;
    this.moveT = 0;
    this.ignoredBy = new Set([owner]);
  }
  slide(dir) {
    this.hop = false;
    this.dir = dir;
    this.fromC = this.c;
    this.fromR = this.r;
    this.moveT = 0;
  }
  rest() {
    this.dir = null;
    this.fromC = this.c;
    this.fromR = this.r;
    this.moveT = 0;
  }
  stepTo(c, r) {
    this.fromC = this.c;
    this.fromR = this.r;
    this.c = c;
    this.r = r;
  }
}

export class Blast {
  constructor(cells, owner) {
    this.cells = cells;
    this.owner = owner;
    this.t = FLAME_TIME;
  }
}
