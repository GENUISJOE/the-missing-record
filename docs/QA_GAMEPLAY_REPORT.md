# THE MISSING RECORD — Final Gameplay QA & Evidence Reconciliation Report

**Date:** 2026-12-26  
**Target Commit Context:** `12240c065d5aeca1709796b158d3efa4b737c311`  
**Live Browser Viewport:** `800×500` (desktop compact, Chromium Headless + SwiftShader)  
**App Origin:** `http://127.0.0.1:4195` (production build `dist/`)  
**Enforced Progression:** `Archive (3 evidence) → ECONOMY (12 activities + 5 clues + return gate) → Deposit economy-missing-register → KINGDOM (4 missions + Narmer Palette + return gate) → Deposit stone-palette-fragment → LAND (Judgment Hall retry + pass + 3 clues + Missing Papyrus + return arch/portal) → Deposit land-seal-fragment → Anubis Finale & Archive Collapse → Game Over (Replay + Main Menu)`

---

## 1. Executive Summary

### A. Deduplicated Genuine Live Gameplay Checks (`800×500`, real keyboard/mouse input)

Each unique gameplay assertion is counted **once** (no double-counting of repeated checkpoint world entries, screenshots, or superseded script retries). Automated CI checks are tracked separately in Section 1B.

| Category | Count | Details |
|---|---:|---|
| **PASS** | **50** | Archive (`4`) + Economy & 1st deposit (`25`) + Kingdom & 2nd deposit (`8`) + Land retry/clues/return (`7`) + Anubis finale, Game Over, Replay & Main Menu (`6`) |
| **FAIL** | **0** | No unresolved gameplay defects remain after verification of the Main Menu rerun (`qa-results-finale-menu-verify.json`) |
| **NOT TESTED** | **1** | Separate manual interactive mobile-viewport playthrough *(automated mobile smoke check passed in GitHub Actions run `51939047114`)* |

### B. Automated CI & Deployment Status (GitHub Actions Run `51939047114`)

Tracked separately from the manual/Playwright gameplay checks above (per repository run `51939047114` reported by the user):

| Check | Status | Notes |
|---|---|---|
| `pnpm test` | **PASS** | Full suite on the complete GitHub repository checkout (including all 5 GLBs) |
| Typecheck | **PASS** | `0` TypeScript errors |
| Production build | **PASS** | Built cleanly for deployment |
| Desktop / mobile / four-world gameplay smoke verification | **PASS** | Automated CI smoke check (distinct from a separate manual mobile playthrough) |
| `pnpm gallery:smoke` (all 5 gallery models) | **PASS** | All five published Archive gallery GLBs verified in Chromium |
| GitHub Pages deployment | **PASS** | Deployed successfully |

### C. Local AI Studio Container Environment Limitations (Not Repository Defects)
- **`pnpm` unavailable:** `/usr/bin/sh: 1: pnpm: not found`; local verification used `npx tsc --noEmit` (`PASS`), `compile_applet` (`PASS`), and `npx vitest run` (`282/284` passed — see Section 2A).
- **Two GLB binaries omitted in the AI Studio snapshot:** `public/models/horemheb/horemheb-before-amun.glb` and `public/models/hatshepsut/kneeling_statue_of_hatshepsut.glb` are **present in GitHub** and pass CI, but were omitted from this workspace snapshot (only `license.txt` exists in those two folders here). See Section 2A.
- **No `.git` metadata:** `/app/applet` contains no `.git` directory (`fatal: not a git repository`). See Section 6.

---

## 2. Reconciled Findings

### A. Gallery GLB Conclusion (Corrected)

