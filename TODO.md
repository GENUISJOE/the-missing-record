# THE MISSING RECORD — Active TODO

**Last updated:** 2026-12-26  
**Scope:** Current, outstanding work only. The implemented game and historical QA findings are documented separately; this file is no longer the original Archive-only implementation checklist.

## Current implemented baseline

THE MISSING RECORD is a browser-based 3D educational history adventure built with Three.js, TypeScript, and Vite. The playable progression currently covers:

1. **Archive Hub** — collect the initial three pieces of evidence and unlock the connected worlds.
2. **ECONOMY** — complete 12 activities and collect five clues, return to the Archive, and deposit the missing register.
3. **KINGDOM** — complete four representative-led missions, retain the Narmer Palette fragment, return to the Archive, and deposit it.
4. **LAND** — complete the Judgment Hall challenge (including retry behavior), investigate the Field of Reeds, collect three clues and the Missing Papyrus, then return to the Archive.
5. **Anubis Finale** — deposit the three required objects to trigger the finale, Archive collapse, Game Over, Replay, and Main Menu sequence.

The detailed gameplay evidence and known test limitations are in [docs/QA_GAMEPLAY_REPORT.md](docs/QA_GAMEPLAY_REPORT.md). The latest recorded GitHub Actions verification for the current mainline changes is run [51988728759](https://github.com/GENUISJOE/the-missing-record/actions/runs/51988728759); its test/build and deployment jobs passed, including desktop/mobile and four-world smoke checks and the five-model gallery smoke test.

## Outstanding work

### 1. Resolve third-party model licence questions before competition submission

Do not describe the following models as fully cleared for the competition until the outstanding questions are resolved:

- **Kneeling statue of Hatshepsut** — the downloaded asset records a CC BY 4.0 label and an additional “non-commercial, study purposes only” statement.
- **The Narmer Palette** — CC BY-NC-SA 4.0; the source description also says non-commercial, study purposes only.
- **Statue of Osiris** — CC BY-NC-SA 4.0; the source description says non-commercial, study purposes only.
- **Hathor – Louvre** — recorded in the project as CC BY-NC 4.0.

Peter Der Manuelian replied on 2026-12-26 that he is not in a position to grant use of his models for this project or prize submission. Do not describe that reply as a revocation of the licences already displayed on the source listings; equally, do not treat it as additional project-specific permission. The competition organiser's clarification and the Hathor creator/3DVF contact response were still outstanding at the time of this update.

**Important project constraint:** Keep the original Narmer Palette model in place unless a replacement or removal is explicitly agreed. Do not silently substitute it.

Reference: [CREDITS.md](CREDITS.md) and the individual model `license.txt` files.

### 2. Complete the visual-quality backlog

**General**
- Improve the visual fidelity and consistency of the playable explorer, human NPCs, and animals.
- Add visible first-person hands and forearms that match the explorer character and camera behavior.

**ECONOMY**
- Reduce the unwanted yellow/desert-like colour cast while preserving the intended Egyptian environment.
- Review and correct the unclear object previously identified in the agricultural area.
- Correct the NPC presentation previously identified as facing/staring toward the player in the supplied reference.
- Reposition or remove the two middle pillars that obstruct the agricultural map among the four pillars.
- Improve the ECONOMY return gate so it is clear, readable, and visually consistent with the other world transitions.

Use the user's supplied screenshots and the existing world layout as references; do not guess which object or NPC was meant when the reference is unavailable.

### 3. Perform a separate manual mobile playthrough

The automated mobile smoke check passes, but the QA report records a separate manual interactive mobile-viewport playthrough as **NOT TESTED**. Complete a real touch-based playthrough covering movement, camera look, interaction, panels, world transitions, save persistence, and the complete progression as far as practical. Record device, browser, viewport, and any limitations.

### 4. Measure performance on a real target device

- Measure load time, frame pacing, memory behavior, and interaction responsiveness on a representative Chromebook/ChromeOS device.
- Record the device, browser version, display resolution, and test conditions.
- Do not turn the earlier SwiftShader headless diagnostic into a Chromebook performance claim. No unmeasured FPS target should be presented as achieved.

## Working and release rules

- Keep changes scoped to the specific outstanding item being addressed.
- Preserve the current Three.js + TypeScript + Vite implementation; do not reintroduce the superseded Babylon.js/React project.
- Run the relevant tests, typecheck, production build, and applicable browser smoke checks before merging.
- Preserve historical QA evidence. Clearly distinguish a fixed product defect from a test-script issue and from a limitation of a local AI Studio/container snapshot.
- Keep asset creators, source links, licence terms, and project-authored versus third-party contributions accurately documented.
- Do not claim a rigged explorer GLB or animation set exists: the current explorer is a project-authored procedural fallback, and the planned rigged GLB was deferred.
