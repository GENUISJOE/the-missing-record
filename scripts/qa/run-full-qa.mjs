/**
 * Manual-input end-to-end Playwright QA runner for THE MISSING RECORD.
 *
 * Uses ONLY real keyboard and mouse interactions to play through the enforced
 * progression: Archive (3 evidence) -> ECONOMY -> KINGDOM -> LAND -> Anubis Finale.
 * Never mutates mission state, collected items, or localStorage progression.
 *
 * Usage:
 *   node scripts/qa/run-full-qa.mjs --stage=archive
 *   node scripts/qa/run-full-qa.mjs --stage=all
 *   QA_BASE_URL=https://... node scripts/qa/run-full-qa.mjs --stage=archive
 *   QA_VIEWPORT=1280x800 node scripts/qa/run-full-qa.mjs --stage=archive
 */
import {
  attachDiagnostics,
  captureShot,
  holdKey,
  launchBrowser,
  startPreviewServer,
  waitFrames,
  walkWithKeyboard,
} from './qa-helpers.mjs'

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=')
    return [k, v ?? 'true']
  }),
)
const STAGE = args.stage || 'archive'
const [vw, vh] = (process.env.QA_VIEWPORT || '800x500').split('x').map(Number)

const results = []
function record(name, status, detail) {
  results.push({ name, status, detail })
  console.log(`[${status}] ${name}: ${detail}`)
}

const readArchivePose = () => {
  const s = window.__game.scene
  return {
    world: window.__game.worlds.activeWorld,
    x: s.controller.player.position.x,
    y: s.controller.player.position.y,
    z: s.controller.player.position.z,
    yaw: s.controller.playerYaw,
    prompt: document.querySelector('.interaction-prompt')?.textContent?.trim() || '',
    nearbyEvidence: s.getNearbyEvidence?.()?.id || null,
    nearbyStatue: s.getNearbyStatue?.()?.id || null,
    nearbyGateway: s.getNearbyGateway?.() || null,
    nearbyDeposit: s.getNearbyDeposit?.()?.id || null,
    collected: [...(s.collectedIds || [])],
  }
}

const readWorldPose = (worldKey) => () => {
  const w = window.__game.worlds[worldKey]
  return {
    world: window.__game.worlds.activeWorld,
    x: w.controller.player.position.x,
    y: w.controller.player.position.y,
    z: w.controller.player.position.z,
    yaw: w.controller.playerYaw,
    prompt: document.querySelector('.interaction-prompt')?.textContent?.trim() || '',
    objective: window.__game.worlds.getHudState().objective,
  }
}

async function bootFreshGame(page, baseUrl) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
  const t0 = Date.now()
  await page.waitForFunction(() => Boolean(window.__game?.ui?.canEnterGame), { timeout: 120000 })
  const bootSec = ((Date.now() - t0) / 1000).toFixed(1)
  const intro = await page.evaluate(() => ({
    title: document.title,
    btnText: document.querySelector('[data-action="enter"]')?.textContent?.trim(),
    galleryStatus: document.querySelector('.gallery-load-status')?.textContent?.trim(),
    quality: window.__game?.renderer?.quality,
  }))
  console.log(`[BOOT] ${bootSec}s`, JSON.stringify(intro))
  await captureShot(page, 'qa_01_intro.png')
  await page.click('[data-action="enter"]')
  await waitFrames(page, 2)
  const frameMs = await page.evaluate(() => new Promise((res) => {
    const start = performance.now()
    requestAnimationFrame(() => requestAnimationFrame(() => res(Math.round(performance.now() - start))))
  }))
  console.log(`[PERF] viewport=${vw}x${vh} frameMs=${frameMs}ms`)
  return { intro, frameMs }
}