| Dimension | Status | Evidence / Detail |
|---|---|---|
| **GitHub repository asset availability** | **VERIFIED PRESENT** | Both `public/models/horemheb/horemheb-before-amun.glb` and `public/models/hatshepsut/kneeling_statue_of_hatshepsut.glb` exist in the GitHub repository (also referenced by `.github/workflows/verify.yml` lines 70–74). |
| **GitHub CI gallery verification (`51939047114`)** | **PASS** | `pnpm gallery:smoke` verified all **5** gallery models in Chromium and Pages deployed successfully. |
| **AI Studio snapshot omission** | **Environment limitation (NOT a repo defect)** | In this container snapshot, `public/models/horemheb/` contains only `license.txt` (`360 B`) and `public/models/hatshepsut/` contains only `license.txt` (`614 B`). Consequently, Vite copies only `license.txt` into `dist/models/{horemheb,hatshepsut}/`, and local `npx vitest run` fails only the 2 `tests/statue-texture.test.ts` assertions (`282 passed / 2 failed`). |
| **Local preview of the two omitted assets** | **Unavailable in this snapshot** | Local `vite preview` (`dist/`) serves the 3 bundled GLBs as `200 model/gltf-binary` (`glTF`: `narmer-palette.glb` `4,836,256 B`, `senwosret_iii_seated.glb` `8,250,468 B`, `thutmose_iii_statue_from_karnak_temple_egypt.glb` `14,134,624 B`), and returns the SPA fallback (`200 text/html`, `1,110 B`, `<!do`) for the 2 omitted GLB paths, producing the 2 expected console warnings locally. |

No placeholder or fabricated models were added. This snapshot omission is **not** counted as a repository or gameplay defect.

### B. Main Menu Assertion Resolution (Verified by Genuine Rerun)

- **Original historical record (preserved):** `docs/qa-evidence/qa-results-finale.json` recorded `FAIL` with `introVisible: false` (alongside `gameOverOpen: false`, `enterBtnVisible: true`, `world: "archive"`, `deposited: []`, `finalePhase: "idle"`), while `docs/qa-evidence/screenshots/qa_finale_main_menu.png` visibly displayed the Archive intro screen.
- **Root cause (confirmed in `src/ui/archive-ui.ts` & `src/styles/main.css`):** The real Archive intro element is `<section class="archive-intro">`, which toggles visibility using the `.is-active` class (`opacity: 0; visibility: hidden` by default; `.archive-intro.is-active` sets `opacity: 1; visibility: visible; transition: opacity 0.6s ease`). The earlier QA script erroneously checked `.intro-overlay` / `!classList.contains('is-hidden')`, which does not exist on `.archive-intro`.
- **QA script fix (`scripts/qa/run-full-qa.mjs`):** Updated `bootGame()` and `runFinaleStage()` to check `.archive-intro.is-active` (and wait for the `0.6s` CSS opacity fade to reach `opacity >= 0.99`), and added `--stage=finale-menu-verify` to write separate verification artifacts without overwriting `qa-results-finale.json` or `qa_finale_main_menu.png`.
- **Genuine rerun result (`docs/qa-evidence/qa-results-finale-menu-verify.json`, `5/5 PASS`, `0 FAIL`):**
  - Screenshot: `docs/qa-evidence/screenshots/qa_finale_main_menu_verified.png`
  - `gameOverOpen`: `false`
  - `introSelector`: `".archive-intro"`, `introClassName`: `"archive-intro is-active"`, `introHasIsActive`: `true`
  - `introComputedVisibility`: `"visible"`, `introComputedDisplay`: `"grid"`, `introComputedOpacity`: `1`
  - `introRect`: `top: 0, bottom: 500, left: 0, right: 800, width: 800, height: 500`
  - `shellHasIsLive`: `false`, `shellAriaHidden`: `"true"`
  - `enterBtnVisible`: `true`, `enterBtnDisabled`: `false`, `enterBtnComputedVisibility`: `"visible"`, `enterBtnComputedDisplay`: `"inline-flex"`, `enterBtnRect`: `top: 320, bottom: 384, left: 480, right: 706, width: 226, height: 64`
  - `world`: `"archive"`, `deposited`: `[]`, `finaleStarted`: `false`, `finaleCompleted`: `false`, `finalePhase`: `"idle"`

**Conclusion:** The Main Menu button works properly in the game; no game code change was required.

### C. Intro `800×500` Layout Verification Consistency

