// Starfall Survey - world drawing: stars, nebula, planets, ship, effects.
// Hero-first rendering: one dominant textured planet per frame, a large
// detailed ship mid-action, luminous current bands with geometric
// chevrons, and course lines that read like a fork. The world is drawn
// first; hud.js draws last over solid backing so nothing covers the HUD.

import { makeRng, clamp, dist, VIEW_W, VIEW_H, roundRectPath } from './rng.js';
import { surveyRadiusFor, valueHintFor, HOME_X, HOME_Y } from './sector.js';
import { HUD_RECTS } from './hud.js';

export { VIEW_W, VIEW_H };

export function worldToScreen(state, x, y) {
  return { x: x - state.cam.x + VIEW_W / 2, y: y - state.cam.y + VIEW_H / 2 };
}
export function screenToWorld(state, x, y) {
  return { x: x + state.cam.x - VIEW_W / 2, y: y + state.cam.y - VIEW_H / 2 };
}

function onScreen(sx, sy, margin) {
  const m = margin || 0;
  return sx > -m && sx < VIEW_W + m && sy > -m && sy < VIEW_H + m;
}

function hitsHud(x, y, w, h) {
  for (const r of HUD_RECTS) {
    if (x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y) return true;
  }
  return false;
}

// ---------------------------------------------------------------- starfield
let starTiles = null;
function makeStarTiles() {
  const layers = [
    { n: 150, rMax: 1.1, alpha: 0.5 },
    { n: 110, rMax: 1.7, alpha: 0.75 },
    { n: 60, rMax: 2.4, alpha: 1 },
  ];
  starTiles = layers.map((layer, li) => {
    const c = document.createElement('canvas');
    c.width = VIEW_W; c.height = VIEW_H;
    const g = c.getContext('2d');
    const rng = makeRng(4242, 'stars' + li);
    for (let i = 0; i < layer.n; i++) {
      const x = rng.range(0, VIEW_W); const y = rng.range(0, VIEW_H);
      const r = rng.range(0.5, layer.rMax);
      const warm = rng.chance(0.25);
      g.fillStyle = warm ? 'rgba(255,230,190,' + layer.alpha + ')' : 'rgba(210,228,255,' + layer.alpha + ')';
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      if (r > 1.9) {
        g.strokeStyle = 'rgba(210,228,255,0.35)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x - r * 3, y); g.lineTo(x + r * 3, y);
        g.moveTo(x, y - r * 3); g.lineTo(x, y + r * 3);
        g.stroke();
      }
    }
    return c;
  });
}

function drawStarfield(ctx, state) {
  if (!starTiles) makeStarTiles();
  const factors = [0.12, 0.28, 0.5];
  starTiles.forEach((tile, i) => {
    const ox = -((state.cam.x * factors[i]) % VIEW_W);
    const oy = -((state.cam.y * factors[i]) % VIEW_H);
    ctx.drawImage(tile, ox, oy);
    ctx.drawImage(tile, ox + VIEW_W, oy);
    ctx.drawImage(tile, ox, oy + VIEW_H);
    ctx.drawImage(tile, ox + VIEW_W, oy + VIEW_H);
  });
}

