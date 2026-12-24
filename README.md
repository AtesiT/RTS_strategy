# DUSTFRONT

A compact C&C-style real-time strategy game for the browser: base building,
harvesting three kinds of Tiberium, fog of war, five selectable **Generals**
with skill trees and active abilities, air and naval forces, capturable
neutral sites, and a nuclear superweapon — played solo or with up to seven
friends over your local network. Everything (artwork, sounds, maps) is
generated procedurally at runtime; there are no asset files, no build step
and no external services.

![The game](docs/screenshot.png)

## Requirements

- **Node.js ≥ 18** (for the server). That's it — the game itself is plain
  HTML/CSS/JavaScript.
- Any modern browser (Chrome, Firefox, Edge, Safari). WebGL is not used;
  Canvas 2D is enough.

## Quick start

```sh
npm install
npm start
```

Then open <http://localhost:3000>. The server prints LAN addresses and a
room code for friends on the same network.

To use another port:

```sh
PORT=8080 npm start
# or
npm start -- --port=8080
```

## Playing solo (vs bots)

1. Open the lobby, pick your **General**, set **AI bots** (0–7, default 2),
   map and team preset.
2. Press **Start Match**. You can start with one commander — no waiting.
3. Recommended first minutes: build a **Power Plant**, then a **Refinery**
   (it comes with a free Harvester), then a **Barracks** and **War Factory**,
   train harvesters to grow your economy, and build an army before the bots
   come calling around minute 5–6.

If you close or reload the page mid-match, the bots take over your army for
30 seconds; reconnecting within that window (same browser tab session) puts
you back in command.

## Playing with friends (LAN, up to 8 commanders)

1. The host runs `npm start` and opens the lobby.
2. The host shares either the **invite link** (`http://192.168.x.x:3000`) or
   the **room code** (`59ZR0-1A3WZ`) shown in "Play together on your LAN".
3. Friends open that link — or, from their own lobby, paste the room code /
   address into **Join**. Up to **8 humans** can take seats; everyone else
   waits in line for a free one.
4. Everyone picks a **General** and clicks their marker on the lobby map
   preview, then a spawn point, to claim a start position (the host can also
   place bot spawns). The host configures bots — including each bot's
   **difficulty, General, team and spawn** — map, starting credits and nuke
   charge; guests press **Ready** and the host presses **Start Match**.

Allies share vision and credits can be **gifted** between them (Allies panel,
bottom-right). A match ends when one team has every building destroyed; the
results screen offers **Play Again** (host) or **Return to Lobby** — and the
host can also end a running match from the in-game Menu at any time.

### Firewall note

Your OS may ask whether `node` may accept connections — allow it on private
networks. If a friend cannot connect, check that you are on the same Wi-Fi /
VLAN (some routers isolate client devices with "AP isolation") and that you
used the host's LAN address, not `localhost`.

## Maps

- **Desert** — the classic. Ore fields, ridges and cacti.
- **Winter** — snow everywhere and a rocky **hill plateau** at the centre:
  units on the hill see farther and shoot farther (and over obstacles).
- **Forest** — grass, woods and a **water ring** around the edges. Land
  units can't cross the water; routes between bases run through the middle.
  The neutral **Ports** on the shores build warships, and the Naval general
  can build their own Shipyard on any shoreline.

All maps are symmetric, seeded from the lobby's "New map" button, and carry
the same neutral sites and resource fields: gold **Ore** at the starts,
fast-regrowing green **Tiberium** at expansions, and rich blue Tiberium
(worth 3×) in the centre. Tiberium is harmless to infantry.

## Generals

Every commander — human or bot — plays one of five Generals. Each has a
**passive aura building**, a unique skill tree (levels 2, 3, 4 are 1-of-3
choices; level 5 is an ultimate), unique units/structures and active
abilities on cooldowns. Kills and building destruction earn XP; a level-up
waits in the **general bar** above the command bar until you choose.