- **Historical mismatch:** An older `qa-results-postfix-verify.json` had `detail: "null"` because `scripts/qa/verify-postfix.mjs` queried nonexistent `.intro-panel` / `.intro-title` selectors.
- **Resolved:** `scripts/qa/verify-postfix.mjs` was updated to query `.intro-card`, `.intro-card h2`, `.enter-button[data-action="enter"]`, `.gallery-load-status`, and `.intro-controls`, and rerun cleanly. Both `docs/qa-evidence/qa-results-intro-fix.json` and `docs/qa-evidence/qa-results-postfix-verify.json` now agree **PASS** (`cardTop: 24`, `cardBottom: 476`, `enterButtonBottom: 384`, `galleryStatusBottom: 431`, `controlsTop: 441`, `controlsBottom: 458`, `controlsClipped: false`, `cardClipped: false`, `42px` bottom clearance).
- Screenshots preserved: `docs/qa-evidence/screenshots/qa_01_intro_enabled.png`, `docs/qa-evidence/screenshots/qa_01_intro_fixed.png`.

---

## 3. Historical Pre-Fix Failures & Superseded Script Retries (Resolved — Not Counted as Current Failures)

| Type | Reference | Summary | Resolution |
|---|---|---|---|
| **Historical QA script failure** | `qa-results-economy-1.json` | Fishing failed when script attempted the narrow `0.33m` jetty/pavilion gap. | Fixed route west of Scribe pavilion (`x=12.6, z=9.8`); passed in `qa-results-economy-2a.json`. |
| **Historical QA script failure** | `qa-results-kingdom-1.json` | Mission 2 (`vizier-grain`) ended at `bins: 0`. | Passed in resumed `kingdom-2a` run (`bins: 3`, persisted in `.scratch/qa_checkpoints/after_king_p2.json`). |
| **Historical QA script failure** | `qa-results-finale.json` | Main Menu assertion returned `introVisible: false` due to checking `.intro-overlay` / `.is-hidden`. | Fixed to `.archive-intro.is-active` + opacity check; verified **PASS** in `qa-results-finale-menu-verify.json`. |
| **Historical pre-fix product defects** | Earlier audit (fixed in `src/` before current runs) | Transition key bleed (`Input.clear()`), `800×500` intro clipping (`@media (max-height: 560px)`), Settings button focus trap (blur on close), mounted donkey camera-yaw steering (`deltaZ: -3.55` post-fix), and Economy hitching post corridor width. | All verified resolved in live runs below (`qa-results-postfix-verify.json`, `qa-results-economy-2b.json`, `qa-results-economy-4.json`). |

---

## 4. Detailed Deduplicated Live Gameplay Results (`50 PASS / 0 FAIL / 1 NOT TESTED`)

All runs below executed on `http://127.0.0.1:4195` (`800×500`) using real keyboard/mouse input and real browser `storageState` checkpoints (`.scratch/qa_checkpoints/`), with `0` console errors, `0` page errors, and `0` failed HTTP requests (and the `2` snapshot-omitted GLB console warnings noted in Section 2A).

### Archive Hall — `4 PASS`
- Evidence: `docs/qa-evidence/qa-results-postfix-verify.json`, `docs/qa-evidence/qa-results-intro-fix.json`.
1. **PASS:** Intro screen fits cleanly in `800×500` without clipping (`qa_01_intro_fixed.png`, `qa_01_intro_enabled.png`).
2. **PASS:** Settings open + close releases focus so `KeyW` moves immediately (`focusAfterClose: "BODY"`, `deltaZ: -4.2`, `qa_settings_focus_fixed.png`).
3. **PASS:** Collecting 3 Archive evidence items (`record-fragment`, `stone-palette-fragment`, `missing-cartouche`) unlocks Economy gate.
4. **PASS:** Archive → Economy transition clears held `KeyW`/`KeyE` (`x: 0, z: 8, modalOpen: false`, `qa_econ_spawn_fixed.png`).

