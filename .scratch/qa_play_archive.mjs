import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://127.0.0.1:3000'
const EXEC = '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell'
const OUT = path.resolve('.scratch/qa_shots')
fs.mkdirSync(OUT, { recursive: true })

async function waitFrames(page, n = 2) {
  await page.evaluate((count) => new Promise((res) => {
    let i = 0
    const tick = () => {
      i += 1
      if (i >= count) res()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }), n)
}

async function holdKey(page, code, frames = 2) {
  await page.keyboard.down(code)
  await waitFrames(page, frames)
  await page.keyboard.up(code)
  await waitFrames(page, 1)
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name), timeout: 90000 })
  console.log(`[SHOT] ${name}`)
}

// Compute pose in Archive
const getArchivePose = () => {
  const s = window.__game.scene
  return {
    world: window.__game.worlds.activeWorld,
    x: s.controller.player.position.x,
    y: s.controller.player.position.y,
    z: s.controller.player.position.z,
    yaw: s.controller.playerYaw,
    prompt: document.querySelector('.interaction-prompt')?.textContent?.trim(),
    nearbyEvidence: s.getNearbyEvidence?.()?.id || null,
    nearbyStatue: s.getNearbyStatue?.()?.id || null,
    nearbyGateway: s.getNearbyGateway?.() || null,
    collected: [...(s.collectedIds || [])],
  }
}

async function walkTo(page, getPoseFn, tx, tz, opts = {}) {
  const stopDist = opts.stopDist ?? 1.8
  const maxSteps = opts.maxSteps ?? 45
  const label = opts.label || `(${tx.toFixed(1)},${tz.toFixed(1)})`
  for (let i = 0; i < maxSteps; i += 1) {
    const st = await page.evaluate(getPoseFn)
    if (opts.stopWorld && st.world === opts.stopWorld) {
      console.log(`[TRANSITION OK] ${label} -> ${st.world}`)
      return { ok: true, st }
    }
    const dx = tx - st.x
    const dz = tz - st.z
    const dist = Math.hypot(dx, dz)
    if (dist <= stopDist) {
      console.log(`[WALK OK] ${label} dist=${dist.toFixed(2)} pos=(${st.x.toFixed(2)},${st.z.toFixed(2)}) yaw=${st.yaw.toFixed(2)}`)
      return { ok: true, st }
    }
    // Real WASD strafe + forward using world-relative axes!
    // In ExplorerController:
    // forward = (sin(yaw), 0, cos(yaw))
    // right = (-cos(yaw), 0, sin(yaw))
    const sinY = Math.sin(st.yaw)
    const cosY = Math.cos(st.yaw)
    const fwdDot = (dx * sinY + dz * cosY) / dist
    const rightDot = (dx * (-cosY) + dz * sinY) / dist
    const keys = []
    if (fwdDot > 0.3) keys.push('KeyW')
    else if (fwdDot < -0.3) keys.push('KeyS')
    if (rightDot > 0.3) keys.push('KeyD')
    else if (rightDot < -0.3) keys.push('KeyA')
    if (keys.length === 0) keys.push('KeyW')
    // Hold real Shift for faster jogging if far away
    const frames = dist > 5 ? 5 : 3
    if (dist > 4) await page.keyboard.down('ShiftLeft')
    for (const k of keys) await page.keyboard.down(k)
    await waitFrames(page, frames)
    for (const k of keys) await page.keyboard.up(k)
    if (dist > 4) await page.keyboard.up('ShiftLeft')
    await waitFrames(page, 1)
  }
  const end = await page.evaluate(getPoseFn)
  console.log(`[WALK END] ${label} pos=(${end.x.toFixed(2)},${end.z.toFixed(2)}) dist=${Math.hypot(tx - end.x, tz - end.z).toFixed(2)}`)
  return { ok: false, st: end }
}

const browser = await chromium.launch({
  executablePath: EXEC,
  headless: true,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
  ],
})

