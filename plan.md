# The Missing Record — Archive Hub / First Investigation Level

## Scope and technology

Transform the existing standalone Three.js/Vite Archive Hub checkpoint into the first complete playable environment of a fictional historical-investigation adventure. Continue from `/home/ubuntu/missingrecord`; do not create a disconnected project and do not modify the separate Babylon.js project. The delivered runtime remains Three.js + TypeScript + Vite, with that technology stated clearly rather than claiming Babylon.js compatibility.

This slice is one polished level: an explorable Central Archive Hall with an entrance, evidence pedestal, statue court, hieroglyph wall, distinct architectural sections, and three sealed gateways for future levels. The gateways are scenic locked destinations only; LAND, ECONOMY, and KINGDOM levels are not implemented here.

## Gameplay foundation

- Replace Camera Studies and Catalogue as the primary experience with a playable start flow and compact HUD.
- Add a properly rigged humanoid explorer with human proportions, clothing, skeleton, and idle/walk/run/jump animations. Keep the player controller independent from the camera and use a logical player root for collision, movement, and camera targeting.
- Support WASD and arrow movement, mouse camera control, C first-/third-person toggle, Shift sprint, Space jump, E inspect, and Escape close inspection.
- Present a fictional incomplete record through a clear objective: enter the archive, inspect the central evidence, investigate the statue and hieroglyph sections, collect the relevant evidence, and complete the initial archive entry.
- Add interactable evidence objects with close-up inspection, a small evidence notebook, compact objective/progress HUD, a minimap, and local progress saving. Label the record as fictional in the experience and asset notes; do not present invented objects or events as authentic historical discoveries.

## Environment and visual direction

Preserve and substantially improve the current Sunlit Royal Evidence Chamber direction: monumental sandstone architecture, believable scale, layered columns and lotus capitals, elaborate doorways and lintels, carved hieroglyphic walls, statues, artifacts, aged gold and stone materials, warm sunlight, realistic shadows, and carefully bounded torch lighting. Avoid primitive-looking assemblies, excessive glow, and unnecessary post-processing. Keep the central evidence pedestal as the composition anchor while adding a readable entrance, side courts, relief gallery, notebook/evidence interaction points, and three sealed future gateways.

## Asset and performance strategy

Use the current procedural architecture and materials as the reliable environment base, then add requested hero assets through the approved Manus built-in Three.js GLB workflow where available. Prioritize a rigged explorer and its animation-ready character asset before decorative replacements. Keep generated character held-item meshes separate from the body, use in-place locomotion clips, and root-pin all animated visuals to the logical player root. Preserve deferred asset provenance; never claim a GLB exists until it is generated, synced, loaded, and validated.

Target smooth Chromebook-class browser rendering: reuse geometries and materials, limit dynamic shadow casters and point lights, keep close character textures within measured budgets, load GLBs through the managed asset flow, and avoid backend/login/paid runtime services. Desktop is the primary validation surface; add tablet/mobile controls only where the existing responsive surface can support them without compromising the level.

## Project structure

- `src/main.ts`: boot flow, scene/UI wiring, input bindings, local progress initialization, and runtime hook.
- `src/game/archive.ts`: environment, player controller, camera modes, collision bounds, interaction raycasts, evidence state, minimap data, and level progression.
- `src/ui/archive-ui.ts`: start/objective HUD, inspection panel, notebook, evidence progress, gateway labels, and settings/help copy.
- `src/styles/main.css`: archive game HUD, inspection, notebook, minimap, and responsive layouts.
- `assets/models/`: managed explorer and future approved hero GLBs with their dependencies.
- `ASSET_CATALOG.md`: model/texture/animation inventory, provenance, source, and licence notes.
- `public/manus-routes.json`: root route declaration.

## Design principles

The level should feel like the opening environment of a professionally developed historical adventure game: architectural mass before decoration, evidence-driven navigation, restrained interface chrome, warm light describing form, and clear fictional framing. Camera mode changes should support exploration rather than replace it. The experience should be complete as a short first investigation while leaving the three sealed gateways as legible future hooks.
