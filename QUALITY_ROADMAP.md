# THE MISSING RECORD — Quality Upgrade Programme

## Quality direction

Raise the whole game to a cohesive, premium stylized-historical-adventure standard. Preserve the existing Egyptian visual identity and Arabic-first presentation, while improving shape language, materials, character readability, animation, atmosphere, interaction feedback, and historical clarity. Keep the browser build usable on Chromebook-class hardware; visual upgrades must not rely on unmeasured performance assumptions.

The goal is not to replace the game or its established world designs. Improve the quality of the existing Archive, LAND, ECONOMY, and KINGDOM experiences in controlled, reviewable batches.

## Current baseline

- **Archive:** a large procedural sandstone investigation hall, evidence interactions, gallery statues, and a detailed procedural field-explorer fallback. The higher-quality rigged explorer GLB and its animation set are still deferred; the runtime has a loader for a future authorised asset.
- **LAND:** a substantial temple/desert/afterlife environment, Giza structures, divine figures, and imported statue models. Several imported assets carry non-commercial or study-use restrictions that must remain visible in the asset register.
- **ECONOMY:** a Nile-side agricultural village with irrigation, fields, transport, fishing, livestock, a scribe, and an agriculture steward. The human NPCs use procedural geometry and bespoke idle/interaction animation.
- **KINGDOM:** distinct social districts, palace and workshop spaces, plus Pharaoh, Vizier, Craftsman, and Worker characters built from procedural geometry with role-specific garments and props.
- **Technology:** Three.js, TypeScript, Vite, local progress storage, and browser-based validation. The existing CI checks tests, typecheck, production build, desktop/mobile gameplay across all worlds, and gallery models.

## Workstreams

### 1. Characters and creatures — highest visual priority

- [ ] Establish one consistent character-quality bar for body proportions, face readability, material response, clothing layers, hair/headdresses, hands, footwear, and accessories.
- [ ] Improve the main explorer's face, clothing details, hand silhouette, backpack/field equipment, and movement transitions.
- [ ] Improve the ECONOMY scribe and steward, including facial features, writing/map gestures, handover poses, and natural idle behaviour.
- [ ] Improve Pharaoh, Vizier, Craftsman, and Worker with clearer facial identity, role-specific silhouettes, clothing folds, props, and expressive reactions.
- [ ] Refine Anubis, Maat, Ammit, Thoth, and other LAND figures with deity-specific facial/iconographic detail and readable poses.
- [ ] Improve animal anatomy and behaviour (donkeys, cattle, goats, birds, fish) without sacrificing low-end performance.
- [ ] Evaluate a rigged explorer asset only through an approved, properly licensed asset workflow; never describe the current fallback as a rigged GLB.

### 2. World environments and landmarks

- [ ] Archive: refine architectural hierarchy, hero pedestal, statue court, relief gallery, gateways, and evidence presentation.
- [ ] LAND: refine temple entrances, column/capital variety, Giza silhouettes, pyramid entrances, Judgment Hall, and Field of Reeds.
- [ ] ECONOMY: refine Nile shoreline, canals, irrigation structures, fields, village homes, market, piers, boats, and granary.
- [ ] KINGDOM: refine city skyline, palace, governor office, granary, brick workshop, weaving hall, homes, and district transitions.
- [ ] Add small environmental storytelling details only where they reinforce a place, task, or historical idea.

### 3. Materials, lighting, and atmosphere

- [ ] Improve stone, mudbrick, plaster, linen, wood, metal, water, soil, and vegetation through coherent colour, roughness, bump, and UV scale.
- [ ] Tune sunlight, bounce/fill, contact shadows, interiors, torchlight, fog, and sky transitions per world.
- [ ] Improve water, wind, dust, reeds, cloth, foliage, fire, and ambient motion with restrained effects.
- [ ] Avoid excessive glow, noisy textures, repeated tiling, and effects that obscure interaction targets.

### 4. Animation and interaction feel

- [ ] Give every important character a distinct idle, attention, dialogue, and task animation.
- [ ] Improve locomotion blending, turns, starts/stops, jumps, mount riding, hand placement, and object handovers.
- [ ] Add clear but restrained feedback to collecting, examining, repairing, trading, opening gates, and finishing missions.
- [ ] Ensure animations remain correct at variable frame rates and after focus/visibility transitions.

### 5. Interface, story, and audio

- [ ] Audit every screen, modal, map, prompt, notebook entry, objective, subtitle, and settings control for hierarchy and readability.
- [ ] Keep Arabic copy natural, consistent, correctly aligned, and historically precise; verify English/Chinese coverage where present.
- [ ] Improve dialogue staging, character introductions, discovery panels, transitions, and finale pacing.
- [ ] Add distinct world ambience and interaction sound layers; keep dialogue intelligible and provide mute/quality controls.

### 6. Historical accuracy, provenance, and accessibility

- [ ] Review historical statements and costume/architecture/iconography against reliable museum or scholarly references.
- [ ] Keep fictional investigation objects and story events explicitly distinguished from authentic archaeological evidence.
- [ ] Keep author, source, licence, and restrictions recorded for every imported model, texture, font, and audio asset.
- [ ] Do not use assets with non-commercial/study-only restrictions in a context that breaches those terms; seek clarification where the licence record is ambiguous.
- [ ] Check keyboard, touch, camera, text contrast, subtitle timing, and reduced-motion considerations.

### 7. Performance and release quality

- [ ] Profile real desktop and Chromebook hardware before making FPS claims or setting performance targets.
- [ ] Track model sizes, texture dimensions, draw calls, shadow casters, geometry reuse, and scene-loading peaks.
- [ ] Keep quality tiers useful and predictable; prefer LOD, instancing, cached geometry, and staged loading over removing important detail.
- [ ] Add visual regression captures for representative Archive/LAND/ECONOMY/KINGDOM views when the browser test setup can support reliable baselines.
- [ ] Require tests, typecheck, production build, desktop/mobile smoke, all-world checks, and gallery validation for each meaningful batch.

## Delivery order

1. **Character foundations:** shared face and proportion improvements for human NPCs, then role-specific character refinements and animation.
2. **Hero character and deity pass:** explorer, LAND divine figures, and important world characters.
3. **Landmark pass:** one visually important area at a time in Archive, LAND, ECONOMY, and KINGDOM.
4. **Materials and atmosphere:** tune each world after its geometry and composition are stable.
5. **Interaction, UI, story, and sound:** polish all player-facing feedback and presentation.
6. **Historical and technical final review:** provenance, factual review, performance profiling, accessibility, and release verification.

## Definition of done for every batch

- The change improves an identifiable player-visible detail and fits the established art direction.
- Historical claims and asset provenance remain accurate; fictional story elements are labelled honestly.
- Geometry, materials, and event hooks are reusable and disposed correctly; no avoidable draw-call or loading regression is introduced.
- Relevant regression tests are added, and the full repository CI workflow passes.
- A merged PR is not described as live until the separate main-branch GitHub Pages deployment succeeds.
