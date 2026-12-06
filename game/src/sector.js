// Starfall Survey - procedural sector: zones, sites, hazards, caches.
// The sector is a 5600x5600 chart with the home beacon at its heart and
// four yield zones ringing outward. 47 survey sites are placed with a
// seeded generator; the same seed always charts the same sector.

import { makeRng, dist } from './rng.js';

export const WORLD_SIZE = 5600;
export const HOME_X = 2800;
export const HOME_Y = 2800;
export const SITE_COUNT = 47;

export const ZONES = [
  { id: 'inner', name: 'Inner Reach', yieldMul: 1, outerR: 950 },
  { id: 'drift', name: 'Drift Belt', yieldMul: 1.6, outerR: 1850 },
  { id: 'deep', name: 'Deep Dark', yieldMul: 2.4, outerR: 2750 },
  { id: 'far', name: 'Far Silence', yieldMul: 3.5, outerR: 4200 },
];

export function zoneAt(x, y) {
  const d = dist(x, y, HOME_X, HOME_Y);
  for (const z of ZONES) if (d <= z.outerR) return z;
  return ZONES[ZONES.length - 1];
}

export const SITE_TYPES = {
  giant: { label: 'Ringed Giant', baseData: 150, rMin: 130, rMax: 165 },
  ocean: { label: 'Ocean World', baseData: 130, rMin: 95, rMax: 125 },
  volcanic: { label: 'Volcanic World', baseData: 140, rMin: 85, rMax: 115 },
  ice: { label: 'Ice World', baseData: 120, rMin: 85, rMax: 110 },
  desert: { label: 'Desert World', baseData: 115, rMin: 85, rMax: 115 },
  crystal: { label: 'Crystal Bloom', baseData: 190, rMin: 60, rMax: 80 },
  derelict: { label: 'Derelict Hulk', baseData: 160, rMin: 70, rMax: 90 },
  gate: { label: 'Ancient Gate', baseData: 220, rMin: 85, rMax: 105 },
  nebula: { label: 'Nebula Heart', baseData: 200, rMin: 95, rMax: 125 },
  magnetar: { label: 'Magnetar', baseData: 230, rMin: 55, rMax: 70 },
  depot: { label: 'Depot Pod', baseData: 60, rMin: 34, rMax: 44 },
  chain: { label: 'Chain Beacon', baseData: 240, rMin: 60, rMax: 75 },
};

const NAME_HEADS = ['Glass', 'Amber', 'Velvet', 'Silent', 'Crimson', 'Pale', 'Iron', 'Hollow', 'Golden', 'Frozen', 'Singing', 'Broken', 'Patient', 'Scarlet', 'Quiet', 'Burning', 'Drifting', 'Ancient', 'Lucid', 'Umbral'];
const NAME_TAILS = ['Reef', 'Choir', 'Garden', 'Anvil', 'Harbor', 'Mirror', 'Spire', 'Veil', 'Crown', 'Throat', 'Orchard', 'Lantern', 'Maw', 'Reliquary', 'Stair', 'Compass', 'Hymn', 'Vault', 'Ember', 'Tide'];
const NAME_SUFFIX = ['Prime', 'Minor', 'Reach', 'Deep', 'Verge', 'Rest', 'Gate', 'Field', 'Shoal', 'Cradle'];

function siteName(rng, used) {
  for (let tries = 0; tries < 40; tries++) {
    const name = rng.pick(NAME_HEADS) + ' ' + rng.pick(NAME_TAILS) + (rng.chance(0.35) ? ' ' + rng.pick(NAME_SUFFIX) : '');
    if (!used.has(name)) { used.add(name); return name; }
  }
  const fallback = 'Survey Mark ' + (used.size + 1);
  used.add(fallback);
  return fallback;
}

function placeSite(rng, sites, type, zoneId, usedNames) {
  const zone = ZONES.find((z) => z.id === zoneId);
  const innerR = zoneId === 'inner' ? 320 : ZONES[ZONES.indexOf(zone) - 1].outerR + 140;
  const outerR = Math.min(zone.outerR - 120, 3850);
  const spec = SITE_TYPES[type];
  for (let tries = 0; tries < 120; tries++) {
    const ang = rng.range(0, Math.PI * 2);
    const rad = rng.range(innerR, outerR);
    const x = HOME_X + Math.cos(ang) * rad;
    const y = HOME_Y + Math.sin(ang) * rad;
    if (x < 240 || y < 240 || x > WORLD_SIZE - 240 || y > WORLD_SIZE - 240) continue;
    let ok = true;
    for (const s of sites) {
      if (dist(x, y, s.x, s.y) < 300) { ok = false; break; }
    }
    if (!ok) continue;
    const site = {
      id: sites.length,
      type,
      name: siteName(rng, usedNames),
      x, y,
      r: rng.range(spec.rMin, spec.rMax),
      zone: zoneId,
      yieldMul: zone.yieldMul,
      baseData: spec.baseData,
      revealed: false,
      charted: false,
      cloaked: type === 'crystal' && rng.chance(0.5),
      chainIndex: -1,
      seed: rng.int(1, 999999),
    };
    sites.push(site);
    return site;
  }
  return null;
}

