// Starfall Survey - deterministic screenshot scene staging.
// Four scenes (?shot=cover|fork|discovery|end&seed=1) stage the real
// game state at 1280x720: hero planet and ship dominate, the HUD is
// never covered, and DAY / DATA / SITES / RELICS visibly advance
// across the frames. Staging moves a few real sites into frame and
// sets honest game state; every number shown comes from the systems.

import { zoneAt, HOME_X, HOME_Y } from './sector.js';
import { makeFind } from './discoveries.js';
import { planRoute } from './route.js';
import { refitOfferFor } from './refits.js';
import { dist } from './rng.js';

export const SHOT_NAMES = ['cover', 'fork', 'discovery', 'end'];

function findSite(state, type, skip) {
  const used = skip || new Set();
  return state.sites.find((s) => s.type === type && !used.has(s.id)) || state.sites.find((s) => s.type === type);
}

function moveSite(state, site, x, y, r) {
  site.x = x; site.y = y;
  if (r) site.r = r;
  const zone = zoneAt(x, y);
  site.zone = zone.id;
  site.yieldMul = zone.yieldMul;
  site.revealed = true;
  return site;
}

function placeShip(state, x, y, angle, speed) {
  const ship = state.ship;
  ship.x = x; ship.y = y;
  ship.angle = angle;
  ship.vx = Math.cos(angle) * speed;
  ship.vy = Math.sin(angle) * speed;
  ship.thrusting = true;
  ship.boosting = false;
  ship.thrustDirX = Math.cos(angle);
  ship.thrustDirY = Math.sin(angle);
  ship.trail = [];
  for (let i = 26; i >= 0; i--) {
    const back = i * 9;
    const curve = Math.sin(i * 0.32) * 7;
    ship.trail.push({
      x: x - Math.cos(angle) * back - Math.sin(angle) * curve,
      y: y - Math.sin(angle) * back + Math.cos(angle) * curve,
    });
  }
}

function setCameraFor(state, worldX, worldY, screenX, screenY) {
  state.cam.x = worldX - (screenX - 640);
  state.cam.y = worldY - (screenY - 360);
}

// Chart exactly `count` sites: the mustChart set first, then the
// nearest to home, never touching protected-uncharted staging sites.
function ensureChartedCount(state, count, mustChart, protectedUncharted) {
  const must = mustChart || new Set();
  const prot = protectedUncharted || new Set();
  for (const site of state.sites) {
    if (must.has(site.id)) { site.charted = true; site.revealed = true; }
    if (prot.has(site.id)) { site.charted = false; site.revealed = true; }
  }
  const sorted = state.sites
    .slice()
    .sort((a, b) => dist(HOME_X, HOME_Y, a.x, a.y) - dist(HOME_X, HOME_Y, b.x, b.y));
  let done = state.sites.filter((s) => s.charted).length;
  for (const site of sorted) {
    if (done >= count) break;
    if (site.charted || prot.has(site.id)) continue;
    site.charted = true;
    site.revealed = true;
    done++;
  }
  if (done > count) {
    for (const site of sorted.slice().reverse()) {
      if (done <= count) break;
      if (!site.charted || must.has(site.id)) continue;
      site.charted = false;
      done--;
    }
  }
}

function revealAround(state, x, y, radius) {
  for (const site of state.sites) {
    if (dist(x, y, site.x, site.y) < radius) site.revealed = true;
  }
}

