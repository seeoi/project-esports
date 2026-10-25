# Roadmap

## Phase 0 — Foundation ✅

- Monorepo (pnpm, TypeScript, ESLint, Prettier, Vitest, CI).
- Core: central store with batched pushes, command bus, module system.
- OBS module: connect, Studio Mode, scenes, TAKE with cut point and measured latency, profiles and scene
  collections (blocked while on air).
- Local server for overlays (snapshot + patches, read-only without token).
- Desktop app: NDI monitors (WebGL + backpressure), scenes, TAKE (Space), connection errors explained.

## Phase 1 — Live studio

- ✅ Video: NDI in its own worker process, direct port to the window, UYVY on the GPU, newest-frame mailbox.
- Video: Full on enlarge (double-click a monitor).
- ✅ Transitions: layer page in OBS + engine, synced TAKE (cut at cutMs − measured OBS delay), 7 built-ins
  with school colors, per-scene transitions, Test, Install in OBS, settings saved.
- ✅ Transitions editor: layers (box/text/image) moved, resized and leaned on the stage, groups with their
  own animation, Animate mode that records keyframes, named speed curves, zoomable stage and timeline,
  alignment and snapping, undo/redo, second text line, background images, play/pause transport, custom
  transitions saved and testable in OBS.
- Transitions: WebM/Lottie stingers, sounds.
- ✅ Scenes: sets per game (VAL/OW/RL/SSB/MR + custom), ALWAYS HERE, one scene in many sets, color pins + filter,
  real previews (one screenshot at a time, only visible scenes), duplicate, OBS renames followed.
- ✅ Sources: what is in the scene (preview or program), add by what it is (screen, window, game, camera,
  NDI, video, image, text, mic, computer sound, web page), show/hide, lock, reorder, rename, duplicate,
  place and fit, friendly settings per kind (file picker, device lists), volume and mute.
- ✅ Sources: placed by dragging them on the preview picture, with handles and snapping.
- ✅ Sources: drag to reorder.
- Sources: audio meters.
- Scenes: drag to reorder, copy/paste sources between scenes, set follows the game of the current match.
- ✅ Score strip: two teams (name, short name, color), score, best-of, round label, swap and reset.
- ✅ Output bar: stream (two-click go live, time, bitrate, skipped frames, congestion), recording with pause,
  replay buffer + save, virtual camera, OBS stream delay and OBS performance.
- SQLite + settings; remember OBS address/password securely (OS keychain).
- Edit workspace (profile/collection) flow.

## Phase 2 — Graphics & data

- ✅ Screens: side navigation, so the window holds more than the live studio.
- ✅ Schools, teams and players: colors, logos, rosters per game, player photos and pronunciation.
- ✅ Graphics built with the same engine as the transitions (layers, keyframes, groups), fed with the
  data above: a lower third that knows the player, a VS card that knows both schools, a player screen.
  Own layer in OBS, shown and sent away (the animation played backwards), data tokens in the editor,
  a Graphics screen with previews of the real players.
- ✅ Graphics: a shelf on the live studio (show, take off, and rehearse inside the app without going on air).
- Pop-ups: the same designs, turned on and off by hand instead of on a TAKE.
- Overlay library, schedule, brackets, import/export.

## Phase 3 — Replays

Port Replay Hub (rounds, on screen, drag), multi-angle replay, export and recaps (FFmpeg).

## Phase 4 — Team & automation

Crew chat, caster app, devices (NDI LAN / internet rooms), audio map, auto director, go-live check.

## Phase 5 — Product

Installer + auto-update, licensing per school/season, onboarding, docs.
