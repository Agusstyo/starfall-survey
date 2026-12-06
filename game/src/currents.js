// Starfall Survey - star-current bands, flow field, carry physics.
// Three named currents cross the sector as luminous bands. Inside a band
// the ship is carried for free; thrusting against the flow costs extra
// fuel. The fork mechanic (route.js) prices a RIDE course along these.

import { segmentDistance, clamp } from './rng.js';

export const CURRENTS = [
  {
    id: 'drift',
    name: 'the Drift',
    color: '#3ce8c3',
    width: 330,
    speed: 135,
    path: [[300, 4050], [1400, 3450], [2500, 3050], [3600, 2600], [4600, 2050], [5350, 1500]],
  },
  {
    id: 'ember',
    name: 'Ember Flow',
    color: '#ffb03c',
    width: 300,
    speed: 125,
    path: [[700, 700], [1800, 1350], [3000, 1750], [4200, 1450], [5200, 950]],
  },
  {
    id: 'gyre',
    name: 'Silent Gyre',
    color: '#8fb7ff',
    width: 310,
    speed: 145,
    path: [[3300, 450], [4400, 700], [5150, 1450], [5050, 2500], [4500, 3300]],
  },
];

export function currentById(state, id) {
  return state.currents.find((c) => c.id === id) || null;
}

export function buildCurrents() {
  return CURRENTS.map((c) => {
    const segments = [];
    let total = 0;
    for (let i = 0; i < c.path.length - 1; i++) {
      const [ax, ay] = c.path[i];
      const [bx, by] = c.path[i + 1];
      const len = Math.hypot(bx - ax, by - ay);
      segments.push({ ax, ay, bx, by, len, start: total, dx: (bx - ax) / len, dy: (by - ay) / len });
      total += len;
    }
    return { ...c, segments, totalLen: total };
  });
}

export function nearestOnCurrent(current, x, y) {
  let best = null;
  for (const seg of current.segments) {
    const hit = segmentDistance(x, y, seg.ax, seg.ay, seg.bx, seg.by);
    if (!best || hit.d < best.d) {
      best = { d: hit.d, cx: hit.cx, cy: hit.cy, dx: seg.dx, dy: seg.dy, along: seg.start + seg.len * hit.t };
    }
  }
  return best;
}

// The carry field: strongest current influence at a point, as a velocity
// vector plus the band name and a 0..1 strength falloff across the band.
export function currentCarryAt(state, x, y) {
  let best = null;
  for (const current of state.currents) {
    const near = nearestOnCurrent(current, x, y);
    const half = current.width / 2;
    if (near.d > half) continue;
    const strength = Math.cos((near.d / half) * Math.PI * 0.5);
    const speedMul = state.refits.has('slipstream') ? 1.3 : 1;
    const vx = near.dx * current.speed * strength * speedMul;
    const vy = near.dy * current.speed * strength * speedMul;
    if (!best || strength > best.strength) {
      best = { vx, vy, name: current.name, id: current.id, strength, speed: current.speed * strength * speedMul };
    }
  }
  return best;
}

export function nearestCurrentJoin(state, x, y) {
  let best = null;
  for (const current of state.currents) {
    const near = nearestOnCurrent(current, x, y);
    if (!best || near.d < best.d) {
      best = { current, d: near.d, cx: near.cx, cy: near.cy, along: near.along };
    }
  }
  return best;
}

// Points along a current between two along-distances, for course lines.
export function currentPathPoints(current, fromAlong, toAlong) {
  const pts = [];
  const lo = Math.min(fromAlong, toAlong);
  const hi = Math.max(fromAlong, toAlong);
  const pointAt = (along) => {
    const a = clamp(along, 0, current.totalLen);
    for (const seg of current.segments) {
      if (a <= seg.start + seg.len) {
        const t = seg.len === 0 ? 0 : (a - seg.start) / seg.len;
        return [seg.ax + (seg.bx - seg.ax) * t, seg.ay + (seg.by - seg.ay) * t];
      }
    }
    const last = current.path[current.path.length - 1];
    return [last[0], last[1]];
  };
  pts.push(pointAt(fromAlong));
  const step = 220;
  const dir = toAlong >= fromAlong ? 1 : -1;
  for (let a = fromAlong + dir * step; dir > 0 ? a < hi : a > lo; a += dir * step) {
    pts.push(pointAt(a));
  }
  pts.push(pointAt(toAlong));
  return pts;
}
