# DUSTFRONT

A compact C&C-style real-time strategy game for the browser: base building,
ore harvesting, fog of war, a nuclear superweapon, competent allied bots —
played solo or with a second commander over your local network. Everything
(artwork, sounds, map) is generated procedurally at runtime; there are no
asset files, no build step and no external services.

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

1. Open the lobby, set **AI bots** (0–4, default 2) and difficulty.
2. Press **Start Match**. You can start with one commander — no waiting.
3. Recommended first minutes: build a **Power Plant**, then a **Refinery**
   (it comes with a free Harvester), then a **Barracks** and **War Factory**,
   train harvesters to grow your economy, and build an army before the bots
   come calling around minute 5–6.

If you close or reload the page mid-match, the bots take over your army for
30 seconds; reconnecting within that window (same browser tab session) puts
you back in command.

## Playing with a friend (LAN)

1. The host runs `npm start` and opens the lobby.
2. The host shares either the **invite link** (`http://192.168.x.x:3000`) or
   the **room code** (`59ZR0-1A3WZ`) shown in "Play together on your LAN".
3. The second player opens that link — or, from their own lobby, pastes the
   room code / address into **Join**.
4. Host configures bots, difficulty, teams, starting credits and nuke charge,
   the guest presses **Ready**, and the host presses **Start Match**.

Both commanders share vision and fight on one team by default. Team presets
include **Free-for-all** (each commander alone, bots allied) and **Co-op +
wingman** (one bot joins your team), and every seat's team can be changed
individually (Custom). A match ends when one team has every building
destroyed; the results screen offers **Play Again** (host) or **Return to
Lobby**.

### Firewall note

Your OS may ask whether `node` may accept connections — allow it on private
networks. If a friend cannot connect, check that you are on the same Wi-Fi /
VLAN (some routers isolate client devices with "AP isolation") and that you
used the host's LAN address, not `localhost`.

## Controls

| Keys | Action |
|---|---|
| `W A S D` / arrows, screen edge, middle-drag | Move camera (Shift: faster) |
| Mouse wheel | Zoom at cursor |
| Left click / drag | Select (Shift adds/removes) |
| Double-click | Select all on-screen units of that type |
| Right-click | Move / attack / harvest / repair / capture / rally point |
| Shift + right-click | Queue orders |
| `F` + click, or Ctrl + right-click | Attack-move |
| `X` | Stop |
| `Z` | Harvesters return to refinery |
| `U` | Deploy MCV |
| `Q E R T Y G` | Build/train the icon in that slot (Shift: 5 units; right-click cancels) |
| `Tab` | Cycle build tabs |
| `C` / `V` / `B` | Rally point / Sell / Repair |
| `N` | Aim the nuclear missile |
| Ctrl+`1…9`, then `1…9` | Save / recall control group (twice: centre, Shift: add) |
| `H` / `Space` | Go to base / last alert |
| Hold `Alt` | Show all health bars |
| `Enter` | Chat · `M` mute · `Esc` cancel/menu · `?` help |

The command bar is at the **bottom** of the screen (Generals-style): Build,
Defense, Infantry, Vehicles and Nuke tabs with costs, hotkeys, build times
and prerequisites; locked icons show what they need. Hover any icon for a
tooltip. The selection panel in the centre shows the selected unit or
building, its orders, production queue and context commands (Stop,
Attack-move, Deploy, Return ore, Sell, Repair, Rally point, Launch).

## The game at a glance

- **Win** by destroying every building of the enemy team.
- **Economy:** Harvesters gather ore (auto-directed, manually redirectable)
  and deliver it to Refineries for credits. Ore regrows slowly around each
  field's mine, so forward bases matter late-game.
- **Power:** plants supply power; buildings consume it. Low power halves
  production speed, takes missile turrets and radar offline and pauses nuke
  charging — watch the power bar.
- **Tech tree:** Power Plant → Refinery → Barracks → War Factory → Radar
  Center → Nuclear Silo; Gun Turrets from the Barracks, Missile Turrets from
  Radar. Artillery, the Mammoth tank and the MCV need Radar.
- **Army:** Rifleman, Rocket Trooper, Engineer (captures buildings, repairs
  yours), Harvester, Scout Buggy, Battle Tank, Artillery, Mammoth Tank, MCV.
  Tanks crush infantry; rockets and artillery answer armour; buggies raid.
- **Nuclear missile:** charges over a few minutes (90 s – 5 min, lobby
  setting). The timer is visible to *everyone*; launching triggers a global
  warning, siren and countdown, then a mushroom cloud, shockwave, crater
  and radiation. Friendly fire applies — don't drop it on your own head.
- **Bots:** build an economy, scout cheaply, defend their base, call allied
  help, raid and attack in coordinated waves (one pressures while another
  builds), use the nuke, and share vision with you. One difficulty setting
  tunes their speed and aggression.

## Architecture overview

One Node process serves the page, the WebSocket and the match
(`server/index.js`). The simulation is authoritative and deterministic at a
fixed **20 ticks/s**; clients only send intent and render interpolated
snapshots (~6 KB/s idle, tens of KB/s in big battles). Fog is enforced on the
server — unseen enemy units are never sent to a client.

```
shared/   game data, constants, protocol, map generator, placement rules,
          (imported by both sides so previews and validation agree)
server/   simulation (fixed-order systems), bot AI, lobby, match loop,
          per-client fog-filtered delta snapshots
client/   canvas renderer, input, UI, WebAudio synth; procedural sprite
          factory (3D primitives rasterised to outlined pixel art, cached;
          per-pixel desert terrain painted once at load)
```

Pathfinding combines flow fields for groups with A* for individuals, a
spatial hash serves targeting/separation/splash, and fog uses incremental
shadowcasting. See [`docs/DESIGN.md`](docs/DESIGN.md) for the full design,
data tables, bot-AI plan and file tree.

## Development

```sh
npm test                  # node:test suites: map, protocol, sim, bots, lobby
npm run simulate          # headless bot-vs-bot match:
                          #   --teams=1,2,2 --minutes=30 --seed=7 --difficulty=hard
```

Useful things to know in the code:

- `shared/data/` — every unit/building/weapon definition (cost, HP, armor,
  prerequisites…). Change numbers there and both sides agree.
- `server/sim/` — the authoritative simulation systems; `server/ai/` — bots
  (blackboard intel limited to what their team can see).
- `client/sprites/` — the procedural art factory. Models are rasterised once
  (colour-independent) and tinted per team, so nothing is redrawn per frame.
- `client/render/` — camera, y-sorted renderer, effects pool, fog, minimap.

## License

MIT. Have fun — and mind the sirens.