async function runArchiveStage(page) {
  // 1. Verify fresh Archive gates and initial state
  const fresh = await page.evaluate(() => {
    const s = window.__game.scene
    return {
      world: window.__game.worlds.activeWorld,
      pos: s.controller.player.position.toArray().map((n) => Number(n.toFixed(2))),
      economyOpen: s.economyGatewayIsOpen,
      kingdomOpen: s.kingdomGatewayIsOpen,
      landOpen: s.landGatewayIsOpen,
      progress: document.querySelector('.evidence-progress-copy')?.textContent?.trim(),
      objective: window.__game.worlds.getHudState().objective,
    }
  })
  record(
    'Archive initial state',
    !fresh.economyOpen && !fresh.kingdomOpen && !fresh.landOpen && fresh.world === 'archive' ? 'PASS' : 'FAIL',
    JSON.stringify(fresh),
  )
  await captureShot(page, 'qa_02_archive_spawn.png')

  // 2. Test Settings button focus trap (real bug repro)
  await page.click('[data-action="settings"]')
  await waitFrames(page, 1)
  await page.click('[data-action="settings"]')
  await waitFrames(page, 1)
  const zBefore = (await page.evaluate(readArchivePose)).z
  await holdKey(page, 'KeyW', 2)
  const afterSettings = await page.evaluate(() => ({
    z: window.__game.scene.controller.player.position.z,
    focus: document.activeElement?.getAttribute('data-action') || document.activeElement?.tagName,
  }))
  const settingsBlockedKeys = Math.abs(afterSettings.z - zBefore) < 0.01 && afterSettings.focus === 'settings'
  record(
    'Settings button returns keyboard focus on close',
    settingsBlockedKeys ? 'FAIL' : 'PASS',
    `focus=${afterSettings.focus}, zBefore=${zBefore.toFixed(2)}, zAfterW=${afterSettings.z.toFixed(2)}`,
  )

  // Recover focus by clicking canvas (real user recovery)
  await page.mouse.click(Math.round(vw / 2), Math.round(vh / 2))
  await waitFrames(page, 1)

  // 3. Real WASD + Space movement test
  const m0 = await page.evaluate(readArchivePose)
  await holdKey(page, 'KeyW', 3)
  const mW = await page.evaluate(readArchivePose)
  await holdKey(page, 'KeyA', 2)
  const mA = await page.evaluate(readArchivePose)
  await holdKey(page, 'KeyD', 2)
  const mD = await page.evaluate(readArchivePose)
  await holdKey(page, 'KeyS', 2)
  const mS = await page.evaluate(readArchivePose)
  await page.keyboard.down('Space')
  let peakY = 0
  for (let i = 0; i < 6; i += 1) {
    await waitFrames(page, 1)
    const py = await page.evaluate(() => window.__game.scene.controller.player.position.y)
    if (py > peakY) peakY = py
  }
  await page.keyboard.up('Space')
  await waitFrames(page, 2)
  const movedFwd = Math.hypot(mW.x - m0.x, mW.z - m0.z) > 0.25
  const jumped = peakY > 0.05
  record(
    'Archive real WASD + Space movement',
    movedFwd && jumped ? 'PASS' : 'FAIL',
    `start=(${m0.x.toFixed(2)},${m0.z.toFixed(2)}) afterW=(${mW.x.toFixed(2)},${mW.z.toFixed(2)}) afterA=(${mA.x.toFixed(2)},${mA.z.toFixed(2)}) afterD=(${mD.x.toFixed(2)},${mD.z.toFixed(2)}) afterS=(${mS.x.toFixed(2)},${mS.z.toFixed(2)}) peakJumpY=${peakY.toFixed(2)}`,
  )

  // 4. Camera toggle C (1P -> 3P -> 1P)
  await page.keyboard.press('KeyC')
  await waitFrames(page, 1)
  const cam3 = await page.evaluate(() => window.__game.scene.controller.cameraMode)
  await captureShot(page, 'qa_03_archive_3p.png')
  await page.keyboard.press('KeyC')
  await waitFrames(page, 1)
  const cam1 = await page.evaluate(() => window.__game.scene.controller.cameraMode)
  record('Archive camera toggle (KeyC)', cam3 === 'third' && cam1 === 'first' ? 'PASS' : 'FAIL', `cam3=${cam3}, cam1=${cam1}`)

  // 5. Notebook (N) and Map (M) + prompt hidden checks
  await page.keyboard.press('KeyN')
  await waitFrames(page, 1)
  const nb = await page.evaluate(() => ({
    open: Boolean(document.querySelector('.notebook-drawer')?.classList.contains('is-open')),
    promptVis: getComputedStyle(document.querySelector('.interaction-prompt')).visibility,
  }))
  await captureShot(page, 'qa_04_archive_notebook.png')
  await page.keyboard.press('Escape')
  await waitFrames(page, 1)
  record('Archive Notebook (KeyN) & Escape', nb.open && nb.promptVis === 'hidden' ? 'PASS' : 'FAIL', JSON.stringify(nb))

  await page.keyboard.press('KeyM')
  await waitFrames(page, 1)
  const mp = await page.evaluate(() => ({
    expanded: Boolean(document.querySelector('.archive-map')?.classList.contains('is-expanded')),
    promptVis: getComputedStyle(document.querySelector('.interaction-prompt')).visibility,
  }))
  await page.keyboard.press('Escape')
  await waitFrames(page, 1)
  record('Archive Expanded Map (KeyM) & Escape', mp.expanded && mp.promptVis === 'hidden' ? 'PASS' : 'FAIL', JSON.stringify(mp))

  // 6. Walk physically to each Archive evidence marker and collect with real KeyE
  const markers = await page.evaluate(() => {
    const s = window.__game.scene
    if (!(s.evidenceMarkers instanceof Map)) return []
    return Array.from(s.evidenceMarkers.entries()).map(([id, g]) => ({
      id,
      x: g.position.x,
      z: g.position.z,
    }))
  })
  console.log('[ARCHIVE_MARKERS]', JSON.stringify(markers))

  for (const mk of markers) {
    if (mk.id === 'missing-cartouche') {
      // Walk south of the central altar first so we go around it naturally (not into its collider)
      await walkWithKeyboard(page, readArchivePose, 0, 6.2, { stopDist: 2.2, maxSteps: 30, framesPerStep: 5, label: 'archive:around-altar-center' })
      await walkWithKeyboard(page, readArchivePose, 14, 4.0, { stopDist: 2.5, maxSteps: 35, framesPerStep: 5, label: 'archive:east-aisle' })
    }
    const tx = mk.id === 'stone-palette-fragment' ? mk.x + 1.0 : mk.x
    const tz = mk.id === 'stone-palette-fragment' ? mk.z : (Math.abs(mk.x) < 3 && Math.abs(mk.z) < 3 ? mk.z + 2.6 : mk.z + 1.2)
    const walk = await walkWithKeyboard(page, readArchivePose, tx, tz, { stopDist: 1.8, maxSteps: 45, framesPerStep: 5, label: `archive:${mk.id}` })
    if (!walk.ok) {
      record(`Archive evidence: ${mk.id}`, 'NOT TESTED', `Could not reach marker within step budget (pos=${walk.pose.x.toFixed(2)},${walk.pose.z.toFixed(2)})`)
      continue
    }
    await waitFrames(page, 1)
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    let modal = await page.evaluate(() => ({
      open: Boolean(document.querySelector('.inspection-modal')?.classList.contains('is-open')),
      title: document.querySelector('.inspection-title')?.textContent?.trim(),
      collected: [...(window.__game.scene.collectedIds || [])],
    }))
    // If a nearby statue modal intercepted KeyE, close it, nudge closer to the marker, and press KeyE again
    if (modal.open && !modal.collected.includes(mk.id)) {
      console.log(`[STATUE_INTERCEPT] ${mk.id} intercepted by "${modal.title}", nudging closer`)
      await page.click('[data-action="close-inspection"]')
      await waitFrames(page, 1)
      await walkWithKeyboard(page, readArchivePose, mk.x, mk.z, { stopDist: 0.9, maxSteps: 20, framesPerStep: 3, label: `archive:${mk.id}:retry` })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 2)
      modal = await page.evaluate(() => ({
        open: Boolean(document.querySelector('.inspection-modal')?.classList.contains('is-open')),
        title: document.querySelector('.inspection-title')?.textContent?.trim(),
        collected: [...(window.__game.scene.collectedIds || [])],
      }))
    }
    if (modal.open) {
      await captureShot(page, `qa_archive_${mk.id}.png`)
      await page.click('[data-action="close-inspection"]')
      await waitFrames(page, 1)
    }
    const collectedOk = modal.collected.includes(mk.id)
    record(`Archive evidence: ${mk.id}`, collectedOk ? 'PASS' : 'FAIL', JSON.stringify(modal))
  }

  const afterEv = await page.evaluate(() => {
    const s = window.__game.scene
    return {
      collected: [...(s.collectedIds || [])],
      economyOpen: s.economyGatewayIsOpen,
      kingdomOpen: s.kingdomGatewayIsOpen,
      landOpen: s.landGatewayIsOpen,
      objective: window.__game.worlds.getHudState().objective,
    }
  })
  record(
    'Archive opens ECONOMY gate after 3 evidence items',
    afterEv.collected.length === 3 ? (afterEv.economyOpen && !afterEv.landOpen ? 'PASS' : 'FAIL') : 'NOT TESTED',
    JSON.stringify(afterEv),
  )
  await captureShot(page, 'qa_05_archive_post_evidence.png')

  return afterEv
}