const consoleErrors = []
const consoleWarnings = []
const pageErrors = []
const failedRequests = []

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
    else if (m.type() === 'warning' && !m.text().includes('WebSocket')) consoleWarnings.push(m.text())
  })
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`) })

  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForFunction(() => Boolean(window.__game?.ui?.canEnterGame), { timeout: 120000 })

  // Enter game via real click
  await page.click('[data-action="enter"]')
  await waitFrames(page, 3)

  // First explicitly verify the real HUD button focus bug we discovered:
  await page.click('[data-action="settings"]')
  await waitFrames(page, 1)
  await page.click('[data-action="settings"]')
  await waitFrames(page, 1)
  const pBeforeBlur = await page.evaluate(getArchivePose)
  await holdKey(page, 'KeyW', 2)
  const pAfterSettingsKey = await page.evaluate(getArchivePose)
  console.log('[BUG_SETTINGS_FOCUS]', JSON.stringify({
    activeEl: await page.evaluate(() => document.activeElement?.getAttribute('data-action') || document.activeElement?.tagName),
    zBefore: Number(pBeforeBlur.z.toFixed(2)),
    zAfterW: Number(pAfterSettingsKey.z.toFixed(2)),
  }))

  // Now click the 3D canvas (recovering focus like a player would)
  await page.mouse.click(640, 400)
  await waitFrames(page, 2)
  const activeAfterCanvas = await page.evaluate(() => document.activeElement?.tagName)
  console.log('[FOCUS_AFTER_CANVAS_CLICK]', activeAfterCanvas)

  // Test C (1P -> 3P -> 1P)
  await page.keyboard.press('KeyC')
  await waitFrames(page, 2)
  const cam3 = await page.evaluate(() => window.__game.scene.controller.cameraMode)
  console.log('[CAMERA_AFTER_C]', cam3)
  await shot(page, 'qa_03_archive_3p.png')
  await page.keyboard.press('KeyC')
  await waitFrames(page, 2)

  // Test real WASD + Space
  const m0 = await page.evaluate(getArchivePose)
  await holdKey(page, 'KeyW', 4)
  const mW = await page.evaluate(getArchivePose)
  await holdKey(page, 'KeyA', 2)
  const mA = await page.evaluate(getArchivePose)
  await holdKey(page, 'KeyD', 2)
  const mD = await page.evaluate(getArchivePose)
  await holdKey(page, 'KeyS', 2)
  const mS = await page.evaluate(getArchivePose)
  await page.keyboard.down('Space')
  await waitFrames(page, 2)
  const mJump = await page.evaluate(getArchivePose)
  await page.keyboard.up('Space')
  await waitFrames(page, 2)
  console.log('[REAL_MOVEMENT]', JSON.stringify({
    start: [m0.x.toFixed(2), m0.z.toFixed(2)],
    afterW: [mW.x.toFixed(2), mW.z.toFixed(2)],
    afterA: [mA.x.toFixed(2), mA.z.toFixed(2)],
    afterD: [mD.x.toFixed(2), mD.z.toFixed(2)],
    afterS: [mS.x.toFixed(2), mS.z.toFixed(2)],
    jumpY: mJump.y.toFixed(2),
  }))

  // Test Notebook (N) and Map (M)
  await page.keyboard.press('KeyN')
  await waitFrames(page, 2)
  const nbOpen = await page.evaluate(() => document.querySelector('.notebook-drawer')?.classList.contains('is-open'))
  console.log('[NOTEBOOK_OPEN_KEY_N]', nbOpen)
  await page.keyboard.press('Escape')
  await waitFrames(page, 1)

  await page.keyboard.press('KeyM')
  await waitFrames(page, 2)
  const mapOpen = await page.evaluate(() => document.querySelector('.archive-map')?.classList.contains('is-expanded'))
  console.log('[MAP_EXPAND_KEY_M]', mapOpen)
  await page.keyboard.press('Escape')
  await waitFrames(page, 1)

  // Read exact evidence marker positions (read-only) so we can walk physically to each one
  const markers = await page.evaluate(() => {
    const s = window.__game.scene
    const out = []
    if (s.evidenceMarkers instanceof Map) {
      for (const [id, g] of s.evidenceMarkers.entries()) {
        out.push({ id, x: Number(g.position.x.toFixed(2)), z: Number(g.position.z.toFixed(2)) })
      }
    }
    return out
  })
  console.log('[EVIDENCE_MARKERS]', JSON.stringify(markers))

  // Also test clicking close to a marker by walking around the center plinth
  for (const mk of markers) {
    // Walk to marker offset slightly south if at plinth
    const destX = mk.x
    const destZ = mk.z > -1 && mk.z < 3 && Math.abs(mk.x) < 3 ? mk.z + 2.8 : mk.z + 1.2
    await walkTo(page, getArchivePose, destX, destZ, { stopDist: 2.3, maxSteps: 28, label: mk.id })
    const near = await page.evaluate(getArchivePose)
    console.log(`[AT_${mk.id}]`, JSON.stringify({ pos: [near.x.toFixed(2), near.z.toFixed(2)], nearby: near.nearbyEvidence, prompt: near.prompt }))
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    const mod = await page.evaluate(() => ({
      open: document.querySelector('.inspection-modal')?.classList.contains('is-open'),
      title: document.querySelector('.inspection-title')?.textContent?.trim(),
      kicker: document.querySelector('.inspection-kicker')?.textContent?.trim(),
      collected: [...(window.__game.scene.collectedIds || [])],
    }))
    console.log(`[INTERACT_${mk.id}]`, JSON.stringify(mod))
    if (mod.open) {
      await shot(page, `qa_ev_${mk.id}.png`)
      await page.click('[data-action="close-inspection"]')
      await waitFrames(page, 2)
    }
  }

  // Check which Archive gate is open after collecting
  const afterEv = await page.evaluate(() => {
    const s = window.__game.scene
    return {
      collected: [...(s.collectedIds || [])],
      economyOpen: s.economyGatewayIsOpen,
      kingdomOpen: s.kingdomGatewayIsOpen,
      landOpen: s.landGatewayIsOpen,
      objective: window.__game.worlds.getHudState().objective,
      progress: document.querySelector('.evidence-progress-copy')?.textContent?.trim(),
    }
  })
  console.log('[AFTER_ALL_ARCHIVE_EV]', JSON.stringify(afterEv))
  await shot(page, 'qa_05_archive_after_3.png')

  // Check Senusret III statue inspection if nearby
  console.log('[CONSOLE_ERRORS]', consoleErrors.length, JSON.stringify(consoleErrors))
  console.log('[CONSOLE_WARNINGS]', consoleWarnings.length, JSON.stringify(consoleWarnings))
  console.log('[PAGE_ERRORS]', pageErrors.length, JSON.stringify(pageErrors))
  console.log('[FAILED_REQUESTS]', failedRequests.length, JSON.stringify(failedRequests))
  await ctx.close()
} finally {
  await browser.close()
  process.exit(0)
}
