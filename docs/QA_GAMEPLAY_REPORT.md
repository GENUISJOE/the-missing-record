# THE MISSING RECORD — End-to-End Gameplay QA Report

**Date:** 2026-12-26  
**Viewport:** `800×500` (desktop compact, Chromium Headless + SwiftShader)  
**App Origin:** `http://127.0.0.1:4195` (production build `dist/`)  
**Enforced Progression:** `Archive (3 evidence) → ECONOMY (12 activities + 5 clues + return gate) → Deposit economy-missing-register → KINGDOM (4 missions + Narmer Palette + return gate) → Deposit stone-palette-fragment → LAND (Judgment Hall retry + pass + 3 clues + Missing Papyrus + return arch/portal) → Deposit land-seal-fragment → Anubis Finale & Archive Collapse → Game Over (Replay + Main Menu)`

---

## Executive Summary (Deduplicated Unique Checks)

Each gameplay assertion below is counted **once** (no double-counting of repeated checkpoint world entries or superseded retries).

| Category | Count | Notes |
|---|---:|---|
| **PASS (verified live with real keyboard/mouse input)** | **50** | Complete Archive → ECONOMY → KINGDOM → LAND → Anubis Finale → Game Over / Replay / Main Menu sequence verified live |
| **FAIL (open in this container snapshot)** | **1** | Two gallery GLB binaries (`horemheb-before-amun.glb`, `kneeling_statue_of_hatshepsut.glb`) absent from this AI Studio snapshot (present in GitHub repo per `.github/workflows/verify.yml`) |
| **NOT TESTED (outside this container's capability)** | **2** | GitHub CI `pnpm gallery:smoke` with all 5 GLBs; fresh mobile viewport rerun in this session |

### Automated Checks (Current Workspace)
- **Typecheck (`npx tsc --noEmit` / `lint_applet`):** PASS (`0` errors).
- **Production Build (`compile_applet` / `vite build`):** PASS (`dist/` built cleanly).
- **Vitest (`npx vitest run`):** **282 passed / 2 failed (284 total, 26/27 test files passed)** — both failures are in `tests/statue-texture.test.ts` (`Missing Archive model: models/hatshepsut/kneeling_statue_of_hatshepsut.glb`), caused solely by the 2 snapshot-omitted GLBs below.
- **`pnpm` availability:** `pnpm` is not installed in this container (`/usr/bin/sh: 1: pnpm: not found`), so `npx tsc --noEmit` and `npx vitest run` were used directly.

---

## Reconciliation of the Two Previous Report Inconsistencies

### A. Gallery GLB Investigation (`horemheb-before-amun.glb` & `kneeling_statue_of_hatshepsut.glb`)
The earlier report incorrectly described these models as missing from the repository generally. Investigation confirms:

1. **GitHub repository evidence:** `.github/workflows/verify.yml` lines 70–74 run `optimize_model` on all **5** GLBs (including `public/models/horemheb/horemheb-before-amun.glb` and `public/models/hatshepsut/kneeling_statue_of_hatshepsut.glb`) and run `pnpm gallery:smoke` in CI.
2. **This AI Studio container snapshot:** `public/models/horemheb/` contains only `license.txt` (`360 B`) and `public/models/hatshepsut/` contains only `license.txt` (`614 B`). Vite therefore copied only `license.txt` into `dist/models/{horemheb,hatshepsut}/`.
3. **Local production preview HTTP verification (`http://127.0.0.1:4196`, serving `dist/`):**

| Model Path | Disk (`public/` & `dist/`) | HTTP Status | `Content-Type` | Bytes | First 4 Bytes |
|---|---|---:|---|---:|---|
| `/models/narmer-palette/narmer-palette.glb` | Present | `200` | `model/gltf-binary` | `4,836,256` | `glTF` |
| `/models/senusret-iii/senwosret_iii_seated.glb` | Present | `200` | `model/gltf-binary` | `8,250,468` | `glTF` |
| `/models/thutmose-iii/thutmose_iii_statue_from_karnak_temple_egypt.glb` | Present | `200` | `model/gltf-binary` | `14,134,624` | `glTF` |
| `/models/horemheb/horemheb-before-amun.glb` | Absent (only `license.txt`) | `200` | `text/html` | `1,110` | `<!do` (SPA fallback) |
| `/models/hatshepsut/kneeling_statue_of_hatshepsut.glb` | Absent (only `license.txt`) | `200` | `text/html` | `1,110` | `<!do` (SPA fallback) |

4. **Deployed Shared App URL (`curl` check):** `https://ais-pre-6yoy2abchuf2iaa6m4rxwc-761834292726.europe-west1.run.app` returned `HTTP 404 text/html` (0 bytes) for unauthenticated requests to all three sampled paths (`hatshepsut`, `horemheb`, and `narmer-palette`).
5. **Impact:** Because the two `.glb` binaries are omitted only in this container snapshot, local `vite preview` returns the SPA `index.html` fallback, triggering the 2 expected console warnings (`Expected a GLB but received HTML`), the partial-load gallery notice, and the 2 failures in `tests/statue-texture.test.ts`. No fake models were created.

### B. Intro `800×500` Verification Contradiction (`detail: "null"`)
- **Cause:** `scripts/qa/verify-postfix.mjs` previously queried nonexistent DOM selectors (`.intro-panel`, `.intro-title`), causing `page.evaluate()` to return `null` even though `docs/qa-evidence/qa-results-intro-fix.json` already measured the real elements (`.intro-card`, `.intro-card h2`, `.enter-button[data-action="enter"]`, `.gallery-load-status`, `.intro-controls`).
- **Resolution:** Updated `scripts/qa/verify-postfix.mjs` to query the real selectors and re-ran it against freshly built `dist/`. Both `qa-results-intro-fix.json` and `qa-results-postfix-verify.json` now agree **PASS (4/4)**:
  - `cardTop: 24`, `cardBottom: 476`, `titleTop: 75`, `enterButtonBottom: 384`, `enterButtonDisabled: false`, `galleryStatusBottom: 431`, `controlsTop: 441`, `controlsBottom: 458` (`42px` bottom clearance in `500px` viewport), `controlsClipped: false`, `cardClipped: false`.
  - Screenshots preserved: `docs/qa-evidence/screenshots/qa_01_intro_enabled.png`, `docs/qa-evidence/screenshots/qa_01_intro_fixed.png`.

---

## Stage-by-Stage Real-Input Gameplay Results

All runs below used real keyboard/mouse input against `dist/` on `http://127.0.0.1:4195` (`800×500`), resuming strictly from real browser `storageState` checkpoints in `.scratch/qa_checkpoints/` (zero state mutation).

**Browser diagnostics across every stage below:** `0` console errors, `0` page errors, `0` failed HTTP requests, `2` console warnings (the 2 snapshot-omitted GLBs above).

### 1. Archive Hall — 4/4 PASS
- Evidence: `docs/qa-evidence/qa-results-postfix-verify.json`, `docs/qa-evidence/qa-results-intro-fix.json`.
1. **PASS:** Intro screen fits cleanly in `800×500` viewport without clipping (`controlsBottom: 458 <= 500`, `qa_01_intro_fixed.png`).
2. **PASS:** Settings open + close releases focus so `KeyW` moves player immediately (`focusAfterClose: "BODY"`, `z: 11.2 → 7.0`, `deltaZ: -4.2`, `qa_settings_focus_fixed.png`).
3. **PASS:** Collecting 3 Archive evidence items (`record-fragment`, `stone-palette-fragment`, `missing-cartouche`) unlocks Economy gate (`economyOpen: true`).
4. **PASS:** Archive → Economy transition clears held `KeyW`/`KeyE` (clean spawn at `(0, 8)`, `modalOpen: false`, `qa_econ_spawn_fixed.png`).

### 2. ECONOMY World (incl. Return & 1st Deposit) — 25/25 PASS
- Evidence: `qa-results-economy-1.json`, `qa-results-economy-2a.json`, `qa-results-economy-2b.json`, `qa-results-economy-3.json`, `qa-results-economy-4.json`.
- *Note on superseded script-pathing failure:* `qa-results-economy-1.json` initially recorded `FAIL` on Fishing because the QA script tried walking through the jetty/Scribe pavilion gap (`0.33m`). Routing west of the pavilion (`x=12.6, z=9.8`) passed in `qa-results-economy-2a.json`.
- *Note on `economy-3` partial timeout:* Agricultural Steward (`9/12`) and Record comparison (`10/12`) passed live during the first `economy-3` execution and saved `.scratch/qa_checkpoints/after_econ_p3a.json` before `timeout 300` ended the run; `qa-results-economy-3.json` records the resumed completion (`11/12` and `12/12`).
- Checks (1–25): Enter ECONOMY, spawn at `z=8.0` without closed-gate prompt, Scribe briefing (`1/12`), open sluice, repair canal (`2/12`), sow 3 furrows (`3/12`), harvest 3 crops (`4/12`), fishing (`5/12`), boat load/mount, manual WASD Nile navigation & docking (`boatDocked: true`), boat unload (`6/12`), **post-fix mounted donkey `KeyW` moves north `-Z` (`z: 1.01 → -2.54`, `deltaZ: -3.55`)**, donkey caravan load/transport/unload (`7/12`), market weigh/exchange/trade (`8/12`), Steward (`9/12`), record comparison (`10/12`), hidden chamber & missing register (`11/12`), Scribe confirm (`12/12`), clues `economy-clay-tablet` (collected above `y=-1.0` at `y=-0.35`), `economy-broken-seal`, `economy-market-discrepancy`, `economy-canal-symbol`, all 12 activities + 5 clues unlock return gate, Economy → Archive return transition, and deposit `economy-missing-register` (`kingdomOpen: true`, `landOpen: false`).

### 3. KINGDOM World (incl. Return & 2nd Deposit) — 8/8 PASS
- Evidence: `qa-results-kingdom-1.json`, `qa-results-kingdom-2a.json`, `qa-results-kingdom-2b.json`.
- *Note on superseded script-distance failure:* `qa-results-kingdom-1.json` initially recorded `FAIL` on Mission 2 (`bins: 0`); it passed cleanly in the resumed `kingdom-2a` run (`bins: 3`, saved to `after_king_p2.json`), and Mission 3 + 4 completed in `qa-results-kingdom-2a.json`.
- *Note on `kingdom-2b` threshold fix:* Initial return-gate stop (`stopDist: 1.4`) halted at `z = -29.35`, `0.05m` short of the real threshold (`p.z <= -29.4`); targeting `(0, -31.0)` crossed cleanly.
- Checks (1–8): Enter KINGDOM, Mission 1 Pharaoh & governor office (`unfinished: true, palette: true`), Mission 2 Vizier & grain store (`bins: 3`), Mission 3 Craftsman & brick workshop (`bricks: 3`), Mission 4 Worker & textile workshop (`passes: 3`), Narmer Palette retention after Pharaoh inspection (`palettePieceCollected: true, pharaohPaletteInspected: true, complete: true`), Kingdom → Archive return gate transition, and deposit `stone-palette-fragment` (`landOpen: true`, `qa_deposit_stone-palette-fragment.png`).

### 4. LAND World (Priority 1A & 1B) — 7/7 PASS
- Evidence: `qa-results-land-1.json` (`3/3 PASS`), `qa-results-land-2.json` (`5/5 PASS`, includes re-entry).
1. **PASS:** Enter LAND via open Archive gate (`qa_land_01_spawn.png`).
2. **PASS (Priority 1A — Judgment Hall `2/4` fail + retry reset):** Submitting 2 wrong answers yielded `hasRetry: true`, headline `«لم يُقبل المتوفّى — بوابة حقل القصب مغلقة»`, feedback `«النتيجة: 2 من 4 إجابات صحيحة (المطلوب 3 من 4 للقبول)»` (`qa_land_02b_judgment_failed.png`). Clicking `[data-judgment-retry]` reset `answersCount: 0`, `judgmentPassed: false`, returning to stage 1 (`قاعة ماعت — محكمة الميت الكبرى`, `qa_land_02c_judgment_reset.png`).
3. **PASS:** Completing the judgment unlocked the Field of Reeds gate (`judgmentPassed: true`).
4. **PASS:** Field of Reeds clues collected (`3/3`: `land-clue-bridge`, `land-clue-marsh`, `land-clue-stela`).
5. **PASS:** Missing Papyrus pickup & mission complete (`land-seal-fragment`, `missionComplete: true`, `qa_land_03_papyrus.png`).
6. **PASS (Priority 1B — return archway):** Navigating to return archway `(28, -296)` and interacting teleported player to entrance `pos=(0, 17.2)`.
7. **PASS (Priority 1B — return portal):** Walking south to `(0, 21.8)` transitioned Land → Archive and restored the record (`world: "archive"`, `missingRecordRestored: true`).

### 5. Anubis Finale, Archive Collapse & Game Over (Priority 2) — 6/6 PASS
- Evidence: `qa-results-finale.json`, `qa-results-finale-replay.json`.
1. **PASS:** Depositing `land-seal-fragment` at `(2.8, 3.35)` satisfied the final requirement (`deposited: ["economy-missing-register","stone-palette-fragment","land-seal-fragment"]`) and started the finale.
2. **PASS:** Anubis manifestation (`anubisVisible: true`, `qa_finale_anubis.png`), speech subtitle (`«ما كان ينبغي لك أن تكون هنا.»`), collapse phases (`["surge","anubis","raise","vanish","complete"]`, `qa_finale_raise.png`, `qa_finale_vanish.png`, `qa_finale_complete.png`), and camera movement (`camMoved: true`, `maxCamDist: 2.86m` in `finale` / `2.76m` in `finale-replay`).
3. **PASS:** First-person arms suppressed during the finale (`armsHidden=true`).
4. **PASS:** Finale completed cleanly to Game Over screen (`finaleCompleted: true`, `gameOverOpen: true`, both buttons visible, `qa_finale_gameover.png`).
5. **PASS (Replay button):** Clicking `[data-action="replay-game"]` dismissed Game Over and reset cleanly into a fresh Archive run (`gameOverOpen: false`, `introHidden: true`, `world: "archive"`, `deposited: []`, `collected: []`, `finalePhase: "idle"`, `fpVisible: true`, `qa_finale_replay.png`).
6. **PASS (Main Menu button — visually verified):** Clicking `[data-action="main-menu"]` dismissed Game Over and restored the Archive intro screen cleanly (`gameOverOpen: false`, `enterBtnVisible: true`, `world: "archive"`, `deposited: []`, `finalePhase: "idle"`, `qa_finale_main_menu.png`). *Script note:* `qa-results-finale.json` flagged `introVisible: false` because the script checked `.intro-overlay` instead of the real container `.archive-intro` (since fixed in `scripts/qa/run-full-qa.mjs`; screenshot confirms the intro card is fully displayed).

*Minor visual observation (non-blocking):* In `qa_finale_raise.png` at `800×500`, a small empty dark border box briefly appears near the bottom center between the player's back and altar edge after the subtitle clears.

---

## Honest Disclosures & Environment Limitations

1. **No Git Repository (Branch/PR Not Possible Here):** `/app/applet` contains no `.git` directory (`fatal: not a git repository`). Therefore:
   - Commit `8d55d67afde4731ab9ce5e3d9a2f22783bbce479`'s diff could not be inspected and previously deleted files could not be restored from its parent commit via `git`.
   - Branch `qa/final-land-anubis-2026-12-26` and a PR targeting `main` could not be created from inside this container. Work is left on disk uncommitted for review.
2. **Evidence Integrity:** All earlier surviving JSON files (`qa-results-economy-*.json`, `qa-results-intro-fix.json`, `qa-results-kingdom-1.json`) and screenshots were preserved. All new results (`qa-results-postfix-verify.json`, `qa-results-kingdom-2a.json`, `qa-results-kingdom-2b.json`, `qa-results-land-1.json`, `qa-results-land-2.json`, `qa-results-finale.json`, `qa-results-finale-replay.json`) come from genuine real-input browser runs.
3. **Zero Progression Cheating:** No `localStorage`, mission flags, collected arrays, or sequence states were mutated in any QA script.
4. **No Unrequested Game Changes:** Zero gameplay, story, historical, or layout files were modified in this continuation turn. Only QA scripts (`scripts/qa/run-full-qa.mjs`, `scripts/qa/verify-postfix.mjs`), evidence files, and this report were updated.
