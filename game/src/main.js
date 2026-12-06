// Starfall Survey - boot, loop, state machine, wiring.
// Newtonian survey flight from a home beacon into a seeded sector of
// 47 sites. Scan to reveal, hold in survey rings to chart worlds, plot
// BURN or RIDE courses on the star-currents, spend unbanked DATA on
// refits at derelicts, and dock at home to bank the haul before day 45.

import { makeRng, clamp, dist, len } from './rng.js';
import { generateSector, surveyRadiusFor, HOME_X, HOME_Y } from './sector.js';
import { buildCurrents, nearestCurrentJoin } from './currents.js';
import { createShip, stepShip, applyStormDamage, nearHome, SHIP_TUNING } from './ship.js';
import { createInput } from './input.js';
import { rollSurveyFinds, applyFinds } from './discoveries.js';
import { initContracts, updateContractsForSite, payContract, chainNextSite } from './contracts.js';
import { installRefit, refitOfferFor, scanRadiusFor, refitById } from './refits.js';
import { planRoute } from './route.js';
import { drawWorld, screenToWorld } from './render.js';
import { drawHud, refreshHudRects } from './hud.js';
import { stageShot, SHOT_NAMES } from './shots.js';
import * as sfx from './audio.js';

const SURVEY_HOLD_SECONDS = 1.6;
const MAX_DAY = 45;

export function createState(seed) {
  const sector = generateSector(seed);
  const state = {
    seed,
    time: 0,
    dayFloat: 0,
    mode: 'play',
    sites: sector.sites,
    asteroids: sector.asteroids,
    nebulae: sector.nebulae,
    currents: buildCurrents(),
    ship: createShip(),
    cam: { x: HOME_X, y: HOME_Y },
    data: 0,
    banked: 0,
    relics: 0,
    log: [],
    banner: null,
    contractFlash: null,
    contracts: initContracts(),
    refits: new Set(),
    refitOffer: null,
    refitBayOpen: false,
    waypoint: null,
    traceId: null,
    route: null,
    routeRefresh: 0,
    scan: { active: false, x: 0, y: 0, r: 0, max: 520 },
    survey: { siteId: null, progress: 0 },
    storm: { nextInDays: 4, active: false, activeFor: 0 },
    stats: { finds: 0, contractsDone: 0, refitsInstalled: 0, fuelSkimmed: 0, distance: 0 },
    routeHistory: [[HOME_X, HOME_Y]],
    lastHistoryPoint: { x: HOME_X, y: HOME_Y },
    projectedScore: 0,
    end: null,
    shot: null,
    frozenCam: false,
    strandedFor: 0,
    rngFinds: makeRng(seed, 'finds'),
    pendingDepot: null,
    demo: null,
  };
  // The home neighborhood starts revealed so the first minutes teach scan.
  for (const site of state.sites) {
    if (dist(site.x, site.y, HOME_X, HOME_Y) < 620) site.revealed = true;
  }
  return state;
}

export function chartedCount(state) {
  return state.sites.filter((s) => s.charted).length;
}

export function computeScore(state, win) {
  const bankedPart = win ? state.data : Math.floor(state.data * 0.4);
  return bankedPart
    + chartedCount(state) * 30
    + state.relics * 160
    + state.stats.contractsDone * 120
    + (win ? 250 : 0);
}

export function gradeForScore(score) {
  if (score >= 4200) return 'S';
  if (score >= 3000) return 'A';
  if (score >= 2100) return 'B';
  if (score >= 1200) return 'C';
  return 'D';
}

// The mission clock: a survey day passes per stretch of flight flown.
// Carried flight on a current passes days faster per unit than thrust
// flight, which is exactly the tradeoff the route estimates price in.
export function advanceSurveyDay(state, dt) {
  const ship = state.ship;
  const speed = len(ship.vx, ship.vy);
  const flown = speed * dt;
  const divisor = ship.inCurrent ? 150 : 320;
  state.dayFloat += flown / divisor + dt / 1200;
  state.stats.distance += flown;
}

