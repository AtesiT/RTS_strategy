# DUSTFRONT — Design Document

A compact, C&C-style RTS for the browser: authoritative Node.js server, Canvas 2D
client, procedural pixel art and audio, 1–2 humans versus 0–4 bots.

This document was written before implementation and kept in sync with the code.

---

## 1. Architecture

```
┌──────────────────────── Node.js server (one process) ───────────────────────┐
│  HTTP static files ──► browser                                              │
│  WebSocket hub ──► Lobby ──► Match                                          │
│                               ├─ Simulation (authoritative, 20 Hz)          │
│                               ├─ BotControllers (issue the same commands    │
│                               │  as humans, see only their team's fog)      │
│                               └─ Snapshotter (per-client, fog-filtered,     │
│                                  delta-encoded)                             │
└──────────────────────────────────────────────────────────────────────────────┘
          ▲ commands                                  │ snapshots + events
          │                                           ▼
┌──────────────────────────── Browser client ─────────────────────────────────┐
│  Net ──► ClientWorld (mirror + interpolation) ──► Renderer / Minimap / UI   │
│  Input ──► Selection ──► Commands ──► Net                 Audio (WebAudio)  │
└──────────────────────────────────────────────────────────────────────────────┘
```

* **One process** hosts the HTTP page, the WebSocket endpoint (`/ws`) and the
  match. Offline play is the same server with one browser on `localhost`.
* **Clients never simulate.** They send intent (commands) and render what the
  server says. Desync is impossible by construction.
* **`shared/`** holds data definitions, protocol, map generation and placement
  rules, imported by both sides so the client's build ghost and the server's
  validation can never disagree.

## 2. Simulation model

* Fixed timestep **20 Hz** (`DT = 50 ms`), accumulator loop with a catch-up cap.
* Positions are floats in **tile units**; the grid is 128 × 128.
* Entities: `unit`, `building`. Projectiles are a pooled list (not entities);
  superweapon strikes and ore are separate small structures.
* Each unit has one **current order** plus a **queue** (Shift-click):
  `idle, move, amove, attack, harvest, return, capture, deploy`.
* Systems run in a fixed order every tick:
  `production → power (every 4th tick) → orders (includes the harvester loop) →
  movement → separation → combat → projectiles → superweapon →
  construction/repair → ore regrowth (1 Hz) → fog (every 2nd tick) →
  victory (every 10th tick)`. Heavy work is spread across ticks where the
  newest value would not change any outcome.
* Seeded RNG (`mulberry32`) — no `Math.random` inside the simulation.
* Every command (human or bot) goes through one validator
  (`sim/commands.js`): ownership, prerequisites, money, placement.

### Spatial structures
* **Spatial hash** (2-tile cells), rebuilt each tick, for targeting, separation,
  splash damage and crush checks.
* **Flow fields** (Dijkstra with bucket queue, LRU-cached per goal) for group
  orders; **A\*** (binary heap, expansion cap) for individual paths; a thick
  line-of-walk check lets units go straight whenever possible.
* **Fog**: per team visibility reference counts, updated only when an entity
  changes tile; recursive shadowcasting so ridges block sight.

## 3. Network protocol

WebSocket, JSON text frames (compact arrays for entities). Binary would roughly
halve bandwidth but JSON is easy to debug and LAN bandwidth is plentiful
(a few hundred KB/s worst case).

| Direction | Type | Purpose |
|---|---|---|
| C→S | `hello{name,token}` | join / rejoin |
| C→S | `name`, `ready`, `config`, `start`, `again`, `tolobby` | lobby & flow |
| C→S | `cmd{c}` | every game action |
| C→S | `chat{text}`, `ping{ts}` | |
| S→C | `welcome`, `lobby`, `start` (map + players), `s` (snapshot), `end`, `chat`, `pong`, `err` | |

**Snapshot cadence:** every tick (20 Hz). **Delta encoding against the last
state sent to that client** — safe because TCP is reliable and ordered, and it
means a slow client can simply be skipped (backpressure) without corruption.
A snapshot carries: changed entity records, removals (`hidden` vs
`destroyed`), fog toggles, ore level changes, private player state
(credits/power/queues) and global state (superweapon timers, incoming strikes),
plus transient events (shots, deaths, alerts) filtered by visibility.

**Interpolation:** the client renders ~2 ticks behind the newest snapshot with
a gently adaptive playback clock, interpolating positions between the previous
and current state.

**Fog on the wire:** enemies that are not visible are never sent (no map hacks).
The client keeps last-seen enemy buildings as dimmed "ghosts".

## 4. Data model

