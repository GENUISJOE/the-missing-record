import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://127.0.0.1:3000'
const EXEC = '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell'
const OUT = path.resolve('.scratch/qa_shots')
fs.mkdirSync(OUT, { recursive: true })

const STAGE = process.env.STAGE || 'archive'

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

async function turnAndWalkTo(page, getState, targetX, targetZ, opts = {}) {
  const stopDist = opts.stopDist ?? 1.4
  const maxSteps = opts.maxSteps ?? 40
  const label = opts.label || `(${targetX},${targetZ})`
  for (let step = 0; step < maxSteps; step += 1) {
    const st = await page.evaluate(getState)
    const dx = targetX - st.x
    const dz = targetZ - st.z
    const dist = Math.hypot(dx, dz)
    if (dist <= stopDist) {
      console.log(`[WALK OK] ${label} dist=${dist.toFixed(2)} pos=(${st.x.toFixed(2)},${st.z.toFixed(2)})`)
      return { ok: true, dist, st }
    }
    // Desired yaw where forward = (sin(yaw), cos(yaw))
    const desiredYaw = Math.atan2(dx, dz)
    let diff = Math.atan2(Math.sin(desiredYaw - st.yaw), Math.cos(desiredYaw - st.yaw))
    // Use real keyboard turn keys or pointer-free mouse look? Check how ExplorerController reads yaw!
    // ArrowLeft/ArrowRight or mouse drag; test moving mouse on canvas with drag (pointer button down)
    // First compute real yaw step using ArrowLeft/ArrowRight if supported, else mouse drag.
    if (Math.abs(diff) > 0.14) {
      const key = diff > 0 ? 'ArrowLeft' : 'ArrowRight'
      // Try pointer drag across canvas (real mouse input)
      const cx = 640
      const cy = 400
      const px = Math.max(-450, Math.min(450, -diff * 350))
      await page.mouse.move(cx, cy)
      await page.mouse.down()
      await page.mouse.move(cx + px, cy, { steps: 3 })
      await page.mouse.up()
      await waitFrames(page, 1)
      const after = await page.evaluate(getState)
      const newDiff = Math.abs(Math.atan2(Math.sin(desiredYaw - after.yaw), Math.cos(desiredYaw - after.yaw)))
      if (newDiff >= Math.abs(diff) - 0.02) {
        // Fallback: try ArrowLeft/ArrowRight real key
        await holdKey(page, key, 2)
      }
      continue
    }
    await holdKey(page, 'KeyW', opts.moveFrames ?? 3)
  }
  const end = await page.evaluate(getState)
  const endDist = Math.hypot(targetX - end.x, targetZ - end.z)
  console.log(`[WALK STOP] ${label} dist=${endDist.toFixed(2)} pos=(${end.x.toFixed(2)},${end.z.toFixed(2)}) yaw=${end.yaw.toFixed(2)}`)
  return { ok: endDist <= stopDist, dist: endDist, st: end }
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
  page.on('console', (msg) => {
    const t = msg.type()
    const txt = msg.text()
    if (t === 'error') consoleErrors.push(txt)
    else if (t === 'warning' && !txt.includes('WebSocket')) consoleWarnings.push(txt)
  })
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('response', (res) => {
    if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`)
  })

  if (STAGE === 'archive') {
    // 1. Completely fresh game
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
    const t0 = Date.now()
    await page.waitForFunction(() => Boolean(window.__game?.ui?.canEnterGame), { timeout: 120000 })
    console.log(`[BOOT] Ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`)

    // Inspect intro banner & status
    const introInfo = await page.evaluate(() => ({
      title: document.title,
      btnText: document.querySelector('[data-action="enter"]')?.textContent?.trim(),
      galleryStatus: document.querySelector('.gallery-load-status')?.textContent?.trim(),
      quality: window.__game?.renderer?.quality,
    }))
    console.log('[INTRO]', JSON.stringify(introInfo))
    await shot(page, 'qa_01_intro.png')

    // Lower quality via REAL settings UI after entering so SwiftShader stays responsive
    await page.click('[data-action="enter"]')
    await waitFrames(page, 3)

    // Measure 1 real frame time at default quality
    const frameMs = await page.evaluate(() => new Promise((res) => {
      const s = performance.now()
      requestAnimationFrame(() => requestAnimationFrame(() => res(Math.round((performance.now() - s) / 1))))
    }))
    console.log(`[PERF] Initial frameMs=${frameMs}ms`)

    // Open real Settings button and click Low quality if available
    await page.click('[data-action="settings"]')
    await waitFrames(page, 1)
    const qualityBtns = await page.evaluate(() => Array.from(document.querySelectorAll('.settings-panel button')).map((b) => ({
      text: b.textContent?.trim(),
      action: b.getAttribute('data-action'),
      q: b.getAttribute('data-quality'),
    })))
    console.log('[SETTINGS_BUTTONS]', JSON.stringify(qualityBtns))
    const lowBtn = page.locator('[data-quality="low"]')
    if (await lowBtn.count()) {
      await lowBtn.click()
      await waitFrames(page, 1)
    }
    await page.click('[data-action="settings"]')
    await waitFrames(page, 2)

    // Record exact Archive state (gates, evidence positions, statues, camera mode)
    const archState = await page.evaluate(() => {
      const s = window.__game.scene
      const ev = Array.from(s.evidenceGroups?.entries?.() || []).map(([id, g]) => ({
        id,
        x: Number(g.position.x.toFixed(2)),
        z: Number(g.position.z.toFixed(2)),
      }))
      const statues = (s.statues || []).map((st) => ({
        id: st.id,
        title: st.title,
        loaded: Boolean(st.loaded),
        x: Number((st.position?.x ?? st.x ?? 0).toFixed(2)),
        z: Number((st.position?.z ?? st.z ?? 0).toFixed(2)),
      }))
      return {
        world: window.__game.worlds.activeWorld,
        playerPos: s.controller.player.position.toArray().map((n) => Number(n.toFixed(2))),
        yaw: Number(s.controller.playerYaw.toFixed(2)),
        cameraMode: s.controller.cameraMode,
        landOpen: s.landGatewayIsOpen,
        economyOpen: s.economyGatewayIsOpen,
        kingdomOpen: s.kingdomGatewayIsOpen,
        objective: window.__game.worlds.getHudState().objective,
        ev,
        statues,
        hasPalette: Boolean(s.narmerPaletteDisplay || s.paletteDisplay),
      }
    })
    console.log('[ARCHIVE_STATE]', JSON.stringify(archState))
    await shot(page, 'qa_02_archive_start.png')

    // Test camera toggle C (1P -> 3P -> 1P)
    await page.keyboard.press('KeyC')
    await waitFrames(page, 2)
    const cam3 = await page.evaluate(() => window.__game.scene.controller.cameraMode)
    console.log('[CAMERA_3P]', cam3)
    await shot(page, 'qa_03_archive_3p.png')
    await page.keyboard.press('KeyC')
    await waitFrames(page, 2)
    const cam1 = await page.evaluate(() => window.__game.scene.controller.cameraMode)
    console.log('[CAMERA_1P]', cam1)

    // Test real movement (KeyW, KeyS, KeyA, KeyD, Space)
    const getPose = () => {
      const s = window.__game.scene
      return {
        x: s.controller.player.position.x,
        y: s.controller.player.position.y,
        z: s.controller.player.position.z,
        yaw: s.controller.playerYaw,
        prompt: document.querySelector('.interaction-prompt')?.textContent?.trim(),
        nearby: s.getNearbyEvidence?.()?.id || s.getNearbyStatue?.()?.id || s.getNearbyGateway?.() || null,
      }
    }
    const p0 = await page.evaluate(getPose)
    await holdKey(page, 'KeyW', 3)
    const pW = await page.evaluate(getPose)
    await holdKey(page, 'KeyA', 2)
    const pA = await page.evaluate(getPose)
    await holdKey(page, 'KeyD', 2)
    const pD = await page.evaluate(getPose)
    await holdKey(page, 'KeyS', 2)
    const pS = await page.evaluate(getPose)
    await page.keyboard.down('Space')
    await waitFrames(page, 2)
    const pJump = await page.evaluate(getPose)
    await page.keyboard.up('Space')
    await waitFrames(page, 2)
    console.log('[MOVEMENT]', JSON.stringify({
      start: [p0.x.toFixed(2), p0.z.toFixed(2)],
      afterW: [pW.x.toFixed(2), pW.z.toFixed(2)],
      afterA: [pA.x.toFixed(2), pA.z.toFixed(2)],
      afterD: [pD.x.toFixed(2), pD.z.toFixed(2)],
      afterS: [pS.x.toFixed(2), pS.z.toFixed(2)],
      jumpY: pJump.y.toFixed(2),
    }))

    // Test Notebook (N) and Map (M)
    await page.keyboard.press('KeyN')
    await waitFrames(page, 2)
    const nb = await page.evaluate(() => ({
      open: document.querySelector('.notebook-drawer')?.classList.contains('is-open'),
      text: document.querySelector('.notebook-drawer')?.textContent?.slice(0, 140)?.replace(/\s+/g, ' ').trim(),
    }))
    console.log('[NOTEBOOK]', JSON.stringify(nb))
    await page.keyboard.press('Escape')
    await waitFrames(page, 1)

    await page.keyboard.press('KeyM')
    await waitFrames(page, 2)
    const mapInfo = await page.evaluate(() => ({
      expanded: document.querySelector('.archive-map')?.classList.contains('is-expanded'),
    }))
    console.log('[MAP_EXPAND]', JSON.stringify(mapInfo))
    await page.keyboard.press('Escape')
    await waitFrames(page, 1)

    // Probe actual Archive evidence & interaction points from read-only state
    const targets = await page.evaluate(() => {
      const s = window.__game.scene
      const ev = []
      if (Array.isArray(s.evidence)) {
        for (const e of s.evidence) ev.push({ id: e.id, x: e.position?.x ?? e.x, z: e.position?.z ?? e.z })
      }
      // Also read keys on scene that look like evidence/altar/statue/gate positions
      return {
        keys: Object.keys(s).filter((k) => /eviden|statue|gate|palet|pick|item|record/i.test(k)),
        ev,
        playerPos: s.controller.player.position.toArray().map((n) => Number(n.toFixed(2))),
      }
    })
    console.log('[ARCHIVE_KEYS]', JSON.stringify(targets))

    // Walk toward the center plinth (0, 2.5) and inspect prompt + collect first record if there!
    await turnAndWalkTo(page, getPose, 0, 2.8, { stopDist: 1.6, maxSteps: 25, label: 'center-plinth' })
    const nearCenter = await page.evaluate(getPose)
    console.log('[NEAR_CENTER]', JSON.stringify(nearCenter))
    await shot(page, 'qa_04_near_center.png')
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    const modal1 = await page.evaluate(() => ({
      open: document.querySelector('.inspection-modal')?.classList.contains('is-open'),
      title: document.querySelector('.inspection-title')?.textContent?.trim(),
      collected: window.__game.scene.collectedIds,
    }))
    console.log('[CENTER_INTERACT]', JSON.stringify(modal1))
    if (modal1.open) {
      await shot(page, 'qa_05_modal_center.png')
      await page.click('[data-action="close-inspection"]')
      await waitFrames(page, 2)
    }

    // Check which gate flags are set now
    const after1 = await page.evaluate(() => {
      const s = window.__game.scene
      return {
        collected: s.collectedIds,
        economyOpen: s.economyGatewayIsOpen,
        kingdomOpen: s.kingdomGatewayIsOpen,
        landOpen: s.landGatewayIsOpen,
        objective: window.__game.worlds.getHudState().objective,
        progress: document.querySelector('.evidence-progress-copy')?.textContent?.trim(),
      }
    })
    console.log('[AFTER_1]', JSON.stringify(after1))
  }

  console.log('[CONSOLE_ERRORS]', consoleErrors.length, JSON.stringify(consoleErrors))
  console.log('[CONSOLE_WARNINGS]', consoleWarnings.length, JSON.stringify(consoleWarnings.slice(0, 15)))
  console.log('[PAGE_ERRORS]', pageErrors.length, JSON.stringify(pageErrors))
  console.log('[FAILED_REQUESTS]', failedRequests.length, JSON.stringify(failedRequests))
  await ctx.close()
} finally {
  await browser.close()
  process.exit(0)
}
