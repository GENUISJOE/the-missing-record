# The Missing Record — Archive Hub

The Missing Record is the first playable level of a fictional ancient Egyptian historical-investigation adventure. Enter the monumental Archive Hub, recover an incomplete record, inspect three evidence clues, and build the first investigation entry while three sealed gateways reserve future chapters.

This project continues the existing Manus game environment. Its actual runtime technology is **Three.js + TypeScript + Vite**. It is not a Babylon.js 9.38 or React 19 implementation, and it does not claim compatibility with that separate project.

## Run and validate

```bash
pnpm install
pnpm dev       # development server on the configured project port
pnpm build     # restore managed assets, typecheck, production build and size report
pnpm smoke     # production-preview Chromium smoke test and screenshots in shots/
pnpm typecheck # TypeScript-only validation
```

The project has no backend, login, leaderboard, or paid runtime dependency. Local investigation progress is saved in browser `localStorage` under the Archive Hub save key.

## Player controls

| Input | Action |
|---|---|
| WASD / arrow keys | Move through the archive |
| Mouse | Look while pointer lock is active |
| C | Toggle first-person / third-person |
| Shift | Sprint |
| Space | Jump |
| E | Inspect nearby evidence |
| Escape | Close inspection/notebook, or release pointer lock |
| N | Open the investigation notebook |
| Touch | Left virtual stick, right-side look, JUMP and INSPECT buttons |

## Level loop

The player begins at the archive entrance with a clear fictional framing. The central pedestal holds the incomplete record, followed by the displaced royal seal in the statue court and the missing cartouche clue in the hieroglyph relief gallery. Evidence opens in a close-up inspection panel and can be archived into the notebook. The HUD tracks the current objective, evidence count, camera mode, fictional field status, and minimap position.

The far wall contains three monumental sealed gateways labelled **THE LAND**, **THE ECONOMY**, and **THE KINGDOM**. They are future-level hooks only; those levels are not implemented in this environment.

## Project structure

| Path | Responsibility |
|---|---|
| `src/main.ts` | Boot, local progress load/save, game loop, keyboard routing, scene/UI integration and touch controls |
| `src/game/archive.ts` | Archive architecture, lights, materials, logical player root, movement/collision, camera modes, evidence interaction, minimap state and optional GLB loading |
| `src/ui/archive-ui.ts` | Intro, fictional framing, objective HUD, evidence progress, inspection modal, notebook, minimap markup and touch layer |
| `src/styles/main.css` | Archive visual language, HUD, responsive layout, inspection/notebook panels and mobile controls |
| `src/engine/input.ts` | Unified keyboard, pointer-lock mouse, gamepad and touch action state |
| `src/engine/renderer.ts` | Three.js renderer, quality presets, shadows, resize and optional post-processing |
| `scripts/smoke.mjs` | Focused Chromium smoke coverage for the playable investigation loop |
| `assets.lock.json` | Managed asset manifest; currently only the project favicon is registered |
| `ASSET_CATALOG.md` | Asset provenance and licence register |
| `plan.md` / `TODO.md` | Authoritative scope, design decisions, acceptance outcomes and limitations |

## Asset status

The architecture, reliefs, statues, artefacts, evidence pedestal, materials and fallback explorer are authored procedural Three.js assets. The asset register documents them as project-owned and records the deferred hero-model attempts.

The requested rigged humanoid explorer GLB was not submitted: it required 312 credits while 21 were available, so 291 additional credits would have been needed. No credits were charged. Third-person play therefore uses an explicitly labelled procedural explorer fallback; this package does not claim a rigged humanoid GLB, skeleton, or idle/walk/run/jump animation set was delivered.

Three quality-mode environment GLBs were also deferred. Each required 286 credits while 196 were available; no credits were charged. No generated model provenance is claimed.

## Validation and performance note

The final revision passes `pnpm typecheck`, `pnpm build`, HTTP checks for the managed Preview root, favicon and route manifest, and the focused smoke test. The current control regression pass uses real pointer-lock mouse movement to verify mouse-up/mouse-down pitch, checks W/S/A/D plus all four arrow keys, validates idle/walk/run third-person orientation and backward travel, and switches cameras while moving. The earlier full investigation pass also covered evidence inspection/collection, notebook progress, minimap marker, localStorage persistence, mobile controls, and console/page/network errors.

A 3-second headless Chromium sample at 1280×720 measured approximately 1.9 FPS-equivalent while Chromium reported SwiftShader software rendering. This is a diagnostic limitation of the validation environment, not a Chromebook benchmark. The project therefore makes no unsupported smooth-FPS claim; Chromebook-class optimization remains an explicit follow-up target.

## Repository coordination

The supplied GitHub repository `https://github.com/GENUISJOE/the-missing-record.git` was inspected before checkpointing and was empty with no commits or branches. The Manus project repository remains authoritative, and no external contribution was merged or overwritten. A future authenticated handoff can use the saved canonical checkpoint as its starting point.

## Checkpoint

The final managed checkpoint is:

`830065279fdd8572aaf5dae1bbf2eab1ffecbc5f`
