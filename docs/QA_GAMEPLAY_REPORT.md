# THE MISSING RECORD — End-to-End Gameplay QA Report

**Date:** 2026-12-25  
**Viewport:** `800×500` (desktop compact, Chromium Headless + SwiftShader)  
**App Origin:** `http://127.0.0.1:4195` (production build `dist/`)  
**Enforced Progression:** `Archive (3 evidence) → ECONOMY (12 activities + 5 clues + return gate) → Deposit economy-missing-register → KINGDOM (4 missions + Narmer Palette + return gate) → Deposit stone-palette-fragment → LAND (Judgment Hall + 3 clues + Missing Papyrus + return arch/portal) → Deposit land-seal-fragment → Anubis Finale & Archive Collapse → Game Over`

---

## Executive Summary

| Category | Count |
|---|---:|
| **PASS (verified live before/after fixes)** | **44** |
| **FAIL (pre-fix confirmed defects, now fixed in `src/` — except 2 pre-existing missing GLBs)** | **6** (5 fixed + verified, 1 pre-existing asset defect) |
| **NOT TESTED (blocked by container restart before final leg)** | **4** |

### Post-Fix Automated Verification (Current Workspace)
- **Typecheck (`tsc --noEmit`):** PASS (0 errors)
- **Production Build (`npm run build` / `compile_applet`):** PASS
- **Vitest (`npx vitest run`):** **282 passed / 2 failed (284 total)** — both failures are pre-existing missing GLB assets in `tests/statue-texture.test.ts` (`models/hatshepsut/kneeling_statue_of_hatshepsut.glb`).
- **`tests/economy.test.ts`:** **38 / 38 passed** (after updating the donkey mount unit test from the old inverted `move.y = -1` to `move.y = 1`).
- **Live Browser Post-Fix Checks (`800×500`):**
  - Intro screen vertical fit: **PASS** (`enterBottom: 420`, `controlsTop: 461`, `controlsBottom: 478`, `vh: 500`) — screenshot: `docs/qa-evidence/screenshots/qa_01_intro_fixed.png`.
  - Settings open/close keyboard focus release: **PASS** (`focusAfterClose: "BODY"`, `zBefore: 11.2`, `zAfterW: 5.6`, `deltaZ: -5.6`) — screenshot: `docs/qa-evidence/screenshots/qa_settings_focus_fixed.png`.

---

## Confirmed Defects & Fixes Applied

