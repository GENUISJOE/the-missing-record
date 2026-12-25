import fs from 'node:fs'
import path from 'node:path'
import {
  startPreviewServer,
  launchBrowser,
  attachDiagnostics,
  waitFrames,
  holdKey,
  walkWithKeyboard,
  captureShot,
} from './qa-helpers.mjs'

const PORT = Number(process.env.QA_PORT || 4195)
const SHOTS_DIR = path.resolve('docs/qa-evidence/screenshots')
const CP_DIR = path.resolve('.scratch/qa_checkpoints')
fs.mkdirSync(SHOTS_DIR, { recursive: true })
fs.mkdirSync(CP_DIR, { recursive: true })
const results = []

function record(stage, name, status, detail, shot = null) {
  results.push({ stage, name, status, detail, ...(shot ? { shot } : {}) })
  console.log(`[${status}] [${stage}] ${name}: ${detail}`)
}

const readArchivePose = () => {
  const s = window.__game.scene
  return {
    world: window.__game.worlds.activeWorld,
    x: s.controller.player.position.x,
    y: s.controller.player.position.y,
    z: s.controller.player.position.z,
    yaw: s.controller.playerYaw,
    collected: [...(s.collectedIds || [])],
    economyOpen: Boolean(s.economyGatewayIsOpen),
  }
}

async function closeAnyModal(page) {
  const collectBtn = page.locator('[data-action="collect-evidence"], .collect-button').first()
  if (await collectBtn.count() && await collectBtn.isVisible()) {
    await collectBtn.click()
    await waitFrames(page, 2)
  }
  const open = await page.evaluate(() => Boolean(document.querySelector('.inspection-modal.is-open')))
  if (open) {
    await page.keyboard.press('Escape')
    await waitFrames(page, 2)
  }
}

const server = await startPreviewServer(PORT)
const browser = await launchBrowser()
let diag

