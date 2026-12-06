// Starfall Survey - ship physics, fuel, hull, damage.
// Newtonian thrust: drifting is free, thrust, boost, brake, and scan burn
// fuel. Star-currents carry the ship; fighting the flow costs extra.

import { clamp, len, dist } from './rng.js';
import { currentCarryAt } from './currents.js';
import { HOME_X, HOME_Y } from './sector.js';

export const SHIP_TUNING = {
  thrustAccel: 250,
  boostMul: 1.95,
  maxSpeed: 430,
  thrustFuelPerSec: 6.5,
  boostFuelPerSec: 16,
  dragPerSec: 0.1,
  brakeFuelPerSec: 2.6,
  brakeDamping: 2.6,
  scanFuelCost: 3,
  againstFlowMul: 1.6,
  stormDamagePerSec: 5.5,
  skimRate: 10,
  skimRateCryo: 18,
};

export function createShip() {
  return {
    x: HOME_X + 150, y: HOME_Y + 40,
    vx: 0, vy: 0,
    angle: -0.4,
    fuel: 100, maxFuel: 100,
    hull: 100, maxHull: 100,
    thrusting: false, boosting: false, braking: false,
    thrustDirX: 0, thrustDirY: 0,
    trail: [],
    skimGlow: 0,
    inCurrent: null,
    sheltered: false,
    distanceFlown: 0,
  };
}

export function thrustFuelRate(state, boosting) {
  let rate = boosting ? SHIP_TUNING.boostFuelPerSec : SHIP_TUNING.thrustFuelPerSec;
  if (state.refits.has('ion')) rate *= 0.75;
  return rate;
}

// A planet's lee shelters the ship: close to any solid world the storm
// cannot reach. Riding a current also shelters.
export function shelteredAt(state, x, y) {
  for (const site of state.sites) {
    if (site.type === 'depot' || site.type === 'chain') continue;
    if (dist(x, y, site.x, site.y) < site.r * 2.1 + 40) return true;
  }
  return false;
}

export function stepShip(state, dt, input) {
  const ship = state.ship;
  const carry = currentCarryAt(state, ship.x, ship.y);
  ship.inCurrent = carry && carry.strength > 0.25 ? carry : null;
  ship.sheltered = shelteredAt(state, ship.x, ship.y) || !!ship.inCurrent;

  let tx = 0; let ty = 0;
  if (input.left) tx -= 1;
  if (input.right) tx += 1;
  if (input.up) ty -= 1;
  if (input.down) ty += 1;
  const tl = len(tx, ty);
  ship.thrusting = tl > 0 && ship.fuel > 0;
  ship.boosting = ship.thrusting && input.boost;
  ship.braking = !!input.brake && ship.fuel > 0;
  ship.thrustDirX = tl > 0 ? tx / tl : 0;
  ship.thrustDirY = tl > 0 ? ty / tl : 0;

  if (ship.thrusting) {
    const accel = SHIP_TUNING.thrustAccel * (ship.boosting ? SHIP_TUNING.boostMul : 1);
    ship.vx += ship.thrustDirX * accel * dt;
    ship.vy += ship.thrustDirY * accel * dt;
    let rate = thrustFuelRate(state, ship.boosting);
    if (carry) {
      const against = -(ship.thrustDirX * carry.vx + ship.thrustDirY * carry.vy);
      if (against > 0) rate *= SHIP_TUNING.againstFlowMul;
    }
    ship.fuel = clamp(ship.fuel - rate * dt, 0, ship.maxFuel);
    ship.angle = Math.atan2(ship.thrustDirY, ship.thrustDirX);
  }

  if (ship.braking) {
    const damp = Math.max(0, 1 - SHIP_TUNING.brakeDamping * dt);
    ship.vx *= damp; ship.vy *= damp;
    ship.fuel = clamp(ship.fuel - SHIP_TUNING.brakeFuelPerSec * dt, 0, ship.maxFuel);
  }

  // Current carry: blend ship velocity toward the flow while inside a band.
  if (carry && carry.strength > 0.05) {
    const blend = clamp(dt * 1.6 * carry.strength, 0, 1);
    ship.vx += (carry.vx - ship.vx) * blend * 0.55;
    ship.vy += (carry.vy - ship.vy) * blend * 0.55;
    ship.x += carry.vx * dt * 0.45;
    ship.y += carry.vy * dt * 0.45;
  }

  // Mild drag: drifting stays free, but holding cruise speed takes
  // periodic thrust, which is what the route estimates price in.
  const dragKeep = Math.max(0, 1 - SHIP_TUNING.dragPerSec * dt);
  ship.vx *= dragKeep; ship.vy *= dragKeep;

  const sp = len(ship.vx, ship.vy);
  if (sp > SHIP_TUNING.maxSpeed) {
    ship.vx = ship.vx / sp * SHIP_TUNING.maxSpeed;
    ship.vy = ship.vy / sp * SHIP_TUNING.maxSpeed;
  }
  if (!ship.thrusting && sp > 12) {
    ship.angle = Math.atan2(ship.vy, ship.vx);
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.distanceFlown += sp * dt;
  ship.x = clamp(ship.x, 60, 5540);
  ship.y = clamp(ship.y, 60, 5540);

  // Trail for the renderer: a fading ribbon behind the ship.
  ship.trail.push({ x: ship.x, y: ship.y });
  if (ship.trail.length > 42) ship.trail.shift();

  // Gas-giant skimming: fast passes through the upper atmosphere scoop fuel.
  ship.skimGlow = Math.max(0, ship.skimGlow - dt * 2);
  if (sp > 110) {
    for (const site of state.sites) {
      if (site.type !== 'giant') continue;
      const d = dist(ship.x, ship.y, site.x, site.y);
      if (d < site.r + 85 && d > site.r * 0.55) {
        const rate = state.refits.has('cryo') ? SHIP_TUNING.skimRateCryo : SHIP_TUNING.skimRate;
        const gained = Math.min(rate * dt, ship.maxFuel - ship.fuel);
        if (gained > 0) {
          ship.fuel += gained;
          state.stats.fuelSkimmed += gained;
          ship.skimGlow = 1;
        }
      }
    }
  }

  // Depot pods top up fuel on a close pass.
  for (const site of state.sites) {
    if (site.type !== 'depot' || site.charted) continue;
    if (dist(ship.x, ship.y, site.x, site.y) < 70) {
      ship.fuel = clamp(ship.fuel + 26, 0, ship.maxFuel);
      site.charted = true;
      site.revealed = true;
      state.pendingDepot = site;
    }
  }
}

export function applyStormDamage(state, dt) {
  const ship = state.ship;
  if (!state.storm.active || ship.sheltered) return 0;
  let rate = SHIP_TUNING.stormDamagePerSec;
  if (state.refits.has('carapace')) rate *= 0.5;
  const dmg = rate * dt;
  ship.hull = clamp(ship.hull - dmg, 0, ship.maxHull);
  return dmg;
}

export function nearHome(state, radius) {
  return dist(state.ship.x, state.ship.y, HOME_X, HOME_Y) < (radius || 150);
}
