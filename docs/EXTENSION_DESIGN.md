# DUSTFRONT — Extension Design (v2): Generals, 8 Players, New Maps, Neutrals, Tiberium

This document records the audit of the v1 build, the root causes of the four
known bugs, and the design of the extension pass. It is kept in sync with the
code where the implementation deviates (noted as such).

---

## 1. Audit of the existing codebase

### Known bug 1 — production queues (UI aggregation, not sim)

The simulation already keeps an independent queue per producer building
(`building.queue` + `building.job` in `server/sim/systems/production.js`) and
multiple buildings produce in parallel. The bug is in the **UI**:
`CommandBar.stateOf()` sums counts and takes the maximum progress across
**all** producers of a type (`client/ui/command-bar.js`), so clicking
Barracks #2 shows Barracks #1's progress, and "queue full" feedback is wrong.
*Fix:* display progress/count for the **currently selected producer** when
one is selected (falling back to the least-loaded producer, mirroring the
server), and always send the selected producer's id with TRAIN commands.

### Known bug 2 — harvester spawn origin (primary-producer preference)

`producersFor()` returns only War Factories when one exists (the Refinery is
merely an `altProducer` fallback), and the command bar only passes `at` when
the selected building is the *primary* producer. So a Harvester bought with
a Refinery selected spawns at a War Factory. *Fix:* (a) server accepts an
explicit `at` for **either** producer; (b) the UI passes the selected
producer whenever it can build the unit; (c) with no producer selected the
default is the least-loaded **primary** producer (documented). The free
first Harvester already spawns from the Refinery that just completed
(`completeBuilding` → `spawnFromProducer`) and is covered by a regression
test.

### Known bug 3 — return to lobby (state-machine edges)

The happy path works (verified in v1 browser tests), but the transitions are
fragile:

* `Lobby.toLobby()` silently **ignores non-hosts during play** — after a
  host disconnect or a guest-initiated surrender the guest can be stranded
  on the end screen…
  actually on the (frozen) game view, because no LOBBY broadcast ever
  arrives.
* `Lobby.leave()` during play calls `match.detach()` but keeps the leaving
  client in `members` until removed from the set above it — order-dependent.
* `Match.stop()` clears the interval but a pending abandon timer can still
  fire `onEnd(abandoned)` after a manual stop, flipping the lobby state
  under a new match setup.
* The client `App.onLobby()` closes the game only when it sees
  `state === 'lobby'`; if that broadcast is missed (socket hiccup) the
  end screen / frozen canvas stays up forever.

*Fix:* make `toLobby` idempotent and allowed for any seated player once the
match has ended, and for the host (or any player if the host is gone) during
play; guard `Match.finish/stop` with an `ended` flag so late timers are
no-ops; `matchEnded` always resets ready flags and re-seats; client treats
any LOBBY message with `state === 'lobby'` (and any rejoin) as a hard reset
of the game view. Regression-tested at the Lobby level and in the browser.

### Known bug 4 — UI layout overflow

The command bar is `minimap | selection | build` with a fixed 404 px build
column; a 3×2 icon grid at up to 6 tabs already risks clipping, and the
selection panel (middle) leaves the build menu cramped. *Fix:* new layout
**minimap | production (centre, bottom) | selection+allies (bottom-right)**,
production grid scrolls internally, tabs wrap, and the general skill panel
is a collapsible overlay at top-left. Heights are capped; 8-player ally
lists scroll.

### Similar latent bugs found and fixed in this pass

| # | Issue | Fix |
|---|---|---|
| A1 | `trainUnit` requirement check compares against `def.producer`, so a Harvester bought at a Refinery is rejected if no War Factory exists in some edge paths (filtering was inconsistent with `updateUnitQueue`) | single `canPriceAt`/`producerOf` helper used by both |
| A2 | `cancelUnit` without `at` picks the *most* loaded holder — surprising with per-building queues | UI always passes `at` (selected producer); server default kept but documented |
| A3 | `destroy()` of a neutral/ownerless entity would crash (`players[-1]`) once neutrals exist | neutral pseudo-player appended to `players` (team 0, excluded from teams/victory and from the START player list) |
| A4 | `assignStarts` brute force is 8!/… — fine at 8, but `buildSeats` assumed ≤6 seats everywhere (colors, team arrays length 6) | generalized to 8; team numbers 1..8 |
| A5 | `Snapshotter.encodeBuilding` reads `sim.players[b.owner].power` — crashes for neutrals if owner is -1 | neutral player has a real `power` record |
| A6 | Fog `canSee` for buildings loops tiles outside bounds if a building is at the map edge (neutral port on shore) | bounds-clamped in the new code paths |
| A7 | `Game.centerHome` etc. assume a CY exists — with 0 buildings (sandbox/eliminated) they threw in some paths (`ownBuildings()[0]` undefined deref in `homePosition` fallback) | guarded; spectator camera falls back to map centre |
| A8 | Memory: `flowCache` grows unbounded on the forest map with 3 domains | cache key includes domain and is LRU-capped (existing cap kept, key extended) |
| A9 | `oreClaims` leaked when a harvester is garrisoned/loaded (new) | claims released on load board |
| A10 | Client `World.pruneGhosts` deleted ghosts only when a tile became visible — with radar-scan temporary vision this flickered | ghosts persist correctly (tested logic unchanged) |