export function endRun(state, reason) {
  const win = reason === 'dock';
  const score = computeScore(state, win);
  const titles = {
    dock: ['SURVEY COMPLETE', 'Data banked at the home beacon. The chart is yours.'],
    stranded: ['SHIP STRANDED', 'Tanks dry beyond the Drift. Rescue recovered part of the data.'],
    hull: ['HULL LOST', 'The survey ship broke up. Escape pods carried the logs home.'],
    day45: ['SURVEY ENDED', 'Day 45 closed the window. Recovered data was scored as found.'],
  };
  const [title, subtitle] = titles[reason] || titles.day45;
  state.end = {
    win,
    reason,
    title,
    subtitle,
    score,
    grade: gradeForScore(score),
    sites: chartedCount(state),
    days: Math.min(MAX_DAY, Math.floor(state.dayFloat) + 1),
    distance: Math.round(state.stats.distance),
  };
  state.banked = win ? state.data : Math.floor(state.data * 0.4);
  state.mode = 'end';
  return state.end;
}

export function bankDataAtHome(state) {
  sfx.playDockChord();
  return endRun(state, 'dock');
}

function setStatus(text) {
  const el = document.getElementById('status');
  if (el) el.textContent = text;
}

function startScan(state) {
  const ship = state.ship;
  if (ship.fuel < SHIP_TUNING.scanFuelCost) return false;
  ship.fuel -= SHIP_TUNING.scanFuelCost;
  state.scan = { active: true, x: ship.x, y: ship.y, r: 0, max: scanRadiusFor(state) };
  sfx.playScanPing();
  return true;
}

function stepScan(state, dt) {
  if (!state.scan.active) return;
  state.scan.r += 950 * dt;
  const harmonic = state.refits.has('harmonic');
  for (const site of state.sites) {
    if (site.revealed) continue;
    if (site.cloaked && !harmonic) continue;
    if (dist(site.x, site.y, state.scan.x, state.scan.y) <= state.scan.r) site.revealed = true;
  }
  if (state.scan.r >= state.scan.max) state.scan.active = false;
}

function completeSurvey(state, site) {
  site.charted = true;
  site.revealed = true;
  let finds = rollSurveyFinds(state, site);
  // Chain relics count only in order: First Bell, Second Bell, Last Bell.
  if (site.type === 'chain') {
    const chain = state.contracts.find((c) => c.id === 'beacon-chain');
    if (!chain || site.chainIndex !== chain.progress) {
      finds = finds.map((f) => ({ ...f, chips: f.chips.filter((c) => c.k !== 'RELIC') }));
    }
  }
  applyFinds(state, site, finds);
  sfx.playSurveyDone();
  setStatus('Survey complete: ' + finds[0].name + ' at ' + site.name);
  const completed = updateContractsForSite(state, site);
  for (const contract of completed) {
    payContract(state, contract);
    sfx.playContractDone();
  }
  if (state.traceId === site.id) state.traceId = null;
  if (site.type === 'derelict') {
    const offer = refitOfferFor(state, site);
    if (offer) {
      state.refitOffer = offer;
      state.mode = 'refit-choice';
    }
  }
  state.survey = { siteId: null, progress: 0 };
}

function stepSurvey(state, dt) {
  const ship = state.ship;
  let target = null;
  let bestD = Infinity;
  for (const site of state.sites) {
    if (site.charted || site.type === 'depot') continue;
    const d = dist(ship.x, ship.y, site.x, site.y);
    if (d <= surveyRadiusFor(site) && d < bestD) { bestD = d; target = site; }
  }
  if (target) {
    if (state.survey.siteId !== target.id) state.survey = { siteId: target.id, progress: 0 };
    state.survey.progress += dt / SURVEY_HOLD_SECONDS;
    if (state.survey.progress >= 1) completeSurvey(state, target);
  } else if (state.survey.siteId !== null) {
    state.survey.progress -= dt * 0.5;
    if (state.survey.progress <= 0) state.survey = { siteId: null, progress: 0 };
  }
}

function stepStorm(state, dt) {
  const storm = state.storm;
  if (!storm.active) {
    storm.nextInDays -= dt / 16;
    if (storm.nextInDays <= 0) {
      storm.active = true;
      storm.activeFor = 5.5;
      sfx.playStormWarning();
      setStatus('Storm front arrived. Shelter in a planet lee or ride a current.');
    }
  } else {
    storm.activeFor -= dt;
    const dmg = applyStormDamage(state, dt);
    if (dmg > 0 && Math.random() < dt * 2) sfx.playHullHit();
    if (storm.activeFor <= 0) {
      storm.active = false;
      storm.nextInDays = 3 + (state.rngFinds.next() * 3);
    }
  }
}

