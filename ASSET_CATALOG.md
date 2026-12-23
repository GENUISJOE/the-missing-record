# The Missing Record — asset and licence register

The Archive Hub is authored as a self-contained Three.js environment. Procedural geometry and runtime-generated material maps are the reliable fallback for this first playable level. No external asset provenance is fabricated, and the fictional investigation props are not presented as authentic historical evidence.

| Role | Runtime asset | Source | Licence / provenance | Status |
|---|---|---|---|---|
| Architecture | Sandstone hall kit: walls, floor courses, columns, lotus capitals, cornices, architraves, entrance and sealed gateways | Project-authored procedural Three.js geometry in `src/game/archive.ts` | Project-owned source; no external asset licence | In use |
| Hero prop | Central evidence pedestal with basalt slab, winged-sun detail, corner inlays and fictional record fragment | Project-authored procedural Three.js geometry | Project-owned source; no external asset licence | In use as fallback |
| Sculpture | Two seated royal statues with thrones, nemes headdresses, lapis bands and bronze details | Project-authored procedural Three.js geometry | Project-owned source; no external asset licence | In use as fallback |
| Relief | Three deep-carved gallery panels built from layered borders and repeated eye, reed, ankh, bird, lotus and sun motifs | Project-authored procedural Three.js geometry | Project-owned source; no external asset licence | In use as fallback |
| Artifacts | Lathed bronze, gold and lapis vessels on archive display stands | Project-authored procedural Three.js geometry | Project-owned source; no external asset licence | In use |
| Evidence markers | Gold rings and lapis markers for the fictional incomplete record, displaced royal seal and missing cartouche | Project-authored procedural Three.js geometry | Project-owned source; no external asset licence | In use |
| Explorer fallback | Articulated procedural modern field explorer (`src/game/characters/explorer-model.ts`) with sculpted head/face/ears/hair, layered open field vest with pockets, slate-blue scarf, slim backpack with shoulder straps, rolled sleeves, articulated hands/fingers, laced boots, and small runtime PBR canvas maps | Project-authored procedural Three.js geometry and canvas textures | Project-owned source; no external asset licence; explicitly not a rigged GLB | In use as fallback |
| Economy human NPCs | Upgraded procedural Village Scribe and Agricultural Steward (`src/game/characters/egyptian-npc-models.ts`) with sculpted anatomy/head/neck/jaw, braided Egyptian wigs, concentric beaded usekh collars, pleated white shendyt kilt and Nile-teal/crimson administrator robes, articulated hands and sandals, scribe palette/scroll/stylus, rolled cadastral map, bronze-tipped measuring staff, and shared runtime PBR canvas maps | Project-authored procedural Three.js geometry and canvas textures | Project-owned source; no external asset licence | In use |
| Materials | Sandstone base, bump and roughness detail textures generated at runtime from small canvas maps; basalt, bronze, lapis and aged gold materials | Project-authored runtime texture/material generation | Project-owned source; no external asset licence | In use |
| Lighting | Directional sunlight, hemisphere fill, restrained torch point lights and low-emission flame meshes | Three.js scene code and built-in Three.js materials | Three.js MIT; project-authored scene setup | In use |
| Typography | ManusCC0 bundled fonts | Starter-provided `public/fonts/` | CC0 1.0, see `public/fonts/ManusCC0-LICENSE.txt` | In use |
| Planned hero GLBs | Evidence pedestal, royal seated statue and hieroglyph relief | Built-in quality-mode image-to-3D route with project reference images in `.scratch/` | No GLB was submitted; provenance/licence is not claimed | Deferred: each job required 286 credits while 196 were available; no credits were charged |
| Planned character GLB | Rigged humanoid explorer with skeleton and idle/walk/run/jump clips | Built-in GLB generation route | No GLB was submitted; no rig, skeleton or animation licence is claimed | Deferred: 312 credits were required while 21 were available; no credits were charged; 291 additional credits would have been needed |

## Generation and fallback notes

The three quality-mode environment jobs were intentionally not retried after the credit check failed. The explorer generation was also not retried or resubmitted. The current scene remains playable with its project-authored procedural fallbacks, and the HUD labels the explorer limitation honestly as “Procedural explorer fallback · GLB deferred.”

The runtime has optional GLB discovery through `import.meta.glob('/assets/models/*.glb')`. If an authorised future `archive-explorer.glb` is generated, synced and present, the scene can load its model and map available idle, walk, run and jump clips. No such asset currently exists in `assets.lock.json` or `assets/models/`.

## External source summary

No external catalog downloads, stock textures, third-party environment packs, or remote runtime URLs are used in this build. The only external runtime library used directly by the scene is Three.js under its MIT licence. The starter repository also includes Rapier under Apache-2.0, but this level currently uses bounded custom collision handling instead of dynamic physics.
