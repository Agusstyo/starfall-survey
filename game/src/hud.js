// Starfall Survey - gauges, score, contracts, log, minimap, banners, end.
// The HUD draws last, every panel on a solid dark backing, at a type
// scale that stays legible when a screenshot shrinks to 512 px wide:
// title 31, DATA 54, DAY/SCORE 34+, banner 30, route costs 32.

import { fmtInt, clamp, roundRectPath, VIEW_W, VIEW_H } from './rng.js';
import { ZONES, HOME_X, HOME_Y, WORLD_SIZE, zoneAt } from './sector.js';
import { bannerHeadline } from './discoveries.js';
import { visibleContracts } from './contracts.js';
import { REFITS, installedRefitNames } from './refits.js';

// Screen-space rectangles the world layer must keep labels out of.
// refreshHudRects mutates this list before each world draw.
export const HUD_RECTS = [
  { x: 0, y: 0, w: VIEW_W, h: 100 },
  { x: 964, y: 104, w: 308, h: 380 },
  { x: 8, y: 444, w: 260, h: 244 },
  { x: 268, y: 544, w: 696, h: 138 },
  { x: 0, y: 686, w: VIEW_W, h: 34 },
];

export function refreshHudRects(state) {
  HUD_RECTS.length = 5;
  const bannerVisible = (state.banner && state.time < state.banner.until)
    || (state.contractFlash && state.time < state.contractFlash.until);
  if (bannerVisible) HUD_RECTS.push({ x: 326, y: 102, w: 628, h: 98 });
  if (state.mode === 'refit-choice' || state.mode === 'refit-panel') {
    HUD_RECTS.push({ x: 396, y: 248, w: 568, h: 244 });
  }
  if (state.mode === 'end') {
    HUD_RECTS.length = 0;
    HUD_RECTS.push({ x: 0, y: 0, w: VIEW_W, h: VIEW_H });
  }
}

const PANEL_BG = 'rgba(7,13,28,0.94)';
const PANEL_EDGE = '#2b4a7a';
const GOLD = '#ffd75e';
const INK = '#eef6ff';
const DIM = '#9db8d8';

function panel(ctx, x, y, w, h, edge) {
  ctx.fillStyle = PANEL_BG;
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = edge || PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 4 && ctx.measureText(out + '...').width > maxW) out = out.slice(0, -1);
  return out + '...';
}

function drawChip(ctx, x, y, text, color) {
  ctx.font = '700 15px sans-serif';
  const w = ctx.measureText(text).width + 16;
  ctx.fillStyle = 'rgba(10,20,40,0.95)';
  roundRectPath(ctx, x, y, w, 22, 11);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + 12);
  return w;
}

function chipColor(k) {
  if (k === 'DATA') return GOLD;
  if (k === 'FUEL') return '#57e6ff';
  if (k === 'HULL') return '#7dff9a';
  if (k === 'RELIC') return '#ffb03c';
  return '#c8a8ff';
}

function drawChipsRow(ctx, chips, x, y, maxX) {
  let cx = x;
  for (const chip of chips) {
    const text = chip.k === 'TRACE' || chip.k === 'RELIC' ? chip.k : '+' + chip.n + ' ' + chip.k;
    ctx.font = '700 15px sans-serif';
    const w = ctx.measureText(text).width + 16;
    if (cx + w > maxX) break;
    cx += drawChip(ctx, cx, y, text, chipColor(chip.k)) + 6;
  }
  return cx;
}