function setWaypoint(state, x, y) {
  state.waypoint = { x, y };
  let target = null;
  let bestD = 170;
  for (const site of state.sites) {
    const d = dist(x, y, site.x, site.y);
    if (d < bestD) { bestD = d; target = site; }
  }
  if (!target) target = { x, y, name: 'Waypoint', id: -1 };
  state.route = planRoute(state, target);
  state.routeRefresh = 2.5;
  sfx.playWaypointSet();
  setStatus('Course plotted to ' + target.name + ': burn ' + state.route.burn.fuel + ' fuel in ' + state.route.burn.days + ' days, or ride ' + state.route.ride.fuel + ' fuel in ' + state.route.ride.days + ' days.');
}

function stepRoute(state, dt) {
  if (!state.route) return;
  state.routeRefresh -= dt;
  const target = state.route.target;
  if (dist(state.ship.x, state.ship.y, target.x, target.y) < 110) {
    state.route = null;
    state.waypoint = null;
    return;
  }
  if (state.routeRefresh <= 0) {
    const chosen = state.route.chosen;
    state.route = planRoute(state, target);
    state.route.chosen = chosen;
    state.routeRefresh = 2.5;
  }
}

function confirmRefitChoice(state) {
  const offer = state.refitOffer;
  if (!offer) return;
  if (offer.choice === 0) {
    state.data += offer.harvest;
    state.log.unshift({ name: 'Harvested ' + offer.site.name, flavor: 'The wreck gave up its data cores.', chips: [{ k: 'DATA', n: offer.harvest }], day: Math.floor(state.dayFloat) + 1 });
    state.banner = { find: state.log[0], until: state.time + 5, siteName: offer.site.name };
    sfx.playSurveyDone();
  } else if (installRefit(state, offer.refit.id)) {
    state.log.unshift({ name: offer.refit.name + ' installed', flavor: offer.refit.effect + '.', chips: [{ k: 'DATA', n: -offer.refit.cost }], day: Math.floor(state.dayFloat) + 1 });
    state.banner = { find: state.log[0], until: state.time + 5, siteName: offer.site.name };
    sfx.playRefitInstall();
    setStatus(offer.refit.name + ' installed.');
  } else {
    return; // Cannot afford: stay in the choice panel.
  }
  state.refitOffer = null;
  state.mode = 'play';
}

function handleKeys(state, input) {
  const pressed = input.consumePressed();
  for (const code of pressed) {
    if (state.mode === 'end') {
      if (code === 'KeyR') state.restartRequested = true;
      continue;
    }
    if (code === 'KeyM') { sfx.setMuted(!sfx.isMuted()); continue; }
    if (state.mode === 'refit-choice') {
      if (code === 'KeyA' || code === 'ArrowLeft') state.refitOffer.choice = 0;
      if (code === 'KeyD' || code === 'ArrowRight') state.refitOffer.choice = 1;
      if (code === 'Enter') confirmRefitChoice(state);
      continue;
    }
    if (state.mode === 'refit-panel') {
      if (code === 'KeyU' || code === 'Escape') state.mode = 'play';
      if (code.startsWith('Digit')) {
        const idx = Number(code.slice(5)) - 1;
        const refit = ['ion', 'harmonic', 'cryo', 'carapace', 'slipstream'][idx];
        if (refit && state.refitBayOpen && installRefit(state, refit)) {
          sfx.playRefitInstall();
          setStatus(refitById(refit).name + ' installed.');
        }
      }
      continue;
    }
    if (code === 'KeyP') {
      state.mode = state.mode === 'pause' ? 'play' : 'pause';
      continue;
    }
    if (state.mode !== 'play') continue;
    if (code === 'KeyE') startScan(state);
    if (code === 'KeyF') {
      const trace = state.traceId !== null && state.traceId !== undefined ? state.sites[state.traceId] : chainNextSite(state);
      if (trace) setWaypoint(state, trace.x, trace.y);
    }
    if (code === 'KeyB' && state.route) { state.route.chosen = 'burn'; sfx.playCourseSet(); }
    if (code === 'KeyR' && state.route) { state.route.chosen = 'ride'; sfx.playCourseSet(); }
    if (code === 'KeyU') {
      state.refitBayOpen = nearHome(state, 220) || state.sites.some((s) => s.type === 'derelict' && dist(state.ship.x, state.ship.y, s.x, s.y) < 240);
      state.mode = 'refit-panel';
    }
    if (code === 'Enter' && nearHome(state, 170)) bankDataAtHome(state);
  }

  if (input.click && state.mode === 'play') {
    const w = screenToWorld(state, input.click.x, input.click.y);
    setWaypoint(state, clamp(w.x, 60, 5540), clamp(w.y, 60, 5540));
    input.click = null;
  }
}