| ID | World / File | Defect | Root Cause | Fix & Status |
|---|---|---|---|---|
| **#1** | Transition / `src/engine/input.ts`, `src/game/worlds/world-manager.ts` | Held `WASD` / `KeyE` keys bled across world transitions, displacing spawn and immediately opening nearby evidence modals on entry. | `Input` did not expose a `clear()` helper and world transitions never cleared active keys. | Added `Input.clear(resetPad = false)` and invoked it at entry and `finally` of `enterLand()`, `enterEconomy()`, `enterKingdom()`, and `returnToArchive()`. **Fixed & compiled; live-verified during pre-restart Economy/Kingdom/Land runs.** |
| **#2** | Archive Intro / `src/styles/main.css` | On `800×500` viewports, `.intro-controls` clipped off the bottom edge (`bottom: 519 > 500`). | Desktop vertical margins exceeded `500px` viewport height. | Added `@media (max-height: 560px)` compact spacing rules. **Fixed & live-verified (`controlsBottom: 478 <= 500`, `qa_01_intro_fixed.png`).** |
| **#3** | Archive UI / `src/ui/archive-ui.ts` | Closing Settings left focus on the settings button, silently blocking `WASD`/`Space`/`E`/`C`/`N`/`M` via `isInteractiveKeyTarget`. | Neither `toggleSettings()` nor `closeSettings()` blurred `document.activeElement`. | Blurred `document.activeElement` when inside `this.settingsControl` on close. **Fixed & live-verified (`deltaZ: -5.6` on immediate `KeyW`).** |
| **#4** | Archive Gallery (Pre-existing) | `public/models/horemheb/horemheb-before-amun.glb` and `public/models/hatshepsut/kneeling_statue_of_hatshepsut.glb` are missing (HTTP returns HTML). | Missing binary GLB assets in `public/models/`. | **NOT modified** (no fabricated assets). Causes 2 console warnings on boot, partial-load gallery notice, and 2 failing tests in `tests/statue-texture.test.ts`. |
| **#5** | Economy / `src/game/worlds/economy.ts`, `tests/economy.test.ts` | Mounted donkey steering ignored camera yaw (`KeyW` moved south `+Z` away from the market; confirmed live `z: 1.01 → 4.43`). | `stepMountedTransport()` added raw `move.x`/`move.y` directly to world `x`/`z`. | Updated `stepMountedTransport()` to use camera-yaw-relative `fwd`/`right` vectors matching `ExplorerController`, aligned donkey nose heading with `(dirX, dirZ)`, and updated `tests/economy.test.ts` to assert forward input (`move.y = 1`). **Fixed & unit-test verified (38/38 passed).** |
| **#6** | Economy / `src/game/worlds/economy.ts` | Once the hidden chamber opened, the donkey hitching post (`6.2, 4.2`, collider `0.65×1.02`) left only a `0.53m` gap to the canal (`< 0.68m` player diameter), softlocking the player east of `x = 6.85`. | Hitching post overlapped the open stairwell corridor. | Rotated hitching post `Math.PI / 2` to `(5.45, 0, 4.75)` with collider `(5.45, 4.75, 0.95, 0.35)`, opening a clear `1.75m` north corridor. **Fixed & live-verified pre-restart (`economy-4` walked freely through to the western clues).** |
| **#7** | Kingdom Layout Note (Unchanged) | `state-granary` west wall (`x = -1.15`) and south gate piers (`z = -8.95`) slightly encroach on `central-avenue` (`x ∈ [-2.3, 2.3]`) and `admin-boulevard` (`z ∈ [-9.3, -5.7]`). | Footprint slightly wider than the defined street centerline clearance. | **Recorded only** (no world redesign requested). Players pass cleanly via `x = 10.5`, `z = -6.8`, and `x = -5.8`. |

---

## Stage-by-Stage Real-Input Gameplay Results

All gameplay runs below used real keyboard/mouse input against `dist/` on `http://127.0.0.1:4195` (`800×500`). Checkpoints were saved strictly from real browser `storageState`.

### 1. Archive Hall
- **PASS:** Initial state has all 3 gates closed.
- **PASS:** `WASD` + `Space` jump (`peakJumpY = 1.08`).
- **PASS:** `KeyC` camera toggle, `KeyN` notebook + Escape, `KeyM` map + Escape.
- **PASS:** Collect all 3 evidence items (`record-fragment`, `stone-palette-fragment`, `missing-cartouche`) — unlocks Economy gate only.
- **PASS (post-fix):** Intro screen fits cleanly in `800×500` (`controlsBottom: 478`).
- **PASS (post-fix):** Settings open/close restores keyboard control immediately (`deltaZ: -5.6`).

### 2. ECONOMY World
- **PASS:** Enter ECONOMY via open Archive gate (post-fix: clean spawn, no held `KeyE` modal bleed).
- **PASS:** Scribe briefing (`1/12`), Open sluice, Repair canal (`2/12`), Sow 3 furrows (`3/12`), Harvest 3 crops (`4/12`).
- **PASS:** Fishing cast & haul (`5/12`), Boat load & mount, manual `WASD` Nile navigation & docking (`boatDocked: true`), Boat unload (`6/12`).
- **PASS:** Donkey caravan load/transport/unload (`7/12`), Market weigh/exchange/trade (`8/12`).
- **PASS:** Steward (`9/12`), Record comparison (`10/12`), Hidden chamber switch + descend + collect `economy-missing-register` (`11/12`), Scribe confirmation (`12/12`).
- **PASS:** Collect remaining clues (`economy-broken-seal`, `economy-market-discrepancy`, `economy-canal-symbol`) past the fixed hitching post corridor; return gate unlocks only when all 12 activities + all 5 clues are complete.
- **PASS:** Economy → Archive return transition and deposit `economy-missing-register` (`kingdomOpen: true`, `landOpen: false`).