// ---------------------------------------------------------------- top bar
function drawGauge(ctx, x, y, w, label, value, max, color) {
  ctx.font = '700 16px sans-serif';
  ctx.fillStyle = DIM;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 9);
  ctx.font = '800 34px sans-serif';
  ctx.fillStyle = value <= max * 0.25 ? '#ff7a6e' : color;
  ctx.textAlign = 'right';
  ctx.fillText(String(Math.round(value)), x + w, y + 10);
  const segments = 12;
  const segW = (w - (segments - 1) * 3) / segments;
  const filled = Math.round(clamp(value / max, 0, 1) * segments);
  for (let i = 0; i < segments; i++) {
    ctx.fillStyle = i < filled ? color : 'rgba(70,100,150,0.35)';
    ctx.fillRect(x + i * (segW + 3), y + 22, segW, 9);
  }
}

function drawTopBar(ctx, state) {
  panel(ctx, 0, 0, VIEW_W, 100, PANEL_EDGE);
  const ship = state.ship;
  const zone = zoneAt(ship.x, ship.y);
  const day = Math.min(45, Math.floor(state.dayFloat) + 1);
  const charted = state.sites.filter((s) => s.charted).length;

  // Masthead and zone line.
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = '800 31px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('STARFALL SURVEY', 14, 24);
  ctx.font = '700 16px sans-serif';
  ctx.fillStyle = '#57e6ff';
  ctx.fillText((zone.name + ' · YIELD x' + zone.yieldMul).toUpperCase(), 14, 52);
  const refitNames = installedRefitNames(state);
  ctx.font = '700 15px sans-serif';
  ctx.fillStyle = refitNames.length ? '#7dff9a' : DIM;
  ctx.fillText(fitText(ctx, refitNames.length ? 'REFIT: ' + refitNames.join(' · ').toUpperCase() : 'NO REFIT INSTALLED - U PANEL', 292), 14, 76);

  // Fuel and hull gauges.
  drawGauge(ctx, 322, 8, 248, 'FUEL', ship.fuel, ship.maxFuel, '#57e6ff');
  drawGauge(ctx, 322, 54, 248, 'HULL', ship.hull, ship.maxHull, '#7dff9a');

  // DATA total, huge.
  ctx.font = '700 16px sans-serif';
  ctx.fillStyle = DIM;
  ctx.textAlign = 'left';
  ctx.fillText('DATA', 588, 16);
  ctx.font = '800 54px sans-serif';
  ctx.fillStyle = GOLD;
  ctx.fillText(fmtInt(state.data), 586, 52);
  ctx.font = '700 15px sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText(state.mode === 'end' ? 'banked at home' : 'at risk - dock to bank', 588, 84);

  // Day and sites.
  ctx.font = '800 36px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('DAY ' + day + ' / 45', 834, 28);
  ctx.font = '800 22px sans-serif';
  ctx.fillStyle = '#9fd8ff';
  ctx.fillText('SITES ' + charted + '/47', 834, 66);
  ctx.font = '700 15px sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('charted worlds', 834, 86);

  // Relics, score, storm chip.
  ctx.font = '800 24px sans-serif';
  ctx.fillStyle = '#ffb03c';
  ctx.fillText('RELICS ' + state.relics + '/3', 1046, 18);
  ctx.font = '700 15px sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('SCORE', 1046, 42);
  ctx.font = '800 34px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(fmtInt(state.projectedScore || 0), 1106, 44);
  const stormText = state.storm.active
    ? (ship.sheltered ? 'STORM - SHELTERED' : 'STORM - FIND LEE')
    : 'STORM IN ' + Math.max(1, Math.ceil(state.storm.nextInDays)) + (Math.ceil(state.storm.nextInDays) === 1 ? ' DAY' : ' DAYS');
  drawChip(ctx, 1046, 66, stormText, state.storm.active && !ship.sheltered ? '#ff7a6e' : '#c8a8ff');
}