---

## 2. Architecture delta

No new processes. New/changed modules:

```
shared/data/generals.js      5 generals: passives, skill trees (3 branches × levels), aura building
shared/data/upgrades.js      research-lab upgrades (global + per-general)
shared/data/units.js         +apc, sniper, commando, ghost, heli, jet, uav, gunboat, destroyer, amphib
shared/data/buildings.js     +lab, airfield, port, bunker, foundry, muster, blacksite,
                             fleetcommand, derrick, specbarracks, neutralradar, repairdepot,
                             watchtower, ruin1/2/3
shared/data/weapons.js       +aaMG, heliGun, jetStrike, navalGun, shipMissile, sniperRifle, emp…
server/sim/systems/generals.js   XP/levels, skill choice, abilities, mods, gifting
server/sim/systems/neutrals.js   derrick income, repair-depot aura, ruin restore hooks
server/sim/grid.js           domains (land/water/air/amphibious), resource kinds, elevation
server/sim/pathfinding.js    domain-aware A*/flow/lineClear
server/match/setup.js        per-seat general+difficulty, explicit starts
server/lobby.js              8 humans, spawn placement, per-slot general/difficulty
client/ui/skill-panel.js     XP bar, pending choices, active abilities + cooldowns
client/ui/allies-panel.js    (inside selection panel) ally credits + gift controls
```

Everything else (tick loop, snapshot delta encoding, interpolation, sprite
factory, audio) is reused. New unit fields: `domain`, `passengers[]`,
`loaded` (in transport/garrison), `stealthUntil`, `empUntil`. New building
fields: `garrison[]` (passenger ids), `income` (derrick), `restoreType`
(ruins). Player fields: `general`, `xp`, `level`, `pendingSkills[]`,
`skills[]`, `cooldowns{}` (skill→ready tick), `upgrades Set`,
`upgradeQueue`, `mods` (recomputed when they change).

## 3. Data model additions

### Generals (each fully unique)

| General | Theme | Aura building (buff) | Unique units |
|---|---|---|---|
| Tank | armor | Foundry: vehicles +25% HP/armor aura | Panther heavy tank, artillery+ |
| Infantry | massed infantry | Muster Hall: infantry +damage/speed | Commando (via neutral barracks also), elite rifleman "Guardsman" |
| Air | aircraft | Airfield: air units faster/stronger | Stealth Bomber (jet variant), heli gunship upgrade |
| Naval | fleet (+ viable land game) | Fleet Command: ships +range/armor; own Port/Shipyard | Destroyer, amphibious APC |
| Spec-Ops | stealth/sabotage | Blacksite: units stealth near it | Ghost sniper, Saboteur engineer+ |

Each tree: **levels 2, 3, 4** offer 1-of-3 choices (passives/active
abilities), **level 5** an ultimate 1-of-2. 11 skills per general, all
unique. Passives feed the central `mods` calculator (damage/HP/speed/sight/
cost/build-time multipliers by category). Actives are targeted or instant
with cooldowns (§5).

### Upgrades (Research Lab), ~8–10 per general

Global: Composite Armor (+HP vehicles), HE Shells (+damage vehicles),
Rapid Tooling (build 25% faster), Sensor Suite (+sight), Engine Tuning
(+speed), Nanobots (self-repair vehicles), Field Rations (+infantry HP).
Per-general: two specific (e.g. Tank: Reactive Armor, Twin-Turret
Drivetrain; Air: Afterburners, LACE Paint; Naval: Sonar Array, Amphibious
Tracks; Spec-Ops: Ghost Optics, Sabotage Kit; Infantry: Marksman Training,
Shock Troops). Research is a per-player queue at any Lab; owned upgrades
apply to new units immediately and rescale existing HP where relevant.

