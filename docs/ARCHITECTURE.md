# Architecture

Project Esports is a desktop app that runs an esports broadcast. **OBS is the video engine; this app is the
control room.** It drives OBS over obs-websocket, shows OBS preview/program over NDI, and feeds overlays and
transitions (HTML pages running as OBS browser sources) from one central state.

## Big picture

```
┌──────────────────────────── Electron app ────────────────────────────┐
│  Main process                                                         │
│  ┌──────────────────────── core (packages/core) ───────────────────┐  │
│  │  Store (single state)  ◄── modules write their slice            │  │
│  │  CommandBus            ◄── every action goes through here       │  │
│  │  Modules: obs · video · system · server · (score, replays, …)  │  │
│  └─────────────────────────────────────────────────────────────────┘  │
│        │ IPC: commands in, state patches out, video frames            │
│  Renderer (Svelte 5 UI)                                               │
└────────┬──────────────────────────────────────────────────────────────┘
         │ obs-websocket            │ NDI (DistroAV)        │ WebSocket :47800
         ▼                          ▼                       ▼
        OBS  ─────── video ───────► app monitors     overlays / transition layer /
                                                     caster app / Stream Deck
```

## Rules

1. **One state, pushed.** `AppState` (packages/shared) is the only source of truth. Modules update their
   slice; the store merges changes from the same tick into one patch and pushes it to the window and to
   every WebSocket client. Nothing polls.
2. **One way to act.** Buttons, hotkeys, Stream Deck, the auto director and companion apps all call
   commands from `CommandMap`. A feature never calls another feature directly.
3. **Features are modules.** A module owns its state slice and its commands (`CoreModule` with
   `start`/`stop`). Adding or removing a feature does not touch the others.
4. **The core is headless.** `packages/core` has no Electron or UI code, so it is fully testable with a
   fake OBS (see `packages/core/test/fake-obs.ts`).
5. **Overlays are read-only.** WebSocket clients without the session token only receive state. Commands
   need the token (caster app, Stream Deck plugin).
6. **Performance.** Push, never poll · video in Light quality unless enlarged · frames dropped instead of
   queued (backpressure) · animations only use transform/opacity · hidden overlays sleep.

## Packages

| Path                           | What                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------- |
| `packages/shared`              | Types: `AppState`, `CommandMap`, WebSocket protocol. No runtime dependencies. |
| `packages/core`                | Store, CommandBus, module system, OBS module, local server (Fastify + ws).    |
| `apps/desktop`                 | Electron app: main process (core + NDI + IPC), preload bridge, Svelte 5 UI.   |
| _later_ `packages/overlays`    | Overlay pages served to OBS browser sources.                                  |
| _later_ `packages/transitions` | Transition layer page + transition engine (WebM / Lottie / layers).           |

## Key flows

**TAKE (preview → program).** The UI calls `obs.take { cutAfterMs }`. The transition layer (later) starts
the animation; the core waits `cutAfterMs` (cut point minus measured OBS delay) and fires an OBS **cut**
while the animation covers the screen. OBS answered in 18–61 ms in the spike, so a 150–200 ms full cover
hides it. The cut transition is found by kind (`cut_transition`) because OBS translates its name.

**Video monitors.** DistroAV publishes OBS preview/program as NDI. NDI runs in a **video worker**
(Electron `utilityProcess`, `src/main/video/worker.ts`) so big frame copies never block the main process
and a native crash only restarts the worker. Frames go **straight to the window over a MessagePort**,
never through the main process. They arrive as **UYVY** (2 bytes/pixel, half of RGBA) and are converted to
color on the GPU (BT.709 shader into an offscreen texture, then scaled to the canvas). A `FrameMailbox`
keeps only the newest frame while the window is busy and sends it the moment the window acknowledges,
so 1080p keeps full frame rate without building delay. `PE_FAKE_NDI=1` replaces NDI with simulated
60 fps sources for testing without OBS.

**Profiles & scene collections.** OBS cannot switch profile while streaming or recording, so the core
refuses it with a clear message. Plan: an "Edit" workspace (copy of the scene collection) for building
scenes, then publish to "Live".

## Planned modules

`scenes` (sets per game, ALWAYS HERE, linked scenes) · `transitions` · `score` · `graphics` · `replays`
(port of Replay Hub, rounds) · `schedule` · `bracket` · `schools` · `audio` · `auto-director` (Whisper) ·
`crew` · `devices` (NDI LAN / internet) · `go-live`. Games are data files (`games/*.json`).

## Data

SQLite (better-sqlite3) for schools, players, schedule, brackets, clips and settings — added in Phase 1.
Designs and transitions are JSON files so they can be exported and shared.