| General | Theme | Aura building | Signature |
|---|---|---|---|
| **Tank** | Armored warfare | Tank Foundry | Barrages, Panther tank, vehicle buffs |
| **Infantry** | Mass infantry | Muster Hall | Paradrops, Guardsmen, cheap hordes |
| **Air** | Air superiority | Airfield (shared) | Helicopters, jets, stealth bombers, UAVs |
| **Naval** | Sea power | Fleet Command | Warships, beach landings; fights well on land too (amphibious APCs, vehicle buffs) |
| **Spec-Ops** | Stealth & sabotage | Blacksite | Cloaked Ghosts, snipers, EMP strikes |

The **Research Lab** (after the Radar Center) unlocks 18 upgrades: global
armour/damage/speed/sensor packages, per-General technology and the
**UAV Autopilot**, which sends your scout drones exploring on their own.

## Neutral sites

Scattered around every map are capturable neutral buildings: **Oil Derricks**
(pay $2/s), a **Port** (water maps), a **Spec-Ops Barracks** (trains
Commandos), a **Radar Station** (grants a scan ability), a **Repair Depot**
(heals your units around it), plus Bunkers, Watchtowers and an Airfield.
Send an Engineer to capture one. If a neutral site is destroyed it leaves a
**ruin** — an Engineer standing next to it restores the original building
instantly, at full health, under their owner's banner.

## Controls

| Keys | Action |
|---|---|
| `W A S D` / arrows, screen edge, middle-drag | Move camera (Shift: faster) |
| Mouse wheel | Zoom at cursor |
| Left click / drag | Select (Shift adds/removes) |
| Double-click | Select all on-screen units of that type |
| Right-click | Move / attack / harvest / repair / capture / rally / **load into APC** / **garrison bunker** |
| Shift + right-click | Queue orders |
| `F` + click, or Ctrl + right-click | Attack-move (also what unloaded infantry do) |
| `X` | Stop |
| `Z` | Harvesters return to refinery |
| `U` | Deploy MCV |
| `Q E R T Y G U I` | Build/train the icon in that slot (Shift: 5 units; right-click cancels) |
| `Tab` | Cycle build tabs |
| `C` / `V` / `B` | Rally point / Sell / Repair |
| `N` | Aim the nuclear missile |
| Ctrl+`1…9`, then `1…9` | Save / recall control group (twice: centre, Shift: add) |
| `H` / `Space` | Go to base / last alert |
| Hold `Alt` | Show all health bars |
| `Enter` | Chat · `M` mute · `Esc` cancel/menu · `?` help |

The bottom command bar is Generals-style: **minimap on the left**, build tabs
in the centre, and the **selection panel + Allies/Gift panel on the right**.
Production icons show the queue of the *selected producer* when one is
selected (each building trains independently — click a Refinery to buy
Harvesters that spawn at that Refinery). The slim **general bar** between the
viewport and the command bar shows your General, level/XP, pending promotion,
active abilities with cooldowns and current research.

Unit-specific commands appear when relevant: **Load infantry / Unload** for
APCs and amphibious transports (unload attack-moves to the clicked point),
**Garrison… / Ungarrison** for Bunkers (garrisoned infantry fire from inside,
protected by concrete, and stay hidden while embarked), and upgrade buttons
when a **Research Lab** is selected.

## The game at a glance

- **Win** by destroying every building of the enemy team. Neutral sites and
  ruins never count.
- **Economy:** Harvesters gather Ore/Tiberium (auto-directed, manually
  redirectable) and deliver it to Refineries. Fields regrow around their
  mine — green fast, blue slow but triple value.
- **Power:** plants supply power; buildings consume it. Low power halves
  production speed, takes missile turrets and radar offline and pauses nuke
  charging. An **EMP** strike shuts vehicles, aircraft, ships and buildings
  down hard for several seconds.
- **Army:** Riflemen, Rocket Troopers, Engineers, Snipers, Guardsmen,
  Commandos, cloaked Ghosts; APCs and amphibious transports; Buggies, Battle
  Tanks, Panthers, Artillery, Mammoth Tanks, MCVs; Helicopters, Strike Jets,
  Stealth Bombers and UAV scouts; Gunboats and Destroyers. Counters still
  rule: rockets and jets answer armour, helicopters shred light vehicles,
  anti-air guns and jets own the sky, destroyers rule the water.
- **Stealth:** Ghosts (and Spec-Ops infantry near a Blacksite) are invisible
  until detected up close or by aircraft.
