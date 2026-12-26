// Real-browser Playwright verification for embedded SQLite (sql.js WASM) + IndexedDB persistence,
// legacy localStorage migration, reload recovery (even after clearing localStorage), and corruption recovery.
import { spawn } from 'node:child_process'
import { createServer as createNetServer } from 'node:net'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const host = '127.0.0.1'
const pageBase = process.env.GITHUB_PAGES === 'true' ? '/the-missing-record/' : '/'
const evidencePath = 'docs/qa-evidence/qa-results-sqlite-persistence.json'

async function freePort() {
  const probe = createNetServer()
  await new Promise((resolve, reject) => {
    probe.once('error', reject)
    probe.listen(0, host, resolve)
  })
  const port = probe.address().port
  await new Promise(resolve => probe.close(resolve))
  return port
}

async function waitForServer(url) {
  for (let i = 0; i < 120; i += 1) {
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error(`Preview server did not respond at ${url}`)
}

async function waitForGameReady(page) {
  await page.waitForSelector('.archive-intro.is-active', { timeout: 30_000 })
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-action="enter"]')
    return Boolean(window.__game?.db) && button instanceof HTMLButtonElement && !button.disabled
  }, null, { timeout: 60_000 })
}

async function readIndexedDbSnapshotMeta(page) {
  return page.evaluate(async () => {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('the-missing-record-sqlite', 1)
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('database')) {
          db.close()
          resolve(null)
          return
        }
        const tx = db.transaction('database', 'readonly')
        const getReq = tx.objectStore('database').get('primary')
        getReq.onerror = () => { db.close(); reject(getReq.error) }
        getReq.onsuccess = () => {
          const val = getReq.result
          db.close()
          if (!val) return resolve(null)
          const bytes = val.bytes instanceof Uint8Array ? val.bytes : new Uint8Array(val.bytes ?? [])
          const magic = new TextDecoder().decode(bytes.slice(0, 15))
          resolve({
            byteLength: bytes.byteLength,
            schemaVersion: val.schemaVersion,
            updatedAt: val.updatedAt,
            magic,
          })
        }
      }
    })
  })
}

const port = await freePort()
const url = `http://${host}:${port}${pageBase}`
const server = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js',
  'preview',
  '--host', host,
  '--port', String(port),
  '--strictPort',
], {
  env: { ...process.env, GITHUB_PAGES: process.env.GITHUB_PAGES === 'true' ? 'true' : 'false' },
  stdio: ['ignore', 'ignore', 'pipe'],
})

let browser
const results = {
  testedAt: new Date().toISOString(),
  baseUrl: url,
  checks: [],
  consoleErrors: [],
}

function record(name, passed, details) {
  results.checks.push({ name, status: passed ? 'PASS' : 'FAIL', details })
  console.log(`sqlite-qa: ${passed ? 'PASS' : 'FAIL'} — ${name}`, JSON.stringify(details))
  if (!passed) throw new Error(`${name} failed: ${JSON.stringify(details)}`)
}

