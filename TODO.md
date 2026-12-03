# The Missing Record — delivery outcomes

## Authoritative project and collaboration

- Continue the existing Manus project at `/home/ubuntu/missingrecord`; do not replace the separate Babylon.js project.
- The authoritative runtime is Three.js + TypeScript + Vite. Babylon.js 9.38 and React 19 are not used by this project, and the deliverable does not claim compatibility with them.
- The supplied GitHub repository `https://github.com/GENUISJOE/the-missing-record.git` was inspected before integration. It is currently empty with no branch or commit, and no authenticated GitHub connector is available in this sandbox. No external contribution was merged or silently overwritten; Manus remains the authoritative source until a safe authenticated handoff is available.

## First playable level

- Replace the old Camera Studies and Catalogue showcase as the primary experience with a playable Archive Hub investigation level.
- Preserve and substantially improve the monumental Egyptian direction: sandstone architecture, layered columns and lotus capitals, relief walls, statues, artefacts, entrance, evidence pedestal, atmospheric sunlight, shadows, restrained torch lighting, and coherent scale.
- Provide a central Archive Hall, statue court, hieroglyph relief gallery, main entrance, distinct sections, and three sealed future gateways labelled THE LAND, THE ECONOMY, and THE KINGDOM. Future levels are not implemented.
- Start with a clear fictional framing and objective: enter the archive, recover an incomplete record, investigate three clues, and reconstruct the first archive entry.
- Provide interactive evidence, close-up inspection, collection, a compact HUD, evidence progress, an investigation notebook, a minimap/player marker, and localStorage progress persistence.

## Controls and input

- WASD / arrow keys move; mouse controls the camera through pointer lock; C toggles first-/third-person; Shift sprints; Space jumps; E or the touch inspect button interacts; Escape closes inspection/notebook or releases pointer lock; N opens the notebook.
- Keep the logical player root independent from the camera and retain bounded movement plus pedestal collision handling.
- Include touch controls for coarse-pointer/mobile surfaces where practical.

## Asset and provenance status

- Architecture, evidence pedestal, statues, reliefs, artifacts, materials, lighting, and fallback explorer are project-authored procedural Three.js assets with no external runtime asset licence to document.
- Three planned quality-mode GLB jobs (evidence pedestal, royal seated statue, hieroglyph relief) were not submitted because each required 286 credits while 196 were available. No credits were charged.
- The requested rigged humanoid explorer GLB was not submitted because it required 312 credits while 21 were available. No credits were charged; 291 additional credits would have been needed. The current third-person visual is an explicitly labelled procedural fallback, not a delivered rigged humanoid GLB, skeleton, or animation set.
- `ASSET_CATALOG.md` is the authoritative asset and licence register; no provenance is fabricated.

## Validation checklist

- TypeScript typecheck and production build must pass after the playable-level integration.
- Preview must serve on the configured port 3000, with HTTP checks for the root route and favicon.
- Focused smoke test must cover boot/start, fictional framing, objective HUD, WASD movement, pointer lock/Escape, C camera toggle, approaching evidence, E inspection, collection, notebook/evidence count, minimap marker, localStorage persistence, mobile-sized controls, and console/page/network error absence.
- Do not claim a Chromebook FPS target or other performance result without measuring the running game. Current performance is an optimization target, not a measured guarantee.
- A 3-second headless Chromium sample on the local production preview measured approximately 1.9 FPS-equivalent at 1280×720 while Chromium reported SwiftShader software rendering. This is a diagnostic limitation of the validation environment, not a Chromebook benchmark; no smooth-FPS claim is made.
- Before checkpointing: fetch `origin/main`, integrate only compatible changes, run the active Three.js asset sync only if a coherent managed asset batch exists, save with the managed Three.js helper, push the exact returned SHA to `origin/main`, and read back the exact release record. Do not publish without an explicit request.

## Superseded showcase scope

- The former Camera Studies rail, Catalogue drawer, and environment-showcase-only acceptance criteria are superseded as the main experience. Asset/provenance information remains documented in `ASSET_CATALOG.md` and the playable level retains the monumental environment direction.