// ---------------------------------------------------------------- right rail
function drawDiscoveryLog(ctx, state) {
  const x = 968; const y = 106; const w = 300; const h = 198;
  panel(ctx, x, y, w, h);
  ctx.font = '800 17px sans-serif';
  ctx.fillStyle = INK;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('DISCOVERY LOG', x + 12, y + 16);
  const entries = state.log.slice(0, 4);
  entries.forEach((entry, i) => {
    const ey = y + 34 + i * 41;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(70,100,150,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 10, ey - 4); ctx.lineTo(x + w - 10, ey - 4); ctx.stroke();
    }
    ctx.font = '700 17px sans-serif';
    ctx.fillStyle = i === 0 ? GOLD : INK;
    ctx.textAlign = 'left';
    ctx.fillText(fitText(ctx, entry.name, w - 76), x + 12, ey + 8);
    ctx.font = '700 15px sans-serif';
    ctx.fillStyle = DIM;
    ctx.textAlign = 'right';
    ctx.fillText('DAY ' + entry.day, x + w - 12, ey + 8);
    drawChipsRow(ctx, entry.chips, x + 12, ey + 18, x + w - 10);
  });
  if (entries.length === 0) {
    ctx.font = '700 16px sans-serif';
    ctx.fillStyle = DIM;
    ctx.textAlign = 'left';
    ctx.fillText('Scan with E, survey a site.', x + 12, y + 60);
  }
}

function drawContractCards(ctx, state) {
  const x = 968; const y = 312; const w = 300; const h = 172;
  panel(ctx, x, y, w, h);
  ctx.font = '800 17px sans-serif';
  ctx.fillStyle = INK;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('CONTRACTS', x + 12, y + 16);
  visibleContracts(state).forEach((contract, i) => {
    const cy = y + 34 + i * 45;
    ctx.font = '700 17px sans-serif';
    ctx.fillStyle = contract.done ? '#7dff9a' : INK;
    ctx.textAlign = 'left';
    ctx.fillText(fitText(ctx, contract.name, 150), x + 12, cy + 8);
    ctx.font = '800 20px sans-serif';
    ctx.fillStyle = GOLD;
    ctx.textAlign = 'right';
    ctx.fillText(contract.done ? 'DONE' : contract.progress + '/' + contract.goal, x + w - 12, cy + 8);
    // Progress bar.
    const bw = 150;
    ctx.fillStyle = 'rgba(70,100,150,0.35)';
    ctx.fillRect(x + 12, cy + 20, bw, 8);
    ctx.fillStyle = contract.done ? '#7dff9a' : GOLD;
    ctx.fillRect(x + 12, cy + 20, bw * clamp(contract.progress / contract.goal, 0, 1), 8);
    drawChip(ctx, x + 172, cy + 14, '+' + contract.reward + ' DATA', GOLD);
  });
}

// ---------------------------------------------------------------- banner
function drawBanner(ctx, state) {
  const showBanner = state.banner && state.time < state.banner.until;
  const showFlash = state.contractFlash && state.time < state.contractFlash.until;
  if (!showBanner && !showFlash) return;
  const x = 330; const y = 106; const w = 620; const h = 92;
  panel(ctx, x, y, w, h, GOLD);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  if (showBanner) {
    const find = state.banner.find;
    ctx.font = '800 30px sans-serif';
    ctx.fillStyle = GOLD;
    ctx.fillText(fitText(ctx, bannerHeadline(find), w - 24), x + 14, y + 24);
    ctx.font = '400 17px sans-serif';
    ctx.fillStyle = INK;
    ctx.fillText(fitText(ctx, find.flavor, w - 24), x + 14, y + 52);
    drawChipsRow(ctx, find.chips, x + 14, y + 64, x + w - 180);
  }
  if (showFlash) {
    drawChip(ctx, x + w - 252, y + 64, 'CONTRACT +' + state.contractFlash.reward + ' DATA', '#7dff9a');
    if (!showBanner) {
      ctx.font = '800 26px sans-serif';
      ctx.fillStyle = '#7dff9a';
      ctx.fillText('CONTRACT COMPLETE - ' + state.contractFlash.name.toUpperCase(), x + 14, y + 30);
    }
  }
}

