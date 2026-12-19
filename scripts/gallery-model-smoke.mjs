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
  '--host', host,
  '--port', String(port),
  '--strictPort',
], {
  env: { ...process.env, GITHUB_PAGES: 'true' },
  stdio: ['ignore', 'ignore', 'pipe'],
})

let browser
let timeout
let stderr = ''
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
  page.on('console', message => {
    const value = message.text()
    if (value.includes('[Archive gallery]')) galleryMessages.push(value)
  })

  // Keep this page on the same origin/base path without booting the full 3D game.
  await page.route(appUrl, route => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>',
  }))
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' })

  const result = await Promise.race([
    page.evaluate(async () => {
      const moduleUrl = new URL('src/game/archive/statues.ts', location.href).href
      const { loadGalleryModels } = await import(moduleUrl)
      const group = {
        children: [],
        add(object) { this.children.push(object) },
      }
      const report = await loadGalleryModels(group, 1024, false, () => false)
      return { report, childCount: group.children.length }
    }),
    new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('Gallery model browser test exceeded 12 minutes')), timeoutMs)
    }),
  ])

  const loadedIds = result.report?.loadedIds ?? []
  const missing = result.report?.missingOrFailedPaths ?? []
  console.log(`gallery smoke: loaded ${loadedIds.length}/5 models: ${loadedIds.join(', ') || '(none)'}`)
  if (missing.length) console.error(`gallery smoke: failed paths: ${missing.join(', ')}`)
  if (loadedIds.length !== 5 || result.childCount !== 5) {
    console.error(galleryMessages.join('\n'))
    throw new Error(`Expected all 5 models, received ${loadedIds.length}. Missing: ${missing.join(', ')}`)
  }
  console.log('gallery smoke: PASS — all five GLBs downloaded and parsed in Chromium')
} catch (error) {
  console.error(`gallery smoke: FAIL — ${error?.stack ?? error}`)
  if (galleryMessages.length) console.error(galleryMessages.join('\n'))
  process.exitCode = 1
} finally {
  clearTimeout(timeout)
  await browser?.close().catch(() => {})
  stopServer()
}