Speed in tiles/s, ranges in tiles. Full definitions live in `shared/data/`.

### Units
| Unit | Cost | Build | HP | Armor | Speed | Sight | Weapon (range) | From / needs | Role |
|---|---|---|---|---|---|---|---|---|---|
| Rifleman | 150 | 4 s | 90 | infantry | 1.7 | 6 | rifle (4.5) | Barracks | cheap anti-infantry |
| Rocket Trooper | 300 | 6 s | 75 | infantry | 1.5 | 6 | bazooka (5.5) | Barracks | anti-vehicle |
| Engineer | 500 | 8 s | 60 | infantry | 1.6 | 9 | — | Barracks | scout, capture, repair |
| Ore Harvester | 1000 | 12 s | 800 | heavy | 1.9 | 5 | — | War Factory / Refinery | economy |
| Scout Buggy | 450 | 5 s | 240 | light | 4.0 | 9 | MG (4.5) | War Factory | raid, scout, anti-inf |
| Battle Tank | 900 | 10 s | 550 | heavy | 2.4 | 7 | cannon (5) | War Factory | main line, crushes inf |
| Artillery | 1100 | 12 s | 220 | light | 1.7 | 6 | howitzer (3–10) | War Factory + Radar | siege, splash, fires over ridges |
| Mammoth Tank | 2200 | 20 s | 1300 | heavy | 1.5 | 7 | twin cannon (5.5) | War Factory + Radar | late game, self-repairs |
| MCV | 3000 | 25 s | 1200 | heavy | 1.4 | 6 | — | War Factory + Radar | expansion |

### Buildings
| Building | Size | Cost | HP | Power | Needs | Notes |
|---|---|---|---|---|---|---|
| Construction Yard | 3×3 | (3000) | 3000 | 0 | — | builds structures |
| Power Plant | 2×2 | 300 | 700 | +100 | CY | |
| Ore Refinery | 3×3 | 2000 | 1200 | −30 | Power | free harvester, dock |
| Barracks | 2×2 | 500 | 900 | −20 | Power | infantry |
| War Factory | 3×3 | 2000 | 1500 | −40 | Refinery | vehicles |
| Radar Center | 2×2 | 1500 | 900 | −50 | War Factory | tier 2, wide sight |
| Nuclear Silo | 3×3 | 3000 | 1200 | −80 | Radar | superweapon |
| Gun Turret | 1×1 | 600 | 600 | −10 | Barracks | anti-infantry MG |
| Missile Turret | 1×1 | 1000 | 600 | −30 | Radar | anti-armor, offline at low power |

### Counters (damage multipliers: weapon type × armor)
| | infantry | light | heavy | building |
|---|---|---|---|---|
| bullet | 1.0 | 0.55 | 0.15 | 0.2 |
| rocket | 0.3 | 1.0 | 1.0 | 0.7 |
| shell | 0.35 | 1.0 | 0.85 | 0.75 |
| explosive | 1.0 | 0.7 | 0.45 | 1.4 |
| nuke | 1.0 | 1.0 | 0.85 | 1.0 |

Triangle: Rifle > Rockets > Tanks > Buggies > Rifle; Artillery > buildings and
infantry blobs, loses to anything fast; turrets hold ground.

### Economy, power, superweapon
* Harvester: 700 capacity, 75 ore/s, 2.5 s unload. Ore regrows slowly from each
  field's ore mine.
* Production drains credits continuously (C&C style); insufficient funds pauses.
* Low power: production at 50 %, missile turrets and radar offline,
  superweapon stops charging.
* Nuclear missile: 180 s charge (lobby: 90/180/300), 10 s global warning,
  6.5-tile blast (2400 → 600 damage) plus 8 s of radiation; reusable.

## 5. Bot AI

Bots are ordinary players driven by `BotController`, thinking every 0.5 s
(staggered), using only what their team has seen. Priority-ordered managers:

1. **Defense** (interrupt): threats near own buildings → recall nearby army,
   call allied help if outgunned, place turrets toward attackers.
2. **Economy**: keep power positive, refinery then second refinery, harvester
   target, repair, expand with an MCV when local ore runs out.
3. **Construction**: rule-based build order (Power → Refinery → Barracks → War
   Factory → … → Radar → Silo), with a base planner that leaves lanes.
4. **Production**: weighted army composition, adjusted to counter the enemy mix
   it has seen.
5. **Scouting**: cheap units visit possible enemy starts.
6. **Army FSM**: `GATHER → ATTACK → RETREAT → GATHER`. A **team blackboard**
   shares enemy intel, synchronises waves (allies join with offset flank
   approaches) and lets one bot raid harvesters while another builds up.
