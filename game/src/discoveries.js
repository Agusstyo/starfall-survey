// Starfall Survey - site catalog, find generation, discovery log.
// Every completed survey yields one or two named finds. The newest find
// drives both the banner and the top of the discovery log, so the two
// always agree. Reward chips carry DATA, FUEL, HULL, TRACE, and RELIC.

import { dist } from './rng.js';

export const FIND_CATALOG = {
  giant: [
    ['Storm-Eye Census', 'A continent-wide storm blinks once, slow as a held breath.'],
    ['Ring Shepherds', 'Moonlets herd the ice rings into bright braided lanes.'],
    ['Ammonia Choir', 'Deep cloud bands hum in chords the hull can feel.'],
  ],
  ocean: [
    ['Glass Reef Choir', 'Living glass reefs sing back the survey ping, note for note.'],
    ['Tide Lanterns', 'Plankton bloom in lantern chains that map the currents.'],
    ['Sunken Meridian', 'A drowned stone line points true north under green water.'],
  ],
  volcanic: [
    ['Ember Cartography', 'Lava rivers redraw the coast faster than the chart can dry.'],
    ['Ash Psalm', 'Vent stacks spell a repeating pattern in falling ash.'],
    ['Magma Reliquary', 'A cooled vault of black glass holds warm, ordered crystals.'],
  ],
  ice: [
    ['Fracture Hymn', 'The ice sheet ticks and sings as it settles for the night.'],
    ['Blue Vault', 'Buried meltwater glows sapphire through a hundred meters of ice.'],
    ['Frozen Meridian', 'A perfect crystal seam runs pole to pole, laser straight.'],
  ],
  desert: [
    ['Dune Ledger', 'Wind writes and erases a census of every storm for a century.'],
    ['Crater Orchard', 'Impact glass rings hold orchards of rust-red lichen.'],
    ['Salt Observatory', 'Ancient salt pillars still track the magnetar by shadow.'],
  ],
  crystal: [
    ['Shard Cathedral', 'Crystal shards ring like struck bells when the scan passes.'],
    ['Prism Bloom', 'The bloom splits starlight into a slow, turning rainbow.'],
    ['Resonant Lattice', 'Every shard hums the same note: the sector key of C sharp.'],
  ],
  derelict: [
    ['Choir of the Broken Hull', 'The wreck still broadcasts a crew shanty on a dead channel.'],
    ["Captain's Last Chart", 'A hand-drawn chart survives, annotated in fading pencil.'],
    ['Salvage Psalm', 'Cutting torches find sealed decks, dry and full of spares.'],
  ],
  gate: [
    ['The Patient Door', 'The gate turns once per hour, waiting for a key that is gone.'],
    ['Segment Liturgy', 'Ring segments light in sequence, a prayer in machine time.'],
    ['Threshold Echo', 'The survey ping returns a second late, from somewhere else.'],
  ],
  nebula: [
    ['Heartseed', 'The nebula core pulses like a slow, enormous heart.'],
    ['Star Nursery Census', 'Forty-one infant stars counted in one glowing cradle.'],
    ['Veil Geometry', 'Gas folds into a perfect spiral the size of a solar system.'],
  ],
  magnetar: [
    ['Field-Line Harp', 'Magnetic field lines pluck the hull plating like strings.'],
    ['Pulse Census', 'The magnetar blinks out prime numbers, one burst at a time.'],
    ['Iron Rain', 'Charged dust falls upward here, against every instinct.'],
  ],
  depot: [
    ['Depot Cache', 'A sealed pod of fuel and rations, left by an earlier survey.'],
    ['Cache of the First Survey', 'Old charts in the pod still match the sky. Almost.'],
  ],
  chain: [
    ['Bell Relic', 'A bronze bell the size of a fist, warm to the touch.'],
    ['Chain Verse', 'The beacon sings one verse of the old navigation hymn.'],
    ['Relic of the Chain', 'Star-metal inlay maps the next beacon by constellation.'],
  ],
};

export function makeFind(name, flavor, chips, day) {
  return { name, flavor, chips, day };
}

export function chipsText(chips) {
  return chips.map((c) => (c.k === 'TRACE' || c.k === 'RELIC' ? c.k : '+' + c.n + ' ' + c.k)).join('  ');
}

// Roll the finds for a completed survey. DATA scales with the zone yield;
// secondary finds bring fuel, hull, a trace to a richer site, or a relic.
export function rollSurveyFinds(state, site) {
  const rng = state.rngFinds;
  const catalog = FIND_CATALOG[site.type] || FIND_CATALOG.ocean;
  const [name, flavor] = catalog[site.seed % catalog.length];
  const day = Math.floor(state.dayFloat) + 1;
  const dataGain = Math.round(site.baseData * site.yieldMul * rng.range(0.9, 1.25));
  const chips = [{ k: 'DATA', n: dataGain }];

  if (site.type === 'chain') chips.push({ k: 'RELIC', n: 1 });
  if (site.type === 'derelict') chips.push({ k: 'HULL', n: rng.int(12, 22) });
  if (site.type === 'depot') chips.push({ k: 'FUEL', n: rng.int(18, 30) });
  if (site.type === 'giant' && rng.chance(0.6)) chips.push({ k: 'FUEL', n: rng.int(8, 16) });

  const finds = [makeFind(name, flavor, chips, day)];

  // A second find: a signal trace to a richer unsurveyed site, or supplies.
  if (rng.chance(0.55)) {
    const richer = state.sites
      .filter((s) => !s.charted && s.id !== site.id && s.baseData * s.yieldMul > site.baseData * site.yieldMul)
      .sort((a, b) => dist(site.x, site.y, a.x, a.y) - dist(site.x, site.y, b.x, b.y))[0];
    if (richer && rng.chance(0.7)) {
      finds.push(makeFind('Signal Trace', 'A faint repeating signal, stronger toward ' + richer.name + '.', [{ k: 'TRACE', n: richer.id }], day));
    } else if (rng.chance(0.5)) {
      finds.push(makeFind('Supply Cache', 'Sealed canisters, still cold, still good.', [{ k: 'FUEL', n: rng.int(10, 20) }], day));
    } else {
      finds.push(makeFind('Patch Plating', "Hull-grade plates, cut to a survey ship's measure.", [{ k: 'HULL', n: rng.int(8, 16) }], day));
    }
  }
  return finds;
}

export function applyFinds(state, site, finds) {
  for (const find of finds) {
    for (const chip of find.chips) {
      if (chip.k === 'DATA') state.data += chip.n;
      if (chip.k === 'FUEL') state.ship.fuel = Math.min(state.ship.maxFuel, state.ship.fuel + chip.n);
      if (chip.k === 'HULL') state.ship.hull = Math.min(state.ship.maxHull, state.ship.hull + chip.n);
      if (chip.k === 'TRACE') state.traceId = chip.n;
      if (chip.k === 'RELIC') state.relics = Math.min(3, state.relics + 1);
    }
    state.log.unshift(find);
    if (state.log.length > 24) state.log.pop();
  }
  // Banner and log top always agree: the banner shows the newest find.
  state.banner = { find: finds[0], until: state.time + 6, siteName: site.name };
  state.stats.finds += finds.length;
}

export function bannerHeadline(find) {
  const dataChip = find.chips.find((c) => c.k === 'DATA');
  const lead = dataChip ? '+' + dataChip.n + ' DATA - ' : '';
  return lead + find.name;
}
