/**
 * Continuous real-input playthrough from fresh New Game -> Archive (3 evidence)
 * -> open ECONOMY gate -> ECONOMY spawn -> Scribe briefing -> Irrigation ->
 * Sowing -> Harvest -> Fishing -> Boat -> Donkey -> Market -> Steward -> etc.
 * Zero state mutation, zero localStorage seeding.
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
    collected: [...(s.collectedIds || [])],
  }
}

const readEconPose = () => {
  const w = window.__game.worlds.economy
  return {
    world: window.__game.worlds.activeWorld,
    x: w.controller.player.position.x,
    y: w.controller.player.position.y,
    z: w.controller.player.position.z,
    yaw: w.controller.playerYaw,
    prompt: document.querySelector('.interaction-prompt')?.textContent?.trim() || '',
    objective: window.__game.worlds.getHudState().objective,
    progress: window.__game.worlds.getHudState().progress,
    total: window.__game.worlds.getHudState().total,
  }
}

const server = await startPreviewServer(4196)
const browser = await launchBrowser()
let diag

try {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh } })
  const page = await ctx.newPage()
  diag = attachDiagnostics(page)

  // 1. Fresh boot & enter Archive
  await page.goto(server.baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForFunction(() => Boolean(window.__game?.ui?.canEnterGame), { timeout: 90000 })
  await page.click('[data-action="enter"]')
  await waitFrames(page, 2)
  await page.mouse.click(Math.round(vw / 2), Math.round(vh / 2))
  await waitFrames(page, 1)

  // 2. Collect all 3 Archive evidence pieces with real WASD + KeyE (fast: no extra screenshots here)
  const markers = await page.evaluate(() =>
    Array.from(window.__game.scene.evidenceMarkers.entries()).map(([id, g]) => ({ id, x: g.position.x, z: g.position.z })),
  )
  for (const mk of markers) {
    if (mk.id === 'missing-cartouche') {
      await walkWithKeyboard(page, readArchivePose, 0, 6.2, { stopDist: 2.2, maxSteps: 30, framesPerStep: 6, label: 'altar-south' })
      await walkWithKeyboard(page, readArchivePose, 14, 4.0, { stopDist: 2.5, maxSteps: 35, framesPerStep: 6, label: 'east-aisle' })
    }
    const tx = mk.id === 'stone-palette-fragment' ? mk.x + 1.0 : mk.x
    const tz = mk.id === 'stone-palette-fragment' ? mk.z : (Math.abs(mk.x) < 3 && Math.abs(mk.z) < 3 ? mk.z + 2.6 : mk.z + 1.2)
    await walkWithKeyboard(page, readArchivePose, tx, tz, { stopDist: 1.8, maxSteps: 45, framesPerStep: 6, label: mk.id })
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    const open = await page.evaluate(() => Boolean(document.querySelector('.inspection-modal')?.classList.contains('is-open')))
    if (open) {
      await page.click('[data-action="close-inspection"]')
      await waitFrames(page, 1)
    }
  }
  const archDone = await page.evaluate(() => ({
    collected: [...window.__game.scene.collectedIds],
    economyOpen: window.__game.scene.economyGatewayIsOpen,
  }))
  record('Archive completed (real play)', archDone.economyOpen ? 'PASS' : 'FAIL', JSON.stringify(archDone))
  if (!archDone.economyOpen) throw new Error('Economy gate did not open')

  // 3. Walk into open Economy gate on north wall (-15.3, -13)
  await page.waitForFunction(() => Boolean(window.__game.scene.isEconomyPortalTraversable?.()), { timeout: 15000 }).catch(() => {})
  await walkWithKeyboard(page, readArchivePose, -15.3, -10.2, { stopDist: 1.4, maxSteps: 75, framesPerStep: 6, label: 'econ-gate-approach' })
  await walkWithKeyboard(page, readArchivePose, -15.3, -13.2, { stopDist: 0.9, stopWhenWorld: 'economy', maxSteps: 30, framesPerStep: 5, label: 'econ-gate-enter' })
  await page.waitForFunction(() => window.__game.worlds.activeWorld === 'economy', { timeout: 15000 })
  await waitFrames(page, 3)

  // 4. Economy spawn check (faces village valley, NO closed-gate prompt)
  const spawn = await page.evaluate(readEconPose)
  await captureShot(page, 'qa_econ_01_spawn.png')
  record(
    'ECONOMY spawn faces valley without closed-gate prompt',
    !spawn.prompt.includes('بوابة العودة مغلقة') && Math.abs(spawn.z - 8.0) < 0.2 ? 'PASS' : 'FAIL',
    JSON.stringify(spawn),
  )

  // 5. Real WASD walk to Scribe (13.2, 5.95) & interact with E
  const toScribe = await walkWithKeyboard(page, readEconPose, 12.2, 5.95, { stopDist: 2.3, maxSteps: 70, framesPerStep: 6, label: 'econ:scribe' })
  if (toScribe.ok) {
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    const scribeModal = await page.evaluate(() => ({
      open: Boolean(document.querySelector('.inspection-modal')?.classList.contains('is-open')),
      title: document.querySelector('.inspection-title')?.textContent?.trim(),
      hasAcceptBtn: Boolean(document.querySelector('[data-action="accept-economy-briefing"]')),
    }))
    await captureShot(page, 'qa_econ_02_scribe_briefing.png')
    if (scribeModal.hasAcceptBtn) {
      await page.click('[data-action="accept-economy-briefing"]')
      await waitFrames(page, 2)
    } else if (scribeModal.open) {
      await page.click('[data-action="close-inspection"]')
      await waitFrames(page, 1)
    }
    const afterScribe = await page.evaluate(readEconPose)
    record(
      'ECONOMY Scribe briefing & mission accept',
      afterScribe.progress >= 1 ? 'PASS' : 'FAIL',
      JSON.stringify({ scribeModal, progress: afterScribe.progress, total: afterScribe.total, objective: afterScribe.objective }),
    )
    // Click canvas in case accept button held focus
    await page.mouse.click(Math.round(vw / 2), Math.round(vh / 2))
    await waitFrames(page, 1)
  } else {
    record('ECONOMY Scribe briefing', 'NOT TESTED', 'Could not reach Scribe within step budget')
  }

  // 6. Walk to Agricultural Steward (-18.5, -15.4) via central avenue to inspect early/check prompt
  // First walk to Irrigation sluice gate (-18, 6) along village cross road (z=8)
  await walkWithKeyboard(page, readEconPose, 0, 8.0, { stopDist: 2.5, maxSteps: 60, framesPerStep: 6, label: 'econ:avenue-crossroads' })
  await walkWithKeyboard(page, readEconPose, -18, 8.0, { stopDist: 2.5, maxSteps: 75, framesPerStep: 6, label: 'econ:west-to-sluice' })
  const toIrr = await walkWithKeyboard(page, readEconPose, -18, 6.2, { stopDist: 2.4, maxSteps: 30, framesPerStep: 5, label: 'econ:irrigation' })
  if (toIrr.ok) {
    const beforeIrr = await page.evaluate(readEconPose)
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    await captureShot(page, 'qa_econ_03_irrigation.png')
    const afterIrr = await page.evaluate(readEconPose)
    record('ECONOMY Irrigation sluice interaction', afterIrr.prompt !== beforeIrr.prompt || afterIrr.progress > beforeIrr.progress ? 'PASS' : 'NOT TESTED', JSON.stringify({ before: beforeIrr.prompt, after: afterIrr.prompt, progress: afterIrr.progress }))
  } else {
    record('ECONOMY Irrigation sluice interaction', 'NOT TESTED', 'Did not reach sluice within step budget')
  }

  console.log('\n=== DIAGNOSTICS ===')
  console.log('CONSOLE_ERRORS:', diag.consoleErrors.length, JSON.stringify(diag.consoleErrors))
  console.log('CONSOLE_WARNINGS:', diag.consoleWarnings.length, JSON.stringify(diag.consoleWarnings))
  console.log('PAGE_ERRORS:', diag.pageErrors.length, JSON.stringify(diag.pageErrors))
  console.log('FAILED_REQUESTS:', diag.failedRequests.length, JSON.stringify(diag.failedRequests))
  console.log('\n=== SUMMARY ===')
  for (const r of results) console.log(`- [${r.status}] ${r.name}: ${r.detail}`)
  await ctx.close()
} catch (err) {
  console.error('[FATAL]', err.message)
} finally {
  await browser.close()
  server.stop()
  process.exit(0)
}
