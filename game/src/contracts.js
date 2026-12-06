// Starfall Survey - contracts, objective tracking, Beacon Chain.
// Contracts are cards: a name, progress, and a DATA reward chip. The
// Beacon Chain finale links three chain sites in order, each granting a
// relic; the HUD shows RELICS n/3.

export const CONTRACT_DEFS = [
  { id: 'drift-chart', name: 'Chart the Drift', goal: 4, reward: 180, test: (s) => s.zone === 'drift' },
  { id: 'crystal-census', name: 'Crystal Census', goal: 3, reward: 220, test: (s) => s.type === 'crystal' || s.type === 'nebula' },
  { id: 'deep-survey', name: 'Deep Survey', goal: 4, reward: 300, test: (s) => s.zone === 'deep' || s.zone === 'far' },
  { id: 'salvage-rights', name: 'Salvage Rights', goal: 2, reward: 200, test: (s) => s.type === 'derelict' },
  { id: 'beacon-chain', name: 'Beacon Chain', goal: 3, reward: 420, test: (s) => s.type === 'chain' },
];

export function initContracts() {
  return CONTRACT_DEFS.map((d) => ({ ...d, progress: 0, done: false }));
}

export function contractRewardFor(contractId) {
  const def = CONTRACT_DEFS.find((d) => d.id === contractId);
  return def ? def.reward : 0;
}

export function visibleContracts(state) {
  // The Beacon Chain always shows (it drives the RELICS counter);
  // other open contracts follow by progress, completed ones last.
  const open = state.contracts.filter((c) => !c.done)
    .sort((a, b) => {
      const aChain = a.id === 'beacon-chain' ? 0 : 1;
      const bChain = b.id === 'beacon-chain' ? 0 : 1;
      if (aChain !== bChain) return aChain - bChain;
      return (b.progress / b.goal) - (a.progress / a.goal);
    });
  const done = state.contracts.filter((c) => c.done);
  return open.concat(done).slice(0, 3);
}

// Called when a survey completes. Returns contracts completed by this site
// so main.js can pay out and raise the completion banner.
export function updateContractsForSite(state, site) {
  const completed = [];
  for (const contract of state.contracts) {
    if (contract.done) continue;
    if (contract.id === 'beacon-chain') {
      // Chain sites count only in order: First Bell, Second Bell, Last Bell.
      if (site.type === 'chain' && site.chainIndex === contract.progress) {
        contract.progress++;
      }
    } else if (contract.test(site)) {
      contract.progress = Math.min(contract.goal, contract.progress + 1);
    }
    if (contract.progress >= contract.goal && !contract.done) {
      contract.done = true;
      completed.push(contract);
    }
  }
  return completed;
}

export function payContract(state, contract) {
  const reward = contractRewardFor(contract.id);
  state.data += reward;
  state.stats.contractsDone++;
  state.contractFlash = { name: contract.name, reward, until: state.time + 6 };
  return reward;
}

export function chainNextSite(state) {
  const chain = state.contracts.find((c) => c.id === 'beacon-chain');
  if (!chain || chain.done) return null;
  return state.sites.find((s) => s.type === 'chain' && s.chainIndex === chain.progress) || null;
}
