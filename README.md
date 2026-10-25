# Project Esports

All-in-one broadcast control for esports productions. Control OBS, switch scenes with millisecond-accurate
transitions, and run overlays, replays, brackets and schedules from one app.

> Status: early development (Phase 0). Private repository. Working name.

## Requirements (Windows)

- Node.js 22+ and pnpm 10 (`corepack enable`)
- Visual Studio Build Tools with "Desktop development with C++" (for the NDI module)
- OBS 30+ with WebSocket server enabled (Tools → WebSocket Server Settings)
- For video monitors: [NDI Runtime](https://ndi.video/tools/) + [DistroAV](https://github.com/DistroAV/DistroAV)
  with NDI Main Output and Preview Output turned on

## Run

```bash
pnpm install
pnpm --filter @project-esports/desktop rebuild:ndi   # only if NDI video is needed
pnpm dev
```

In the app: type the OBS WebSocket password → **Connect OBS** → press ⟳ under a monitor to find NDI
sources → **Start**. Click a scene to put it in preview, **TAKE** (or Space) to send it live.

Transitions: press **Layer not in OBS · Install** once (adds the transition layer on top of every
scene), pick a transition, and TAKE. The layer puts itself back on top when you add sources in OBS; ⟳
next to "Layer in OBS" forces it. Each scene can have its own transition (⚡ under the scene).
Press **+** to build your own or **✎** to open one: drag the layer on the stage to place it, turn on
**Animate**, move the playhead and drag again — that movement becomes the animation. Space plays, A
toggles Animate, arrows step through time, Ctrl+Z undoes, Delete removes, Ctrl+G groups, Ctrl+drag a
side leans a shape, Ctrl+wheel zooms the stage or the timeline, Ctrl+drag moves the picture around, and
the bar above the timeline makes it taller or shorter.

The SOURCES panel on the right shows what is in the scene you are previewing (PGM shows what is on
air): **+ Add** puts in a screen, window, game, camera, NDI feed, video, image, text, microphone,
computer sound or a web overlay, and each one can be hidden, locked, reordered, renamed and — when it
has sound — muted or turned down. Drag a source straight on the preview picture to place it.

The bar under the top bar runs the show: go live, record, replay buffer, virtual camera, stream delay and
OBS performance. The score strip under the monitors holds the two teams, the score and the round.

To try the video monitors without OBS or NDI, start with simulated sources (PowerShell):

```powershell
$env:PE_FAKE_NDI=1; pnpm dev
```

The side bar switches screens: **Live** runs the show, **Graphics** holds what comes up over the
picture, and **Teams** holds the schools, their teams per game and the players (colors, logos, photos,
how to say a name). Right-click a transition, a graphic, a scene or a source for everything you can do
with it.

In **Live**, under the score strip, there is a shelf with the same graphics: click one to put it on
screen, click it again (or **⏹ Take it off**) to take it away, and 👁 rehearses it inside the app
without touching the stream.

**Graphics** are built with the same editor as the transitions, and they know who is playing. On the
left of that screen you say who the show is about — our school, the other school, and the players in
order — and every graphic follows: a design says "player 1", never a name, so the same lower third
works all night. Press **Install** once to add the graphics layer to OBS, then click a card to bring
it up and **Send away what is on screen** to take it off (it leaves the way it came in, backwards).
**✎** opens a design: the same stage, keyframes and Animate as a transition, plus _Put data in this
line_ for the name, role, school or score, and pictures that follow the player's photo or a school
logo. A photo that is not in yet shows a silhouette while you build and nothing on air.

## Scripts

| Command      | What                                |
| ------------ | ----------------------------------- |
| `pnpm dev`   | Run the desktop app with hot reload |
| `pnpm check` | Typecheck + lint + tests            |
| `pnpm test`  | Unit tests (Vitest)                 |
| `pnpm build` | Build the app                       |
| `pnpm dist`  | Build the Windows installer         |

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)

© 2026 Enrique Sebastian Infante Garcia. All rights reserved.