### New units (roles/counters)

APC (transport+MG), Sniper (long-range anti-infantry), Commando (neutral
barracks reward, elite rifle+rockets), Ghost (stealth sniper, Spec-Ops),
Helicopter (air gunship; weak to AA/missiles), Jet (fast air strike,
long reload; fragile), UAV (unarmed air scout), Gunboat (fast naval),
Destroyer (heavy naval, anti-ship + shore bombardment), Amphibious APC
(land/water transport, Naval general).

### New buildings

Lab (research), Airfield (air producer), Port (naval producer; must touch
water; neutral Ports also produce), Bunker (garrison 5), Foundry/Muster/
Blacksite/Fleet Command (auras), neutrals: Derrick (income), Spec
Barracks (Commando), Neutral Radar (scan ability + sight), Repair Depot
(heals nearby friendly units), Watchtower (sight), Ruins (restorable
neutral sites).

### Domains & targeting

`unit.def.domain`: land (default) / water / air / amphibious. Weapons gain
`aa` (can engage air) and target-domain checks in combat; armor classes add
`air` and `ship`. Ground cannon/howitzer cannot hit air; MG/rifle/missile
can; ships engage land/sea(/air for destroyer AA).

## 4. Simulation changes

* **XP/levels**: `destroy()` grants the killer owner XP (unit cost/25,
  building cost/8). Thresholds: L2 120, L3 300, L4 600, L5 1000. On
  level-up the player owes a choice (`pendingSkills`); until chosen they
  keep fighting at the old mods. Bots choose automatically.
* **Abilities** (`generals.js`): scan (temporary fog reveal — fog gains
  timed circular sources per team), supply drop (+$), barrage/airstrike/
  naval bombardment (area damage with events), paradrop (spawn infantry),
  repair surge, EMP (disable radius), cloak field (stealth window),
  sniper strike. Cooldowns stored per player; snapshot sends remaining
  seconds.
* **Stealth**: units with `stealthUntil > tick` are not valid targets and
  are not sent to enemies unless a friendly detector (any own unit within
  3 tiles — simplified detection) is near. Spec-Ops Ghost is permanently
  stealthed when stationary outside 3 tiles of enemies.
* **Transport**: `LOAD` order boards infantry (≤5, infantry only) when
  close; loaded units are hidden from snapshots/combat/spatial hash.
  `UNLOAD {x,y}` ejects them around the APC with attack-move orders so
  they fire on arrival. Destroyed APC ejects survivors.
* **Garrison**: `GARRISON` order boards a Bunker (≤5); passengers fire
  through the bunker (their weapons, bunker position) and are protected
  (not targetable; splash passes through only via building damage).
  Ungarrison ejects around the bunker.
* **Capture/restore**: engineers capture intact neutrals (consumed, as
  before). Destroyed neutrals leave a **Ruin** occupying the footprint;
  an engineer capturing a ruin instantly restores the original building
  (full HP, owned, engineer consumed — documented cost: the engineer).
  Recapture by the other side works through the same path.
* **Neutrals tick**: Derricks pay their owner $25/s; Repair Depots heal
  friendly units within 4 tiles (vehicles 3 HP/s, infantry 1 HP/s);
  Neutral Radar grants the `scan` ability while owned.
* **Tiberium**: resource kind per tile (ore/green/blue). Mining yields
  credits ×1 / ×1 / ×3. Regrowth per field: ore 32/s, green 64/s, blue
  18/s (blue is rare: only centre fields). No infantry damage.
* **Hill bonus** (winter): units on HILL tiles get +3 sight (fog) and +1
  weapon range, and ignore ridge line-of-fire blockers when shooting
  downhill. Air units ignore terrain blockers entirely.
* **UAV autopilot**: with the upgrade/skill, idle UAVs periodically move
  to the nearest unexplored tile (staggered, cheap scan).
* **Gifting**: `GIFT {to, amount}` — same team, sufficient funds; event to
  recipient; ally balances in every snapshot's `me.ally` list.

## 5. Network protocol additions

