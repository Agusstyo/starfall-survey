// Starfall Survey - refit catalog, install rules, ship effects.
// Five refits bought with unbanked DATA: spending data you have not yet
// banked is the risk. Offered at derelicts and home as a choice panel:
// HARVEST the DATA, or INSTALL the refit and pay for it.

export const REFITS = [
  { id: 'ion', name: 'Ion Thruster', cost: 240, effect: 'thrust fuel -25%, twin plumes' },
  { id: 'harmonic', name: 'Harmonic Scanner', cost: 260, effect: 'scan radius +65%, reveals cloaked anomalies' },
  { id: 'cryo', name: 'Cryo-Scoop', cost: 200, effect: 'gas-giant skims yield more fuel' },
  { id: 'carapace', name: 'Ablative Carapace', cost: 280, effect: 'max hull 140, storm damage halved' },
  { id: 'slipstream', name: 'Slipstream Coils', cost: 220, effect: 'current carry +30%' },
];

export function refitById(id) {
  return REFITS.find((r) => r.id === id) || null;
}

export function scanRadiusFor(state) {
  return state.refits.has('harmonic') ? 860 : 520;
}

// Install a refit: spends DATA, applies the ship effect, returns success.
export function installRefit(state, refitId) {
  const refit = refitById(refitId);
  if (!refit || state.refits.has(refitId)) return false;
  if (state.data < refit.cost) return false;
  state.data -= refit.cost;
  state.refits.add(refitId);
  if (refitId === 'carapace') {
    state.ship.maxHull = 140;
    state.ship.hull = Math.min(state.ship.maxHull, state.ship.hull + 40);
  }
  state.stats.refitsInstalled++;
  return true;
}

export function installableRefits(state) {
  return REFITS.filter((r) => !state.refits.has(r.id));
}

// The derelict choice: harvest the wreck for DATA, or install the refit
// the wreck can support. Rotates through uninstalled refits by site seed.
export function refitOfferFor(state, site) {
  const open = installableRefits(state);
  if (open.length === 0) return null;
  const refit = open[site.seed % open.length];
  const harvest = Math.round(140 * site.yieldMul);
  return { site, refit, harvest, choice: 1 };
}

export function installedRefitNames(state) {
  return REFITS.filter((r) => state.refits.has(r.id)).map((r) => r.name);
}
