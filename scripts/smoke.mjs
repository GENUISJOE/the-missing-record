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
const guard = setTimeout(() => fail('timed out after 4 minutes'), 240_000)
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
async function openGame(context, errors) {
  const page = await context.newPage()
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', error => errors.push(String(error)))
  page.on('response', response => response.status() >= 400 && errors.push(`HTTP ${response.status()} ${response.url()}`))
  await page.goto(url)
  await page.waitForSelector('.archive-intro.is-active', { timeout: 30_000 })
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

  console.log('smoke: desktop — checking pointer lock and mouse look')
  await page.locator('#game').click({ position: { x: 720, y: 450 } })
  await page.waitForTimeout(100)
  if (!(await page.evaluate(() => document.pointerLockElement === document.getElementById('game')))) throw new Error('canvas did not acquire pointer lock')
  await page.evaluate(() => { window.__game.worlds.controllerRef.pitch = 0 })
  // Headless Chromium does not reliably emit relative mouse deltas through Playwright
  // while pointer-locked. Dispatch MouseEvents through the real window listener instead.
  await page.evaluate(() => {
    const event = new MouseEvent('mousemove', { bubbles: true })
    Object.defineProperty(event, 'movementY', { configurable: true, value: -100 })
    window.dispatchEvent(event)
  })
  await page.waitForTimeout(120)
  const realMouseUpPitch = await page.evaluate(() => window.__game.worlds.controllerRef.pitch)
  if (!(realMouseUpPitch > 0)) throw new Error(`pointer-locked mouseup event did not look up: ${realMouseUpPitch}`)
  await page.evaluate(() => {
    const event = new MouseEvent('mousemove', { bubbles: true })
    Object.defineProperty(event, 'movementY', { configurable: true, value: 100 })
    window.dispatchEvent(event)
  })
  await page.waitForTimeout(120)
  const realMouseDownPitch = await page.evaluate(() => window.__game.worlds.controllerRef.pitch)
  if (!(realMouseDownPitch < realMouseUpPitch)) throw new Error(`pointer-locked mousedown event did not look down: ${realMouseDownPitch}`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)
  if (await page.evaluate(() => document.pointerLockElement !== null)) throw new Error('Escape did not release pointer lock')

  // Validate mouse vertical sign: synthetic negative movementY is mouse-up and must raise pitch;
  // positive movementY is mouse-down and must lower it.
  const initialPitch = await page.evaluate(() => window.__game.worlds.controllerRef.pitch)
  await page.evaluate(() => { window.__game.input.look.y = -0.25 })
  await page.waitForTimeout(100)
  const pitchAfterMouseUp = await page.evaluate(() => window.__game.worlds.controllerRef.pitch)
  if (!(pitchAfterMouseUp > initialPitch)) throw new Error('mouse up did not look up')
  await page.evaluate(() => { window.__game.input.look.y = 0.25 })
  await page.waitForTimeout(100)
  const pitchAfterMouseDown = await page.evaluate(() => window.__game.worlds.controllerRef.pitch)
  if (!(pitchAfterMouseDown < pitchAfterMouseUp)) throw new Error('mouse down did not look down')

  // Freeze a predictable heading: yaw PI faces -Z, with screen-right +X.
  await page.evaluate(() => {
    const { scene, worlds } = window.__game
    const controller = worlds.controllerRef
    controller.setYaw(Math.PI)
    controller.pitch = 0
    scene.player.position.set(0, 0, 6)
  })
  console.log('smoke: desktop — checking keyboard movement')
  const directionalCases = [
    ['KeyW', 'forward', { axis: 'z', sign: -1 }],
    ['KeyS', 'backward', { axis: 'z', sign: 1 }],
    ['KeyA', 'left', { axis: 'x', sign: -1 }],
    ['KeyD', 'right', { axis: 'x', sign: 1 }],
    ['ArrowUp', 'up arrow forward', { axis: 'z', sign: -1 }],
    ['ArrowDown', 'down arrow backward', { axis: 'z', sign: 1 }],
    ['ArrowLeft', 'left arrow left', { axis: 'x', sign: -1 }],
    ['ArrowRight', 'right arrow right', { axis: 'x', sign: 1 }],
  ]
  for (const [code, label, expected] of directionalCases) {
    await page.evaluate(() => {
      const { scene } = window.__game
      scene.player.position.set(0, 0, 6)
      scene.player.rotation.y = 0
    })
    const before = await playerState(page)
    await moveFor(page, code)
    const after = await playerState(page)
    const delta = expected.axis === 'x' ? after.x - before.x : after.z - before.z
    if (!(delta * expected.sign > 0.35)) throw new Error(`${label} moved in the wrong direction: ${delta}`)
  }

  console.log('smoke: desktop — checking camera modes and explorer animation')
  // Third-person visual orientation: fallback explorer faces -Z at idle, then follows travel.
  await page.evaluate(() => {
    const { scene, worlds } = window.__game
    const controller = worlds.controllerRef
    controller.setCameraMode('third')
    controller.setYaw(Math.PI)
    controller.pitch = 0
    scene.player.position.set(0, 0, 6)
    scene.player.rotation.y = 0
  })
  await page.waitForTimeout(140)
  let thirdPerson = await playerState(page)
  if (!near(thirdPerson.playerRotation, 0, 0.25)) throw new Error(`third-person idle orientation is not forward: ${thirdPerson.playerRotation}`)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(240)
  thirdPerson = await playerState(page)
  if (!near(thirdPerson.playerRotation, 0, 0.35) || thirdPerson.explorerState !== 'walk') throw new Error(`W orientation/state incorrect: yaw=${thirdPerson.playerRotation} state=${thirdPerson.explorerState}`)
  await page.keyboard.up('KeyW')
  await page.waitForTimeout(80)
  await page.keyboard.down('ShiftLeft')
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(240)
  thirdPerson = await playerState(page)
  if (!near(thirdPerson.playerRotation, 0, 0.4) || thirdPerson.explorerState !== 'run') throw new Error(`sprint orientation/state incorrect: yaw=${thirdPerson.playerRotation} state=${thirdPerson.explorerState}`)
  await page.keyboard.press('c')
  await page.waitForTimeout(120)
  if (!(await page.locator('.mode-label').textContent()).includes('منظور الشخص الأول')) throw new Error('camera switch while moving failed')
  await page.keyboard.up('KeyW')
  await page.keyboard.up('ShiftLeft')
  await page.waitForTimeout(80)
  await page.keyboard.down('KeyS')
  await page.waitForTimeout(180)
  const backward = await playerState(page)
  await page.keyboard.up('KeyS')
  if (!near(backward.playerRotation, -Math.PI, 0.5)) throw new Error(`S did not turn explorer backward: ${backward.playerRotation}`)

  await page.keyboard.press('c')
  await page.waitForTimeout(120)
  if (!(await page.locator('.mode-label').textContent()).includes('منظور الشخص الثالث')) throw new Error('C did not switch to third person')
  await page.keyboard.press('c')
  if (!(await page.locator('.mode-label').textContent()).includes('منظور الشخص الأول')) throw new Error('C did not switch back to first person')

  console.log('smoke: desktop — checking Archive evidence and notebook')
  await page.evaluate(() => window.__game.scene.player.position.set(0, 0, 2.2))
  await page.keyboard.press('e')
  await page.waitForSelector('.inspection-modal.is-open')
  if (!(await page.locator('.inspection-title').textContent()).includes('السجل الناقص')) throw new Error('record inspection did not open')
  if (!(await page.locator('.inspection-mode-badge').textContent()).includes('اكتشاف جديد')) throw new Error('discovery status did not appear')
  if (!(await page.locator('.inspection-saved-pill').textContent()).includes('تم الحفظ تلقائيًا')) throw new Error('automatic evidence save status did not appear')
  if (!(await page.evaluate(() => window.__game.scene.collectedIds.includes('record-fragment')))) throw new Error('evidence was not collected automatically')
  await page.screenshot({ path: `${out}/03-inspection.png` })
  if (!(await page.locator('.evidence-progress').textContent()).includes('1 / 3')) throw new Error('evidence progress did not update')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(100)

  await page.keyboard.press('n')
  await page.waitForSelector('.notebook-drawer.is-open')
  if (await page.locator('.evidence-row.is-collected').count() !== 1) throw new Error('notebook did not show collected evidence')
  const collectedRow = page.locator('[data-notebook-evidence="record-fragment"]')
  if (!(await collectedRow.getAttribute('class'))?.includes('is-collected')) throw new Error('discovered evidence row was not marked collected')
  if (!(await collectedRow.locator('.evidence-row-state').textContent()).includes('مؤرشف')) throw new Error('discovered evidence status did not appear in notebook')
  await page.screenshot({ path: `${out}/04-notebook.png` })
  await page.keyboard.press('n')
  await page.waitForTimeout(500)
  await page.waitForFunction(() => !document.querySelector('.notebook-drawer')?.classList.contains('is-open'))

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
    console.log(`smoke: world ${worldId} — waiting for gate animation`)
    await page.waitForFunction(id => {
      const scene = window.__game.scene
      if (id === 'land') return scene.isLandPortalTraversable()
      if (id === 'economy') return scene.isEconomyPortalTraversable()
      return scene.isKingdomPortalTraversable()
    }, worldId, { timeout: 10_000 })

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
    await page.screenshot({ path: `${out}/05-${worldId}.png` })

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
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: 'ar-EG',
  })
  console.log('smoke: mobile — opening game')
  const mobilePage = await openGame(mobile, errors)
  await mobilePage.click('[data-action="enter"]')
  await mobilePage.waitForSelector('.archive-shell.is-live')
  const mobileLayout = await mobilePage.evaluate(() => {
    const touch = document.querySelector('.touch')
    const touchButtons = [...document.querySelectorAll('.touch button[data-touch]')]
    const objective = document.querySelector('.objective-card')?.getBoundingClientRect()
    const actions = document.querySelector('.header-actions')?.getBoundingClientRect()
    return {
      touchDisplay: touch ? getComputedStyle(touch).display : 'missing',
      hasTouchClass: document.body.classList.contains('has-touch'),
      touchButtons: touchButtons.length,
      touchButtonsInteractive: touchButtons.every(button => getComputedStyle(button).pointerEvents === 'auto'),
      objectiveInsideViewport: Boolean(objective && objective.left >= 0 && objective.right <= innerWidth + 1),
      actionsInsideViewport: Boolean(actions && actions.left >= 0 && actions.right <= innerWidth + 1),
    }
  })
  if (mobileLayout.touchDisplay === 'none' || !mobileLayout.hasTouchClass) throw new Error('mobile touch controls did not activate on a coarse-pointer device')
  if (mobileLayout.touchButtons < 2 || !mobileLayout.touchButtonsInteractive) throw new Error('mobile jump/dash buttons are missing or not interactive')
  if (!mobileLayout.objectiveInsideViewport || !mobileLayout.actionsInsideViewport) throw new Error('mobile HUD extends beyond the viewport')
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
  await desktop.close()
  if (errors.length) throw new Error(`console errors:\\n  ${errors.join('\\n  ')}`)
  await browser.close()
  cleanup()
  console.log('smoke: OK — Archive, LAND, ECONOMY, KINGDOM, and mobile touch flow passed')
} catch (error) { await fail(error?.message ?? String(error)) }