# THE MISSING RECORD

**THE MISSING RECORD** is a browser-based 3D educational history adventure inspired by ancient Egypt. Players explore the Archive Hub and connected worlds, investigate evidence, complete activities, and learn about Egyptian society, agriculture, religion, and royal history.

The game is built with **Three.js, TypeScript, Vite, and Rapier**. It runs as a static browser application and does not currently require a game server, account system, or backend service.

## Worlds and progression

- **Archive Hub** — the central investigation space connecting the worlds and storing the player's collected evidence.
- **LAND** — explores religion, temples, the afterlife, the Judgment Hall, and the Field of Reeds.
- **ECONOMY** — explores agriculture, irrigation, the Nile, transport, fishing, markets, and administration.
- **KINGDOM** — explores ancient Egyptian government and social classes through representatives and activities.
- **Anubis Finale** — the final Archive sequence connected to the completed investigation.

Some objects, records, and events are fictional investigation elements created for the game. They are not presented as newly discovered real archaeological artefacts.

## Controls

| Input | Action |
|---|---|
| WASD / arrow keys | Move |
| Mouse | Look while pointer lock is active |
| C | Toggle first-person / third-person camera |
| Shift | Sprint |
| Space | Jump |
| E | Interact with nearby people, objects, and activities |
| Escape | Close an open panel or release pointer lock |
| N | Open the investigation notebook |
| Touch controls | On-screen movement, look, jump, and interaction controls |

The game displays contextual prompts for available interactions.

## Technology

- Three.js for 3D rendering.
- TypeScript and Vite for the application and production build.
- Rapier for physics support.
- Embedded SQLite (`sql.js` WebAssembly) persisted locally to IndexedDB, with transactional legacy `localStorage` migration and safe fallback.
- Vitest and Playwright for automated unit and browser tests.

Progress is stored locally in the current browser on the current device (no remote server or account required). It does not automatically synchronize between devices or browsers, and clearing site data removes locally saved progress. See [`docs/DATABASE_ARCHITECTURE.md`](docs/DATABASE_ARCHITECTURE.md) for the schema, migration rules, recovery behavior, and license attribution.

## Run locally

Requirements:
- Node.js 22
- pnpm 10

Install dependencies and start the development server:

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Run validation and create a production build:

```bash
pnpm test
pnpm typecheck
pnpm build
```

The production files are generated in `dist/`.

## GitHub Pages deployment

The repository is configured to build the site for the project path:

`/the-missing-record/`

The GitHub Actions workflow at `.github/workflows/verify.yml` runs tests, typechecking, and the production build. When those steps succeed on a push to `main`, it uploads the `dist/` directory and deploys it to GitHub Pages.

One-time repository setup is required:

1. Open **Settings → Pages** in this repository.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Merge a verified change into `main`. The workflow will publish the site automatically.

The expected project-site address is:

`https://genuisjoe.github.io/the-missing-record/`

This address becomes live only after GitHub Pages is enabled and a deployment succeeds. Check **Settings → Pages** for the confirmed URL and deployment status.

## Project structure

| Path | Responsibility |
|---|---|
| `src/main.ts` | Application startup, save loading, input routing, audio, and world/UI integration |
| `src/game/archive.ts` | Archive Hub scene, environment, evidence, and finale systems |
| `src/game/worlds/` | World management and the LAND, ECONOMY, and KINGDOM gameplay systems |
| `src/ui/archive-ui.ts` | HUD, maps, dialogue, discovery panels, notebook, and world interfaces |
| `src/engine/` | Input, rendering, audio, and game-loop systems |
| `public/` | Public models, audio, fonts, and other static assets |
| `tests/` | Automated progression, world, UI, and regression tests |
| `.github/workflows/verify.yml` | Continuous verification and GitHub Pages deployment |

For project history and implementation decisions, see `plan.md`, `TODO.md`, and the relevant source and test files.
