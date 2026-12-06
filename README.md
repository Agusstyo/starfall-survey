# Starfall Survey

[![make.fun competition](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg?ref=hh8nsv3m)](https://make.fun/c/best-space-exploration-game-20261204-1200)
[![make.fun rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/Agusstyo/starfall-survey/rank.svg?ref=hh8nsv3m)](https://make.fun/c/best-space-exploration-game-20261204-1200)
[![make.fun reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/Agusstyo/starfall-survey/reward.svg?ref=hh8nsv3m)](https://make.fun/c/best-space-exploration-game-20261204-1200)

Starfall Survey is a space exploration game about charting a seeded sector of 47 worlds from a home beacon. You fly a survey ship with Newtonian thrust through four yield zones (Inner Reach x1, Drift Belt x1.6, Deep Dark x2.4, Far Silence x3.5), scan to reveal sites, and hold inside survey rings to chart planets and anomalies for DATA. Three star-currents cross the sector: every plotted course forks into a BURN (direct thrust - more fuel, fewer days, bonus finds en route, storm exposure) and a RIDE (join a current - far less fuel, more days, sheltered legs), each priced from the real flight physics with a round-trip verdict. DATA is at risk until you dock at home, and spending unbanked DATA on refits at derelicts is the gamble that pushes a run deeper. Storms arrive on a forecast timer, gas giants can be skimmed for fuel, derelicts yield hull and refits, and the Beacon Chain finale links three relic sites in order. Dock to bank and win, run dry and strand, lose the hull, or let day 45 close the window - every ending is scored S to D in the chart room.

## How to play

- WASD or arrow keys: thrust (drifting is free; thrust burns fuel)
- SHIFT: boost · SPACE: brake · E: scan pulse (reveals labeled sites)
- Hold inside a site's survey ring about 1.6 seconds to chart it and roll named finds
- Mouse click: set a waypoint and plot the BURN vs RIDE fork · F: waypoint to the signal-trace target
- B: burn course · R: ride course (on the end screen, R starts a new survey)
- U: refit panel (installs open at derelicts and home) · at a derelict, A/D choose HARVEST vs INSTALL REFIT, ENTER confirms
- ENTER near the home beacon: dock and bank your DATA
- P: pause · M: mute

Skim gas giants at speed for fuel, shelter in a planet's lee or on a current when the storm forecast lands, and watch the route panel's THEN HOME leg before committing to a deep run.

## Held entry note

This v5 build was built and sealed as a held entry for a later guardrail decision; it was not submitted by the builder. The coordinator owns push, bundle, local check, and the held-entry report after the build.

## Screenshots

The four staged scenes in `screenshots/` (seed 1, 1280x720) show the run's arc: the ringed-giant cover survey, the BURN vs RIDE fork on the Drift, a derelict survey completing into the HARVEST vs INSTALL refit choice, and the chart-room ending with the flown route and final grade. They are deterministic renders of the game itself (`?shot=cover|fork|discovery|end&seed=1`), and `?demo=1` runs a seeded autopilot through the real mechanics.

## Run it

`node serve.ts` serves `game/` at http://localhost:8080. `node main.ts` copies `game/` and `screenshots/` to `/output` (or `MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` with the vendored make.fun `buildDossier`.