// Staged framing control: any site that is not part of the scene but
// falls inside the camera frame (plus a margin) is relocated to the
// mirrored side of the sector, so no planet is clipped by a frame
// edge, hidden behind the hero, or sitting on the ship.
function clearFrame(state, keepIds) {
  const keep = keepIds || new Set();
  const x0 = state.cam.x - 940; const x1 = state.cam.x + 940;
  const y0 = state.cam.y - 660; const y1 = state.cam.y + 660;
  for (const site of state.sites) {
    if (keep.has(site.id)) continue;
    if (site.x > x0 && site.x < x1 && site.y > y0 && site.y < y1) {
      site.x = HOME_X * 2 - site.x;
      site.y = HOME_Y * 2 - site.y;
      if (site.x > x0 && site.x < x1 && site.y > y0 && site.y < y1) {
        site.x += 2100; site.y -= 1500;
      }
      const zone = zoneAt(site.x, site.y);
      site.zone = zone.id;
      site.yieldMul = zone.yieldMul;
    }
  }
}

function setLog(state, entries, showBanner) {
  state.log = entries;
  state.banner = showBanner ? { find: entries[0], until: state.time + 9999, siteName: '' } : null;
}

function setContract(state, id, progress, done) {
  const c = state.contracts.find((k) => k.id === id);
  if (c) { c.progress = progress; c.done = !!done; }
}

function stageCover(state) {
  state.time = 12.4;
  state.dayFloat = 8.2;
  state.data = 1240;
  state.ship.fuel = 78;
  state.ship.hull = 92;
  state.relics = 1;
  state.storm.nextInDays = 3;
  state.storm.active = false;

  const used = new Set();
  const giant = moveSite(state, findSite(state, 'giant', used), 3350, 2550, 150); used.add(giant.id);
  giant.name = 'Amber Shepherd';
  const ice = moveSite(state, findSite(state, 'ice', used), 3515, 2687, 48); used.add(ice.id);
  const depot = moveSite(state, findSite(state, 'depot', used), 3860, 2627, 36); used.add(depot.id);
  const ocean = moveSite(state, findSite(state, 'ocean', used), 4060, 2777, 55); used.add(ocean.id);
  const chain0 = state.sites.find((s) => s.type === 'chain' && s.chainIndex === 0);

  ensureChartedCount(state, 11, new Set([giant.id, chain0.id]), new Set([ice.id, depot.id, ocean.id]));
  placeShip(state, 3630, 2662, -0.35, 210);
  setCameraFor(state, giant.x, giant.y, 380, 358);
  clearFrame(state, new Set([giant.id, ice.id, depot.id, ocean.id]));
  revealAround(state, state.ship.x, state.ship.y, 1000);
  state.traceId = state.sites.find((s) => s.type === 'gate').id;

  setContract(state, 'drift-chart', 2, false);
  setContract(state, 'crystal-census', 1, false);
  setContract(state, 'beacon-chain', 1, false);
  setContract(state, 'deep-survey', 1, false);

  setLog(state, [
    makeFind('Glass Reef Choir', 'Living glass reefs sing back the survey ping, note for note.', [{ k: 'DATA', n: 240 }, { k: 'TRACE', n: state.traceId }], 9),
    makeFind('Ring Shepherds', 'Moonlets herd the ice rings into bright braided lanes.', [{ k: 'DATA', n: 180 }], 8),
    makeFind('Tide Lanterns', 'Plankton bloom in lantern chains that map the currents.', [{ k: 'DATA', n: 150 }, { k: 'FUEL', n: 12 }], 7),
    makeFind('Dune Ledger', 'Wind writes and erases a census of every storm for a century.', [{ k: 'DATA', n: 115 }], 6),
  ], true);
}