try {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 500 } })
  const page = await ctx.newPage()
  diag = attachDiagnostics(page)

  await page.goto(server.baseUrl, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => Boolean(window.__game?.scene && window.__game?.worlds), { timeout: 30000 })
  await page.waitForFunction(() => {
    const btn = document.querySelector('[data-action="enter"]')
    return Boolean(btn && !btn.disabled)
  }, { timeout: 45000 }).catch(() => {})
  await waitFrames(page, 6)

  // 1. Intro 800x500 vertical fit with real selectors (Defect #2 fix verification)
  const introBox = await page.evaluate(() => {
    const card = document.querySelector('.intro-card')
    const title = document.querySelector('.intro-card h2')
    const btn = document.querySelector('.enter-button[data-action="enter"]')
    const galleryStatus = document.querySelector('.gallery-load-status')
    const controls = document.querySelector('.intro-controls')
    if (!card || !title || !btn || !controls) return null
    const pr = card.getBoundingClientRect()
    const tr = title.getBoundingClientRect()
    const br = btn.getBoundingClientRect()
    const gr = galleryStatus ? galleryStatus.getBoundingClientRect() : null
    const cr = controls.getBoundingClientRect()
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      cardTop: Math.round(pr.top),
      cardBottom: Math.round(pr.bottom),
      titleTop: Math.round(tr.top),
      enterButtonBottom: Math.round(br.bottom),
      enterButtonDisabled: btn.disabled,
      galleryStatusBottom: gr ? Math.round(gr.bottom) : null,
      controlsTop: Math.round(cr.top),
      controlsBottom: Math.round(cr.bottom),
      controlsClipped: cr.bottom > window.innerHeight,
      cardClipped: pr.bottom > window.innerHeight || pr.top < 0,
    }
  })
  const introShot = await captureShot(page, 'qa_01_intro_fixed.png', SHOTS_DIR)
  record(
    'archive',
    'Intro screen fits cleanly in 800x500 viewport without clipping',
    introBox && !introBox.controlsClipped && !introBox.cardClipped ? 'PASS' : 'FAIL',
    JSON.stringify(introBox),
    introShot,
  )

  // Enter Archive Hall
  await page.locator('.enter-button[data-action="enter"]').click()
  await page.waitForFunction(() => document.querySelector('.intro-overlay')?.classList.contains('is-hidden') || !document.querySelector('.intro-overlay.is-open'), { timeout: 20000 }).catch(() => {})
  await waitFrames(page, 6)

  // 2. Settings open + close returns keyboard focus (Defect #3 fix verification)
  const settingsBtn = page.locator('[data-action="settings"]').first()
  await settingsBtn.click()
  await waitFrames(page, 3)
  await settingsBtn.click()
  await waitFrames(page, 3)
  const focusAfterClose = await page.evaluate(() => document.activeElement?.getAttribute('data-action') || document.activeElement?.tagName)
  const zBefore = await page.evaluate(() => window.__game.scene.controller.player.position.z)
  await holdKey(page, 'KeyW', 6)
  const zAfterW = await page.evaluate(() => window.__game.scene.controller.player.position.z)
  const focusShot = await captureShot(page, 'qa_settings_focus_fixed.png', SHOTS_DIR)
  record(
    'archive',
    'Settings open+close releases focus so KeyW moves player immediately',
    Math.abs(zAfterW - zBefore) > 0.25 && focusAfterClose !== 'settings' ? 'PASS' : 'FAIL',
    JSON.stringify({ focusAfterClose, zBefore: +zBefore.toFixed(2), zAfterW: +zAfterW.toFixed(2), deltaZ: +(zAfterW - zBefore).toFixed(2) }),
    focusShot,
  )

  // 3. Collect all 3 Archive evidence items via real WASD + KeyE using real marker positions
  const markers = await page.evaluate(() =>
    Array.from(window.__game.scene.evidenceMarkers.entries()).map(([id, g]) => ({ id, x: g.position.x, z: g.position.z })),
  )
  for (const mk of markers) {
    if (mk.id === 'missing-cartouche') {
      await walkWithKeyboard(page, readArchivePose, 0, 6.2, { stopDist: 2.2, maxSteps: 35, label: 'archive:around-altar' })
      await walkWithKeyboard(page, readArchivePose, 14, 4.0, { stopDist: 2.5, maxSteps: 40, label: 'archive:east-aisle' })
    }
    const tx = mk.id === 'stone-palette-fragment' ? mk.x + 1.0 : mk.x
    const tz = mk.id === 'stone-palette-fragment' ? mk.z : (Math.abs(mk.x) < 3 && Math.abs(mk.z) < 3 ? mk.z + 2.6 : mk.z + 1.2)
    await walkWithKeyboard(page, readArchivePose, tx, tz, { stopDist: 1.8, maxSteps: 55, label: `archive:${mk.id}` })
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 3)
    await closeAnyModal(page)
    let cur = await page.evaluate(readArchivePose)
    if (!cur.collected.includes(mk.id)) {
      await walkWithKeyboard(page, readArchivePose, mk.x, mk.z, { stopDist: 0.9, maxSteps: 25, framesPerStep: 3, label: `archive:${mk.id}:retry` })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 3)
      await closeAnyModal(page)
    }
  }
  const archiveState = await page.evaluate(readArchivePose)
  record(
    'archive',
    'Collecting 3 Archive evidence items unlocks Economy gate',
    archiveState.collected.length === 3 && archiveState.economyOpen ? 'PASS' : 'FAIL',
    JSON.stringify({ collected: archiveState.collected, economyOpen: archiveState.economyOpen }),
  )
  if (archiveState.collected.length === 3 && archiveState.economyOpen) {
    await ctx.storageState({ path: path.join(CP_DIR, 'after_archive.json') })
  }

  // 4. Verify transition input-bleed fix (Defect #1): hold KeyW + KeyE while crossing Archive -> Economy gate
  if (archiveState.economyOpen) {
    await page.waitForFunction(() => Boolean(window.__game.scene.isEconomyPortalTraversable?.()), { timeout: 15000 }).catch(() => {})
    for (let step = 0; step < 65; step += 1) {
      const p = await page.evaluate(readArchivePose)
      if (p.world === 'economy') break
      const tx = -15.3
      const tz = p.z > -9.2 ? -9.5 : -14.2
      const dx = tx - p.x
      const dz = tz - p.z
      const dist = Math.hypot(dx, dz)
      const fwdDot = (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / Math.max(0.01, dist)
      const rightDot = (dx * (-Math.cos(p.yaw)) + dz * Math.sin(p.yaw)) / Math.max(0.01, dist)
      const keys = []
      if (fwdDot > 0.28) keys.push('KeyW')
      else if (fwdDot < -0.28) keys.push('KeyS')
      if (rightDot > 0.28) keys.push('KeyD')
      else if (rightDot < -0.28) keys.push('KeyA')
      if (!keys.length) keys.push('KeyW')
      await page.keyboard.down('ShiftLeft')
      for (const k of keys) await page.keyboard.down(k)
      if (p.z < -10.5) await page.keyboard.down('KeyE')
      await waitFrames(page, 4)
      for (const k of keys) await page.keyboard.up(k)
      await page.keyboard.up('ShiftLeft')
    }
    await page.keyboard.up('KeyE')
    await page.waitForFunction(() => window.__game.worlds.activeWorld === 'economy', { timeout: 15000 }).catch(() => {})
    await waitFrames(page, 5)
    const econSpawn = await page.evaluate(() => ({
      world: window.__game.worlds.activeWorld,
      x: +window.__game.worlds.economy.controller.player.position.x.toFixed(2),
      z: +window.__game.worlds.economy.controller.player.position.z.toFixed(2),
      modalOpen: Boolean(document.querySelector('.inspection-modal.is-open')),
    }))
    const econShot = await captureShot(page, 'qa_econ_spawn_fixed.png', SHOTS_DIR)
    record(
      'economy',
      'Archive -> Economy transition clears held KeyW/KeyE (clean spawn, no modal bleed)',
      econSpawn.world === 'economy' && !econSpawn.modalOpen && Math.abs(econSpawn.z - 8.0) < 0.8 ? 'PASS' : 'FAIL',
      JSON.stringify(econSpawn),
      econShot,
    )
  }

  fs.mkdirSync('docs/qa-evidence', { recursive: true })
  fs.writeFileSync('docs/qa-evidence/qa-results-postfix-verify.json', JSON.stringify({
    stage: 'postfix-verify',
    viewport: '800x500',
    baseUrl: server.baseUrl,
    counts: {
      PASS: results.filter((r) => r.status === 'PASS').length,
      FAIL: results.filter((r) => r.status === 'FAIL').length,
      'NOT TESTED': results.filter((r) => r.status === 'NOT TESTED').length,
    },
    diagnostics: diag,
    results,
  }, null, 2))
  console.log('\n=== SUMMARY ===', JSON.stringify(results.map((r) => `${r.status}: ${r.name}`), null, 2))
  await ctx.close()
} finally {
  await browser.close()
  server.stop()
}