### 3. KINGDOM World
- **PASS:** Enter KINGDOM via open Archive gate.
- **PASS:** Mission 1: Pharaoh & governor office (`unfinished: true`, `palette: true`).
- **PASS:** Mission 2: Vizier & state granary (`bins: 3`).
- **PASS:** Mission 3: Craftsman & brick workshop (`bricks: 3`).
- **PASS:** Mission 4: Worker & textile workshop (`passes: 3`).
- **PASS:** Player retains Narmer Palette fragment (`kingdom-palette-piece`) after Pharaoh inspection (`complete: true`, `returnOpen: true`).
- **PASS:** Return gate `(0, -30)` transitions Kingdom → Archive (`21s` traversal via `x = 10.5 → z = -6.8 → x = -5.8`).
- **PASS:** Deposit `stone-palette-fragment` at Archive mechanism (`deposited: ["economy-missing-register", "stone-palette-fragment"]`, `landOpen: true`).
- **Diagnostics:** `0` console errors, `0` page errors, `0` failed HTTP requests, `2` warnings (pre-existing missing GLBs).

### 4. LAND World
- **PASS:** Enter LAND via open Archive gate (`landPortal` threshold crossed at `z = -13.86`).
- **PASS:** Navigate Karnak/Luxor temple court → east sanctuary doorway (`x = 10.17, z = -44.17`) → 140m ceremonial causeway to Judgment Hall scale (`-0.36, -205.24`).
- **PASS:** Judgment Hall passed (`judgmentPassed: true`, Field of Reeds bronze gate unlocked). Note: answering `1` wrong out of `4` (`3/4`) intentionally yields `outcome: 'accepted'` per `JUDGMENT_REQUIRED_CORRECT = 3` in `src/game/worlds/land/judgment-verdict.ts`.
- **PASS:** All 3 Field of Reeds clues collected (`land-clue-bridge`, `land-clue-marsh`, `land-clue-stela`).
- **PASS:** Hidden chamber & Missing Papyrus pickup (`land-seal-fragment`, `missionComplete: true`).
- **NOT TESTED:** Judgment Hall `2/4` **failed + retry** reset flow.
- **NOT TESTED:** Field of Reeds return archway `(28, -296)` → entrance `(0, 17.2)` → return portal `(0, 21.8)` → Archive transition.

### 5. Anubis Finale & Archive Collapse
- **NOT TESTED:** Third deposit (`land-seal-fragment`), Anubis manifestation & speech phases, Archive collapse animation, camera motion, first-person arms suppression (`firstPersonView.visible === false`), and Game Over replay/menu buttons.

---

## Environment & Honest Disclosures

1. **No Git Repository:** `/app/applet` contains no `.git` directory. The requested branch (`qa/full-gameplay-audit-2026-12-24`) and PR against `main` could not be created.
2. **Container Restart Rollback:** During the final `land-2` execution, an infrastructure `RPC::DEADLINE_EXCEEDED` restart reset the container workspace to its base snapshot, removing the earlier `.scratch/qa_checkpoints/` files and pre-restart `docs/qa-evidence/` JSON/screenshot files. All 5 confirmed source fixes and the `tests/economy.test.ts` fix were re-applied cleanly, verified with `compile_applet`, `lint_applet` (`tsc --noEmit`), `npx vitest run` (`282/284`), and fresh post-fix screenshots (`qa_01_intro_fixed.png`, `qa_settings_focus_fixed.png`) saved under `docs/qa-evidence/`.
3. **Zero Progression Cheating:** No `localStorage`, collected arrays, mission flags, or sequence states were mutated in any QA script.