function drawNebulaWashes(ctx, state) {
  for (const neb of state.nebulae) {
    const p = worldToScreen(state, neb.x, neb.y);
    if (!onScreen(p.x, p.y, neb.r)) continue;
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, neb.r);
    grad.addColorStop(0, neb.color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = neb.alpha;
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(p.x, p.y, neb.r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// ---------------------------------------------------------------- currents
function drawChevron(ctx, x, y, angle, size, color, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-size * 0.5, -size * 0.55);
  ctx.lineTo(size * 0.45, 0);
  ctx.lineTo(-size * 0.5, size * 0.55);
  ctx.stroke();
  ctx.restore();
}

function drawCurrentBands(ctx, state) {
  for (const current of state.currents) {
    const pts = current.path.map(([x, y]) => worldToScreen(state, x, y));
    // Luminous band body.
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = current.color;
    ctx.globalAlpha = 0.07;
    ctx.lineWidth = current.width;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = current.width * 0.45;
    ctx.stroke();
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Flowing chevrons, drawn as geometry (never text glyphs).
    const flowOffset = (state.time * current.speed * 0.55) % 150;
    for (const seg of current.segments) {
      const a = worldToScreen(state, seg.ax, seg.ay);
      const b = worldToScreen(state, seg.bx, seg.by);
      if (!onScreen(a.x, a.y, 400) && !onScreen(b.x, b.y, 400)) continue;
      const angle = Math.atan2(seg.dy, seg.dx);
      for (let d = flowOffset; d < seg.len; d += 150) {
        const x = a.x + seg.dx * d;
        const y = a.y + seg.dy * d;
        if (!onScreen(x, y, 20)) continue;
        drawChevron(ctx, x, y, angle, 17, current.color, 0.8);
      }
    }

    // Current name label on a solid pill at the band's middle segment.
    const mid = current.segments[Math.floor(current.segments.length / 2)];
    const mp = worldToScreen(state, (mid.ax + mid.bx) / 2, (mid.ay + mid.by) / 2);
    if (onScreen(mp.x, mp.y, 0) && !hitsHud(mp.x - 70, mp.y - 14, 140, 28)) {
      ctx.save();
      ctx.font = '700 16px sans-serif';
      const label = current.name.toUpperCase();
      const w = ctx.measureText(label).width + 22;
      ctx.fillStyle = 'rgba(6,12,26,0.88)';
      ctx.strokeStyle = current.color;
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, mp.x - w / 2, mp.y - 14, w, 28, 14);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = current.color;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, mp.x, mp.y + 1);
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------- planets
// roundRectPath lives in rng.js (shared view helpers) so render.js and
// hud.js can both use it without a circular import.

function shadeSphere(ctx, cx, cy, r) {
  const grad = ctx.createRadialGradient(cx - r * 0.45, cy - r * 0.4, r * 0.1, cx, cy, r * 1.05);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0)');
  grad.addColorStop(0.82, 'rgba(0,0,0,0.38)');
  grad.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
}

function atmosphereGlow(ctx, cx, cy, r, color) {
  const grad = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, r * 1.28);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, r * 1.28, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function drawRingedGiant(ctx, cx, cy, r, rng) {
  atmosphereGlow(ctx, cx, cy, r, 'rgba(255,196,120,0.55)');
  const tilt = -0.30;
  const ringRx = r * 1.72; const ringRy = r * 0.46;
  const drawRingHalf = (front) => {
    const bands = [
      { f: 1.0, w: r * 0.10, a: 0.85, c: '#e8d5ae' },
      { f: 0.88, w: r * 0.06, a: 0.55, c: '#c9b183' },
      { f: 0.76, w: r * 0.05, a: 0.35, c: '#a98f63' },
      { f: 1.12, w: r * 0.04, a: 0.4, c: '#f2e4c2' },
    ];
    for (const band of bands) {
      ctx.save();
      ctx.globalAlpha = band.a;
      ctx.strokeStyle = band.c;
      ctx.lineWidth = band.w;
      ctx.beginPath();
      if (front) ctx.ellipse(cx, cy, ringRx * band.f, ringRy * band.f, tilt, 0.06 * Math.PI, 0.94 * Math.PI);
      else ctx.ellipse(cx, cy, ringRx * band.f, ringRy * band.f, tilt, 1.06 * Math.PI, 1.94 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }
    // Ring shadow cast on the far side.
    if (!front) {
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = '#241a10';
      ctx.lineWidth = r * 0.08;
      ctx.beginPath();
      ctx.ellipse(cx, cy, ringRx * 0.97, ringRy * 0.97, tilt, 1.25 * Math.PI, 1.7 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }
  };

  drawRingHalf(false);

  // Banded gas body with wavy band edges.
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const base = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  base.addColorStop(0, '#e8c795'); base.addColorStop(0.5, '#d9a86c'); base.addColorStop(1, '#b07f4a');
  ctx.fillStyle = base;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const bandColors = ['#f0d7a8', '#c98f55', '#ecd2a0', '#b57e46', '#e5c184', '#a06a38', '#eecf9e'];
  const bandCount = 9;
  for (let i = 0; i < bandCount; i++) {
    const y0 = cy - r + (i * 2 * r) / bandCount;
    const bh = (2 * r) / bandCount;
    ctx.fillStyle = bandColors[i % bandColors.length];
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.moveTo(cx - r, y0 + bh);
    for (let x = -r; x <= r; x += 14) {
      ctx.lineTo(cx + x, y0 + Math.sin(x * 0.05 + i * 1.7) * 3.2);
    }
    ctx.lineTo(cx + r, y0 + bh);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Great spot.
  const spotX = cx + r * 0.34; const spotY = cy + r * 0.22;
  const spotGrad = ctx.createRadialGradient(spotX, spotY, 2, spotX, spotY, r * 0.3);
  spotGrad.addColorStop(0, '#e8703c'); spotGrad.addColorStop(0.6, '#c94f28'); spotGrad.addColorStop(1, 'rgba(160,60,30,0)');
  ctx.fillStyle = spotGrad;
  ctx.beginPath(); ctx.ellipse(spotX, spotY, r * 0.3, r * 0.17, -0.1, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,180,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(spotX, spotY, r * 0.31, r * 0.18, -0.1, 0, Math.PI * 2); ctx.stroke();
  // Turbulent streaks.
  ctx.strokeStyle = 'rgba(255,240,210,0.28)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const y = cy - r * 0.7 + rng.range(0, r * 1.4);
    ctx.beginPath();
    ctx.moveTo(cx - r * rng.range(0.4, 0.9), y);
    ctx.quadraticCurveTo(cx, y + rng.range(-8, 8), cx + r * rng.range(0.4, 0.9), y + rng.range(-5, 5));
    ctx.stroke();
  }
  ctx.restore();

  shadeSphere(ctx, cx, cy, r);
  drawRingHalf(true);

  // Moon with crater shading.
  const mx = cx + r * 1.8; const my = cy - r * 0.78; const mr = r * 0.17;
  const moonGrad = ctx.createRadialGradient(mx - mr * 0.4, my - mr * 0.4, 1, mx, my, mr);
  moonGrad.addColorStop(0, '#e8ecf2'); moonGrad.addColorStop(1, '#8a93a3');
  ctx.fillStyle = moonGrad;
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(90,100,118,0.5)';
  ctx.beginPath(); ctx.arc(mx - mr * 0.3, my + mr * 0.2, mr * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(mx + mr * 0.35, my - mr * 0.3, mr * 0.15, 0, Math.PI * 2); ctx.fill();
}

export function drawOceanWorld(ctx, cx, cy, r, rng) {
  atmosphereGlow(ctx, cx, cy, r, 'rgba(110,200,255,0.5)');
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const sea = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.4, r * 0.1, cx, cy, r);
  sea.addColorStop(0, '#3f9fd8'); sea.addColorStop(0.6, '#1d6fb4'); sea.addColorStop(1, '#0d4476');
  ctx.fillStyle = sea;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // Continents: seeded blobby polygons with sandy rims.
  for (let c = 0; c < 4; c++) {
    const ccx = cx + rng.range(-r * 0.55, r * 0.55);
    const ccy = cy + rng.range(-r * 0.5, r * 0.5);
    const cr = rng.range(r * 0.2, r * 0.38);
    const pts = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = cr * rng.range(0.55, 1.15);
      pts.push([ccx + Math.cos(a) * rr, ccy + Math.sin(a) * rr * 0.8]);
    }
    ctx.fillStyle = '#d9c48a';
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3f9e5f';
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const ix = ccx + (x - ccx) * 0.78; const iy = ccy + (y - ccy) * 0.78;
      if (i === 0) ctx.moveTo(ix, iy); else ctx.lineTo(ix, iy);
    });
    ctx.closePath(); ctx.fill();
  }
  // Cloud streaks.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const y = cy + rng.range(-r * 0.75, r * 0.75);
    const x0 = cx + rng.range(-r * 0.8, -r * 0.1);
    ctx.lineWidth = rng.range(3, 7);
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.quadraticCurveTo(x0 + r * 0.4, y + rng.range(-7, 7), x0 + r * rng.range(0.6, 1.0), y + rng.range(-4, 4));
    ctx.stroke();
  }
  // Specular sheen.
  const sheen = ctx.createRadialGradient(cx - r * 0.42, cy - r * 0.42, 1, cx - r * 0.42, cy - r * 0.42, r * 0.55);
  sheen.addColorStop(0, 'rgba(255,255,255,0.5)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
  shadeSphere(ctx, cx, cy, r);
}

export function drawVolcanicWorld(ctx, cx, cy, r, rng) {
  atmosphereGlow(ctx, cx, cy, r, 'rgba(255,110,50,0.45)');
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const rock = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.4, r * 0.1, cx, cy, r);
  rock.addColorStop(0, '#4a3428'); rock.addColorStop(0.6, '#2c1d16'); rock.addColorStop(1, '#170d09');
  ctx.fillStyle = rock;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // Glowing cracks.
  for (let i = 0; i < 9; i++) {
    let x = cx + rng.range(-r * 0.7, r * 0.7);
    let y = cy + rng.range(-r * 0.7, r * 0.7);
    ctx.strokeStyle = 'rgba(255,90,30,0.35)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x, y);
    const pts = [[x, y]];
    for (let s = 0; s < 5; s++) {
      x += rng.range(-r * 0.3, r * 0.3); y += rng.range(-r * 0.25, r * 0.25);
      pts.push([x, y]); ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = '#ffb03c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    pts.forEach(([px, py], j) => (j === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
  }
  // Lava pools.
  for (let i = 0; i < 4; i++) {
    const x = cx + rng.range(-r * 0.6, r * 0.6);
    const y = cy + rng.range(-r * 0.6, r * 0.6);
    const pr = rng.range(r * 0.08, r * 0.16);
    const pool = ctx.createRadialGradient(x, y, 1, x, y, pr);
    pool.addColorStop(0, '#ffd75e'); pool.addColorStop(0.5, '#ff7a2e'); pool.addColorStop(1, 'rgba(200,60,20,0)');
    ctx.fillStyle = pool;
    ctx.beginPath(); ctx.arc(x, y, pr, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  shadeSphere(ctx, cx, cy, r);
}

export function drawIceWorld(ctx, cx, cy, r, rng) {
  atmosphereGlow(ctx, cx, cy, r, 'rgba(170,225,255,0.5)');
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const ice = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.4, r * 0.1, cx, cy, r);
  ice.addColorStop(0, '#eaf6ff'); ice.addColorStop(0.55, '#a8d4f0'); ice.addColorStop(1, '#5e93c4');
  ctx.fillStyle = ice;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // Facets.
  const facetColors = ['rgba(255,255,255,0.35)', 'rgba(140,200,240,0.3)', 'rgba(90,150,210,0.3)'];
  for (let i = 0; i < 14; i++) {
    const x = cx + rng.range(-r * 0.85, r * 0.85);
    const y = cy + rng.range(-r * 0.85, r * 0.85);
    const s = rng.range(r * 0.15, r * 0.4);
    ctx.fillStyle = facetColors[i % facetColors.length];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + s, y + s * rng.range(0.2, 0.6));
    ctx.lineTo(x + s * rng.range(0.3, 0.8), y + s);
    ctx.closePath(); ctx.fill();
  }
  // Fracture lines.
  ctx.strokeStyle = 'rgba(70,130,190,0.65)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 7; i++) {
    let x = cx + rng.range(-r * 0.7, r * 0.7);
    let y = cy + rng.range(-r * 0.7, r * 0.7);
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) { x += rng.range(-r * 0.25, r * 0.25); y += rng.range(-r * 0.2, r * 0.2); ctx.lineTo(x, y); }
    ctx.stroke();
  }
  ctx.restore();
  shadeSphere(ctx, cx, cy, r);
}

