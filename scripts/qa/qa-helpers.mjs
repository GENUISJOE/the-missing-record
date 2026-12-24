import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const DEFAULT_SHOTS_DIR = path.resolve(process.env.QA_SHOTS_DIR || '.scratch/qa_shots')

const CANDIDATE_CHROMIUM = [
  process.env.CHROME_PATH,
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  '/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell',
].filter(Boolean)

export function findChromiumExecutable() {
  for (const p of CANDIDATE_CHROMIUM) {
    if (fs.existsSync(p)) return p
  }
  return undefined
}

export async function startPreviewServer(port = 4195) {
  const baseUrl = process.env.QA_BASE_URL
  if (baseUrl) {
    return { baseUrl, stop: () => {} }
  }
  const viteBin = path.resolve('node_modules/.bin/vite')
  const proc = spawn(viteBin, ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise((resolve, reject) => {
    let out = ''
    const onData = (chunk) => {
      out += chunk.toString()
      if (out.includes(`:${port}`)) {
        proc.stdout.off('data', onData)
        proc.stderr.off('data', onData)
        resolve()
      }
    }
    proc.stdout.on('data', onData)
    proc.stderr.on('data', onData)
    proc.on('error', reject)
    setTimeout(resolve, 4000)
  })
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    stop: () => {
      try { proc.kill('SIGKILL') } catch {}
    },
  }
}

export async function launchBrowser() {
  const executablePath = findChromiumExecutable()
  return chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--disable-gpu-vsync',
      '--no-sandbox',
    ],
  })
}

export function attachDiagnostics(page) {
  const report = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
  }
  page.on('console', (msg) => {
    const type = msg.type()
    const text = msg.text()
    if (type === 'error') report.consoleErrors.push(text)
    else if (type === 'warning' && !text.includes('WebSocket')) report.consoleWarnings.push(text)
  })
  page.on('pageerror', (err) => report.pageErrors.push(err.message))
  page.on('response', (res) => {
    if (res.status() >= 400) report.failedRequests.push(`${res.status()} ${res.url()}`)
  })
  return report
}

export async function waitFrames(page, n = 2) {
  await page.evaluate((count) => new Promise((resolve) => {
    let i = 0
    const tick = () => {
      i += 1
      if (i >= count) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }), n)
}

export async function holdKey(page, code, frames = 2) {
  await page.keyboard.down(code)
  await waitFrames(page, frames)
  await page.keyboard.up(code)
}

export async function captureShot(page, name, shotsDir = DEFAULT_SHOTS_DIR) {
  fs.mkdirSync(shotsDir, { recursive: true })
  const outPath = path.join(shotsDir, name)
  await page.screenshot({ path: outPath, timeout: 90000 })
  console.log(`[SHOT] ${name}`)
  return outPath
}

/**
 * Walks the player toward (targetX, targetZ) using ONLY real keyboard input
 * (WASD + ShiftLeft). Reads pose read-only solely to steer like eyes on screen.
 */
export async function walkWithKeyboard(page, readPoseFn, targetX, targetZ, opts = {}) {
  const stopDist = opts.stopDist ?? 2.0
  const maxSteps = opts.maxSteps ?? 45
  const label = opts.label || `(${targetX.toFixed(1)},${targetZ.toFixed(1)})`
  for (let i = 0; i < maxSteps; i += 1) {
    const pose = await page.evaluate(readPoseFn)
    if (opts.stopWhenWorld && pose.world === opts.stopWhenWorld) {
      console.log(`[TRANSITION] ${label} -> ${pose.world}`)
      return { ok: true, transitioned: true, pose }
    }
    const dx = targetX - pose.x
    const dz = targetZ - pose.z
    const dist = Math.hypot(dx, dz)
    if (dist <= stopDist) {
      console.log(`[ARRIVED] ${label} dist=${dist.toFixed(2)} pos=(${pose.x.toFixed(2)},${pose.z.toFixed(2)})`)
      return { ok: true, transitioned: false, pose }
    }
    // ExplorerController: forward = (sin(yaw), cos(yaw)), right = (-cos(yaw), sin(yaw))
    const sinY = Math.sin(pose.yaw)
    const cosY = Math.cos(pose.yaw)
    const fwdDot = (dx * sinY + dz * cosY) / dist
    const rightDot = (dx * (-cosY) + dz * sinY) / dist
    const keys = []
    if (fwdDot > 0.28) keys.push('KeyW')
    else if (fwdDot < -0.28) keys.push('KeyS')
    if (rightDot > 0.28) keys.push('KeyD')
    else if (rightDot < -0.28) keys.push('KeyA')
    if (keys.length === 0) keys.push('KeyW')

    const sprint = dist > 4.5
    const frames = opts.framesPerStep ?? (dist > 6 ? 6 : 3)
    if (sprint) await page.keyboard.down('ShiftLeft')
    for (const k of keys) await page.keyboard.down(k)
    await waitFrames(page, frames)
    for (const k of keys) await page.keyboard.up(k)
    if (sprint) await page.keyboard.up('ShiftLeft')
  }
  const end = await page.evaluate(readPoseFn)
  console.log(`[WALK_TIMEOUT] ${label} dist=${Math.hypot(targetX - end.x, targetZ - end.z).toFixed(2)} pos=(${end.x.toFixed(2)},${end.z.toFixed(2)})`)
  return { ok: false, transitioned: false, pose: end }
}
