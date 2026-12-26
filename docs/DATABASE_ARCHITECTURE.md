# Database Architecture — Embedded SQLite (`sql.js` + IndexedDB)

**THE MISSING RECORD** uses a genuine, versioned **SQLite** database embedded directly inside the browser using **WebAssembly (`sql.js`)** and persisted locally to **IndexedDB**.

This architecture keeps the application 100% static, offline-capable, and compatible with **GitHub Pages** (including the `/the-missing-record/` project base path). It requires **no remote SQL server, no backend API, no API keys, no user accounts, and no paid cloud services**.

> **Important distinction:** This is a **local, client-side embedded SQLite database**, not an online/shared SQL server. Data lives strictly inside the player's current browser profile on their current device. Progress does not automatically sync across devices, browsers, or private-browsing sessions, and clearing site data in the browser removes locally stored progress.

---

## Architecture Overview

```text
Game Modules (Archive, LAND, ECONOMY, KINGDOM, Settings)
  │  synchronous StorageAdapter (getItem / setItem)
  ▼
GameDatabase (`src/engine/database/sqlite-store.ts`)
  ├── In-memory cache hydrated directly from SQLite tables
  ├── Normalized sql.js SQLite database (PRAGMA foreign_keys = ON)
  ├── Versioned schema & migrations (`src/engine/database/schema.ts`)
  ├── Idempotent, transactional legacy localStorage migration
  └── Non-blocking debounced async write queue (flush() + pagehide/visibilitychange)
  │
  ▼
IndexedDB Adapter (`src/engine/database/indexeddb.ts`)
  └── DB: `the-missing-record-sqlite` (v1)
      Object Store: `database`
      Record Key: `primary` -> { bytes: Uint8Array, schemaVersion: number, updatedAt: string }
```

