import { POWER } from './constants.js';

export const POWER_TYPES = {
  [POWER.BOMB]: {
    id: POWER.BOMB,
    label: 'B',
    color: '#ff8a3d',
    weight: 0.3,
    apply: p => { p.maxBombs = Math.min(6, p.maxBombs + 1); },
  },
  [POWER.FLAME]: {
    id: POWER.FLAME,
    label: 'F',
    color: '#ffd23d',
    weight: 0.3,
    apply: p => { p.range = Math.min(8, p.range + 1); },
  },
  [POWER.SPEED]: {
    id: POWER.SPEED,
    label: 'S',
    color: '#4de0c8',
    weight: 0.2,
    apply: p => { p.speedUps = Math.min(4, p.speedUps + 1); },
  },
  [POWER.KICK]: {
    id: POWER.KICK,
    label: 'K',
    color: '#d38bff',
    weight: 0.12,
    apply: p => { p.kick = true; },
  },
  [POWER.REMOTE]: {
    id: POWER.REMOTE,
    label: 'R',
    color: '#5ec8ff',
    weight: 0.08,
    apply: p => { p.remoteDetonator = true; },
  },
};

const ALL = Object.values(POWER_TYPES);

export function pickPowerType() {
  const roll = Math.random();
  let acc = 0;
  for (const pt of ALL) {
    acc += pt.weight;
    if (roll < acc) return pt;
  }
  return ALL[ALL.length - 1];
}