export function drawDesertWorld(ctx, cx, cy, r, rng) {
  atmosphereGlow(ctx, cx, cy, r, 'rgba(255,200,130,0.4)');
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const sand = ctx.createRadialGradient(cx - r * 0.4, cy - r * 0.4, r * 0.1, cx, cy, r);
  sand.addColorStop(0, '#eec98e'); sand.addColorStop(0.6, '#cf9a58'); sand.addColorStop(1, '#96683a');
  ctx.fillStyle = sand;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // Dune bands.
  ctx.strokeStyle = 'rgba(150,100,50,0.4)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    const y = cy - r * 0.6 + i * r * 0.3;
    ctx.beginPath();
    ctx.moveTo(cx - r, y);
    ctx.quadraticCurveTo(cx, y + rng.range(-10, 10), cx + r, y + rng.range(-6, 6));
    ctx.stroke();
  }
  // Craters with rim light.
  for (let i = 0; i < 9; i++) {
    const x = cx + rng.range(-r * 0.75, r * 0.75);
    const y = cy + rng.range(-r * 0.75, r * 0.75);
    const cr = rng.range(r * 0.06, r * 0.16);
    ctx.fillStyle = 'rgba(120,80,40,0.55)';
    ctx.beginPath(); ctx.arc(x, y, cr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,180,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, cr, Math.PI * 0.9, Math.PI * 1.7); ctx.stroke();
  }
  ctx.restore();
  shadeSphere(ctx, cx, cy, r);
}

const PLANET_DRAWERS = {
  giant: drawRingedGiant,
  ocean: drawOceanWorld,
  volcanic: drawVolcanicWorld,
  ice: drawIceWorld,
  desert: drawDesertWorld,
};

const spriteCache = new Map();
function planetSprite(site) {
  const key = site.id + ':' + site.type + ':' + site.seed;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const drawer = PLANET_DRAWERS[site.type];
  if (!drawer) return null;
  const scale = site.type === 'giant' ? 2.3 : 1.35;
  const size = Math.ceil(site.r * 2 * scale) + 8;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  drawer(g, size / 2, size / 2, site.r, makeRng(site.seed, 'planet'));
  const sprite = { canvas: c, half: size / 2 };
  spriteCache.set(key, sprite);
  return sprite;
}