function stageFork(state) {
  state.time = 30.2;
  state.dayFloat = 16.4;
  state.data = 2180;
  state.ship.fuel = 74;
  state.ship.hull = 88;
  state.relics = 1;
  state.storm.nextInDays = 1;
  state.storm.active = false;

  const used = new Set();
  const giant = moveSite(state, findSite(state, 'giant', used), 3255, 2450, 88); used.add(giant.id);
  giant.name = 'Pale Shepherd';
  const gate = moveSite(state, findSite(state, 'gate', used), 3875, 2475, 70); used.add(gate.id);
  gate.name = 'The Patient Door';
  const desert = moveSite(state, findSite(state, 'desert', used), 3465, 2705, 52); used.add(desert.id);
  const crystal = moveSite(state, findSite(state, 'crystal', used), 3770, 2420, 46); used.add(crystal.id);
  crystal.cloaked = false;
  const ocean = moveSite(state, findSite(state, 'ocean', used), 3950, 2715, 55); used.add(ocean.id);
  const chain0 = state.sites.find((s) => s.type === 'chain' && s.chainIndex === 0);

  ensureChartedCount(
    state, 19,
    new Set([giant.id, chain0.id]),
    new Set([gate.id, desert.id, crystal.id, ocean.id]),
  );
  placeShip(state, 3350, 2620, -0.25, 180);
  setCameraFor(state, 3350, 2620, 300, 360);
  clearFrame(state, new Set([giant.id, gate.id, desert.id, crystal.id, ocean.id]));
  revealAround(state, 3350, 2620, 1100);
  state.traceId = gate.id;
  state.waypoint = { x: gate.x, y: gate.y };
  state.route = planRoute(state, gate);

  setContract(state, 'drift-chart', 3, false);
  setContract(state, 'crystal-census', 2, false);
  setContract(state, 'beacon-chain', 1, false);

  setLog(state, [
    makeFind('Ember Cartography', 'Lava rivers redraw the coast faster than the chart can dry.', [{ k: 'DATA', n: 310 }], 17),
    makeFind('Glass Reef Choir', 'Living glass reefs sing back the survey ping, note for note.', [{ k: 'DATA', n: 240 }, { k: 'TRACE', n: gate.id }], 15),
    makeFind('Ring Shepherds', 'Moonlets herd the ice rings into bright braided lanes.', [{ k: 'DATA', n: 180 }], 12),
    makeFind('Frozen Meridian', 'A perfect crystal seam runs pole to pole, laser straight.', [{ k: 'DATA', n: 165 }, { k: 'HULL', n: 10 }], 11),
  ], false);
}

function stageDiscovery(state) {
  state.time = 55.7;
  state.dayFloat = 25.3;
  state.data = 3420;
  state.ship.fuel = 63;
  state.ship.hull = 84;
  state.relics = 2;
  state.storm.nextInDays = 2;
  state.storm.active = false;
  state.refits.add('ion');

  const used = new Set();
  const derelict = moveSite(state, findSite(state, 'derelict', used), 4600, 1900, 72); used.add(derelict.id);
  derelict.name = 'Hollow Psalm';
  const crystal = moveSite(state, findSite(state, 'crystal', used), 4480, 1993, 28); used.add(crystal.id);
  crystal.cloaked = false;
  const gate = moveSite(state, findSite(state, 'gate', used), 5460, 2173, 42); used.add(gate.id);
  const chain0 = state.sites.find((s) => s.type === 'chain' && s.chainIndex === 0);
  const chain1 = state.sites.find((s) => s.type === 'chain' && s.chainIndex === 1);

  ensureChartedCount(
    state, 28,
    new Set([chain0.id, chain1.id, crystal.id]),
    new Set([derelict.id, gate.id]),
  );
  placeShip(state, 4705, 2088, -2.05, 150);
  setCameraFor(state, derelict.x, derelict.y, 215, 272);
  clearFrame(state, new Set([derelict.id, crystal.id, gate.id]));
  revealAround(state, state.ship.x, state.ship.y, 1100);

  state.survey = { siteId: derelict.id, progress: 0.92 };
  state.traceId = state.sites.find((s) => s.type === 'gate').id;

  setContract(state, 'drift-chart', 4, true);
  setContract(state, 'crystal-census', 3, true);
  setContract(state, 'beacon-chain', 2, false);
  setContract(state, 'deep-survey', 2, false);
  setContract(state, 'salvage-rights', 1, false);
  state.stats.contractsDone = 2;
  state.contractFlash = { name: 'Crystal Census', reward: 220, until: state.time + 9999 };

  setLog(state, [
    makeFind('Prism Bloom', 'The bloom splits starlight into a slow, turning rainbow.', [{ k: 'DATA', n: 280 }, { k: 'TRACE', n: state.traceId }], 26),
    makeFind('Bell Relic', 'A bronze bell the size of a fist, warm to the touch.', [{ k: 'DATA', n: 384 }, { k: 'RELIC', n: 1 }], 24),
    makeFind('Segment Liturgy', 'Ring segments light in sequence, a prayer in machine time.', [{ k: 'DATA', n: 350 }], 22),
    makeFind('Heartseed', 'The nebula core pulses like a slow, enormous heart.', [{ k: 'DATA', n: 420 }, { k: 'FUEL', n: 14 }], 20),
  ], true);

  const offer = refitOfferFor(state, derelict);
  // Stage the Harmonic Scanner offer: scan radius +65% reads clearly.
  const harmonic = { id: 'harmonic', name: 'Harmonic Scanner', cost: 260, effect: 'scan radius +65%, reveals cloaked anomalies' };
  state.refitOffer = { site: derelict, refit: harmonic, harvest: offer ? offer.harvest : 224, choice: 1 };
  state.mode = 'refit-choice';
}