function checkEndConditions(state, dt) {
  const ship = state.ship;
  if (ship.hull <= 0) { endRun(state, 'hull'); return; }
  if (state.dayFloat >= MAX_DAY) { endRun(state, 'day45'); return; }
  const speed = len(ship.vx, ship.vy);
  if (ship.fuel <= 0 && speed < 10 && !ship.inCurrent) {
    state.strandedFor += dt;
    if (state.strandedFor > 2) endRun(state, 'stranded');
  } else {
    state.strandedFor = 0;
  }
}

function updateCamera(state, dt) {
  if (state.frozenCam) return;
  const ship = state.ship;
  const tx = ship.x + ship.vx * 0.35;
  const ty = ship.y + ship.vy * 0.35;
  const blend = clamp(dt * 3.2, 0, 1);
  state.cam.x += (tx - state.cam.x) * blend;
  state.cam.y += (ty - state.cam.y) * blend;
  state.cam.x = clamp(state.cam.x, 400, 5200);
  state.cam.y = clamp(state.cam.y, 300, 5300);
}

function recordHistory(state) {
  const ship = state.ship;
  if (dist(ship.x, ship.y, state.lastHistoryPoint.x, state.lastHistoryPoint.y) > 130) {
    state.routeHistory.push([Math.round(ship.x), Math.round(ship.y)]);
    state.lastHistoryPoint = { x: ship.x, y: ship.y };
    if (state.routeHistory.length > 220) state.routeHistory.shift();
  }
}

export function update(state, dt, input) {
  state.projectedScore = computeScore(state, state.mode === 'end' && state.end ? state.end.win : false)
    + (state.mode !== 'end' ? Math.floor(state.data * 0.6) : 0);
  if (state.shot) return;
  if (state.mode === 'pause' || state.mode === 'end') { handleKeys(state, input); return; }
  state.time += dt;
  handleKeys(state, input);
  if (state.mode === 'refit-choice' || state.mode === 'refit-panel') return;
  stepShip(state, dt, input);
  stepScan(state, dt);
  stepSurvey(state, dt);
  stepStorm(state, dt);
  stepRoute(state, dt);
  advanceSurveyDay(state, dt);
  if (state.pendingDepot) {
    const site = state.pendingDepot;
    state.pendingDepot = null;
    state.log.unshift({ name: 'Depot Cache', flavor: 'A sealed pod of fuel and rations, left by an earlier survey.', chips: [{ k: 'FUEL', n: 26 }], day: Math.floor(state.dayFloat) + 1 });
    state.banner = { find: state.log[0], until: state.time + 5, siteName: site.name };
    sfx.playSurveyDone();
  }
  recordHistory(state);
  updateCamera(state, dt);
  checkEndConditions(state, dt);
}

// ---------------------------------------------------------------- demo
// A deterministic autopilot (?demo=1) that plays a seeded run through
// the real mechanics and logs PASS markers for the headless playtest.
function demoSteer(state, input, tx, ty, arriveDist) {
  const ship = state.ship;
  const dx = tx - ship.x; const dy = ty - ship.y;
  const d = len(dx, dy);
  const desiredSpeed = clamp(d * 1.1, 0, 360);
  const dvx = (d > 1 ? dx / d * desiredSpeed : 0) - ship.vx;
  const dvy = (d > 1 ? dy / d * desiredSpeed : 0) - ship.vy;
  input.hold('KeyA', dvx < -28);
  input.hold('KeyD', dvx > 28);
  input.hold('KeyW', dvy < -28);
  input.hold('KeyS', dvy > 28);
  input.hold('ShiftLeft', d > 700);
  input.hold('Space', d < (arriveDist || 60) && len(ship.vx, ship.vy) > 55);
  return d;
}

