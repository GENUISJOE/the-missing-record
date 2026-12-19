// Browser-level check of the five real gallery GLBs using the same Vite base path as GitHub Pages.
import { spawn } from 'node:child_process'
import { createServer as createNetServer } from 'node:net'
import { chromium } from 'playwright'

const host = '127.0.0.1'
const pageBase = '/the-missing-record/'
const timeoutMs = 12 * 60 * 1000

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
const appUrl = `${origin}${pageBase}`
const server = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js',
  'preview',
  '--host', host,
  '--port', String(port),
  '--strictPort',
], {
  env: { ...process.env, GITHUB_PAGES: 'true' },
  stdio: ['ignore', 'ignore', 'pipe'],
})

let browser
let stderr = ''
const galleryMessages = []
server.stderr?.on('data', chunk => { stderr += String(chunk).slice(-4000) })

function stopServer() {
  try { server.kill('SIGTERM') } catch {}
}

async function waitForServer() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(appUrl)
      if (response.ok) return
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error(`Vite server did not start. ${stderr}`)
}

try {
  await waitForServer()
  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  })
  const page = await browser.newPage()
  const galleryMessages = []
  const browserErrors = []
  page.on('console', message => {
    const value = message.text()
    if (value.includes('[Archive gallery]')) galleryMessages.push(value)
    if (message.type() === 'error') browserErrors.push(value)
  })
  page.on('pageerror', error => browserErrors.push(String(error)))
  page.on('response', response => {
    if (response.status() >= 400 && response.url().includes('/models/')) {
      browserErrors.push(`HTTP ${response.status()} ${response.url()}`)
    }
  })

  // Exercise the built production bundle and the actual deployed project sub-path.
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.archive-intro.is-active', { timeout: 60_000 })
  // The five gallery models must be downloaded and parsed while the welcome screen is still open.
  await page.waitForFunction(
    () => Boolean(window.__game?.scene?.galleryLoadReport),
    null,
    { timeout: timeoutMs },
  )
  await page.waitForFunction(
    () => {
      const button = document.querySelector('[data-action="enter"]')
      return button instanceof HTMLButtonElement && !button.disabled
    },
    null,
    { timeout: 60_000 },
  )

  const result = await page.evaluate(() => window.__game.scene.galleryLoadReport)
  const loadedIds = result?.loadedIds ?? []
  const missing = result?.missingOrFailedPaths ?? []
  console.log(`gallery smoke: loaded ${loadedIds.length}/5 models: ${loadedIds.join(', ') || '(none)'}`)
  if (missing.length) console.error(`gallery smoke: failed paths: ${missing.join(', ')}`)
  if (browserErrors.length) console.error(`gallery smoke: browser errors:\\n${browserErrors.join('\\n')}`)
  const enteredTooEarly = await page.evaluate(() => document.querySelector('.archive-shell')?.classList.contains('is-live') ?? false)
  if (enteredTooEarly) throw new Error('The archive became interactive before gallery preload completed.')
  await page.click('[data-action="enter"]')
  if (loadedIds.length !== 5 || missing.length > 0 || browserErrors.length > 0) {
    console.error(galleryMessages.join('\\n'))
    throw new Error(`Expected all 5 models in production build, received ${loadedIds.length}. Missing: ${missing.join(', ')}`)
  }
  console.log('gallery smoke: PASS — all five GLBs downloaded and parsed in Chromium')
} catch (error) {
  console.error(`gallery smoke: FAIL — ${error?.stack ?? error}`)
  if (galleryMessages.length) console.error(galleryMessages.join('\n'))
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {})
  stopServer()
}