// ---------------------------------------------------------------- anomalies
function drawCrystalBloom(ctx, sx, sy, r, seed, t) {
  const rng = makeRng(seed, 'crystal');
  const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, r * 1.5);
  glow.addColorStop(0, 'rgba(150,240,255,0.4)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(sx, sy, r * 1.5, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 11; i++) {
    const a = rng.range(0, Math.PI * 2);
    const len = rng.range(r * 0.5, r * 1.15);
    const wdt = rng.range(5, 11);
    const tipX = sx + Math.cos(a) * len; const tipY = sy + Math.sin(a) * len;
    const px = Math.cos(a + Math.PI / 2) * wdt; const py = Math.sin(a + Math.PI / 2) * wdt;
    const shard = ctx.createLinearGradient(sx, sy, tipX, tipY);
    shard.addColorStop(0, '#2e7fa8'); shard.addColorStop(1, '#bdf3ff');
    ctx.fillStyle = shard;
    ctx.beginPath();
    ctx.moveTo(sx + px, sy + py); ctx.lineTo(tipX, tipY); ctx.lineTo(sx - px, sy - py);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(220,250,255,0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(tipX, tipY); ctx.stroke();
  }
  const pulse = 0.7 + 0.3 * Math.sin(t * 2.2);
  ctx.fillStyle = 'rgba(230,255,255,' + pulse + ')';
  ctx.beginPath(); ctx.arc(sx, sy, r * 0.16, 0, Math.PI * 2); ctx.fill();
}

