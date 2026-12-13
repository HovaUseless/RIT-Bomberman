import { POWER, CAP, EFFECT, SLOW_TIME } from './constants.js';

export const POWER_TYPES = {
  [POWER.BOMB]: {
    id: POWER.BOMB,
    label: 'B',
    color: '#ff8a3d',
    weight: 0.22,
    apply: p => p.addBombCapacity(),
  },
  [POWER.FLAME]: {
    id: POWER.FLAME,
    label: 'F',
    color: '#ffd23d',
    weight: 0.22,
    apply: p => p.addFlameRange(),
  },
  [POWER.SPEED]: {
    id: POWER.SPEED,
    label: 'S',
    color: '#4de0c8',
    weight: 0.15,
    apply: p => p.addSpeed(),
  },
  [POWER.KICK]: {
    id: POWER.KICK,
    label: 'K',
    color: '#d38bff',
    weight: 0.09,
    apply: p => p.grantCapability(CAP.KICK),
  },
  [POWER.REMOTE]: {
    id: POWER.REMOTE,
    label: 'R',
    color: '#5ec8ff',
    weight: 0.07,
    apply: p => p.grantCapability(CAP.REMOTE),
  },
  [POWER.PUNCH]: {
    id: POWER.PUNCH,
    label: 'P',
    color: '#ff7ab8',
    weight: 0.08,
    apply: p => p.grantCapability(CAP.PUNCH),
  },
  [POWER.PIERCE]: {
    id: POWER.PIERCE,
    label: 'I',
    color: '#c8ff4d',
    weight: 0.07,
    apply: p => p.grantCapability(CAP.PIERCE),
  },
  [POWER.MINE]: {
    id: POWER.MINE,
    label: 'M',
    color: '#caa64d',
    weight: 0.05,
    apply: p => p.grantCapability(CAP.MINE),
  },
  [POWER.SKULL]: {
    id: POWER.SKULL,
    label: 'X',
    color: '#9aa0ad',
    weight: 0.05,
    apply: p => p.addEffect(EFFECT.SLOW, SLOW_TIME),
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