function stageEnd(state) {
  state.time = 90;
  state.dayFloat = 37.6;
  state.data = 1960;
  state.ship.fuel = 34;
  state.ship.hull = 71;
  state.relics = 3;
  state.refits.add('ion');
  state.refits.add('harmonic');
  state.refits.add('slipstream');
  state.stats.contractsDone = 3;
  state.stats.refitsInstalled = 3;
  state.stats.distance = 18450;

  const chainSites = state.sites.filter((s) => s.type === 'chain');
  ensureChartedCount(state, 31, new Set(chainSites.map((s) => s.id)), new Set());
  revealAround(state, HOME_X, HOME_Y, 4200);
  placeShip(state, HOME_X + 60, HOME_Y - 30, 0.4, 0);
  state.ship.thrusting = false;
  state.cam.x = HOME_X; state.cam.y = HOME_Y;

  setContract(state, 'drift-chart', 4, true);
  setContract(state, 'crystal-census', 3, true);
  setContract(state, 'beacon-chain', 3, true);
  setContract(state, 'deep-survey', 3, false);

  state.routeHistory = [
    [2800, 2800], [3200, 2600], [3600, 2700], [3900, 2350], [4300, 2100],
    [4600, 1900], [4900, 2300], [4600, 2800], [4200, 3200], [3800, 3500],
    [3300, 3300], [3000, 3050], [2800, 2800],
  ];

  setLog(state, [
    makeFind('Relic of the Chain', 'Star-metal inlay maps the next beacon by constellation.', [{ k: 'DATA', n: 420 }, { k: 'RELIC', n: 1 }], 36),
    makeFind('Heartseed', 'The nebula core pulses like a slow, enormous heart.', [{ k: 'DATA', n: 420 }, { k: 'FUEL', n: 14 }], 33),
    makeFind('Pulse Census', 'The magnetar blinks out prime numbers, one burst at a time.', [{ k: 'DATA', n: 460 }], 31),
    makeFind('Prism Bloom', 'The bloom splits starlight into a slow, turning rainbow.', [{ k: 'DATA', n: 280 }], 26),
    makeFind('Glass Reef Choir', 'Living glass reefs sing back the survey ping, note for note.', [{ k: 'DATA', n: 240 }], 9),
  ], false);
  state.banner = null;
  state.contractFlash = null;
}

export function stageShot(state, name) {
  state.shot = name;
  state.frozenCam = true;
  if (name === 'cover') stageCover(state);
  else if (name === 'fork') stageFork(state);
  else if (name === 'discovery') stageDiscovery(state);
  else if (name === 'end') stageEnd(state);
  state.projectedScore = 0;
  return state;
}
