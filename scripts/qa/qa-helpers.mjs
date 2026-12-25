import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const DEFAULT_SHOTS_DIR = path.resolve(process.env.QA_SHOTS_DIR || 'docs/qa-evidence/screenshots')
export const DEFAULT_EVIDENCE_DIR = path.resolve(process.env.QA_EVIDENCE_DIR || 'docs/qa-evidence')
export const DEFAULT_CHECKPOINT_DIR = path.resolve('.scratch/qa_checkpoints')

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

const START_MS = Date.now()
export function ts() {
  return `+${((Date.now() - START_MS) / 1000).toFixed(1)}s`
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

export async function focusCanvas(page, vw, vh) {
  await page.mouse.click(Math.round(vw / 2), Math.round(vh / 2))
  await waitFrames(page, 1)
}

export async function captureShot(page, name, shotsDir = DEFAULT_SHOTS_DIR) {
  fs.mkdirSync(shotsDir, { recursive: true })
  const outPath = path.join(shotsDir, name)
  await page.screenshot({ path: outPath, timeout: 90000 })
  console.log(`[${ts()}] [SHOT] ${name}`)
  return outPath
}

export async function saveCheckpoint(ctx, name) {
  fs.mkdirSync(DEFAULT_CHECKPOINT_DIR, { recursive: true })
  const file = path.join(DEFAULT_CHECKPOINT_DIR, `${name}.json`)
  await ctx.storageState({ path: file })
  console.log(`[${ts()}] [CHECKPOINT] saved real browser storageState -> ${file}`)
  return file
}

export function checkpointPath(name) {
  const file = path.join(DEFAULT_CHECKPOINT_DIR, `${name}.json`)
  return fs.existsSync(file) ? file : undefined
}

export function writeEvidenceJson(filename, data) {
  fs.mkdirSync(DEFAULT_EVIDENCE_DIR, { recursive: true })
  const outPath = path.join(DEFAULT_EVIDENCE_DIR, filename)
  fs.writeFileSync(outPath, JSON.stringify(data, null, 2))
  console.log(`[${ts()}] [EVIDENCE] ${outPath}`)
  return outPath
}

/**
 * Walks the player toward (targetX, targetZ) using ONLY real keyboard input
 * (WASD + ShiftLeft). Keeps keys held across frames when direction is steady
 * to minimize IPC overhead and mimic human movement. Reads pose read-only
 * strictly to steer.
 */
export async function walkWithKeyboard(page, readPoseFn, targetX, targetZ, opts = {}) {
  const stopDist = opts.stopDist ?? 2.0
  const maxSteps = opts.maxSteps ?? 60
  const label = opts.label || `(${targetX.toFixed(1)},${targetZ.toFixed(1)})`
  const held = new Set()
  let stuckCount = 0
  let lastX = Number.NaN
  let lastZ = Number.NaN

  const syncKeys = async (desired) => {
    for (const k of [...held]) {
      if (!desired.has(k)) {
        await page.keyboard.up(k)
        held.delete(k)
      }
    }
    for (const k of desired) {
      if (!held.has(k)) {
        await page.keyboard.down(k)
        held.add(k)
      }
    }
  }

  try {
    for (let i = 0; i < maxSteps; i += 1) {
      const pose = await page.evaluate(readPoseFn)
      if (opts.stopWhenWorld && pose.world === opts.stopWhenWorld) {
        console.log(`[${ts()}] [TRANSITION] ${label} -> ${pose.world}`)
        return { ok: true, transitioned: true, pose }
      }
      if (opts.stopWhen && opts.stopWhen(pose)) {
        console.log(`[${ts()}] [STOP_COND] ${label} pos=(${pose.x.toFixed(2)},${pose.z.toFixed(2)})`)
        return { ok: true, transitioned: false, pose }
      }
      const dx = targetX - pose.x
      const dz = targetZ - pose.z
      const dist = Math.hypot(dx, dz)
      if (dist <= stopDist) {
        console.log(`[${ts()}] [ARRIVED] ${label} dist=${dist.toFixed(2)} pos=(${pose.x.toFixed(2)},${pose.z.toFixed(2)})`)
        return { ok: true, transitioned: false, pose }
      }

      if (Number.isFinite(lastX) && Math.hypot(pose.x - lastX, pose.z - lastZ) < 0.08) {
        stuckCount += 1
      } else {
        stuckCount = 0
      }
      lastX = pose.x
      lastZ = pose.z

      // ExplorerController: forward = (sin(yaw), cos(yaw)), right = (-cos(yaw), sin(yaw))
      const sinY = Math.sin(pose.yaw)
      const cosY = Math.cos(pose.yaw)
      const fwdDot = (dx * sinY + dz * cosY) / dist
      const rightDot = (dx * (-cosY) + dz * sinY) / dist
      const desired = new Set()
      if (fwdDot > 0.28) desired.add('KeyW')
      else if (fwdDot < -0.28) desired.add('KeyS')
      if (rightDot > 0.28) desired.add('KeyD')
      else if (rightDot < -0.28) desired.add('KeyA')
      if (desired.size === 0) desired.add('KeyW')
      if (opts.sprint !== false && dist > 6.5) desired.add('ShiftLeft')

      if (stuckCount >= 4 && opts.allowUnstuck !== false) {
        // Real human recovery: briefly strafe sideways and hop once if blocked
        desired.clear()
        desired.add(stuckCount % 2 === 0 ? 'KeyD' : 'KeyA')
        desired.add('KeyW')
        await syncKeys(desired)
        await waitFrames(page, 4)
        continue
      }

      await syncKeys(desired)
      const cap = opts.framesPerStep ?? 10
      const frames = dist > 14 ? cap : dist > 7 ? Math.min(cap, 4) : dist > 3.5 ? Math.min(cap, 2) : 1
      await waitFrames(page, frames)
    }
    const end = await page.evaluate(readPoseFn)
    console.log(`[${ts()}] [WALK_TIMEOUT] ${label} dist=${Math.hypot(targetX - end.x, targetZ - end.z).toFixed(2)} pos=(${end.x.toFixed(2)},${end.z.toFixed(2)})`)
    return { ok: false, transitioned: false, pose: end }
  } finally {
    await syncKeys(new Set())
  }
}

/**
 * Steers the Economy Nile boat using ONLY real keyboard input (W/S/A/D).
 */
export async function steerBoatWithKeyboard(page, readBoatFn, waypoints, dockTarget, opts = {}) {
  const maxSteps = opts.maxSteps ?? 180
  const held = new Set()
  const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  const syncKeys = async (desired) => {
    for (const k of [...held]) {
      if (!desired.has(k)) { await page.keyboard.up(k); held.delete(k) }
    }
    for (const k of desired) {
      if (!held.has(k)) { await page.keyboard.down(k); held.add(k) }
    }
  }

  let wpIdx = 0
  try {
    for (let i = 0; i < maxSteps; i += 1) {
      const b = await page.evaluate(readBoatFn)
      if (b.boatDocked) {
        console.log(`[${ts()}] [BOAT_DOCKED] pos=(${b.x.toFixed(2)},${b.z.toFixed(2)}) heading=${b.heading.toFixed(2)} speed=${b.speed.toFixed(2)}`)
        return { ok: true, state: b }
      }
      if (!b.mounted) {
        return { ok: false, reason: 'not-mounted', state: b }
      }
      const desired = new Set()
      if (wpIdx < waypoints.length) {
        const wp = waypoints[wpIdx]
        const dx = wp.x - b.x
        const dz = wp.z - b.z
        const dist = Math.hypot(dx, dz)
        if (dist <= (wp.tol ?? 1.8)) {
          wpIdx += 1
          console.log(`[${ts()}] [BOAT_WP] reached ${wpIdx}/${waypoints.length} at (${b.x.toFixed(2)},${b.z.toFixed(2)})`)
          continue
        }
        const targetHeading = Math.atan2(dx, dz)
        const angleErr = norm(targetHeading - b.heading)
        if (angleErr > 0.14) desired.add('KeyA')
        else if (angleErr < -0.14) desired.add('KeyD')
        if (Math.abs(angleErr) < 0.85) desired.add('KeyW')
        else if (Math.abs(b.speed) > 0.6) desired.add('KeyS')
      } else {
        // Inside/near dock zone: align heading to dockTarget.heading (-PI/2) & brake below 0.45
        const angleErr = norm(dockTarget.heading - b.heading)
        const dx = dockTarget.x - b.x
        const dz = dockTarget.z - b.z
        const dist = Math.hypot(dx, dz)
        if (Math.abs(angleErr) > 0.18) {
          desired.add(angleErr > 0 ? 'KeyA' : 'KeyD')
        }
        if (dist > 1.2 && Math.abs(angleErr) < 0.65 && b.speed < 0.8) {
          desired.add('KeyW')
        } else if (Math.abs(b.speed) > 0.35) {
          desired.add(b.speed > 0 ? 'KeyS' : 'KeyW')
        }
      }
      await syncKeys(desired)
      await waitFrames(page, 6)
    }
    const end = await page.evaluate(readBoatFn)
    console.log(`[${ts()}] [BOAT_TIMEOUT] pos=(${end.x.toFixed(2)},${end.z.toFixed(2)}) heading=${end.heading.toFixed(2)} speed=${end.speed.toFixed(2)}`)
    return { ok: false, state: end }
  } finally {
    await syncKeys(new Set())
  }
}