- **Nuclear missile:** charges over a few minutes (90 s – 5 min, lobby
  setting). The timer is visible to *everyone*; launching triggers a global
  warning, siren and countdown, then a mushroom cloud, shockwave, crater
  and radiation. Friendly fire applies.
- **Bots:** each bot has its own difficulty and General, builds its aura
  building, levels up, researches, gifts, scans, barrages and paradrops,
  and coordinates with allies. They build an economy, scout, defend, raid
  and attack in waves — one pressures while another builds — and use the nuke.

## Architecture overview

One Node process serves the page, the WebSocket and the match
(`server/index.js`). The simulation is authoritative and deterministic at a
fixed **20 ticks/s**; clients only send intent and render interpolated
snapshots (~6 KB/s idle, tens of KB/s in big battles). Fog is enforced on the
server — unseen enemy units are never sent to a client.

```
shared/   game data (units, buildings, weapons, generals, upgrades),
          constants, protocol, map generator, placement rules
          (imported by both sides so previews and validation agree)
server/   simulation (fixed-order systems: production, harvesting, combat,
          movement, fog, generals, transports, neutrals), bot AI, lobby,
          match loop, per-client fog-filtered delta snapshots
client/   canvas renderer, input, UI, WebAudio synth; procedural sprite
          factory (3D primitives rasterised to outlined pixel art, cached;
          per-pixel terrain painted once at load)
```

Pathfinding is domain-aware (land / water / air / amphibious) and combines
flow fields for groups with A* for individuals; a spatial hash serves
targeting/separation/splash; fog uses incremental shadowcasting plus timed
scan reveals. See [`docs/DESIGN.md`](docs/DESIGN.md) for the v1 design and
[`docs/EXTENSION_DESIGN.md`](docs/EXTENSION_DESIGN.md) for the extension
audit (root causes, protocol deltas, trade-offs).

## Development

```sh
npm test                  # node:test suites: map, protocol, sim, bots, extension
npm run simulate          # headless bot-vs-bot match:
                          #   --teams=1,2,2 --minutes=30 --seed=7 --map=forest
```

Useful things to know in the code:

- `shared/data/` — every unit/building/weapon/general/upgrade definition
  (cost, HP, armor, prerequisites…). Change numbers there and both sides agree.
- `server/sim/` — the authoritative simulation systems; `server/ai/` — bots
  (blackboard intel limited to what their team can see).
- `client/sprites/` — the procedural art factory. Models are rasterised once
  (colour-independent) and tinted per team, so nothing is redrawn per frame.
- `client/render/` — camera, y-sorted renderer, effects pool, fog, minimap.

## Recent changes (extension pass)

Bug fixes:

- **Per-building production queues.** The simulation always queued per
  building, but the command bar aggregated counts/progress across all
  producers. With a producer selected, icons now show *that building's*
  queue and progress; production happens in parallel at every producer.
- **Harvester spawn origin.** Buying a Harvester with a Refinery selected
  queued it at the Refinery (previously only the War Factory was considered,
  and the UI passed the selected building only for the primary producer).
  The free first Harvester still spawns at the Refining building that just
  completed.
- **Return to lobby.** `Match.stop()` is now idempotent (a late abandon
  timer could fire after a manual end and corrupt lobby state), the host can
  end a running match from the in-game Menu, and after a match ends *any*
  seated player can return to the lobby — no server restart needed.
- **HUD layout.** Minimap left, production centre, selection + allies
  bottom-right, a dedicated general/ability strip above; no fixed-width
  column overflows with 8 players.
- Also fixed: C2S messages for general/spawn/team choice were never defined
  in the protocol; carrier checks used data flags that didn't exist;
  EMP didn't stop the movement system; fog crashed on the neutral team;
  derrick income leaked to the neutral pseudo-player; the bot AI sent
  undefined upgrade ids.

Features: 5 Generals with skill trees/auras/abilities, XP & research,
gifting, 3 maps, Tiberium kinds, 9 new units (APC, specialists, air, navy,
Panther), 16 new buildings incl. Research Lab and capturable neutrals with
ruin-restore, transports & garrisons, stealth/EMP, per-bot
difficulty/general/spawn in the lobby, and up to 8 humans per match.

## License

MIT. Have fun — and mind the sirens.
