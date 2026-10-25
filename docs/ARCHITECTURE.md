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

| Path                | What                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| `packages/shared`   | Types: `AppState`, `CommandMap`, WebSocket protocol. No runtime dependencies.                                |
| `packages/core`     | Store, CommandBus, module system, OBS module, local server (Fastify + ws).                                   |
| `apps/desktop`      | Electron app: main process (core + NDI + IPC), preload bridge, Svelte 5 UI.                                  |
| `packages/overlays` | Pages for OBS browser sources (transition layer, graphics layer) + the animation engine shared with the app. |

## Key flows

**TAKE (preview → program).** The UI calls `transitions.take`. The transitions module picks the
transition (the target scene's own one wins, else the selected one), emits `transition.play` to the
**transition layer** (`/overlays/transition.html`, a 60 fps browser source locked on top of every scene,
transparent when idle), waits `cutMs − OBS delay` and dispatches `obs.take`, which always **cuts**. The
cut lands while the animation fully covers the screen (`coverFromMs…coverToMs`). The OBS delay is the
average of the last 5 measured TAKEs (or a manual value). If the layer is not connected, TAKE cuts
directly instead of failing. "Install in OBS" (`obs.ensureBrowserSource`) creates the layer and keeps it
on top of every scene. The cut transition is found by kind (`cut_transition`) because OBS translates its
name.

**Transitions are data.** A `TransitionDef` is boxes and text with keyframes on a 1920×1080 stage
(`$primary`, `$secondary`, `$accent`, `$logoText` come from the school theme). The same engine
(`packages/overlays/src/engine`, Web Animations, transform/opacity only) plays them in OBS and in the
app's thumbnails, so what you pick is exactly what goes on air.

**Scenes.** OBS has no scene folders, so `ScenesModule` keeps an ALWAYS HERE row, one set per game and
color pins, storing only OBS scene names (a scene in several sets is still one OBS scene). When a scene is
renamed in OBS, the OBS module emits `obs.sceneRenamed` and every module that stores scene names updates
itself. Previews: OBS can't push scene images, so the module takes one small JPEG at a time, in turn,
only for scenes the app is showing (none while minimized); load on OBS is constant whatever the number of
scenes. Previews travel as an internal event (`PUBLIC_EVENTS` keeps them away from overlays).

**Outputs.** Stream, recording, replay buffer and virtual camera live in `state.outputs`, driven by the
OBS module (it shares its connection). Everything is pushed by OBS events; the one exception is OBS
performance (CPU, fps, bitrate), which OBS does not push, so it is read every 2 s and **only while
something is on air** (a tick is dropped if the previous read is still running). `obs.streaming` and
`obs.recording` follow the outputs, so profile and scene-collection changes stay blocked on air. Going
live and stopping need two clicks in the UI, never one.

**Score.** `state.score` holds the two teams, their scores, the best-of and a round label, saved between
runs. Overlays read it from the state; the operator changes it with `score.*` commands (so a Stream Deck
or the caster app can too).

**Images.** Imported pictures (school logo, custom artwork) are written to `assets/` in the app's data
folder and served read-only at `/assets/<file>`, the same address OBS uses. File names carry a random id,
so a file never changes and OBS can keep it cached. Removing an image is refused while a transition or the
school logo uses it, and the file is moved to `assets/_removed/`, never deleted.

**Transitions editor.** A transition is data, so the editor just edits that data: layers (box, text,
image) with keyframes on a timeline. Layers are moved and resized on the stage itself, around a clearly
marked 1920×1080 frame with room outside it (that is where a layer starts and ends its travel). The
**Animate** button decides where a drag goes: off, it changes the layer's own place and size; on, it
writes a keyframe at the playhead, so moving the playhead and dragging _is_ how an animation is made.
Dragging reads where the layer is from the page (`matrix(...)` decomposed into move/size/rotation), so a
keyframe added in the middle of a movement starts exactly where the layer already was. Only transform
and opacity are animated, as everywhere else in the app. The speed between two keyframes is picked from
four named curves (straight, smooth, fast → slow, slow → fast), drawn on the timeline segment itself.

**Groups.** A group is layers that move together, with keyframes of its own. In the page it is a box
around its layers: the group's keyframes animate that box, and each layer keeps its own animation
inside it — that is how a movement is layered on top of one that is already there (group a single
layer to animate over its own movement). A layer leans with `skewX`/`skewY`, which live on the layer,
not on a keyframe: every layer is drawn as two boxes, an outer one the keyframes move and an inner one
holding the looks and the lean, so the two never fight.

**The layer stays on top.** OBS puts every new source above the ones already in the scene, which would
bury the transition layer: the animation then plays behind the picture and a TAKE looks like a plain
cut. The OBS module reports scene and source changes (`obs.scenesChanged`) and the transitions module
puts the layer back on top — in scenes created later too — a moment after things settle, waiting out
any transition that is playing and never reloading the page while on air. The ⟳ next to "Layer in OBS"
does the same by hand.

**The layer in OBS is always this version.** OBS keeps a browser source's page running for days, so an
updated app would otherwise play through an old transition layer (the giveaway: a shape that lost its
lean). The layer's address carries a stamp that changes every time the app starts, and when the app
connects it points the existing source at that address and presses OBS's "refresh without cache". It
never creates the source by itself — that is still the Install button.

**Undo.** Every settled change (a drag that ended, a field that was typed in) pushes a full copy of the
transition onto a stack: they are tiny, and what comes back is exactly what was there. Ctrl+Z / Ctrl+Shift+Z,
or the arrows in the editor's header. `transitionProblem()` in `packages/shared` is the single set of
rules (the cut must be inside the covered part, keyframes in time order…), used by the editor to show a
message and by the core to refuse a bad save. Built-in transitions are never changed: saving over one
creates a copy. Custom ones are kept in settings and rebuilt on start. Image layers can show the school
logo (`$logo`) or an imported file, and `showIf` lets a transition use the logo when there is one and the
school name when there is not.

**Graphics.** A graphic — a player's lower third, a VS card, a player screen — is the same data as a
transition: layers with keyframes over a length, drawn by the same engine. What makes it a graphic is
where its words and pictures come from. A layer can say `$p1.name`, `$p1.photo`, `$a.logo` or
`$score.a`, and `graphicTokens()` turns those into what they mean right now from the schools, players
and score. The app works that out and sends it with the graphic, so the **graphics layer**
(`/overlays/graphics.html`, its own browser source above every scene, kept on top the same way the
transition layer is) looks nothing up: `graphics.show` plays it in and it holds on the last frame;
`graphics.hide` plays the very same animation backwards, so leaving always undoes coming in. A graphic
with a `holdMs` goes away by itself. A token with nothing behind it comes back empty and its line is
left out, so `$p2.name` can never reach the stream.

Because both kinds are the same data, there is one editor: it opens in graphic mode (no cut, no
covered part, a "stays" time instead) and offers the data tokens for text lines and pictures. The
engine is shared, so anything that makes transitions better makes graphics better at the same moment,
and nothing already saved has to change — `layersProblem()` checks the layers of both, and the parts
only one kind uses are simply left alone in the other. The editor shows the real players and logos
while building, with a silhouette where a photo is not in yet; on air a missing photo draws nothing.
Who the graphics are about (two schools and up to six players, in `$p1`…`$p6` order) is one small
`context` the operator sets on the Graphics screen, and anybody removed in Teams drops out of it at
once. The live studio carries a shelf of the same graphics so none of this needs leaving the show,
with a rehearsal window that runs one in the app only — the layer in OBS lives in every scene, so a
graphic that is shown is on air at once, and rehearsing is the way to look at it first.

**Sources.** `SourcesModule` mirrors one scene at a time — whichever is in preview, or on air if the
operator says so — reading it again whenever OBS reports a change (`obs.scenesChanged`); nothing polls.
It speaks in the kinds of source a show really uses (screen, window, game, camera, NDI, video, image,
text, microphone, computer sound, web page) and picks whichever OBS input kind this machine has
(`kindFor`), so the operator never meets a name like `wasapi_output_capture`. Volume and mute come
along for the sources that carry sound. The parts of OBS the app does not model one by one go through
`obs.request`, a single raw obs-websocket command that needs the session token like any other.

**Placing sources on the picture.** The preview and program monitors draw a box over every source of
the scene they are showing, with handles on the part that is visible (a capture bigger than the screen
still has corners to grab). Dragging moves it in OBS while the pointer moves, but no faster than every
80 ms, and the box follows the pointer meanwhile instead of waiting for OBS to answer. The pick is
shared with the SOURCES list, by name, because OBS hands out new scene-item ids whenever a scene is
rebuilt.

**Screens.** The window has a side bar: the live studio is one screen, Graphics and Teams are others,
and more come as modules arrive. Only the live studio shows the output bar; the rest is the same window, so
nothing is reloaded when switching.

**Schools, teams and players.** `PeopleModule` holds the data every graphic ends up showing: schools
(name, short name, colors, logo, town), their teams per game, and the players (name on screen, full
name, role, photo, how to say it, a note). Photos and logos are files the assets module imported, and
nothing else is accepted. Removing a school takes its teams and players with it; a player who leaves
is taken out of every roster, so nothing is ever left pointing at something that is gone. It is saved
in the app's settings file for now, with the shape a database will take later.

**Right-click.** One menu for the whole window (`lib/menu.svelte.ts`): a panel says what to put in it
and where, and the menu shows it, closes it and runs what was picked.

**Settings.** Modules save settings through `ctx.storage` (a JSON file in the app's user data folder,
grouped and atomic writes). SQLite comes later for larger data.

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

`replays` (port of Replay Hub, rounds) · `pop-ups` (the same engine, shown by hand) · `schedule` · `bracket` · `schools` · `audio` · `auto-director` (Whisper) ·
`crew` · `devices` (NDI LAN / internet) · `go-live`. Games are data files (`games/*.json`).

## Data

SQLite (better-sqlite3) for schools, players, schedule, brackets, clips and settings — added in Phase 1.
Designs and transitions are JSON files so they can be exported and shared.