try {
  await waitForServer(url)
  const fallbackCandidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
  ].filter(Boolean)
  const executablePath = fallbackCandidates.find(p => existsSync(p))
  browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  })

  // Test 1: Legacy localStorage migration -> SQLite + IndexedDB while retaining backup
  const context1 = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US' })
  const page1 = await context1.newPage()
  page1.on('console', msg => { if (msg.type() === 'error') results.consoleErrors.push(msg.text()) })
  page1.on('pageerror', err => results.consoleErrors.push(String(err)))

  await page1.goto(url)
  await page1.evaluate(() => {
    localStorage.clear()
    localStorage.setItem('missing-record.archive-hub.progress.v1', JSON.stringify({
      collected: ['record-fragment'],
      landUnlocked: false,
      savedAt: '2026-11-15T10:00:00.000Z',
    }))
    localStorage.setItem('missing-record.muted.v1', '1')
    localStorage.setItem('missing-record.quality.v1', 'low')
    localStorage.setItem('missing-record.land.state.v2', JSON.stringify({
      collected: ['land-seal-fragment'],
      clues: ['land-clue-bridge'],
      judgmentPassed: true,
      judgmentAnswers: {},
      archiveRestored: false,
      missionComplete: true,
      economyUnlocked: true,
      savedAt: '2026-11-15T11:00:00.000Z',
    }))
  })

  await page1.reload()
  await waitForGameReady(page1)

  const afterMigration = await page1.evaluate(() => {
    const diag = window.__game.db.getDiagnostics()
    return {
      diag,
      archiveCollected: window.__game.scene.collectedIds,
      localBackupIntact: localStorage.getItem('missing-record.archive-hub.progress.v1') !== null
        && localStorage.getItem('missing-record.land.state.v2') !== null
        && localStorage.getItem('missing-record.muted.v1') === '1',
    }
  })
  record(
    'legacy-localstorage-migration',
    afterMigration.diag.backend === 'sqlite-indexeddb'
      && afterMigration.diag.schemaVersion === 1
      && afterMigration.diag.migration.status === 'migrated'
      && afterMigration.diag.migration.backupRetained === true
      && afterMigration.localBackupIntact
      && afterMigration.archiveCollected.includes('record-fragment'),
    afterMigration,
  )

  const idbMeta1 = await readIndexedDbSnapshotMeta(page1)
  record(
    'indexeddb-sqlite-snapshot-written',
    Boolean(idbMeta1 && idbMeta1.magic === 'SQLite format 3' && idbMeta1.byteLength > 4096),
    idbMeta1,
  )

  // Test 2: Collect real evidence in-game, flush, CLEAR localStorage, reload, confirm recovery from SQLite/IndexedDB
  await page1.click('[data-action="enter"]')
  await page1.waitForSelector('.archive-shell.is-live', { timeout: 15_000 })
  await page1.evaluate(() => {
    const { scene } = window.__game
    const second = scene.getEvidence('missing-cartouche')
    if (!second) throw new Error('missing-cartouche not found')
    const spawn = second.position.clone()
    spawn.y = 0
    scene.getController().setPose(spawn, Math.PI)
  })
  await page1.waitForFunction(() => window.__game.scene.getNearbyEvidence()?.id === 'missing-cartouche', null, { timeout: 10_000 })
  await page1.keyboard.press('e')
  await page1.waitForSelector('.inspection-modal.is-open', { timeout: 15_000 })

  const beforeReload = await page1.evaluate(async () => {
    const flushed = await window.__game.db.flush()
    localStorage.clear()
    return {
      flushed,
      collected: window.__game.scene.collectedIds,
      localStorageLength: localStorage.length,
    }
  })
  record(
    'collect-evidence-flush-and-clear-localstorage',
    beforeReload.flushed && beforeReload.collected.includes('missing-cartouche') && beforeReload.localStorageLength === 0,
    beforeReload,
  )

  await page1.reload()
  await waitForGameReady(page1)
  const afterReload = await page1.evaluate(() => ({
    diag: window.__game.db.getDiagnostics(),
    collected: window.__game.scene.collectedIds,
    muted: window.__game.db.storage.getItem('missing-record.muted.v1'),
    quality: window.__game.db.storage.getItem('missing-record.quality.v1'),
    landState: JSON.parse(window.__game.db.storage.getItem('missing-record.land.state.v2') ?? '{}'),
  }))
  record(
    'reload-recovery-from-indexeddb-without-localstorage',
    afterReload.diag.backend === 'sqlite-indexeddb'
      && afterReload.collected.includes('record-fragment')
      && afterReload.collected.includes('missing-cartouche')
      && afterReload.muted === '1'
      && afterReload.quality === 'low'
      && afterReload.landState.collected?.includes('land-seal-fragment'),
    afterReload,
  )

  // Test 3: Corrupt IndexedDB bytes + seed backup in localStorage -> reload -> verify automatic recovery
  await page1.evaluate(async () => {
    localStorage.setItem('missing-record.archive-hub.progress.v1', JSON.stringify({
      collected: ['stone-palette-fragment'],
      landUnlocked: false,
      savedAt: '2026-12-20T00:00:00.000Z',
    }))
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('the-missing-record-sqlite', 1)
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction('database', 'readwrite')
        tx.objectStore('database').put({ bytes: new Uint8Array([1, 2, 3, 4, 5]), schemaVersion: 1, updatedAt: '' }, 'primary')
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => { db.close(); reject(tx.error) }
      }
    })
  })
  await page1.reload()
  await waitForGameReady(page1)
  const afterCorrupt = await page1.evaluate(() => ({
    diag: window.__game.db.getDiagnostics(),
    collected: window.__game.scene.collectedIds,
  }))
  record(
    'corrupted-indexeddb-recovery-from-backup',
    afterCorrupt.diag.recoveredFromCorruption === true
      && afterCorrupt.diag.summary?.integrityOk === true
      && afterCorrupt.collected.includes('stone-palette-fragment'),
    afterCorrupt,
  )

  await context1.close()

  mkdirSync('docs/qa-evidence', { recursive: true })
  writeFileSync(evidencePath, JSON.stringify(results, null, 2))
  console.log(`sqlite-qa: OK — all ${results.checks.length} browser persistence checks passed`)
} finally {
  await browser?.close().catch(() => {})
  try { server.kill('SIGTERM') } catch {}
}
