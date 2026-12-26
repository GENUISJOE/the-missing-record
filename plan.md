# THE MISSING RECORD — Current Project Plan

**Status snapshot:** 2026-12-26  
**Project:** Browser-based 3D educational history adventure inspired by ancient Egypt.  
**Primary runtime:** Three.js + TypeScript + Vite.

This document describes the game as it currently exists and the direction for its remaining work. It replaces the superseded initial plan that described only an Archive Hub prototype with three future gateways.

## 1. Project purpose and historical framing

The player explores an Egyptian royal archive and connected historical learning environments, gathers clues, completes activities, and reconstructs a missing record. The experience combines exploration, environmental storytelling, historical information, and interactive learning.

The investigation's missing record, clues, and selected events are fictional game elements. They must not be described as newly discovered archaeological evidence or as authentic historical artefacts. Historical claims and source-dependent content should remain traceable to the cited references in the project.

## 2. Implemented game structure and progression

The current progression is:

`Archive Hub → ECONOMY → Archive deposit → KINGDOM → Archive deposit → LAND → Archive deposit → Anubis Finale`

### Archive Hub

- Serves as the central investigation space and connection point for the three worlds.
- Introduces the fictional missing-record premise and the player's objective.
- The player collects three initial evidence items to unlock the first world.
- Stores deposited objects and controls the progression gates.
- Provides the investigation interface, notebook, settings, and return destination.

### ECONOMY

Explores ancient Egyptian agriculture, irrigation, the Nile, transport, fishing, markets, records, and administration.

- Contains 12 activities and five clues in the verified progression.
- Activities include irrigation and canal work, sowing and harvesting, fishing, boat transport, donkey caravan transport, market exchange, the Agricultural Steward's map, and record comparison.
- Completing the required activities and clues opens the return route to the Archive.
- The player deposits the missing register to unlock KINGDOM.

### KINGDOM

Explores government, administration, royal authority, crafts, labour, and social roles.

- Contains four representative-led missions involving the Pharaoh, Vizier, Craftsman, and Worker.
- The player investigates the royal record and retains the Narmer Palette fragment as a key progression object.
- The return gate leads back to the Archive, where the fragment is deposited to unlock LAND.

### LAND

Explores Egyptian religion, temples, judgment, and the afterlife.

- Includes the Judgment Hall challenge with an incorrect-answer and retry path, followed by successful completion.
- Opens the Field of Reeds investigation.
- The player collects three clues and the Missing Papyrus.
- The return archway and Archive gate complete the LAND return sequence.
- The player deposits the land-seal fragment to trigger the final sequence.

### Anubis Finale

- Activates after all three required objects have been deposited in the Archive.
- Presents the Anubis manifestation and Archive-collapse sequence.
- Ends at the Game Over screen, with Replay and Main Menu flows.
- Replay resets the investigation for a new run; Main Menu returns to the Archive introduction.

The complete progression evidence is maintained in [docs/QA_GAMEPLAY_REPORT.md](docs/QA_GAMEPLAY_REPORT.md).

## 3. Controls and interaction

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

Contextual prompts guide the player toward available interactions. World transitions must clear held input so movement or interaction keys do not bleed into the next world.

## 4. Technical architecture

- **Rendering and game:** Three.js.
- **Language and application:** TypeScript and Vite.
- **Physics dependency:** Rapier is included in the project dependencies; bounded custom collision handling is used for the current Archive Hub implementation where documented.
- **Persistence:** Embedded SQLite through `sql.js` WebAssembly, persisted locally in IndexedDB. The application includes transactional migration from legacy `localStorage` saves and safe fallback behavior.
- **Deployment:** Static browser application hosted through GitHub Pages. No remote database, account system, or game backend is required.
- **Validation:** Vitest, Playwright browser smoke scripts, production build, typecheck, and GitHub Actions.
- **Fonts:** Bundled Noto Sans Arabic variable WOFF2 files under the SIL Open Font Licence 1.1.

Player progress is stored in the current browser profile on the current device. It does not automatically synchronize between browsers or devices. Clearing browser site data can remove locally stored progress. See [docs/DATABASE_ARCHITECTURE.md](docs/DATABASE_ARCHITECTURE.md).

## 5. Asset and authorship principles

- Procedural architecture, materials, selected props, and character fallbacks are authored in the project's source code.
- The current explorer is a project-authored procedural model. It is not a delivered rigged humanoid GLB and does not imply that a separate skeleton/animation asset exists.
- The asset and licence register is [ASSET_CATALOG.md](ASSET_CATALOG.md); third-party creator attribution and source links are in [CREDITS.md](CREDITS.md).
- External assets must retain their applicable licence conditions. Assets with unresolved non-commercial or study-use restrictions must not be described as fully cleared for competition use.
- Preserve the distinction between project-authored elements, third-party models, and assets generated with external tools.

## 6. Remaining project priorities

The current open work is tracked in [TODO.md](TODO.md):

1. Resolve the remaining third-party model licence and competition-use questions.
2. Continue the visual-quality backlog for the explorer, NPCs, animals, first-person arms, and specified ECONOMY scene details.
3. Complete a separate manual touch-based mobile playthrough; automated mobile smoke coverage does not replace this.
4. Measure performance on a real target Chromebook/ChromeOS device rather than relying on headless SwiftShader measurements.

## 7. Verification and release standard

- Run `pnpm test`, `pnpm typecheck`, and `pnpm build`.
- Run the relevant desktop/mobile and world-progression smoke checks.
- Verify the five gallery models where the gallery asset set is changed.
- Check browser console errors, page errors, failed network requests, and save persistence during interactive tests.
- Keep screenshots and JSON results in `docs/qa-evidence/`; do not overwrite historical failure evidence when recording a verification rerun.
- Describe automated checks, manual playthroughs, and environment-specific limitations separately.
- Publish through the verified GitHub Actions workflow; do not claim a deployment until the workflow reports success.

## 8. Superseded initial plan

The original Archive-only prototype plan described LAND, ECONOMY, and KINGDOM as sealed future gateways. That description is historical and no longer defines the current game: all three worlds and the finale are now implemented in the playable progression. Earlier prototype notes may remain in Git history, but active implementation priorities belong in `TODO.md`.
