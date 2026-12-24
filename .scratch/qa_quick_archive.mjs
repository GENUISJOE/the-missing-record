import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://127.0.0.1:3000'
const EXEC = '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell'
const OUT = path.resolve('.scratch/qa_shots')
fs.mkdirSync(OUT, { recursive: true })

async function waitFrames(page, n = 1) {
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
  await page.waitForFunction(() => Boolean(window.__game?.ui?.canEnterGame), { timeout: 90000 })

  // Enter Archive via real click
  await page.click('[data-action="enter"]')
  await waitFrames(page, 2)
  // Click canvas so keyboard focus is on BODY
  await page.mouse.click(640, 400)
  await waitFrames(page, 1)

  const getPose = () => {
    const s = window.__game.scene
    return {
      x: Number(s.controller.player.position.x.toFixed(2)),
      y: Number(s.controller.player.position.y.toFixed(2)),
      z: Number(s.controller.player.position.z.toFixed(2)),
      yaw: Number(s.controller.playerYaw.toFixed(2)),
      cam: s.controller.cameraMode,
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
  console.log('[MOVEMENT]', JSON.stringify({ p0, pW, pA, pD, pS, pJump }))

  // Test N (Notebook)
  await page.keyboard.press('KeyN')
  await waitFrames(page, 1)
  const nbOpen = await page.evaluate(() => ({
    open: document.querySelector('.notebook-drawer')?.classList.contains('is-open'),
    heading: document.querySelector('.notebook-head h2')?.textContent?.trim(),
    promptVis: getComputedStyle(document.querySelector('.interaction-prompt')).visibility,
  }))
  console.log('[NOTEBOOK]', JSON.stringify(nbOpen))
  await page.keyboard.press('Escape')
  await waitFrames(page, 1)

  // Test M (Map)
  await page.keyboard.press('KeyM')
  await waitFrames(page, 1)
  const mapOpen = await page.evaluate(() => ({
    expanded: document.querySelector('.archive-map')?.classList.contains('is-expanded'),
    promptVis: getComputedStyle(document.querySelector('.interaction-prompt')).visibility,
  }))
  console.log('[MAP]', JSON.stringify(mapOpen))
  await page.keyboard.press('Escape')
  await waitFrames(page, 1)

  // Inspect actual evidence marker positions & gate status from fresh New Game
  const state = await page.evaluate(() => {
    const s = window.__game.scene
    const markers = []
    if (s.evidenceMarkers instanceof Map) {
      for (const [id, g] of s.evidenceMarkers.entries()) {
        markers.push({ id, x: Number(g.position.x.toFixed(2)), z: Number(g.position.z.toFixed(2)) })
      }
    } else if (Array.isArray(s.evidenceMarkers)) {
      for (const m of s.evidenceMarkers) {
        markers.push({ id: m.id, x: Number((m.position?.x ?? m.x ?? 0).toFixed(2)), z: Number((m.position?.z ?? m.z ?? 0).toFixed(2)) })
      }
    }
    return {
      markers,
      landOpen: s.landGatewayIsOpen,
      economyOpen: s.economyGatewayIsOpen,
      kingdomOpen: s.kingdomGatewayIsOpen,
      objective: window.__game.worlds.getHudState().objective,
      progress: document.querySelector('.evidence-progress-copy')?.textContent?.trim(),
      statueCount: s.statues?.length ?? null,
    }
  })
  console.log('[FRESH_ARCHIVE_STATE]', JSON.stringify(state))

  // Also test clicking Notebook HUD button and pressing KeyW right after closing via X button
  await page.click('[data-action="notebook"]')
  await waitFrames(page, 1)
  const nbClickOpen = await page.evaluate(() => document.querySelector('.notebook-drawer')?.classList.contains('is-open'))
  await page.click('[data-action="close-notebook"]')
  await waitFrames(page, 1)
  const activeAfterNbClose = await page.evaluate(() => document.activeElement?.getAttribute('data-action') || document.activeElement?.tagName)
  console.log('[NOTEBOOK_CLICK_FOCUS]', JSON.stringify({ nbClickOpen, activeAfterNbClose }))

  console.log('[CONSOLE_ERRORS]', consoleErrors.length, JSON.stringify(consoleErrors))
  console.log('[CONSOLE_WARNINGS]', consoleWarnings.length, JSON.stringify(consoleWarnings))
  console.log('[PAGE_ERRORS]', pageErrors.length, JSON.stringify(pageErrors))
  console.log('[FAILED_REQUESTS]', failedRequests.length, JSON.stringify(failedRequests))
  await ctx.close()
} finally {
  await browser.close()
  process.exit(0)
}