Commands: `CHOOSE_SKILL {skill}`, `ABILITY {skill,x,y}`, `GIFT {to,amount}`,
`LOAD {ids,transport}`, `UNLOAD {id,x,y}`, `GARRISON {ids,bunker}`,
`UNGARRISON {id}`, `RESEARCH {upgrade}` / cancel via existing CANCEL.
Lobby config gains: `map` (desert/winter/forest), `generals:{humans[],bots[]}`,
`botDifficulty[]`, `spawns[]` (start index per participant, -1 = auto).
Snapshot `me` gains: `xp,lvl,pend,sk,cd,up,upq,al`. START gains per-player
`general` and `map:{kind,res,neutrals}`. Events: `gift`, `skill` (chosen/
ready), `levelup` (mark the level number in the HUD), `scan` (visual ping).

No wire-format breakage for existing records: unit/building records keep
their layout; `aux` is reused (passenger/garrison counts).

## 6. UI redesign

* **Bottom bar**: minimap (left) | production (centre-bottom: tabs
  Build/Defense/Infantry/Vehicles/Air/Naval/Upgrades/Nuke + selected
  producer's queue strip) | selection + allies (bottom-right: info,
  commands, ally credits + gift controls).
* **Skill panel**: top-left overlay (collapsible): general name, XP bar,
  level, pending skill choices (click to pick), active abilities with
  cooldown sweeps/timers.
* **Lobby**: map preview with host click-to-place spawn points (select a
  participant row, click a free start; occupied starts are marked and
  refuse double-occupancy), per-slot general dropdown, per-bot difficulty,
  team dropdowns, ready/start. Layout scrolls; nothing fixed-height
  overflows at 8 participants.
* **Chat**: unchanged (lobby + in-match overlay).

## 7. Map generation plan

`generateMap(seed, kind)` keeps the D4-symmetric framework and the desert
layout **byte-identical** when `kind='desert'` (regression-checked).

* **Winter**: desert geometry with snow terrain codes; a central HILL
  plateau (~14-tile radius, ringed by gravel) — passable, sight/range
  bonus; pines instead of cacti; snow-capped ridges.
* **Forest**: grass base, tree clusters (impassable, block sight), a WATER
  border ring (10–14 tiles, noise-waved) plus two symmetric bays; the
  interior landmass connects all starts (verified by BFS in tests). Two
  neutral Ports on the shore, map-wide neutrals elsewhere.
* **Resources (all maps)**: start fields = ore, mid fields = green
  Tiberium, centre fields = blue Tiberium (rare, rich).
* **Neutrals**: Derricks at expansions, Repair Depot + Watchtower near
  centre-ish lanes, Spec Barracks at contested fields, Neutral Radar on
  a mid hill/knoll, Ports (forest) — all D4-symmetric, all on clear
  passable tiles away from chokepoints (asserted in tests).

## 8. File/module structure

As §2 plus modifications in place: `shared/{constants,mapgen,teams,rules,
protocol}.js`, `shared/data/{index,units,buildings,weapons}.js`,
`server/{lobby,hub}.js`, `server/match/{match,snapshot,setup}.js`,
`server/sim/{simulation,entities,grid,pathfinding,commands}.js`,
`server/sim/systems/{production,harvesting,combat,movement,fog,orders,
power,victory}.js`, `server/ai/*.js` (general-aware composition/builds/
skill use), `client/game/{world,game,events,orders}.js`,
`client/render/{renderer,terrain,effects,minimap,fog}.js`,
`client/sprites/{vehicles,buildings,infantry,terrain-art,ground,fx,atlas,
icons}.js`, `client/input/input.js`,
`client/ui/{lobby,command-bar,selection-panel,hud,notifications,menu,
help,end-screen}.js`, new `client/ui/skill-panel.js`,
`public/styles.css`, `test/*.test.js` (extended), `README.md` (rewritten).

## 9. Trade-offs (stated up front)

* **Aura buildings buff base-wide** (per-category), not by proximity —
  proximity checks per unit per tick are measurable at 300 units; the
  building still must be built/survive, which preserves the gameplay role.
* **Detection** is a 3-tile proximity rule, not a detector grid.
* **Air units** are simplified rotor/fixed-wing with shadows; jets use a
  long weapon reload instead of return-to-base sorties.
* **Naval on desert/winter**: Ports can only be built where water exists,
  so navies effectively only spawn on the forest map (Naval general keeps
  a full land roster everywhere). Neutral Ports exist on forest.
* **Freeze-frame replays/saves**: none (unchanged).
* **8 humans**: the protocol already supports it; UI is designed for it,
  but LAN play with 8 browsers will stress weak routers — bots remain the
  default fill.