### ECONOMY World (incl. Return & 1st Deposit) — `25 PASS`
- Evidence: `qa-results-economy-1.json`, `qa-results-economy-2a.json`, `qa-results-economy-2b.json`, `qa-results-economy-3.json`, `qa-results-economy-4.json`.
- *Note:* Steward (`9/12`) and record comparison (`10/12`) passed live during the first `economy-3` run and persisted in `.scratch/qa_checkpoints/after_econ_p3a.json` before `timeout 300`; the resumed `economy-3` JSON records `11/12` and `12/12`.
1–7. **PASS (`economy-1`):** Enter ECONOMY (`qa_econ_01_spawn.png`), clean spawn at `z=8.0`, Scribe briefing (`1/12`, `qa_econ_02_scribe_briefing.png`), open sluice (`qa_econ_03_sluice.png`), repair canal breach (`2/12`, `qa_econ_04_canal_repaired.png`), sow 3 furrows (`3/12`, `qa_econ_05_sowing.png`), harvest 3 crops (`4/12`, `qa_econ_06_harvest.png`).
8–11. **PASS (`economy-2a`):** Fishing cast & haul (`5/12`, `qa_econ_07_fishing.png`), boat load & mount (`qa_econ_08_boat_mounted.png`), manual WASD Nile navigation & docking (`boatDocked: true`, `qa_econ_09_boat_docked.png`), boat unload (`6/12`).
12–14. **PASS (`economy-2b`):** Post-fix donkey mounted `KeyW` moves north `-Z` (`z: 1.01 → -2.54`, `deltaZ: -3.55`, `qa_econ_10_donkey_mounted.png`), donkey caravan load/transport/unload (`7/12`), market weigh/exchange/trade (`8/12`, `qa_econ_11_market.png`).
15–18. **PASS (`economy-3` / `after_econ_p3a.json`):** Agricultural Steward map (`9/12`, `qa_econ_12_steward_map.png`), record comparison & discrepancy (`10/12`, `qa_econ_13_records.png`), hidden chamber & collect missing register (`11/12`, `qa_econ_14_chamber.png`), Scribe confirms missing register (`12/12`, `qa_econ_15_complete.png`).
19–25. **PASS (`economy-4`):** Collect `economy-clay-tablet` (above `y=-1.0`), `economy-broken-seal`, `economy-market-discrepancy`, `economy-canal-symbol`; all 12 activities + 5 clues unlock return gate; Economy → Archive return transition; deposit `economy-missing-register` (`kingdomOpen: true, landOpen: false`, `qa_deposit_economy-missing-register.png`).

### KINGDOM World (incl. Return & 2nd Deposit) — `8 PASS`
- Evidence: `qa-results-kingdom-1.json`, `qa-results-kingdom-2a.json`, `qa-results-kingdom-2b.json`.
1–2. **PASS (`kingdom-1`):** Enter KINGDOM (`qa_king_01_spawn.png`), Mission 1 Pharaoh & governor office (`unfinished: true, palette: true`, `qa_king_02_pharaoh.png`, `qa_king_03_office_evidence.png`, `qa_king_04_palette_piece.png`).
3–5. **PASS (`kingdom-2a` / `after_king_p2.json`):** Mission 2 Vizier & grain store (`bins: 3`, `qa_king_05_vizier.png`), Mission 3 Craftsman & brick workshop (`bricks: 3`, `qa_king_06_craftsman.png`), Mission 4 Worker & textile workshop (`passes: 3`, `qa_king_07_worker.png`).
6–8. **PASS (`kingdom-2b`):** Retain Narmer Palette fragment after Pharaoh inspection (`palettePieceCollected: true, pharaohPaletteInspected: true, complete: true`, `qa_king_08_palette_inspection.png`), Kingdom → Archive return gate transition, deposit `stone-palette-fragment` (`landOpen: true`, `qa_deposit_stone-palette-fragment.png`).