export function generateSector(seed) {
  const rng = makeRng(seed, 'sector');
  const sites = [];
  const usedNames = new Set();

  // Guaranteed landmarks first so every run has the full toolkit of places.
  placeSite(rng, sites, 'giant', 'drift', usedNames);
  placeSite(rng, sites, 'giant', 'deep', usedNames);
  placeSite(rng, sites, 'giant', 'inner', usedNames);
  placeSite(rng, sites, 'giant', 'far', usedNames);
  placeSite(rng, sites, 'derelict', 'drift', usedNames);
  placeSite(rng, sites, 'derelict', 'deep', usedNames);
  placeSite(rng, sites, 'derelict', 'inner', usedNames);
  placeSite(rng, sites, 'derelict', 'far', usedNames);
  placeSite(rng, sites, 'depot', 'inner', usedNames);
  placeSite(rng, sites, 'depot', 'drift', usedNames);
  placeSite(rng, sites, 'depot', 'deep', usedNames);
  placeSite(rng, sites, 'gate', 'deep', usedNames);
  placeSite(rng, sites, 'magnetar', 'far', usedNames);
  placeSite(rng, sites, 'nebula', 'far', usedNames);
  placeSite(rng, sites, 'crystal', 'deep', usedNames);

  // The Beacon Chain: three chain sites in order, each granting a relic.
  const chainZones = ['drift', 'deep', 'far'];
  chainZones.forEach((zoneId, i) => {
    const s = placeSite(rng, sites, 'chain', zoneId, usedNames);
    if (s) { s.chainIndex = i; s.name = ['First Bell', 'Second Bell', 'Last Bell'][i]; }
  });

  // Fill the rest of the chart to 47 sites with zone-flavored worlds.
  const fillPlan = [
    ['inner', ['ocean', 'desert', 'ice', 'ocean', 'desert', 'crystal', 'ice']],
    ['drift', ['ocean', 'volcanic', 'ice', 'desert', 'crystal', 'ocean', 'volcanic', 'gate', 'desert', 'ice']],
    ['deep', ['volcanic', 'crystal', 'nebula', 'ice', 'gate', 'ocean', 'volcanic', 'crystal']],
    ['far', ['nebula', 'magnetar', 'crystal', 'gate', 'volcanic', 'ice', 'nebula']],
  ];
  for (const [zoneId, types] of fillPlan) {
    for (const t of types) {
      if (sites.length >= SITE_COUNT) break;
      placeSite(rng, sites, t, zoneId, usedNames);
    }
  }
  // Top up if placement rejected any, so the chart always holds 47 sites.
  const topUp = ['ocean', 'ice', 'desert', 'volcanic', 'crystal'];
  let guard = 0;
  while (sites.length < SITE_COUNT && guard < 60) {
    placeSite(rng, sites, topUp[guard % topUp.length], ['inner', 'drift', 'deep', 'far'][guard % 4], usedNames);
    guard++;
  }

  const asteroids = [];
  for (let i = 0; i < 26; i++) {
    asteroids.push({
      x: rng.range(200, WORLD_SIZE - 200),
      y: rng.range(200, WORLD_SIZE - 200),
      r: rng.range(14, 34),
      rot: rng.range(0, Math.PI * 2),
      spin: rng.range(-0.25, 0.25),
      seed: rng.int(1, 999999),
    });
  }

  const nebulae = [];
  const nebulaHues = ['#2a3f7d', '#4a2a6d', '#14505e', '#5e2a4a', '#2a5e4a'];
  for (let i = 0; i < 9; i++) {
    nebulae.push({
      x: rng.range(0, WORLD_SIZE),
      y: rng.range(0, WORLD_SIZE),
      r: rng.range(500, 1100),
      color: nebulaHues[i % nebulaHues.length],
      alpha: rng.range(0.10, 0.20),
    });
  }

  return { sites, asteroids, nebulae, home: { x: HOME_X, y: HOME_Y } };
}

export function surveyRadiusFor(site) {
  return site.r + 95;
}

export function valueHintFor(site) {
  const v = Math.round(site.baseData * site.yieldMul);
  if (v >= 600) return 'RICH ' + v;
  if (v >= 300) return 'GOOD ' + v;
  return 'MODEST ' + v;
}