// ---------------------------------------------------------------- minimap
export function drawSectorChart(ctx, state, x, y, size, big) {
  const cx = x + size / 2; const cy = y + size / 2;
  const scale = (size / 2 - 12) / 4300;
  const toChart = (wx, wy) => ({ x: cx + (wx - HOME_X) * scale, y: cy + (wy - HOME_Y) * scale });
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, size, size); ctx.clip();
  ctx.fillStyle = '#081120';
  ctx.fillRect(x, y, size, size);
  // Zone rings with yield labels.
  const ringColors = ['rgba(87,230,255,0.5)', 'rgba(60,232,195,0.45)', 'rgba(255,176,60,0.4)', 'rgba(255,120,160,0.35)'];
  const ringLabels = [];
  ZONES.forEach((zone, i) => {
    ctx.strokeStyle = ringColors[i];
    ctx.lineWidth = big ? 2 : 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, zone.outerR * scale, 0, Math.PI * 2); ctx.stroke();
    // Yield labels sit on the upper-left diagonal of each ring; the
    // angle staggers per ring so inner labels do not stack up. They
    // are drawn after the site dots so dots never swallow them.
    const labelAngle = -2.55 + i * 0.4;
    ringLabels.push({
      x: cx + Math.cos(labelAngle) * zone.outerR * scale,
      y: cy + Math.sin(labelAngle) * zone.outerR * scale,
      label: 'x' + zone.yieldMul,
      color: ringColors[i],
    });
  });
  // Currents.
  for (const current of state.currents) {
    ctx.strokeStyle = current.color;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = big ? 3 : 2;
    ctx.beginPath();
    current.path.forEach(([wx, wy], i) => {
      const p = toChart(wx, wy);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Flown route (end screen) or plotted course.
  const line = big ? state.routeHistory : (state.route && state.route.chosen ? state.route[state.route.chosen].line : null);
  if (line && line.length > 1) {
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = big ? 3 : 2;
    ctx.beginPath();
    line.forEach(([wx, wy], i) => {
      const p = toChart(wx, wy);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }
  // Sites.
  for (const site of state.sites) {
    const p = toChart(site.x, site.y);
    if (site.charted) {
      ctx.fillStyle = '#7dff9a';
      ctx.beginPath(); ctx.arc(p.x, p.y, big ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(125,255,154,0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, big ? 9 : 6, 0, Math.PI * 2); ctx.stroke();
    } else if (site.revealed) {
      ctx.fillStyle = '#cfe6ff';
      ctx.beginPath(); ctx.arc(p.x, p.y, big ? 4 : 3, 0, Math.PI * 2); ctx.fill();
    } else if (big) {
      ctx.fillStyle = 'rgba(140,170,220,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Trace target and home and ship.
  if (state.traceId !== null && state.traceId !== undefined) {
    const target = state.sites[state.traceId];
    if (target && !target.charted) {
      const p = toChart(target.x, target.y);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 8); ctx.lineTo(p.x + 6, p.y); ctx.lineTo(p.x, p.y + 8); ctx.lineTo(p.x - 6, p.y);
      ctx.closePath(); ctx.stroke();
    }
  }
  const hp = toChart(HOME_X, HOME_Y);
  ctx.fillStyle = '#7dff9a';
  ctx.beginPath();
  ctx.moveTo(hp.x, hp.y - 7); ctx.lineTo(hp.x + 6, hp.y + 5); ctx.lineTo(hp.x - 6, hp.y + 5);
  ctx.closePath(); ctx.fill();
  const sp = toChart(state.ship.x, state.ship.y);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(sp.x, sp.y, big ? 5 : 4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#57e6ff';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(sp.x, sp.y, big ? 10 : 8, 0, Math.PI * 2); ctx.stroke();
  // Zone yield labels last, on solid backing, over the site dots.
  ctx.font = '700 15px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const rl of ringLabels) {
    const lw = ctx.measureText(rl.label).width + 10;
    ctx.fillStyle = 'rgba(8,17,32,0.92)';
    roundRectPath(ctx, rl.x - lw / 2, rl.y - 10, lw, 20, 6);
    ctx.fill();
    ctx.fillStyle = rl.color;
    ctx.fillText(rl.label, rl.x, rl.y + 1);
  }
  ctx.restore();
}

function drawMinimap(ctx, state) {
  const x = 10; const y = 446; const w = 256; const h = 238;
  panel(ctx, x, y, w, h);
  ctx.font = '800 16px sans-serif';
  ctx.fillStyle = INK;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('SECTOR CHART', x + 10, y + 14);
  ctx.font = '700 15px sans-serif';
  ctx.fillStyle = DIM;
  ctx.textAlign = 'right';
  const charted = state.sites.filter((s) => s.charted).length;
  ctx.fillText(charted + '/47', x + w - 10, y + 14);
  drawSectorChart(ctx, state, x + 14, y + 26, 228, false);
}

// ---------------------------------------------------------------- route panel
function drawCourseColumn(ctx, x, y, w, course, color, chosen, currentName) {
  ctx.save();
  if (chosen) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, x - 6, y - 6, w + 12, 104, 8);
    ctx.stroke();
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = '800 32px sans-serif';
  ctx.fillStyle = color;
  ctx.fillText(course.kind.toUpperCase() + ' ' + course.fuel + ' FUEL', x, y + 12);
  ctx.font = '700 17px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('FUEL ' + course.fuelBefore + ' -> ' + course.fuelAfter + ' · ' + course.days + (course.days === 1 ? ' DAY' : ' DAYS'), x, y + 36);
  ctx.font = '700 16px sans-serif';
  ctx.fillStyle = DIM;
  const findsText = course.finds > 0 ? 'FINDS ' + course.finds : 'FINDS NONE';
  ctx.fillText('RISK ' + course.risk + ' · ' + findsText + (currentName ? ' · ' + currentName : ''), x, y + 55);
  ctx.fillStyle = '#9fd8ff';
  ctx.fillText('THEN HOME ' + course.homeFuel + ' FUEL · ' + course.homeDays + (course.homeDays === 1 ? ' DAY' : ' DAYS'), x, y + 74);
  ctx.restore();
}

function drawRoutePanel(ctx, state) {
  const x = 272; const y = 548; const w = 688; const h = 130;
  panel(ctx, x, y, w, h);
  ctx.textBaseline = 'middle';
  if (!state.route) {
    ctx.font = '800 20px sans-serif';
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.fillText('SURVEY ORDERS', x + 14, y + 22);
    ctx.font = '400 17px sans-serif';
    ctx.fillStyle = DIM;
    const trace = state.traceId !== null && state.traceId !== undefined ? state.sites[state.traceId] : null;
    const line1 = trace && !trace.charted
      ? 'Signal trace leads to ' + trace.name + '. Press F to plot a course.'
      : 'Scan with E to reveal sites. Hold in a survey ring to chart a world.';
    ctx.fillText(fitText(ctx, line1, w - 28), x + 14, y + 52);
    ctx.fillText('Click sets a waypoint. Dock at the home beacon to bank DATA.', x + 14, y + 78);
    ctx.font = '700 16px sans-serif';
    ctx.fillStyle = '#57e6ff';
    ctx.fillText('Skim gas giants for fuel · salvage derelicts for hull and refits', x + 14, y + 104);
    return;
  }
  const route = state.route;
  ctx.font = '800 19px sans-serif';
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, 'ROUTE - ' + route.target.name.toUpperCase(), 430), x + 14, y + 16);
  ctx.font = '700 16px sans-serif';
  ctx.fillStyle = DIM;
  ctx.textAlign = 'right';
  ctx.fillText(route.chosen ? 'COURSE SET - B/R CHANGE' : 'B BURN · R RIDE', x + w - 14, y + 16);
  drawCourseColumn(ctx, x + 16, y + 26, 320, route.burn, '#ff9a3c', route.chosen === 'burn', null);
  drawCourseColumn(ctx, x + 356, y + 26, 320, route.ride, '#3ce8c3', route.chosen === 'ride', route.ride.currentName);
  ctx.font = '800 20px sans-serif';
  ctx.fillStyle = GOLD;
  ctx.textAlign = 'center';
  ctx.fillText(route.verdict, x + w / 2, y + h - 11);
}

// ---------------------------------------------------------------- prompts
function drawDockPrompt(ctx, state) {
  if (state.mode !== 'play') return;
  const d = Math.hypot(state.ship.x - HOME_X, state.ship.y - HOME_Y);
  if (d > 170) return;
  const text = 'ENTER - DOCK AND BANK ' + fmtInt(state.data) + ' DATA';
  ctx.font = '800 22px sans-serif';
  const w = ctx.measureText(text).width + 36;
  const x = VIEW_W / 2 - w / 2; const y = 496;
  panel(ctx, x, y, w, 40, GOLD);
  ctx.fillStyle = GOLD;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, VIEW_W / 2, y + 21);
}

function drawControlsStrip(ctx, state) {
  ctx.fillStyle = 'rgba(5,9,20,0.97)';
  ctx.fillRect(0, VIEW_H - 32, VIEW_W, 32);
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, VIEW_H - 32); ctx.lineTo(VIEW_W, VIEW_H - 32); ctx.stroke();
  ctx.font = '700 16px sans-serif';
  ctx.fillStyle = DIM;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const text = 'WASD thrust · SHIFT boost · SPACE brake · E scan · CLICK waypoint · F trace · B/R course · U refit · ENTER dock · P pause · M mute';
  ctx.fillText(fitText(ctx, text, VIEW_W - 24), VIEW_W / 2, VIEW_H - 15);
}

function drawRefitChoice(ctx, state) {
  const offer = state.refitOffer;
  if (!offer) return;
  // The choice panel sits right of center so the derelict, its survey
  // ring, and the ship stay fully visible beside it.
  const x = 400; const y = 252; const w = 560; const h = 236;
  panel(ctx, x, y, w, h, GOLD);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 24px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(fitText(ctx, 'DERELICT SALVAGE - ' + offer.site.name.toUpperCase(), w - 24), x + w / 2, y + 28);
  const canAfford = state.data >= offer.refit.cost;
  const options = [
    { title: 'HARVEST', big: '+' + offer.harvest + ' DATA', sub: 'strip the wreck for data', color: GOLD, ok: true },
    { title: 'INSTALL REFIT', big: '-' + offer.refit.cost + ' DATA', sub: offer.refit.name + ': ' + offer.refit.effect, color: '#3ce8c3', ok: canAfford },
  ];
  options.forEach((opt, i) => {
    const ox = x + 20 + i * 268; const oy = y + 56; const ow = 252; const oh = 126;
    const selected = offer.choice === i;
    ctx.fillStyle = selected ? 'rgba(20,36,64,0.98)' : 'rgba(10,18,36,0.9)';
    roundRectPath(ctx, ox, oy, ow, oh, 10);
    ctx.fill();
    ctx.strokeStyle = selected ? opt.color : PANEL_EDGE;
    ctx.lineWidth = selected ? 3.5 : 2;
    ctx.stroke();
    ctx.font = '800 20px sans-serif';
    ctx.fillStyle = opt.color;
    ctx.fillText(opt.title, ox + ow / 2, oy + 24);
    ctx.font = '800 34px sans-serif';
    ctx.fillStyle = opt.ok ? INK : '#ff7a6e';
    ctx.fillText(opt.big, ox + ow / 2, oy + 62);
    ctx.font = '400 16px sans-serif';
    ctx.fillStyle = DIM;
    const words = opt.sub.split(' ');
    let line1 = ''; let line2 = '';
    for (const word of words) {
      if (ctx.measureText(line1 + ' ' + word).width < ow - 24 && !line2) line1 = (line1 + ' ' + word).trim();
      else line2 = (line2 + ' ' + word).trim();
    }
    ctx.fillText(line1, ox + ow / 2, oy + 94);
    if (line2) ctx.fillText(line2, ox + ow / 2, oy + 114);
    if (!opt.ok) {
      ctx.font = '700 16px sans-serif';
      ctx.fillStyle = '#ff7a6e';
      ctx.fillText('NEED ' + offer.refit.cost + ' DATA', ox + ow / 2, oy + 114);
    }
  });
  ctx.font = '700 18px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('A/D choose - ENTER confirm', x + w / 2, y + h - 22);
}

function drawRefitPanel(ctx, state) {
  const x = 400; const y = 252; const w = 560; const h = 236;
  panel(ctx, x, y, w, h, '#3ce8c3');
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = '800 24px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('REFIT BAY', x + 20, y + 28);
  ctx.font = '700 16px sans-serif';
  ctx.fillStyle = state.refitBayOpen ? '#7dff9a' : '#ff7a6e';
  ctx.textAlign = 'right';
  ctx.fillText(state.refitBayOpen ? 'BAY OPEN - DATA ' + fmtInt(state.data) : 'DOCK OR FIND A DERELICT TO INSTALL', x + w - 20, y + 28);
  REFITS.forEach((refit, i) => {
    const ry = y + 56 + i * 34;
    const installed = state.refits.has(refit.id);
    ctx.textAlign = 'left';
    ctx.font = '800 18px sans-serif';
    ctx.fillStyle = installed ? '#7dff9a' : INK;
    ctx.fillText((i + 1) + ' ' + refit.name, x + 20, ry);
    ctx.font = '400 16px sans-serif';
    ctx.fillStyle = DIM;
    ctx.fillText(fitText(ctx, refit.effect, 230), x + 238, ry);
    ctx.font = '800 18px sans-serif';
    ctx.fillStyle = installed ? '#7dff9a' : GOLD;
    ctx.textAlign = 'right';
    ctx.fillText(installed ? 'INSTALLED' : refit.cost + ' DATA', x + w - 20, ry);
  });
  ctx.font = '700 17px sans-serif';
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.fillText('1-5 install - U close', x + w / 2, y + h - 20);
}

function drawPause(ctx) {
  ctx.fillStyle = 'rgba(4,8,18,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 190, VIEW_H / 2 - 60, 380, 120, GOLD);
  ctx.font = '800 36px sans-serif';
  ctx.fillStyle = INK;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 16);
  ctx.font = '700 18px sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('P resume · M mute', VIEW_W / 2, VIEW_H / 2 + 26);
}