export function drawDerelictHulk(ctx, sx, sy, r, seed, t) {
  const rng = makeRng(seed, 'derelict');
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(0.5);
  // Broken hull: two separated sections with a torn gap.
  const hullGrad = ctx.createLinearGradient(-r, -r * 0.4, r, r * 0.4);
  hullGrad.addColorStop(0, '#9fb2c4'); hullGrad.addColorStop(0.5, '#5d7086'); hullGrad.addColorStop(1, '#33414f');
  ctx.fillStyle = hullGrad;
  ctx.beginPath();
  ctx.moveTo(-r * 1.25, -r * 0.28); ctx.lineTo(-r * 0.25, -r * 0.34); ctx.lineTo(-r * 0.1, -r * 0.1);
  ctx.lineTo(-r * 0.3, r * 0.05); ctx.lineTo(-r * 0.15, r * 0.3); ctx.lineTo(-r * 1.1, r * 0.34);
  ctx.lineTo(-r * 1.4, 0);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(r * 0.15, -r * 0.3); ctx.lineTo(r * 1.1, -r * 0.2); ctx.lineTo(r * 1.45, 0);
  ctx.lineTo(r * 1.05, r * 0.26); ctx.lineTo(r * 0.3, r * 0.32); ctx.lineTo(r * 0.2, r * 0.05);
  ctx.lineTo(r * 0.35, -r * 0.08);
  ctx.closePath(); ctx.fill();
  // Hull ribs and dark windows.
  ctx.strokeStyle = 'rgba(20,30,42,0.7)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const x = -r * 1.1 + i * r * 0.22;
    ctx.beginPath(); ctx.moveTo(x, -r * 0.3); ctx.lineTo(x + r * 0.05, r * 0.3); ctx.stroke();
  }
  ctx.fillStyle = '#101c28';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(r * 0.35 + i * r * 0.16, -r * 0.12, r * 0.09, r * 0.09);
  }
  // Snapped mast.
  ctx.strokeStyle = '#7e93a8';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-r * 0.8, -r * 0.3); ctx.lineTo(-r * 1.0, -r * 0.85); ctx.stroke();
  ctx.restore();
  // Debris field.
  ctx.fillStyle = 'rgba(150,168,188,0.8)';
  for (let i = 0; i < 12; i++) {
    const a = rng.range(0, Math.PI * 2); const d = rng.range(r * 0.9, r * 1.7);
    ctx.save();
    ctx.translate(sx + Math.cos(a) * d, sy + Math.sin(a) * d);
    ctx.rotate(rng.range(0, 3));
    ctx.fillRect(-4, -2, rng.range(5, 12), 3);
    ctx.restore();
  }
  // Blinking beacon.
  const blink = (t % 1.6) < 0.25;
  if (blink) {
    const bg = ctx.createRadialGradient(sx, sy - r * 0.5, 1, sx, sy - r * 0.5, 26);
    bg.addColorStop(0, 'rgba(255,90,80,0.9)'); bg.addColorStop(1, 'rgba(255,90,80,0)');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(sx, sy - r * 0.5, 26, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = blink ? '#ff5a50' : '#7a2e2a';
  ctx.beginPath(); ctx.arc(sx, sy - r * 0.5, 4, 0, Math.PI * 2); ctx.fill();
}

function drawAncientGate(ctx, sx, sy, r, t) {
  ctx.save();
  ctx.translate(sx, sy);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 1.3);
  glow.addColorStop(0, 'rgba(140,200,255,0.35)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, r * 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(t * 0.12);
  const segments = 10;
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2 + 0.06;
    const a1 = ((i + 1) / segments) * Math.PI * 2 - 0.06;
    ctx.strokeStyle = i % 2 ? '#8fb7d8' : '#c8ddef';
    ctx.lineWidth = r * 0.16;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.82, a0, a1); ctx.stroke();
    const mid = (a0 + a1) / 2;
    ctx.fillStyle = '#ffd75e';
    ctx.beginPath(); ctx.arc(Math.cos(mid) * r * 0.82, Math.sin(mid) * r * 0.82, 3.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(160,210,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2); ctx.stroke();
  const core = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.4);
  core.addColorStop(0, 'rgba(200,235,255,0.85)'); core.addColorStop(1, 'rgba(80,140,220,0)');
  ctx.fillStyle = core;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawNebulaHeart(ctx, sx, sy, r, t) {
  const pulse = 1 + 0.07 * Math.sin(t * 1.8);
  for (let i = 3; i >= 1; i--) {
    const rr = r * (0.5 + i * 0.35) * pulse;
    const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, rr);
    g.addColorStop(0, 'rgba(255,150,200,' + (0.22 / i) + ')');
    g.addColorStop(1, 'rgba(120,60,180,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sx, sy, rr, 0, Math.PI * 2); ctx.fill();
  }
  const core = ctx.createRadialGradient(sx, sy, 1, sx, sy, r * 0.4 * pulse);
  core.addColorStop(0, '#ffffff'); core.addColorStop(0.4, '#ffc8e8'); core.addColorStop(1, 'rgba(255,120,190,0)');
  ctx.fillStyle = core;
  ctx.beginPath(); ctx.arc(sx, sy, r * 0.4 * pulse, 0, Math.PI * 2); ctx.fill();
}

function drawMagnetar(ctx, sx, sy, r, t) {
  ctx.save();
  ctx.translate(sx, sy);
  for (let i = 1; i <= 3; i++) {
    ctx.strokeStyle = 'rgba(140,200,255,' + (0.5 - i * 0.11) + ')';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * (0.7 + i * 0.45), r * (0.35 + i * 0.3), 0.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  const spin = t * 2.4;
  ctx.strokeStyle = 'rgba(190,230,255,0.75)';
  ctx.lineWidth = 3;
  for (const off of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(spin + off) * r * 0.2, Math.sin(spin + off) * r * 0.2);
    ctx.lineTo(Math.cos(spin + off) * r * 1.5, Math.sin(spin + off) * r * 1.5);
    ctx.stroke();
  }
  const core = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.42);
  core.addColorStop(0, '#ffffff'); core.addColorStop(0.5, '#a8d8ff'); core.addColorStop(1, 'rgba(90,160,255,0)');
  ctx.fillStyle = core;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawDepotPod(ctx, sx, sy, r, t) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(Math.sin(t * 0.6) * 0.15);
  const body = ctx.createLinearGradient(-r, -r, r, r);
  body.addColorStop(0, '#ffd75e'); body.addColorStop(1, '#c98f2e');
  ctx.fillStyle = body;
  roundRectPath(ctx, -r * 0.7, -r * 0.5, r * 1.4, r, 6);
  ctx.fill();
  ctx.strokeStyle = '#7a5a1e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#57e6ff';
  ctx.beginPath(); ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawChainBeacon(ctx, sx, sy, r, t, charted) {
  ctx.save();
  ctx.translate(sx, sy);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 1.4);
  glow.addColorStop(0, charted ? 'rgba(255,215,94,0.4)' : 'rgba(255,215,94,0.22)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, r * 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffd75e';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.55); ctx.lineTo(r * 0.3, r * 0.2); ctx.lineTo(-r * 0.3, r * 0.2);
  ctx.closePath();
  ctx.fillStyle = charted ? '#ffd75e' : 'rgba(255,215,94,0.35)';
  ctx.fill();
  const blink = (t % 2) < 0.3;
  ctx.fillStyle = blink ? '#fff3c4' : '#c9a83c';
  ctx.beginPath(); ctx.arc(0, -r * 0.55, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawHomeBeacon(ctx, sx, sy, t) {
  ctx.save();
  ctx.translate(sx, sy);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 120);
  glow.addColorStop(0, 'rgba(120,255,190,0.3)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, 120, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7dff9a';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(125,255,154,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 58, t * 0.3, t * 0.3 + Math.PI * 1.4); ctx.stroke();
  ctx.fillStyle = '#dfffe9';
  ctx.beginPath();
  ctx.moveTo(0, -26); ctx.lineTo(16, 14); ctx.lineTo(-16, 14);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7dff9a';
  ctx.beginPath(); ctx.arc(0, -26, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawAsteroids(ctx, state) {
  for (const ast of state.asteroids) {
    const p = worldToScreen(state, ast.x, ast.y);
    if (!onScreen(p.x, p.y, 80)) continue;
    const rng = makeRng(ast.seed, 'asteroid');
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ast.rot + state.time * ast.spin);
    ctx.beginPath();
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = ast.r * rng.range(0.7, 1.1);
      const x = Math.cos(a) * rr; const y = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(-ast.r, -ast.r, ast.r, ast.r);
    g.addColorStop(0, '#8a7a68'); g.addColorStop(1, '#3a322a');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,170,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, ast.r * 0.92, Math.PI * 0.9, Math.PI * 1.6); ctx.stroke();
    ctx.restore();
  }
}

// ---------------------------------------------------------------- ship
export function drawSurveyShip(ctx, state, sx, sy) {
  const ship = state.ship;
  const t = state.time;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle);
  const L = 104; // ship length in px at 1280 wide
  const W = 40;

  // Engine flame (twin plumes with the Ion Thruster refit).
  const flameLen = ship.thrusting ? (ship.boosting ? 62 : 42) * (0.9 + 0.14 * Math.sin(t * 31)) : 12;
  const plumeOffsets = state.refits.has('ion') ? [-9, 9] : [0];
  for (const off of plumeOffsets) {
    const fg = ctx.createLinearGradient(-L * 0.42, off, -L * 0.42 - flameLen, off);
    fg.addColorStop(0, '#fff3c4'); fg.addColorStop(0.35, '#ffb03c'); fg.addColorStop(1, 'rgba(255,90,30,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-L * 0.42, off - 7);
    ctx.lineTo(-L * 0.42 - flameLen, off);
    ctx.lineTo(-L * 0.42, off + 7);
    ctx.closePath(); ctx.fill();
  }

  // Wings and fins.
  ctx.fillStyle = '#3c5a78';
  ctx.beginPath();
  ctx.moveTo(-L * 0.05, -W * 0.3); ctx.lineTo(-L * 0.38, -W * 0.95); ctx.lineTo(-L * 0.42, -W * 0.2);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-L * 0.05, W * 0.3); ctx.lineTo(-L * 0.38, W * 0.95); ctx.lineTo(-L * 0.42, W * 0.2);
  ctx.closePath(); ctx.fill();
  if (state.refits.has('cryo')) {
    ctx.fillStyle = '#57e6ff';
    ctx.beginPath();
    ctx.moveTo(-L * 0.1, -W * 0.42); ctx.lineTo(-L * 0.3, -W * 1.05); ctx.lineTo(-L * 0.36, -W * 0.42);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-L * 0.1, W * 0.42); ctx.lineTo(-L * 0.3, W * 1.05); ctx.lineTo(-L * 0.36, W * 0.42);
    ctx.closePath(); ctx.fill();
  }

  // Hull with panel shading.
  const hull = ctx.createLinearGradient(0, -W * 0.5, 0, W * 0.5);
  hull.addColorStop(0, '#e8f2fb'); hull.addColorStop(0.45, '#9fc0dc'); hull.addColorStop(1, '#4a6a8c');
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(L * 0.52, 0);
  ctx.lineTo(L * 0.2, -W * 0.42);
  ctx.lineTo(-L * 0.3, -W * 0.46);
  ctx.lineTo(-L * 0.44, -W * 0.22);
  ctx.lineTo(-L * 0.44, W * 0.22);
  ctx.lineTo(-L * 0.3, W * 0.46);
  ctx.lineTo(L * 0.2, W * 0.42);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(16,32,52,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Ablative carapace plates.
  if (state.refits.has('carapace')) {
    ctx.fillStyle = '#7a5a3c';
    ctx.beginPath();
    ctx.moveTo(L * 0.1, -W * 0.4); ctx.lineTo(-L * 0.28, -W * 0.42); ctx.lineTo(-L * 0.3, -W * 0.12); ctx.lineTo(L * 0.08, -W * 0.1);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(L * 0.1, W * 0.4); ctx.lineTo(-L * 0.28, W * 0.42); ctx.lineTo(-L * 0.3, W * 0.12); ctx.lineTo(L * 0.08, W * 0.1);
    ctx.closePath(); ctx.fill();
  }

  // Panel lines, stripe, canopy.
  ctx.strokeStyle = 'rgba(20,40,64,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(L * 0.05, -W * 0.42); ctx.lineTo(L * 0.05, W * 0.42); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-L * 0.22, -W * 0.44); ctx.lineTo(-L * 0.22, W * 0.44); ctx.stroke();
  ctx.fillStyle = '#ff9a3c';
  ctx.fillRect(-L * 0.44, -3, L * 0.5, 6);
  const canopy = ctx.createRadialGradient(L * 0.3, -4, 1, L * 0.28, 0, 15);
  canopy.addColorStop(0, '#d8f6ff'); canopy.addColorStop(1, '#2e7fb8');
  ctx.fillStyle = canopy;
  ctx.beginPath(); ctx.ellipse(L * 0.28, 0, 15, 9, 0, 0, Math.PI * 2); ctx.fill();

  // Slipstream coil glow.
  if (state.refits.has('slipstream')) {
    ctx.strokeStyle = 'rgba(60,232,195,0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(-L * 0.36, 0, 9, W * 0.34, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();

  // Harmonic scanner ring arc around the ship.
  if (state.refits.has('harmonic')) {
    ctx.save();
    ctx.strokeStyle = 'rgba(87,230,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx, sy, 66, t * 0.8, t * 0.8 + Math.PI * 1.2); ctx.stroke();
    ctx.restore();
  }
  // Skim glow.
  if (ship.skimGlow > 0) {
    ctx.save();
    ctx.globalAlpha = ship.skimGlow * 0.5;
    const g = ctx.createRadialGradient(sx, sy, 4, sx, sy, 70);
    g.addColorStop(0, 'rgba(255,215,94,0.8)'); g.addColorStop(1, 'rgba(255,215,94,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(sx, sy, 70, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawShipTrail(ctx, state) {
  const trail = state.ship.trail;
  if (trail.length < 3) return;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 1; i < trail.length; i++) {
    const a = worldToScreen(state, trail[i - 1].x, trail[i - 1].y);
    const b = worldToScreen(state, trail[i].x, trail[i].y);
    const f = i / trail.length;
    ctx.strokeStyle = 'rgba(120,210,255,' + (f * 0.4) + ')';
    ctx.lineWidth = 1 + f * 4;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- survey
export function surveyProgressRing(ctx, sx, sy, radius, progress, label) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,215,94,0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 7]);
  ctx.beginPath(); ctx.arc(sx, sy, radius, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ffd75e';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(sx, sy, radius, -Math.PI / 2, -Math.PI / 2 + clamp(progress, 0, 1) * Math.PI * 2);
  ctx.stroke();
  if (label) {
    ctx.font = '700 17px sans-serif';
    const w = ctx.measureText(label).width + 20;
    // Try above the ring, below it, then inside the ring's lower arc:
    // the progress label must never sit under a HUD panel.
    const spots = [
      { x: sx - w / 2, y: sy - radius - 34 },
      { x: sx - w / 2, y: sy + radius + 8 },
      { x: sx - w / 2, y: sy + radius - 38 },
      { x: sx - w / 2, y: sy - radius + 12 },
    ];
    const spot = spots.find((s) => s.x > 4 && s.x + w < VIEW_W - 4 && s.y > 102 && s.y + 26 < VIEW_H - 34 && !hitsHud(s.x, s.y, w, 26));
    if (spot) {
      ctx.fillStyle = 'rgba(6,12,26,0.9)';
      roundRectPath(ctx, spot.x, spot.y, w, 26, 8);
      ctx.fill();
      ctx.strokeStyle = '#ffd75e';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#ffd75e';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, spot.x + w / 2, spot.y + 14);
    }
  }
  ctx.restore();
}

function drawScanRing(ctx, state) {
  if (!state.scan.active) return;
  const p = worldToScreen(state, state.scan.x, state.scan.y);
  const r = state.scan.r;
  ctx.save();
  const g = ctx.createRadialGradient(p.x, p.y, Math.max(0, r - 60), p.x, p.y, r);
  g.addColorStop(0, 'rgba(87,230,255,0)');
  g.addColorStop(1, 'rgba(87,230,255,0.16)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(87,230,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- routes
function polylineMidpoint(pts) {
  let total = 0;
  const lens = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = dist(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
    lens.push(l);
    total += l;
  }
  let want = total / 2;
  for (let i = 0; i < lens.length; i++) {
    if (want <= lens[i]) {
      const t = lens[i] === 0 ? 0 : want / lens[i];
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * t,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * t,
      };
    }
    want -= lens[i];
  }
  return pts[pts.length - 1];
}

// The two big course-cost labels, as rects: site labels avoid these
// rects too, so a course label never lands on a site label.
export function routeLabelRects(ctx, state) {
  if (!state.route) return [];
  ctx.save();
  ctx.font = '800 30px sans-serif';
  const rects = [];
  const specs = [
    { course: state.route.burn, text: 'BURN ' + state.route.burn.fuel + ' FUEL', color: '#ff9a3c', dy: -38 },
    { course: state.route.ride, text: 'RIDE ' + state.route.ride.fuel + ' FUEL', color: '#3ce8c3', dy: 42 },
  ];
  for (const spec of specs) {
    const pts = spec.course.line.map(([x, y]) => worldToScreen(state, x, y));
    const mid = polylineMidpoint(pts);
    const w = ctx.measureText(spec.text).width + 26;
    const h = 44;
    let lx = clamp(mid.x - w / 2, 8, VIEW_W - w - 8);
    let ly = clamp(mid.y + spec.dy - h / 2, 104, VIEW_H - h - 36);
    if (hitsHud(lx, ly, w, h)) ly = clamp(ly - 76, 104, VIEW_H - h - 36);
    rects.push({ x: lx, y: ly, w, h, text: spec.text, color: spec.color });
  }
  ctx.restore();
  return rects;
}

function drawRouteLabel(ctx, rect) {
  ctx.save();
  ctx.font = '800 30px sans-serif';
  ctx.fillStyle = 'rgba(6,12,26,0.92)';
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fill();
  ctx.strokeStyle = rect.color;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = rect.color;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(rect.text, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
  ctx.restore();
}

function drawCourseLine(ctx, state, line, color, chosen) {
  const pts = line.map(([x, y]) => worldToScreen(state, x, y));
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = chosen ? 0.95 : 0.55;
  ctx.lineWidth = chosen ? 4 : 3;
  ctx.setLineDash(chosen ? [] : [12, 8]);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();
  ctx.setLineDash([]);
  // Direction chevrons along the course.
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]; const b = pts[i + 1];
    const segLen = dist(a.x, a.y, b.x, b.y);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    for (let d = 90; d < segLen; d += 130) {
      const x = a.x + Math.cos(angle) * d;
      const y = a.y + Math.sin(angle) * d;
      if (onScreen(x, y, 0)) drawChevron(ctx, x, y, angle, 15, color, chosen ? 0.95 : 0.6);
    }
  }
  ctx.restore();
  return pts;
}

function drawRouteFork(ctx, state) {
  const route = state.route;
  if (!route) return;
  drawCourseLine(ctx, state, route.burn.line, '#ff9a3c', route.chosen === 'burn');
  drawCourseLine(ctx, state, route.ride.line, '#3ce8c3', route.chosen === 'ride');
  // Target marker.
  const tp = worldToScreen(state, route.target.x, route.target.y);
  if (onScreen(tp.x, tp.y, 30)) {
    ctx.save();
    ctx.strokeStyle = '#ffd75e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tp.x, tp.y - 20); ctx.lineTo(tp.x + 15, tp.y); ctx.lineTo(tp.x, tp.y + 20); ctx.lineTo(tp.x - 15, tp.y);
    ctx.closePath(); ctx.stroke();
    ctx.restore();
  }
}

function drawRouteLabels(ctx, state) {
  for (const rect of routeLabelRects(ctx, state)) drawRouteLabel(ctx, rect);
}

// ---------------------------------------------------------------- labels
function rectHitsSegment(rx, ry, rw, rh, ax, ay, bx, by) {
  // Segment vs rect: sample the segment coarsely; labels are wide, so
  // coarse sampling still catches every real crossing.
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const x = ax + (bx - ax) * (i / steps);
    const y = ay + (by - ay) * (i / steps);
    if (x >= rx && x <= rx + rw && y >= ry && y <= ry + rh) return true;
  }
  return false;
}

function labelHitsRoute(ctx, state, lx, ly, w, h) {
  if (!state.route) return false;
  for (const course of [state.route.burn, state.route.ride]) {
    const pts = course.line.map(([x, y]) => worldToScreen(state, x, y));
    for (let i = 0; i < pts.length - 1; i++) {
      if (rectHitsSegment(lx, ly, w, h, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y)) return true;
    }
  }
  for (const rect of routeLabelRects(ctx, state)) {
    if (lx < rect.x + rect.w && lx + w > rect.x && ly < rect.y + rect.h && ly + h > rect.y) return true;
  }
  return false;
}

function drawSiteLabels(ctx, state) {
  const placed = [];
  const labelFor = (site) => {
    const p = worldToScreen(state, site.x, site.y);
    if (!onScreen(p.x, p.y, 40)) return;
    const isTrace = state.traceId === site.id;
    const main = site.name;
    const sub = site.charted ? 'CHARTED' : valueHintFor(site) + (isTrace ? ' - TRACE' : '');
    ctx.save();
    ctx.font = '700 16px sans-serif';
    const wMain = ctx.measureText(main).width;
    ctx.font = '700 15px sans-serif';
    const wSub = ctx.measureText(sub).width;
    const w = Math.max(wMain, wSub) + 20;
    const h = 42;
    // Labels sit on solid pills and never overlap HUD panels, route
    // lines, or each other: try above, below, left, then right of the
    // site, and skip the label rather than shrink it.
    const tries = [
      { x: p.x - w / 2, y: p.y - site.r - 52 },
      { x: p.x - w / 2, y: p.y + site.r + 12 },
      { x: p.x - site.r - w - 14, y: p.y - h / 2 },
      { x: p.x + site.r + 14, y: p.y - h / 2 },
    ];
    let spot = null;
    for (const t of tries) {
      const lx = clamp(t.x, 6, VIEW_W - w - 6);
      const ly = clamp(t.y, 102, VIEW_H - h - 34);
      if (hitsHud(lx, ly, w, h)) continue;
      if (labelHitsRoute(ctx, state, lx, ly, w, h)) continue;
      let clash = false;
      for (const q of placed) {
        if (lx < q.x + q.w && lx + w > q.x && ly < q.y + q.h && ly + h > q.y) { clash = true; break; }
      }
      if (clash) continue;
      spot = { x: lx, y: ly };
      break;
    }
    if (!spot) { ctx.restore(); return; }
    const lx = spot.x; const ly = spot.y;
    placed.push({ x: lx, y: ly, w, h });
    ctx.fillStyle = 'rgba(6,12,26,0.9)';
    roundRectPath(ctx, lx, ly, w, h, 9);
    ctx.fill();
    ctx.strokeStyle = site.charted ? '#7dff9a' : isTrace ? '#ffd75e' : '#4a7ab5';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = '700 16px sans-serif';
    ctx.fillStyle = '#eef6ff';
    ctx.fillText(main, lx + w / 2, ly + 17);
    ctx.font = '700 15px sans-serif';
    ctx.fillStyle = site.charted ? '#7dff9a' : '#ffd75e';
    ctx.fillText(sub, lx + w / 2, ly + 35);
    ctx.restore();
  };

  // Labeled sites: revealed ones, plus the trace target. Fewer, larger
  // labels beat many small ones; overlaps are skipped, never shrunk.
  const candidates = state.sites
    .filter((s) => (s.revealed || state.traceId === s.id) && !(s.cloaked && !state.refits.has('harmonic') && !s.charted))
    .sort((a, b) => dist(state.ship.x, state.ship.y, a.x, a.y) - dist(state.ship.x, state.ship.y, b.x, b.y))
    .slice(0, 7);
  for (const site of candidates) labelFor(site);

  // Unrevealed sites show only a faint chart dot once scanned nearby.
  for (const site of state.sites) {
    if (site.revealed || site.charted) continue;
    const p = worldToScreen(state, site.x, site.y);
    if (!onScreen(p.x, p.y, 10)) continue;
    ctx.save();
    ctx.fillStyle = 'rgba(160,190,230,0.5)';
    ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawStormOverlay(ctx, state) {
  if (!state.storm.active) return;
  ctx.save();
  ctx.fillStyle = 'rgba(80,40,120,0.13)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.strokeStyle = 'rgba(200,170,255,0.5)';
  ctx.lineWidth = 2;
  const off = (state.time * 700) % 90;
  for (let i = -8; i < 26; i++) {
    const x = i * 90 + off;
    ctx.beginPath();
    ctx.moveTo(x, -20);
    ctx.lineTo(x - 130, VIEW_H + 20);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- world
export function drawWorld(ctx, state) {
  ctx.fillStyle = '#060a18';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawNebulaWashes(ctx, state);
  drawStarfield(ctx, state);
  drawCurrentBands(ctx, state);
  drawAsteroids(ctx, state);

  // Home beacon.
  const homeP = worldToScreen(state, HOME_X, HOME_Y);
  if (onScreen(homeP.x, homeP.y, 140)) drawHomeBeacon(ctx, homeP.x, homeP.y, state.time);

  // Sites: planets from pre-rendered sprites, anomalies drawn live.
  for (const site of state.sites) {
    const p = worldToScreen(state, site.x, site.y);
    const margin = site.r * 2.4 + 60;
    if (!onScreen(p.x, p.y, margin)) continue;
    const sprite = planetSprite(site);
    if (sprite) {
      ctx.drawImage(sprite.canvas, p.x - sprite.half, p.y - sprite.half);
    } else if (site.type === 'crystal') {
      drawCrystalBloom(ctx, p.x, p.y, site.r, site.seed, state.time);
    } else if (site.type === 'derelict') {
      drawDerelictHulk(ctx, p.x, p.y, site.r, site.seed, state.time);
    } else if (site.type === 'gate') {
      drawAncientGate(ctx, p.x, p.y, site.r, state.time);
    } else if (site.type === 'nebula') {
      drawNebulaHeart(ctx, p.x, p.y, site.r, state.time);
    } else if (site.type === 'magnetar') {
      drawMagnetar(ctx, p.x, p.y, site.r, state.time);
    } else if (site.type === 'depot') {
      drawDepotPod(ctx, p.x, p.y, site.r, state.time);
    } else if (site.type === 'chain') {
      drawChainBeacon(ctx, p.x, p.y, site.r, state.time, site.charted);
    }

    // Survey ring around the active survey target.
    if (state.survey.siteId === site.id && !site.charted) {
      const pct = Math.round(clamp(state.survey.progress, 0, 1) * 100);
      surveyProgressRing(ctx, p.x, p.y, surveyRadiusFor(site), state.survey.progress, 'SURVEYING ' + pct + '%');
    } else if (!site.charted && site.revealed) {
      ctx.save();
      ctx.strokeStyle = 'rgba(140,190,240,0.4)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.beginPath(); ctx.arc(p.x, p.y, surveyRadiusFor(site), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (site.charted) {
      ctx.save();
      ctx.strokeStyle = '#7dff9a';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      const cxp = p.x + site.r * 0.72; const cyp = p.y - site.r * 0.72;
      ctx.beginPath();
      ctx.moveTo(cxp - 9, cyp); ctx.lineTo(cxp - 2, cyp + 8); ctx.lineTo(cxp + 11, cyp - 9);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawScanRing(ctx, state);
  drawRouteFork(ctx, state);

  // Waypoint marker.
  if (state.waypoint) {
    const wp = worldToScreen(state, state.waypoint.x, state.waypoint.y);
    if (onScreen(wp.x, wp.y, 20)) {
      ctx.save();
      ctx.strokeStyle = '#57e6ff';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(wp.x, wp.y, 12, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(wp.x - 18, wp.y); ctx.lineTo(wp.x - 6, wp.y);
      ctx.moveTo(wp.x + 6, wp.y); ctx.lineTo(wp.x + 18, wp.y);
      ctx.moveTo(wp.x, wp.y - 18); ctx.lineTo(wp.x, wp.y - 6);
      ctx.moveTo(wp.x, wp.y + 6); ctx.lineTo(wp.x, wp.y + 18);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawSiteLabels(ctx, state);
  drawRouteLabels(ctx, state);
  drawShipTrail(ctx, state);
  const shipP = worldToScreen(state, state.ship.x, state.ship.y);
  drawSurveyShip(ctx, state, shipP.x, shipP.y);
  drawStormOverlay(ctx, state);
}