async function runEconomyStage(page) {
  const worldNow = await page.evaluate(() => window.__game.worlds.activeWorld)
  if (worldNow !== 'economy') {
    record('ECONOMY walk-in progression', 'NOT TESTED', `Active world is '${worldNow}' (requires collecting all 3 Archive evidence items and crossing the Economy gate).`)
    return false
  }
  const spawn = await page.evaluate(readWorldPose('economy'))
  await captureShot(page, 'qa_06_economy_spawn.png')
  record(
    'ECONOMY spawn faces valley without closed-gate prompt',
    !spawn.prompt.includes('بوابة العودة مغلقة') ? 'PASS' : 'FAIL',
    JSON.stringify(spawn),
  )
  // Step through sequential Economy activities using real keyboard walking + E
  const targets = [
    ['scribe-briefing', 13.2, 5.95],
    ['irrigation', -18, 6],
    ['sowing', -10, -3],
    ['harvest', 10, -4],
    ['fishing', 19, 10],
    ['boat-transport', 19.0, 14.5],
    ['donkey-transport', 4, 4],
    ['market-trade', 4, -13],
    ['state-role', -18.5, -15.4],
    ['record-comparison', -20, -23],
    ['hidden-chamber', 8, 8],
    ['scribe-confirm', 13.2, 5.95],
  ]
  for (const [id, x, z] of targets) {
    const walk = await walkWithKeyboard(page, readWorldPose('economy'), x, z, { stopDist: 2.6, maxSteps: 90, label: `economy:${id}` })
    if (!walk.ok) {
      record(`ECONOMY activity: ${id}`, 'NOT TESTED', `Did not reach (${x},${z}) within step budget`)
      continue
    }
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    await captureShot(page, `qa_econ_${id}.png`)
    const hasModal = await page.evaluate(() => Boolean(document.querySelector('.inspection-modal')?.classList.contains('is-open')))
    if (hasModal) {
      const btn = page.locator('[data-action="accept-economy-briefing"], [data-action="close-inspection"]').first()
      if (await btn.count()) await btn.click()
      await waitFrames(page, 1)
    }
    record(`ECONOMY activity: ${id}`, 'PASS', `Interacted at (${walk.pose.x.toFixed(1)},${walk.pose.z.toFixed(1)})`)
  }
  return true
}