### Static WASM Delivery (Offline & GitHub Pages Safe)
- The `sql.js` WebAssembly binary is shipped locally at `public/wasm/sql-wasm-browser.wasm` (copied from `node_modules/sql.js/dist/sql-wasm-browser.wasm`, matching the filename requested by `sql.js`'s browser entry point in Vite builds).
- Vite copies it to `dist/wasm/sql-wasm-browser.wasm` at build time.
- In browser contexts, `src/engine/database/sqlite-wasm.ts` resolves the binary via `${import.meta.env.BASE_URL}wasm/${file}`, which works identically for relative `./` builds and `/the-missing-record/` GitHub Pages builds without any CDN requests.
- In Node/Vitest tests, `sql.js` automatically loads the binary from `node_modules/sql.js/dist/`.

---

## Schema (Version 1)

All tables are created inside a transaction during initialization with `PRAGMA foreign_keys = ON` and tracked in `schema_migrations`. Every SQL query in the codebase uses parameterized prepared statements (`?`).

| Table | Primary Key | Purpose |
|---|---|---|
| `schema_migrations` | `version` | Tracks applied migration versions, names, and timestamps (`applied_at`). |
| `app_state` | `key` | Stores JSON metadata: `archive_sequence` (deposits, finale flags, replay unlocks), `legacy_migration_v1`, `kingdom_legacy_backup`, `game3d_save_extra` (leaderboard), and fallback `kv:*` entries. |
| `player_profile` | `id` (`CHECK (id = 1)`) | Single local player profile: `player_name`, `locale`, `tutorial_done`, `created_at`, `updated_at`. No personal info or authentication credentials are collected. |
| `world_progress` | `world_id` (`archive`, `land`, `economy`, `kingdom`) | Per-world completion and gate flags (`mission_complete`, `judgment_passed`, `economy_unlocked`, `land_unlocked`, `archive_restored`, `deposited_in_archive`, `replay_unlocked`), saved player pose (`pose_x`, `pose_y`, `pose_z`, `pose_yaw`), validated extra state JSON (`state_json`), `saved_at`, and `updated_at`. |
| `collected_evidence` | `(world_id, evidence_id, kind)` | Normalized evidence, clue, and deposited final-object records with `kind` (`evidence`, `clue`, `final_object`), `collected_at`, and `FOREIGN KEY (world_id) REFERENCES world_progress(world_id) ON DELETE CASCADE`. Including `kind` prevents collisions when an item such as `stone-palette-fragment` exists as both Archive evidence and a deposited final object. |
| `completed_activities` | `(world_id, activity_id)` | Normalized completed activities/missions per world with `completed_at` and `FOREIGN KEY (world_id) REFERENCES world_progress(world_id) ON DELETE CASCADE`. |
| `game_settings` | `key` | Key-value gameplay and rendering settings (`muted`, `quality`, `music_volume`, `sfx_volume`, `sensitivity`, `invert_y`, `reduced_motion`, `profile_muted`, `profile_quality`). |

### Indexes
- `idx_collected_evidence_world_kind` on `collected_evidence(world_id, kind)`
- `idx_completed_activities_world` on `completed_activities(world_id)`
- `idx_world_progress_updated` on `world_progress(updated_at)`

### Entity Relationships
- `world_progress (1) ──< (N) collected_evidence` (`ON DELETE CASCADE`)
- `world_progress (1) ──< (N) completed_activities` (`ON DELETE CASCADE`)
- `player_profile`, `game_settings`, `app_state`, and `schema_migrations` are standalone tables scoped to the local browser database.

---

## Persistence Queue & Frame-Rate Safety

- Existing world modules read and write synchronously through the `StorageAdapter` bridge backed by the initialized in-memory SQLite instance and its hydrated cache.
- Writes update normalized SQLite tables immediately inside a transaction (`BEGIN TRANSACTION ... COMMIT` with automatic `ROLLBACK` on error).
- Binary exports (`db.export()`) and IndexedDB writes **never** execute inside the Three.js render loop. Instead, mutations schedule a debounced async write (`120ms` default) onto a serialized promise chain (`writeChain`) so concurrent flushes cannot overlap or race.
- `attachLifecycleFlush()` registers `pagehide`, `beforeunload`, and `visibilitychange` listeners to flush any pending dirty snapshot before tab hide or reload.
- Full resets trigger an immediate `dbHandle.flush()`.

---

## Legacy `localStorage` Migration

During startup, before gameplay reads any save state, `GameDatabase.migrateFromLegacyStorage()` scans all legacy keys:

1. `missing-record.archive-hub.progress.v1`
2. `missing-record.muted.v1`
3. `missing-record.quality.v1`
4. `missing-record.land.progress.v1`
5. `missing-record.land.state.v2`
6. `missing-record.economy.progress.v1`
7. `missing-record.kingdom.progress.v1` (including legacy `activities`-array saves)
8. `missing-record.kingdom.legacy-progress.v1`
9. `missing-record.archive.sequence.v1`
10. `game3d.save`

Migration guarantees:
- **Transactional:** Runs inside a single SQLite transaction; any error triggers a full `ROLLBACK` so retry stays safe.
- **Idempotent:** Records completion under `app_state` key `legacy_migration_v1`. Re-running migration skips already migrated data.
- **Newer-data protection:** Compares `savedAt` timestamps, existing SQLite rows, and Archive sequence progress so older legacy saves never overwrite newer SQLite progress.
- **Recoverable backup:** Original `localStorage` entries are **never deleted or mutated** during normal SQLite + IndexedDB operation.

---

## Corruption Recovery & Fallback Behavior

1. **Corrupted IndexedDB snapshot:**
   - Every loaded snapshot is checked for the 16-byte SQLite magic header (`SQLite format 3\0`) and validated with `PRAGMA integrity_check`.
   - If the header is invalid, truncated, or the integrity check fails, the database initializes a clean schema, sets `recoveredFromCorruption = true`, attempts to recover progress from the retained `localStorage` backup via the normal migration path, and persists the repaired database back to IndexedDB.
2. **IndexedDB unavailable or blocked:**
   - If IndexedDB cannot be opened in the browser context, the game continues running with SQLite in memory (`backend: 'sqlite-memory'`) and mirrors writes safely to `localStorage` so progress survives reloads where possible.
3. **WebAssembly (`sql.js`) unavailable:**
   - If WASM loading fails, `initGameDatabase()` falls back cleanly to `createResilientStorage()` (`backend: 'localstorage-fallback'`), keeping the game playable without crashing.

---

## Dependency & License Attribution

- **`sql.js`** (`^1.17.0`, installed `1.17.0`) — SQLite compiled to WebAssembly by the `sql.js` contributors (`http://github.com/sql-js/sql.js`).
  - License: **MIT License**
  - Upstream SQLite engine: **Public Domain**
- **`@types/sql.js`** — TypeScript definitions for `sql.js`.
  - License: **MIT License**

---

## Known Limitations

- Storage is local to the player's current browser and device (no cloud sync, no multiplayer, no cross-device transfer).
- Clearing browser site data (IndexedDB and `localStorage`) permanently removes saved progress.
- Private/incognito browsing windows may restrict or clear IndexedDB on close.
- No server-side backup or account recovery exists because the game intentionally operates without a backend.
