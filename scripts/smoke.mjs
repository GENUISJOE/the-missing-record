// End-to-end smoke test for The Missing Record — Archive Hub investigation level.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4300 + Math.floor(Math.random() * 500)
const url = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--config', 'scripts/manus-game-assets/vite.config.mjs', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
let browser
const guard = setTimeout(() => fail('timed out'), 120_000)
function cleanup() { clearTimeout(guard); try { server.kill('SIGTERM') } catch {} }
async function fail(message) { console.error(`smoke: FAIL — ${message}`); await browser?.close().catch(() => {}); cleanup(); process.exit(1) }
async function waitForServer() { for (let i = 0; i < 60; i += 1) { try { if ((await fetch(url)).ok) return } catch {} await new Promise(r => setTimeout(r, 250)) } throw new Error('preview server did not start') }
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
  browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--ignore-gpu-blocklist'] })
  const errors = []
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' })
  const page = await openGame(desktop, errors)
  await page.screenshot({ path: `${out}/01-intro.png` })
  await page.click('[data-action="enter"]')
  await page.waitForSelector('.archive-shell.is-live')
  await page.waitForSelector('.objective-card')
  if (!(await page.locator('.archive-map .map-player').count())) throw new Error('minimap player marker missing')
  await page.screenshot({ path: `${out}/02-archive-hud.png` })

  await page.locator('#game').click({ position: { x: 720, y: 450 } })
  await page.waitForTimeout(100)
  if (!(await page.evaluate(() => document.pointerLockElement === document.getElementById('game')))) throw new Error('canvas did not acquire pointer lock')
  await page.evaluate(() => { window.__game.worlds.controllerRef.pitch = 0 })
  await page.mouse.move(720, 350)
  await page.waitForTimeout(120)
  const realMouseUpPitch = await page.evaluate(() => window.__game.worlds.controllerRef.pitch)
  if (!(realMouseUpPitch > 0)) throw new Error(`real mouse up did not look up: ${realMouseUpPitch}`)
  await page.mouse.move(720, 450)
  await page.waitForTimeout(120)
  const realMouseDownPitch = await page.evaluate(() => window.__game.worlds.controllerRef.pitch)
  if (!(realMouseDownPitch < realMouseUpPitch)) throw new Error(`real mouse down did not look down: ${realMouseDownPitch}`)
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

  await desktop.close()
  if (errors.length) throw new Error(`console errors:\n  ${errors.join('\n  ')}`)
  await browser.close(); cleanup(); console.log('smoke: OK — playable Archive Hub investigation flow passed')
} catch (error) { await fail(error?.message ?? String(error)) }