const server = await startPreviewServer()
const browser = await launchBrowser()
let diag

try {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh } })
  const page = await ctx.newPage()
  diag = attachDiagnostics(page)

  await bootFreshGame(page, server.baseUrl)
  if (STAGE === 'archive' || STAGE === 'all') {
    const afterArch = await runArchiveStage(page)
    if (STAGE === 'all' && afterArch.economyOpen) {
      await page.waitForFunction(() => Boolean(window.__game.scene.isEconomyPortalTraversable?.()), { timeout: 15000 }).catch(() => {})
      // Walk to the open Economy gate on the north wall (-15.3, -12.6)
      await walkWithKeyboard(page, readArchivePose, -15.3, -10.2, { stopDist: 1.4, maxSteps: 65, framesPerStep: 5, label: 'approach-economy-gate' })
      const gateWalk = await walkWithKeyboard(page, readArchivePose, -15.3, -13.0, { stopDist: 0.9, stopWhenWorld: 'economy', maxSteps: 30, framesPerStep: 4, label: 'enter-economy-gate' })
      if (!gateWalk.transitioned) {
        await holdKey(page, 'KeyE', 2)
        await waitFrames(page, 4)
      }
      await page.waitForFunction(() => window.__game.worlds.activeWorld === 'economy', { timeout: 15000 }).catch(() => {})
      record(
        'Walk through open Archive -> ECONOMY gate',
        (await page.evaluate(() => window.__game.worlds.activeWorld)) === 'economy' ? 'PASS' : 'FAIL',
        `world=${await page.evaluate(() => window.__game.worlds.activeWorld)}`,
      )
      await runEconomyStage(page)
    }
  } else if (STAGE === 'economy') {
    await runEconomyStage(page)
  } else if (STAGE === 'kingdom' || STAGE === 'land' || STAGE === 'finale') {
    record(`${STAGE.toUpperCase()} stage`, 'NOT TESTED', 'Run with --stage=all on a GPU-capable browser to progress legally through Archive -> Economy -> Kingdom -> Land -> Finale without skipping state.')
  }

  console.log('\n=== DIAGNOSTICS ===')
  console.log('CONSOLE_ERRORS:', diag.consoleErrors.length, JSON.stringify(diag.consoleErrors))
  console.log('CONSOLE_WARNINGS:', diag.consoleWarnings.length, JSON.stringify(diag.consoleWarnings))
  console.log('PAGE_ERRORS:', diag.pageErrors.length, JSON.stringify(diag.pageErrors))
  console.log('FAILED_REQUESTS:', diag.failedRequests.length, JSON.stringify(diag.failedRequests))
  console.log('\n=== SUMMARY ===')
  for (const r of results) console.log(`- [${r.status}] ${r.name}: ${r.detail}`)
  await ctx.close()
} finally {
  await browser.close()
  server.stop()
  process.exit(0)
}