7. **Superweapon**: picks the highest-value known cluster, avoids friendlies.

Difficulty (Easy / Normal / Hard) tunes think rate, build speed, first-wave
time, army threshold, harvester count.

## 6. Rendering plan

* **Perspective: top-down 3/4.** The ground grid is unprojected (tile = 24×24 art
  px) and height extends upward, so pathfinding/placement grids match what you
  see and depth sorting is by ground `y`.
* **Vehicles and buildings** are built from 3D primitives (boxes, prisms,
  wedges, beams) rasterised by a tiny software renderer with a z-buffer,
  quantised 4-tone palette ramps, edge shading, 1 px outline and a projected
  drop shadow. That gives consistent lighting and 16 facings for free, with
  turrets drawn separately.
* **Infantry** are hand-authored pixel templates, 8 facings, 4-frame walk.
* **Terrain** is painted per pixel into chunk canvases (noise-warped sand,
  dunes, cracked earth, dithering) — the whole map is painted during loading
  (~1 s; low-frequency noise is evaluated on a coarse grid and interpolated)
  so nothing is ever painted mid-game; ridges are a height field sliced per
  tile row so units are occluded correctly; rocks and cacti are sprites.
* **Animations**: tread scroll, rotating radar, smoke, blinking lights, rising
  construction with scaffolding, scorch/fire damage states.
* **FX**: pooled particles, pre-rendered explosion/smoke frames, craters baked
  into terrain, mushroom cloud + screen shake for the nuke.
* **Minimap**: 1 px per tile, redrawn at 10 Hz.

## 7. Performance plan

* Spatial hashing; incremental fog; flow-field caching; per-tick path budget.
* All sprites generated once at match start into offscreen canvases; terrain
  chunks cached; no procedural drawing per frame.
* Pooled particles/projectiles and reused draw-list objects to avoid GC churn.
* Delta snapshots; DOM UI updated only when values change.
* Target: 60 fps with 300 units; server tick well under 10 ms.

## 8. File structure

```
package.json  README.md  docs/DESIGN.md
public/       index.html, styles.css
shared/       constants, data/{units,buildings,weapons}, protocol, mapgen,
              teams, rules, roomcode, rng, noise
server/
  index.js, static.js, hub.js, lobby.js
  match/      match.js, snapshot.js, setup.js
  sim/        simulation.js, commands.js, grid.js, spatial.js, pathfinding.js,
              entities.js, systems/{orders,movement,combat,harvesting,
              production,power,fog,superweapon,victory,angles}.js
  ai/         bot.js, blackboard.js, difficulty.js, planner.js, builder.js,
              economy.js, military.js, army.js, superweapon.js
client/
  main.js, app.js, net.js
  game/       game.js, world.js, orders.js, events.js
  render/     camera, renderer, terrain, fog, effects, minimap
  sprites/    pixel, raster, palette, vehicles, infantry, buildings,
              terrain-art, ground, fx, icons, cursors, atlas
  input/      input.js, selection.js
  ui/         lobby, hud, command-bar, selection-panel, notifications,
              end-screen, menu, loading, audio-controls, help, dom
  audio/      audio.js
scripts/      simulate.js (headless bot match)
test/         node:test suites (map, protocol, simulation, bots + lobby)
```

## 9. Trade-offs and simplifications

* **JSON snapshots instead of binary.** Roughly twice the bytes of a packed
  binary protocol, but trivial to debug and far below LAN capacity (~6 KB/s
  per client in a quiet game, ~40 KB/s in a large battle). Delta encoding
  against the last state sent keeps it small; the colour-independent model
  cache does the same for graphics.
* **One jittered Voronoi + value-noise terrain painter** instead of hand-made
  tiles: infinite variety per seed, always symmetric (noise is evaluated in
  canonical octant coordinates), at the cost of slightly softer tile borders.
* **Bots share the human command path.** They can never cheat (same fog, same
  rules); difficulty comes from think rate and small build/income multipliers,
  not from seeing through fog.
* **Full-map painting at load** (~1 s) instead of streaming chunks: removes
  every mid-game hitch at the price of a slightly longer loading screen.
* **No physics collision solver** beyond separation steering and flow fields:
  units can briefly overlap in a dense scrum, which reads fine at RTS zoom.
* **No matchmaking, accounts or persistence** (LAN game by design), and no
  replays. The save files are `localStorage` only (name, volume, mute, and
  the session token used to reclaim a seat after a page reload).
* **Ghost buildings** are shown where an enemy building was last seen, but
  enemy units are never shown from memory — you only ever see live units.
