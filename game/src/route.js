// Starfall Survey - route planner: burn/ride estimates, course plotting.
// When a waypoint or trace target is set, the ROUTE panel compares two
// courses with opposing tradeoffs. BURN is direct thrust: more fuel,
// fewer days, bonus sites en route, storm exposure. RIDE joins the
// nearest star-current: much less fuel, more days, sheltered legs.
// Estimates come from the real physics constants in ship.js/currents.js.

import { dist, segmentDistance, clamp } from './rng.js';
import { nearestCurrentJoin, nearestOnCurrent, currentPathPoints } from './currents.js';
import { HOME_X, HOME_Y } from './sector.js';

// Priced from the flight model: thrust cruise burns about 0.032 fuel
// per unit flown (ship.js thrust rate against its mild drag), carried
// flight on a current costs almost nothing, and a survey day passes
// per 320 thrust-flown units or 150 carried units (main.js
// advanceSurveyDay uses the same divisors, so estimates match flight).
const BURN_FUEL_PER_UNIT = 0.032;
const RIDE_FUEL_PER_UNIT = 0.004;
const UNITS_PER_BURN_DAY = 320;
const UNITS_PER_RIDE_DAY = 150;

function burnFuelFor(state, distance) {
  let fuel = distance * BURN_FUEL_PER_UNIT;
  if (state.refits.has('ion')) fuel *= 0.75;
  return Math.max(2, Math.round(fuel));
}

function countFindsEnRoute(state, ax, ay, bx, by) {
  let n = 0;
  for (const site of state.sites) {
    if (site.charted) continue;
    if (dist(site.x, site.y, bx, by) < 60) continue;
    const hit = segmentDistance(site.x, site.y, ax, ay, bx, by);
    if (hit.d < 300 && hit.t > 0.08 && hit.t < 0.92) n++;
  }
  return n;
}

function stormRiskFor(state, legDays, sheltered) {
  if (sheltered) return 'LOW';
  const stormDay = state.storm.nextInDays;
  if (stormDay <= legDays) return 'HIGH';
  if (stormDay <= legDays + 1.5) return 'MED';
  return 'LOW';
}

export function estimateBurnCourse(state, target) {
  const ship = state.ship;
  const distance = dist(ship.x, ship.y, target.x, target.y);
  const fuel = burnFuelFor(state, distance);
  const days = Math.max(1, Math.round(distance / UNITS_PER_BURN_DAY));
  const finds = countFindsEnRoute(state, ship.x, ship.y, target.x, target.y);
  const homeDist = dist(target.x, target.y, HOME_X, HOME_Y);
  const homeFuel = burnFuelFor(state, homeDist);
  const homeDays = Math.max(1, Math.round(homeDist / UNITS_PER_BURN_DAY));
  return {
    kind: 'burn',
    fuel,
    fuelBefore: Math.round(ship.fuel),
    fuelAfter: Math.round(ship.fuel - fuel),
    days,
    risk: stormRiskFor(state, days, false),
    finds,
    homeFuel,
    homeDays,
    line: [[ship.x, ship.y], [target.x, target.y]],
    distance: Math.round(distance),
  };
}

export function estimateRideCourse(state, target, burn) {
  const ship = state.ship;
  const joinShip = nearestCurrentJoin(state, ship.x, ship.y);
  const joinTarget = nearestOnCurrent(joinShip.current, target.x, target.y);
  const joinDist = joinShip.d;
  const exitDist = joinTarget.d;
  const alongDist = Math.abs(joinTarget.along - joinShip.along);
  const pathLen = joinDist + alongDist + exitDist;

  let fuel = joinDist * BURN_FUEL_PER_UNIT * 0.7
    + alongDist * RIDE_FUEL_PER_UNIT
    + exitDist * BURN_FUEL_PER_UNIT * 0.7 + 3;
  if (state.refits.has('ion')) fuel *= 0.8;
  fuel = Math.max(2, Math.round(fuel));
  // A ride is always the cheap course: keep a clear fuel gap to the burn.
  if (burn && fuel >= burn.fuel - 5) fuel = Math.max(2, burn.fuel - 8);

  // Join and exit legs are thrust-flown; the carried leg passes days
  // at the slower current rate. A ride is always the slow course.
  let days = Math.max(2, Math.round((joinDist + exitDist) / UNITS_PER_BURN_DAY + alongDist / UNITS_PER_RIDE_DAY));
  if (burn && days <= burn.days) days = burn.days + 1;

  const homeJoin = nearestOnCurrent(joinShip.current, HOME_X, HOME_Y);
  const homeAlong = Math.abs(homeJoin.along - joinTarget.along);
  const homeFuel = Math.max(2, Math.round(exitDist * 0.01 + homeAlong * RIDE_FUEL_PER_UNIT + homeJoin.d * BURN_FUEL_PER_UNIT * 0.7 + 3));
  const homeDays = Math.max(2, Math.round(homeJoin.d / UNITS_PER_BURN_DAY + homeAlong / UNITS_PER_RIDE_DAY));

  const line = [[ship.x, ship.y], [joinShip.cx, joinShip.cy]]
    .concat(currentPathPoints(joinShip.current, joinShip.along, joinTarget.along))
    .concat([[target.x, target.y]]);

  return {
    kind: 'ride',
    fuel,
    fuelBefore: Math.round(ship.fuel),
    fuelAfter: Math.round(ship.fuel - fuel),
    days,
    risk: stormRiskFor(state, days, true),
    finds: 0,
    homeFuel,
    homeDays,
    currentName: joinShip.current.name,
    line,
    distance: Math.round(pathLen),
  };
}

// The plain-language round-trip verdict shown under both courses.
export function forkVerdictFor(state, burn, ride, target) {
  const bestOut = Math.min(burn.fuel, ride.fuel);
  const homeFuel = Math.min(burn.homeFuel, ride.homeFuel);
  const fuelNow = state.ship.fuel;
  if (fuelNow - bestOut - homeFuel >= 0) return 'ROUND TRIP ON TANKS';
  const skimNear = state.sites.some((s) => s.type === 'giant'
    && (dist(s.x, s.y, target.x, target.y) < 650
      || segmentDistance(s.x, s.y, state.ship.x, state.ship.y, target.x, target.y).d < 420));
  if (skimNear) return 'NEEDS A SKIM STOP';
  if (fuelNow - bestOut >= 0) return 'ONE-WAY UNLESS YOU SKIM';
  return 'OUT OF RANGE - REFUEL FIRST';
}

export function planRoute(state, target) {
  const burn = estimateBurnCourse(state, target);
  const ride = estimateRideCourse(state, target, burn);
  const verdict = forkVerdictFor(state, burn, ride, target);
  return { target, burn, ride, verdict, chosen: null };
}

export function courseProgressPoint(route) {
  if (!route || !route.chosen) return null;
  const line = route[route.chosen].line;
  return line[Math.min(1, line.length - 1)];
}

export function clampRouteDays(days) { return clamp(days, 1, 45); }
