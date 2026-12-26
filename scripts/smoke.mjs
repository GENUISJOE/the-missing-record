// End-to-end smoke test for The Missing Record — Archive Hub investigation level.
import { spawn } from 'node:child_process'
import { createServer as createNetServer } from 'node:net'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const host = '127.0.0.1'
const pageBase = process.env.GITHUB_PAGES === 'true' ? '/the-missing-record/' : '/'
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })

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

const port = await freePort()
const origin = `http://${host}:${port}`
const url = `${origin}${pageBase}`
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
let serverStderr = ''
server.stderr?.on('data', chunk => { serverStderr += String(chunk).slice(-4000) })
const guard = setTimeout(() => fail('timed out after 7 minutes; see the last smoke checkpoint above'), 420_000)
function cleanup() { clearTimeout(guard); try { server.kill('SIGTERM') } catch {} }
async function fail(message) {
  console.error(`smoke: FAIL — ${message}${serverStderr ? `\\nPreview server: ${serverStderr}` : ''}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}
async function waitForServer() {
  for (let i = 0; i < 120; i += 1) {
    try { if ((await fetch(url)).ok) return } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error(`preview server did not start at ${url}. ${serverStderr}`)
}
async function openGame(context, errors, options = {}) {
  const { label = 'game', introTimeout = 30_000 } = options
  const page = await context.newPage()
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', error => errors.push(String(error)))
  page.on('response', response => response.status() >= 400 && errors.push(`HTTP ${response.status()} ${response.url()}`))
  await page.goto(url)
  try {
    await page.waitForSelector('.archive-intro.is-active', { timeout: introTimeout })
  } catch (error) {
    const state = await page.evaluate(() => {
      const ui = document.querySelector('#ui')
      const intro = ui?.querySelector('.archive-intro')
      const boot = ui?.querySelector('.archive-boot')
      const canvas = document.querySelector('#game')
      return {
        readyState: document.readyState,
        uiChildren: ui?.childElementCount ?? 0,
        introClass: intro?.className ?? 'missing',
        bootClass: boot?.className ?? 'missing',
        canvasSize: canvas instanceof HTMLCanvasElement
          ? { width: canvas.width, height: canvas.height, clientWidth: canvas.clientWidth, clientHeight: canvas.clientHeight }
          : 'missing',
      }
    }).catch(() => ({ unavailable: true }))
    const recentErrors = errors.slice(-8)
    throw new Error(
      label + ' startup did not show the Archive intro within ' + introTimeout + 'ms: ' +
      (error?.message ?? String(error)) + '; state=' + JSON.stringify(state) +
      '; recentErrors=' + (recentErrors.join(' | ') || 'none'),
    )
  }
  await page.evaluate(async () => {
    await document.fonts.ready
    const family = getComputedStyle(document.querySelector('.intro-card h2')).fontFamily
    if (!family.startsWith('"Noto Sans Arabic"')) throw new Error(`Unexpected archive font: ${family}`)
    if (!document.querySelector('.intro-card')?.textContent?.includes('متخيّل')) throw new Error('fictional framing missing')
  })
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-action="enter"]')
    return button instanceof HTMLButtonElement && !button.disabled
  }, null, { timeout: 60_000 })
  return page
}
const playerState = page => page.evaluate(() => {
  const { scene, worlds } = window.__game
  const controller = worlds?.controllerRef ?? scene.getController()
  const position = controller.player?.position
  return {
    x: position?.x ?? 0,
    y: position?.y ?? 0,
    z: position?.z ?? 0,
    yaw: controller.playerYaw,
    pitch: controller.pitch,
    playerRotation: controller.player?.rotation.y ?? 0,
    explorerState: controller.sprinting ? 'run' : controller.moving ? 'walk' : 'idle',
    cameraMode: controller.cameraMode,
  }
})
async function moveFor(page, code, milliseconds = 240) {
  await page.keyboard.down(code)
  await page.waitForTimeout(milliseconds)
  await page.keyboard.up(code)
  await page.waitForTimeout(80)
}
function near(value, expected, tolerance = 0.35) { return Math.abs(value - expected) <= tolerance }
try {
  await waitForServer()
  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  })
  const errors = []
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' })
  console.log('smoke: desktop — intro loaded')
  const page = await openGame(desktop, errors)
  console.log('smoke: desktop — intro ready')
  await page.screenshot({ path: `${out}/01-intro.png` })
  console.log('smoke: desktop — entering Archive')
  await page.click('[data-action="enter"]')
  await page.waitForSelector('.archive-shell.is-live')
  await page.waitForSelector('.objective-card')
  if (!(await page.locator('.archive-map .map-player').count())) throw new Error('minimap player marker missing')
  await page.screenshot({ path: `${out}/02-archive-hud.png` })

  console.log('smoke: desktop — moving to Archive evidence')
  await page.evaluate(() => {
    const { scene } = window.__game
    const record = scene.getEvidence('record-fragment')
    if (!record) throw new Error('record-fragment evidence is missing from Archive')
    const spawn = record.position.clone()
    spawn.y = 0
    scene.getController().setPose(spawn, Math.PI)
  })
  await page.waitForFunction(
    () => window.__game.scene.getNearbyEvidence()?.id === 'record-fragment',
    null,
    { timeout: 10_000 },
  )
  console.log('smoke: desktop — interacting with Archive evidence')
  await page.keyboard.press('e')
  await page.waitForSelector('.inspection-modal.is-open', { timeout: 15_000 })
  if (!(await page.evaluate(() => window.__game.scene.collectedIds.includes('record-fragment')))) throw new Error('Archive evidence was not collected')
  if (!(await page.locator('.evidence-progress').textContent()).includes('1 / 3')) throw new Error('Archive evidence progress did not update')
  await page.screenshot({ path: `${out}/03-inspection.png` })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.inspection-modal')?.classList.contains('is-open'), null, { timeout: 10_000 })

  // Exercise each lazily-created world through the real WorldManager transition lifecycle.
  // Gate unlocks are isolated test setup, applied immediately before each independent world-entry check.
  const expectedMapLabels = {
    land: 'خريطة الأرض',
    economy: 'خريطة الاقتصاد',
    kingdom: 'خريطة المملكة',
  }
  console.log('smoke: desktop — starting cross-world checks')
  for (const worldId of ['land', 'economy', 'kingdom']) {
    console.log(`smoke: world ${worldId} — unlocking gate`)
    await page.evaluate(id => {
      const { scene } = window.__game
      if (id === 'land') scene.setLandGatewayUnlocked(true)
      else if (id === 'economy') scene.setEconomyGatewayUnlocked(true)
      else scene.setKingdomGatewayUnlocked(true)
    }, worldId)
    console.log(`smoke: world ${worldId} — advancing gate animation`)
    await page.evaluate(() => {
      // Advance the Archive simulation directly rather than relying on wall-clock
      // animation frames in headless Chromium, which can be heavily throttled.
      window.__game.scene.step(1.5)
    })
    const gateReady = await page.evaluate(id => {
      const scene = window.__game.scene
      if (id === 'land') return scene.isLandPortalTraversable()
      if (id === 'economy') return scene.isEconomyPortalTraversable()
      return scene.isKingdomPortalTraversable()
    }, worldId)
    if (!gateReady) throw new Error(` ${worldId} gateway did not become traversable after deterministic animation step`)

    console.log(`smoke: world ${worldId} — entering through WorldManager`)
    await page.evaluate(async id => {
      const { worlds } = window.__game
      await Promise.race([
        worlds.request({ type: 'enter-world', worldId: id }),
        new Promise((_, reject) => setTimeout(() => reject(new Error(`Timed out entering ${id}; active=${worlds.activeWorldId}; transitioning=${worlds.isTransitioning}`)), 60_000)),
      ])
      if (worlds.activeWorldId !== id) throw new Error(`WorldManager did not enter ${id}`)
      const hud = worlds.getHudState()
      if (hud.world !== id || !hud.map) throw new Error(`${id} did not publish its world-specific HUD/map state`)
      if (hud.archiveControls === true) throw new Error(`${id} incorrectly exposed Archive-only controls`)
      if (!worlds.controllerRef.player.parent) throw new Error(`${id} did not attach the shared player`)
    }, worldId)

    console.log(`smoke: world ${worldId} — transition complete`)
    await page.waitForFunction(id => document.getElementById('ui')?.dataset.world === id, worldId, { timeout: 20_000 })
    const mapLabel = await page.locator('.map-label').textContent()
    if (!mapLabel?.includes(expectedMapLabels[worldId])) throw new Error(`${worldId} map label was not updated: ${mapLabel}`)

    console.log(`smoke: world ${worldId} — returning to Archive`)
    await page.evaluate(async () => {
      const { scene, worlds } = window.__game
      await Promise.race([
        worlds.request({ type: 'return-to-archive', immediate: true }),
        new Promise((_, reject) => setTimeout(() => reject(new Error(`Timed out returning to Archive from ${worlds.activeWorldId}`)), 30_000)),
      ])
      if (worlds.activeWorldId !== 'archive') throw new Error('WorldManager failed to return to Archive')
      if (!scene.collectedIds.includes('record-fragment')) throw new Error('Archive evidence progress was lost after a world transition')
    })
    await page.waitForFunction(() => document.getElementById('ui')?.dataset.world === 'archive', null, { timeout: 15_000 })
    console.log(`smoke: world ${worldId} — Archive restored`)
  }

  // Verify the coarse-pointer layout and floating touch-stick input on a mobile-sized viewport.
  await desktop.close()
  console.log('smoke: desktop — closed before mobile startup')
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: 'ar-EG',
  })
  console.log('smoke: mobile — opening game')
  const mobileErrors = []
  const mobilePage = await openGame(mobile, mobileErrors, { label: 'mobile', introTimeout: 60_000 })
  // Mobile emulation can report a successful pointer click without delivering the
  // delegated UI click reliably; the app also supports Enter as its start action.
  await mobilePage.keyboard.press('Enter')
  await mobilePage.waitForFunction(
    () => document.querySelector('.archive-shell')?.classList.contains('is-live'),
    null,
    { timeout: 15_000 },
  )
  const mobileLayout = await mobilePage.evaluate(() => {
    const touch = document.querySelector('.touch')
    const touchButtons = [...document.querySelectorAll('.touch button[data-touch]')]
    const objective = document.querySelector('.objective-card')?.getBoundingClientRect()
    const actions = document.querySelector('.header-actions')?.getBoundingClientRect()
    const map = document.querySelector('.archive-map')
    const status = document.querySelector('.archive-status')
    const menuButton = document.querySelector('.settings-button')
    const directActions = [
      document.querySelector('.header-actions > [data-action="notebook"]'),
      document.querySelector('.header-actions > .camera-chip'),
      document.querySelector('.header-actions > .return-archive-button'),
    ]
    return {
      touchDisplay: touch ? getComputedStyle(touch).display : 'missing',
      hasTouchClass: document.body.classList.contains('has-touch'),
      touchButtons: touchButtons.length,
      touchButtonsInteractive: touchButtons.every(button => getComputedStyle(button).pointerEvents === 'auto'),
      objectiveInsideViewport: Boolean(objective && objective.left >= 0 && objective.right <= innerWidth + 1),
      objectiveCompact: Boolean(objective && objective.height <= 88),
      actionsInsideViewport: Boolean(actions && actions.left >= 0 && actions.right <= innerWidth + 1),
      mapHiddenByDefault: Boolean(map && getComputedStyle(map).display === 'none'),
      statusHidden: Boolean(status && getComputedStyle(status).display === 'none'),
      menuButtonVisible: Boolean(menuButton && getComputedStyle(menuButton).display !== 'none'),
      secondaryActionsHidden: directActions.every(el => !el || getComputedStyle(el).display === 'none'),
    }
  })
  if (mobileLayout.touchDisplay === 'none' || !mobileLayout.hasTouchClass) throw new Error('mobile touch controls did not activate on a coarse-pointer device')
  if (mobileLayout.touchButtons < 2 || !mobileLayout.touchButtonsInteractive) throw new Error('mobile jump/dash buttons are missing or not interactive')
  if (!mobileLayout.objectiveInsideViewport || !mobileLayout.actionsInsideViewport) throw new Error('mobile HUD extends beyond the viewport')
  if (!mobileLayout.objectiveCompact || !mobileLayout.mapHiddenByDefault || !mobileLayout.statusHidden) throw new Error('mobile HUD is not in its compact default state')
  if (!mobileLayout.menuButtonVisible || !mobileLayout.secondaryActionsHidden) throw new Error('mobile secondary actions are not consolidated into the menu')

  await mobilePage.locator('.settings-button').click()
  await mobilePage.waitForFunction(() => document.querySelector('.settings-panel')?.getAttribute('aria-hidden') === 'false')
  const mobileMenuWorks = await mobilePage.locator('.mobile-menu-actions').evaluate(el => getComputedStyle(el).display !== 'none')
  if (!mobileMenuWorks) throw new Error('mobile secondary-action menu did not open')

  await mobilePage.locator('[data-action="mobile-map"]').click()
  const mobileMapOpens = await mobilePage.locator('.archive-map').evaluate(el => getComputedStyle(el).display !== 'none')
  if (!mobileMapOpens) throw new Error('mobile map did not open from the menu')
  await mobilePage.locator('.settings-button').click()
  await mobilePage.locator('[data-action="mobile-map"]').click()
  const mobileMapCloses = await mobilePage.locator('.archive-map').evaluate(el => getComputedStyle(el).display === 'none')
  if (!mobileMapCloses) throw new Error('mobile map did not close from the menu')

  await mobilePage.screenshot({ path: `${out}/06-mobile-hud.png` })

  console.log('smoke: mobile — checking joystick')
  const joystickResult = await mobilePage.evaluate(async () => {
    const canvas = document.querySelector('#game')
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('game canvas missing on mobile')
    const x = Math.round(innerWidth * 0.2)
    const y = Math.round(innerHeight * 0.52)
    const hit = document.elementFromPoint(x, y)
    if (hit !== canvas) throw new Error(`touch-stick start area is intercepted by ${hit?.className || hit?.tagName || 'nothing'}`)

    canvas.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, pointerId: 41, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y,
    }))
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerId: 41, pointerType: 'touch', isPrimary: true, clientX: x + 30, clientY: y,
    }))
    await new Promise(resolve => setTimeout(resolve, 120))
    const stick = document.querySelector('.touch-stick')
    const active = Boolean(stick?.classList.contains('is-active'))
    const movingX = window.__game.input.move.x
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, pointerId: 41, pointerType: 'touch', isPrimary: true, clientX: x + 30, clientY: y,
    }))
    await new Promise(resolve => setTimeout(resolve, 100))
    return { active, movingX, releasedX: window.__game.input.move.x, released: !stick?.classList.contains('is-active') }
  })
  if (!joystickResult.active || joystickResult.movingX < 0.3) throw new Error(`mobile touch-stick did not produce movement: ${JSON.stringify(joystickResult)}`)
  if (!joystickResult.released || Math.abs(joystickResult.releasedX) > 0.05) throw new Error('mobile touch-stick did not reset after pointer release')

  await mobile.close()
  const allErrors = [...errors, ...mobileErrors]
  if (allErrors.length) throw new Error(`console errors:\\n  ${allErrors.join('\\n  ')}`)
  await browser.close()
  cleanup()
  console.log('smoke: OK — Archive, LAND, ECONOMY, KINGDOM, and mobile touch flow passed')
} catch (error) { await fail(error?.message ?? String(error)) }