function demoRelease(input) {
  for (const code of ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ShiftLeft', 'Space']) input.hold(code, false);
}

export function createDemo(state) {
  state.storm.nextInDays = 99;
  return { phase: 'scan', t: 0, targetId: null, rideStart: null, hullBefore: null, logged: new Set() };
}

function demoLog(demo, marker) {
  if (demo.logged.has(marker)) return;
  demo.logged.add(marker);
  console.log('PASS ' + marker);
}

export function stepDemo(state, dt, input) {
  const demo = state.demo;
  if (!demo) return;
  demo.t += dt;
  const ship = state.ship;

  if (demo.phase === 'scan') {
    if (state.scan.active) demo.scanSeen = true;
    if (demo.t > 0.4 && !state.scan.active && !demo.scanSeen) input.press('KeyE');
    const scanFinished = demo.scanSeen && !state.scan.active;
    if (scanFinished) {
      const target = state.sites
        .filter((s) => s.revealed && !s.charted && s.type !== 'depot')
        .sort((a, b) => dist(ship.x, ship.y, a.x, a.y) - dist(ship.x, ship.y, b.x, b.y))[0];
      if (target) {
        demoLog(demo, 'scan');
        demo.targetId = target.id;
        demo.phase = 'survey';
        demo.t = 0;
      } else {
        // Nothing revealed yet: drift outward and scan again.
        demo.scanSeen = false;
        demoSteer(state, input, HOME_X + 700, HOME_Y - 500, 80);
      }
    }
    return;
  }

  if (demo.phase === 'survey') {
    const site = state.sites[demo.targetId];
    demoSteer(state, input, site.x, site.y, surveyRadiusFor(site) * 0.45);
    if (!site.charted && demo.t > 45) {
      // Watchdog: pick the nearest revealed site and try again.
      const next = state.sites
        .filter((s) => s.revealed && !s.charted && s.type !== 'depot' && s.id !== site.id)
        .sort((a, b) => dist(ship.x, ship.y, a.x, a.y) - dist(ship.x, ship.y, b.x, b.y))[0];
      if (next) { demo.targetId = next.id; demo.t = 0; return; }
    }
    if (site.charted) {
      demoLog(demo, 'survey');
      demoRelease(input);
      const trace = state.traceId !== null && state.traceId !== undefined ? state.sites[state.traceId] : null;
      const far = state.sites
        .filter((s) => s.revealed && !s.charted)
        .sort((a, b) => dist(ship.x, ship.y, b.x, b.y) - dist(ship.x, ship.y, a.x, a.y))[0];
      const target = trace || far;
      setWaypoint(state, target.x, target.y);
      demo.targetId = target.id;
      demo.phase = 'plot';
      demo.t = 0;
    }
    return;
  }

  if (demo.phase === 'plot') {
    const route = state.route;
    if (route && route.burn.fuel > route.ride.fuel && route.burn.days !== route.ride.days) {
      demoLog(demo, 'burn-plot');
      demoLog(demo, 'ride-plot');
    }
    input.press('KeyR');
    demo.phase = 'ride-join';
    demo.t = 0;
    return;
  }

  if (demo.phase === 'ride-join') {
    const route = state.route;
    const join = route.ride.line[1];
    const d = demoSteer(state, input, join[0], join[1], 70);
    if (ship.inCurrent && ship.inCurrent.strength > 0.4) {
      demoRelease(input);
      demo.rideStart = { x: ship.x, y: ship.y };
      demo.phase = 'ride-carry';
      demo.t = 0;
    } else if (demo.t > 26) {
      demo.phase = 'derelict';
      demo.t = 0;
    }
    return;
  }

  if (demo.phase === 'ride-carry') {
    demoRelease(input);
    const moved = dist(ship.x, ship.y, demo.rideStart.x, demo.rideStart.y);
    if (moved > 45 && ship.inCurrent) demoLog(demo, 'current-ride');
    if (demo.t > 3.2) {
      demo.hullBefore = ship.hull;
      state.storm.active = true;
      state.storm.activeFor = 3.2;
      // Steer out of the current band so the storm can actually bite:
      // sheltered ships take no damage, and the demo must prove damage.
      const join = nearestCurrentJoin(state, ship.x, ship.y);
      const ox = ship.x - join.cx; const oy = ship.y - join.cy;
      const ol = len(ox, oy) || 1;
      demo.stormExit = { x: ship.x + ox / ol * 520, y: ship.y + oy / ol * 520 };
      demo.phase = 'storm';
      demo.t = 0;
    }
    return;
  }

  if (demo.phase === 'storm') {
    if (demo.stormExit) demoSteer(state, input, demo.stormExit.x, demo.stormExit.y, 60);
    if (ship.hull < demo.hullBefore - 1) demoLog(demo, 'storm');
    if (demo.t > 3.6) {
      state.storm.active = false;
      state.storm.nextInDays = 99;
      const derelict = state.sites
        .filter((s) => s.type === 'derelict' && !s.charted)
        .sort((a, b) => dist(ship.x, ship.y, a.x, a.y) - dist(ship.x, ship.y, b.x, b.y))[0];
      demo.targetId = derelict.id;
      demo.phase = 'derelict';
      demo.t = 0;
    }
    return;
  }

  if (demo.phase === 'derelict') {
    const site = state.sites[demo.targetId];
    if (state.mode === 'refit-choice') {
      demoRelease(input);
      const offer = state.refitOffer;
      if (offer) {
        if (state.data >= offer.refit.cost) {
          input.press('KeyD');
          input.press('Enter');
          demo.expectInstall = true;
        } else {
          input.press('KeyA');
          input.press('Enter');
          demo.expectInstall = false;
        }
      }
      demo.phase = 'refit-done';
      demo.t = 0;
      return;
    }
    demoSteer(state, input, site.x, site.y, surveyRadiusFor(site) * 0.45);
    if (demo.t > 40) { demo.phase = 'home'; demo.t = 0; }
    return;
  }

  if (demo.phase === 'refit-done') {
    if (state.mode === 'play') {
      demoLog(demo, demo.expectInstall ? 'refit-install' : 'refit-harvest');
      demoLog(demo, 'refit');
      demo.phase = 'home';
      demo.t = 0;
    }
    return;
  }

  if (demo.phase === 'home') {
    const d = demoSteer(state, input, HOME_X, HOME_Y, 60);
    if (d < 150) {
      demoRelease(input);
      input.press('Enter');
      demo.phase = 'ended';
      demo.t = 0;
    }
    if (demo.t > 40) { demo.phase = 'ended'; demo.t = 0; }
    return;
  }

  if (demo.phase === 'ended') {
    if (state.mode === 'end') {
      demoLog(demo, 'dock');
      if (state.end && state.end.score > 0 && state.end.grade) demoLog(demo, 'end-scored');
      console.log('DEMO COMPLETE score=' + (state.end ? state.end.score : 0) + ' grade=' + (state.end ? state.end.grade : '?'));
      window.__demoDone = true;
      demo.phase = 'done';
    }
  }
}

// ---------------------------------------------------------------- boot
function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get('seed') || 1) || 1;
  const shotName = params.get('shot');
  const demoMode = params.get('demo') === '1';
  const input = createInput(canvas);

  let state = createState(seed);
  if (shotName && SHOT_NAMES.includes(shotName)) {
    stageShot(state, shotName);
    if (shotName === 'end') bankDataAtHome(state);
    state.projectedScore = computeScore(state, shotName === 'end');
    if (shotName !== 'end') state.projectedScore += Math.floor(state.data * 0.6);
  }
  if (demoMode) state.demo = createDemo(state);

  window.__starfall = { getState: () => state, input };
  console.log('Starfall Survey boot seed=' + seed + (shotName ? ' shot=' + shotName : '') + (demoMode ? ' demo=1' : ''));

  let last = performance.now();
  let firstFrame = true;
  function frame(now) {
    const rawDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state.restartRequested) {
      state = createState(state.seed + 1);
      if (demoMode) state.demo = createDemo(state);
      window.__starfall.getState = () => state;
    }
    if (demoMode && state.demo) stepDemo(state, rawDt * 2.4, input);
    update(state, demoMode ? rawDt * 2.4 : rawDt, input);
    refreshHudRects(state);
    drawWorld(ctx, state);
    drawHud(ctx, state);
    if (firstFrame) {
      firstFrame = false;
      window.__shotReady = true;
      if (demoMode) console.log('PASS boot');
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  boot();
}