### LAND World — `7 PASS`
- Evidence: `qa-results-land-1.json`, `qa-results-land-2.json`.
1. **PASS (`land-1`):** Enter LAND via open Archive gate (`qa_land_01_spawn.png`).
2. **PASS (`land-1`):** Judgment Hall wrong answer (`2/4`) shows failed verdict + retry button (`qa_land_02_judgment_hall.png`, `qa_land_02b_judgment_failed.png`) and resets cleanly (`answersCount: 0, judgmentPassed: false`, `qa_land_02c_judgment_reset.png`).
3. **PASS (`land-1`):** Judgment Hall passed (unlocks Field of Reeds).
4. **PASS (`land-2`):** Field of Reeds clues collected (`3/3`: `qa_land_land-clue-bridge.png`, `qa_land_land-clue-marsh.png`, `qa_land_land-clue-stela.png`).
5. **PASS (`land-2`):** Missing Papyrus pickup & mission complete (`land-seal-fragment`, `qa_land_03_papyrus.png`).
6. **PASS (`land-2`):** Field of Reeds return archway `(28, -296)` teleports to entrance `pos=(0, 17.2)`.
7. **PASS (`land-2`):** Return gateway `(0, 21.8)` transitions Land → Archive and restores record (`missingRecordRestored: true`).

### Anubis Finale, Archive Collapse & Game Over — `6 PASS`
- Evidence: `qa-results-finale-menu-verify.json`, `qa-results-finale-replay.json` *(historical pre-fix script run preserved in `qa-results-finale.json`)*.
1. **PASS:** Deposit 3rd object (`land-seal-fragment`) satisfies progression and triggers finale (`deposited: ["economy-missing-register","stone-palette-fragment","land-seal-fragment"]`).
2. **PASS:** Anubis manifestation (`anubisVisible: true`, `qa_finale_anubis.png`), speech subtitle (`«ما كان ينبغي لك أن تكون هنا.»`), collapse phases (`["surge","anubis","raise","vanish","complete"]`, `qa_finale_surge.png`, `qa_finale_raise.png`, `qa_finale_vanish.png`, `qa_finale_complete.png`), and camera motion (`camMoved: true`, `maxCamDist: 4.16m` in `finale-menu-verify` / `2.76m` in `finale-replay`).
3. **PASS:** First-person arms suppressed during finale (`armsHidden=true`).
4. **PASS:** Finale completes to Game Over screen with Replay & Main Menu buttons (`qa_finale_gameover.png`).
5. **PASS:** Clicking **Replay** (`[data-action="replay-game"]`) resets cleanly into a fresh Archive run (`qa-results-finale-replay.json`, `qa_finale_replay.png`).
6. **PASS:** Clicking **Main Menu** (`[data-action="main-menu"]`) removes Game Over, activates `.archive-intro.is-active` (`visibility: visible`, `display: grid`, `opacity: 1`, `800×500`), shows enabled Enter button (`226×64`), sets `world: "archive"`, and resets `deposited: []`, `finaleStarted: false`, `finaleCompleted: false`, `finalePhase: "idle"` (`qa-results-finale-menu-verify.json`, `qa_finale_main_menu_verified.png`).

*Minor visual observation (non-blocking):* In `qa_finale_raise.png` at `800×500`, a small empty dark border box briefly remains visible near bottom center after the subtitle clears.

### Separate Manual Mobile Playthrough — `1 NOT TESTED`
- Automated desktop/mobile/four-world smoke verification **passed** in GitHub Actions run `51939047114`.
- A separate manual interactive mobile-viewport playthrough was **not** performed in this session.

---

## 5. Evidence Inventory Check

All referenced JSON files (`15`) and screenshots (`46`) exist under `docs/qa-evidence/` (including preserved pre-fix evidence `qa-results-finale.json`, `qa_finale_main_menu.png`, `qa-results-economy-1.json`, `qa-results-kingdom-1.json`, and new `qa-results-finale-menu-verify.json`, `qa_finale_main_menu_verified.png`).

---

## 6. Git & Environment Disclosure

`/app/applet` contains **no `.git` directory** (`fatal: not a git repository`). Therefore:
- Branch `qa/final-report-reconciliation-2026-12-26` could not be created and no PR targeting `main` could be opened from inside this container.
- Nothing was pushed to `main`. All documentation, QA script, and evidence updates remain on disk uncommitted for review.
- No gameplay, world-layout, story, model, or historical files were modified.
