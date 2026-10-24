# Project Esports — notes for Claude

Read `docs/ARCHITECTURE.md` first. Owner: Sebastian (talks in Latin American Spanish).

## Rules

- All code, comments, UI text and docs in **English**. Talk to Sebastian in Spanish.
- TypeScript everywhere. Svelte 5 runes (`$state`, `$derived`, `$props`, `$effect`) — no legacy stores.
- Every action is a command in `packages/shared/src/commands.ts`, handled by a module. UI never talks to
  OBS directly.
- New feature = new module (`CoreModule`) owning one state slice. Don't reach into other modules.
- `packages/core` stays free of Electron/DOM code and is tested with `test/fake-obs.ts`.
- Performance: push not poll, drop frames instead of queuing, animate only transform/opacity.
- In the UI, never write the word "browser"; use a small icon.
- Never delete files without asking (move to `_to_delete/`).

## Before committing

`pnpm check` (typecheck + lint + tests) and `pnpm format`.