// ---------------------------------------------------------------- end screen
function drawEndScreen(ctx, state) {
  const end = state.end;
  ctx.fillStyle = '#050912';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 24, 24, 1232, 672, GOLD);
  // Left: the chart room sector chart with the flown route.
  ctx.font = '800 20px sans-serif';
  ctx.fillStyle = INK;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('SECTOR CHART - FLOWN ROUTE', 48, 52);
  drawSectorChart(ctx, state, 48, 72, 540, true);
  ctx.font = '700 15px sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('Gold line: flown route · green: charted · rings: zone yield', 48, 632);

  // Right: verdict, grade, score, stats.
  const rx = 640; const rw = 584;
  ctx.font = '800 42px sans-serif';
  ctx.fillStyle = end.win ? GOLD : '#ff9a3c';
  ctx.fillText(end.title, rx, 58);
  ctx.font = '400 18px sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText(end.subtitle, rx, 90);

  ctx.textAlign = 'left';
  ctx.font = '800 110px sans-serif';
  ctx.fillStyle = GOLD;
  ctx.fillText(end.grade, rx + 6, 168);
  ctx.font = '800 24px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('GRADE ' + end.grade, rx + 108, 126);
  ctx.font = '700 16px sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('SCORE', rx + 108, 152);
  ctx.font = '800 54px sans-serif';
  ctx.fillStyle = GOLD;
  ctx.fillText(fmtInt(end.score), rx + 106, 188);

  const stats = [
    ['SITES', end.sites + '/47'],
    ['DAYS', String(end.days)],
    ['DISTANCE', fmtInt(end.distance)],
    ['FUEL LEFT', String(Math.round(state.ship.fuel))],
    ['HULL LEFT', String(Math.round(state.ship.hull))],
    ['RELICS', state.relics + '/3'],
  ];
  stats.forEach(([label, value], i) => {
    const sx = rx + (i % 3) * 196; const sy = 228 + Math.floor(i / 3) * 62;
    ctx.font = '700 15px sans-serif';
    ctx.fillStyle = DIM;
    ctx.fillText(label, sx, sy);
    ctx.font = '800 32px sans-serif';
    ctx.fillStyle = INK;
    ctx.fillText(value, sx, sy + 26);
  });

  // Finds list.
  ctx.textAlign = 'left';
  ctx.font = '800 19px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('FINDS', rx, 360);
  state.log.slice(0, 5).forEach((entry, i) => {
    const fy = 382 + i * 30;
    ctx.textAlign = 'left';
    ctx.font = '700 17px sans-serif';
    ctx.fillStyle = INK;
    const shown = fitText(ctx, entry.name, 290);
    ctx.fillText(shown, rx, fy);
    drawChipsRow(ctx, entry.chips, rx + ctx.measureText(shown).width + 16, fy - 11, rx + rw);
  });

  // Contracts and refits.
  const doneContracts = state.contracts.filter((c) => c.done);
  ctx.textAlign = 'left';
  ctx.font = '800 19px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('CONTRACTS ' + doneContracts.length + '/' + state.contracts.length, rx, 544);
  ctx.font = '400 17px sans-serif';
  ctx.fillStyle = '#7dff9a';
  ctx.fillText(fitText(ctx, doneContracts.length ? doneContracts.map((c) => c.name).join(' · ') : 'none completed', rw), rx, 568);
  ctx.font = '800 19px sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText('REFITS INSTALLED', rx, 600);
  ctx.font = '400 17px sans-serif';
  ctx.fillStyle = '#3ce8c3';
  const names = installedRefitNames(state);
  ctx.fillText(fitText(ctx, names.length ? names.join(' · ') : 'none', rw), rx, 624);

  // Grade ladder and restart prompt.
  ctx.textAlign = 'left';
  ctx.font = '700 16px sans-serif';
  ctx.fillStyle = DIM;
  ctx.fillText('GRADES  S 4200 · A 3000 · B 2100 · C 1200 · D', rx, 654);
  ctx.font = '800 22px sans-serif';
  ctx.fillStyle = GOLD;
  ctx.textAlign = 'right';
  ctx.fillText('R - NEW SURVEY', rx + rw, 652);
  ctx.textAlign = 'left';
}

// ---------------------------------------------------------------- hud root
export function drawHud(ctx, state) {
  if (state.mode === 'end') {
    drawEndScreen(ctx, state);
    return;
  }
  drawTopBar(ctx, state);
  drawDiscoveryLog(ctx, state);
  drawContractCards(ctx, state);
  drawBanner(ctx, state);
  drawMinimap(ctx, state);
  drawRoutePanel(ctx, state);
  drawDockPrompt(ctx, state);
  drawControlsStrip(ctx, state);
  if (state.mode === 'refit-choice') drawRefitChoice(ctx, state);
  if (state.mode === 'refit-panel') drawRefitPanel(ctx, state);
  if (state.mode === 'pause') drawPause(ctx);
}
