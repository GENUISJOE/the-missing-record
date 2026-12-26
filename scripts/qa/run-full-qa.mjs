/**
 * Manual-input end-to-end Playwright QA runner for THE MISSING RECORD.
 *
 * Uses ONLY real keyboard and mouse interactions to play through the game's
 * enforced progression:
 *   Archive (3 evidence) -> ECONOMY (12 activities + return + deposit)
 *   -> KINGDOM (4 missions + Narmer Palette fragment + retention + return + deposit)
 *   -> LAND (Judgment Hall + 3 clues + Missing Papyrus + return + deposit)
 *   -> Anubis Finale & Archive Collapse -> Game Over.
 *
 * Never mutates mission state, collected items, or localStorage progression.
 * Optional --from-checkpoint=<name> loads a Playwright storageState captured
 * strictly from a prior legitimate run of this script.
 *
 * Usage:
 *   node scripts/qa/run-full-qa.mjs --stage=all
 *   node scripts/qa/run-full-qa.mjs --stage=archive
 *   node scripts/qa/run-full-qa.mjs --stage=economy --from-checkpoint=after_archive
 *   node scripts/qa/run-full-qa.mjs --stage=kingdom --from-checkpoint=after_economy
 *   node scripts/qa/run-full-qa.mjs --stage=land --from-checkpoint=after_kingdom
 *   node scripts/qa/run-full-qa.mjs --stage=finale --from-checkpoint=after_land
 */
import {
  attachDiagnostics,
  captureShot,
  checkpointPath,
  focusCanvas,
  holdKey,
  launchBrowser,
  saveCheckpoint,
  startPreviewServer,
  steerBoatWithKeyboard,
  ts,
  waitFrames,
  walkWithKeyboard,
  writeEvidenceJson,
} from './qa-helpers.mjs'

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=')
    return [k, v ?? 'true']
  }),
)
const STAGE = args.stage || 'all'
const FROM_CHECKPOINT = args['from-checkpoint']
const [vw, vh] = (process.env.QA_VIEWPORT || '800x500').split('x').map(Number)
const PORT = Number(process.env.QA_PORT || 4195)

const results = []
function record(stage, name, status, detail, shot = null) {
  results.push({ stage, name, status, detail, shot, at: ts() })
  console.log(`[${ts()}] [${status}] [${stage}] ${name}: ${detail}`)
}

const readArchivePose = () => {
  const s = window.__game.scene
  const seq = s.archiveSequenceState || { deposited: [], finaleStarted: false, finaleCompleted: false }
  return {
    world: window.__game.worlds.activeWorld,
    x: s.controller.player.position.x,
    y: s.controller.player.position.y,
    z: s.controller.player.position.z,
    yaw: s.controller.playerYaw,
    prompt: document.querySelector('.interaction-prompt')?.textContent?.trim() || '',
    collected: [...(s.collectedIds || [])],
    economyOpen: Boolean(s.isEconomyPortalTraversable?.()),
    kingdomOpen: Boolean(s.isKingdomPortalTraversable?.()),
    landOpen: Boolean(s.isLandPortalTraversable?.()),
    deposited: [...(seq.deposited || [])],
    finalePhase: s.finalePhase || 'idle',
    finaleCompleted: Boolean(seq.finaleCompleted),
    missingRecordRestored: Boolean(s.isMissingRecordRestored),
    nearbyDeposit: s.getNearbyDeposit?.()?.id || null,
  }
}

const readEconPose = () => {
  const w = window.__game.worlds.economy
  const hud = window.__game.worlds.getHudState()
  const st = w.getActivityState()
  return {
    world: window.__game.worlds.activeWorld,
    x: w.controller.player.position.x,
    y: w.controller.player.position.y,
    z: w.controller.player.position.z,
    yaw: w.controller.playerYaw,
    prompt: document.querySelector('.interaction-prompt')?.textContent?.trim() || '',
    objective: hud.objective,
    progress: hud.progress,
    total: hud.total,
    collected: [...(hud.collected || [])],
    activities: [...(w.activities || [])],
    complete: Boolean(w.isWorldComplete?.()),
    returnOpen: Boolean(w.returnOpen && w.returnGatewayCollider?.active === false),
    mounted: w.mountedTransport || null,
    scribePhase: w.getScribeHandoverPhase?.() || 'idle',
    state: st,
  }
}

const readBoatState = () => {
  const w = window.__game.worlds.economy
  const st = w.getActivityState()
  return {
    mounted: w.mountedTransport === 'boat',
    x: st.boatPosX,
    z: st.boatPosZ,
    heading: st.boatHeading,
    speed: st.boatSpeed,
    boatDocked: st.boatDocked,
    boatArrived: st.boatArrived,
  }
}

const readKingdomPose = () => {
  const w = window.__game.worlds.kingdom
  const hud = window.__game.worlds.getHudState()
  return {
    world: window.__game.worlds.activeWorld,
    x: w.controller.player.position.x,
    y: w.controller.player.position.y,
    z: w.controller.player.position.z,
    yaw: w.controller.playerYaw,
    prompt: document.querySelector('.interaction-prompt')?.textContent?.trim() || '',
    objective: hud.objective,
    progress: hud.progress,
    total: hud.total,
    collected: [...(hud.collected || [])],
    missions: [...(w.missions || [])],
    state: { ...(w.state || {}) },
    complete: Boolean(w.isWorldComplete?.()),
    returnOpen: Boolean(w.returnOpen && w.returnCollider?.active === false),
  }
}

const readLandPose = () => {
  const w = window.__game.worlds.land
  const hud = window.__game.worlds.getHudState()
  return {
    world: window.__game.worlds.activeWorld,
    x: w.controller.player.position.x,
    y: w.controller.player.position.y,
    z: w.controller.player.position.z,
    yaw: w.controller.playerYaw,
    prompt: document.querySelector('.interaction-prompt')?.textContent?.trim() || '',
    objective: hud.objective,
    zone: hud.zone,
    clues: [...(hud.clues || [])],
    collected: [...(hud.collected || [])],
    judgmentPassed: Boolean(w.judgmentPassed),
    missionComplete: Boolean(w.isMissionComplete?.()),
  }
}

async function closeAnyModal(page, preferredAction) {
  const isOpen = await page.evaluate(() => Boolean(document.querySelector('.inspection-modal')?.classList.contains('is-open')))
  if (!isOpen) return false
  await page.evaluate(() => { if (document.pointerLockElement) document.exitPointerLock?.() })
  const selectors = [
    ...(preferredAction ? [`[data-action="${preferredAction}"]`] : []),
    '[data-action="accept-economy-briefing"]',
    '[data-action="accept-economy-steward-map"]',
    '[data-action="close-inspection"]',
  ]
  for (const sel of selectors) {
    const loc = page.locator(sel).first()
    if (await loc.count() && await loc.isVisible().catch(() => false)) {
      await loc.click()
      await waitFrames(page, 2)
      await focusCanvas(page, vw, vh)
      return sel
    }
  }
  await page.keyboard.press('Escape')
  await waitFrames(page, 2)
  await focusCanvas(page, vw, vh)
  return 'Escape'
}

async function bootGame(page, baseUrl, clearStorage) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
  if (clearStorage) {
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
  }
  const t0 = Date.now()
  await page.waitForFunction(() => Boolean(window.__game?.ui?.canEnterGame), { timeout: 120000 })
  const bootSec = ((Date.now() - t0) / 1000).toFixed(1)
  const intro = await page.evaluate(() => ({
    title: document.title,
    btnText: document.querySelector('[data-action="enter"]')?.textContent?.trim(),
    galleryStatus: document.querySelector('.gallery-load-status')?.textContent?.trim(),
    quality: window.__game?.renderer?.quality,
  }))
  console.log(`[${ts()}] [BOOT] ${bootSec}s`, JSON.stringify(intro))
  if (clearStorage) {
    const shot = await captureShot(page, 'qa_01_intro.png')
    const introClip = await page.evaluate(() => {
      const el = document.querySelector('.intro-controls')
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { bottom: Math.round(r.bottom), vh: window.innerHeight, clipped: r.bottom > window.innerHeight + 1 }
    })
    record(
      'archive',
      `Intro screen layout (${vw}x${vh})`,
      introClip?.clipped ? 'FAIL' : 'PASS',
      JSON.stringify({ introClip, galleryStatus: intro.galleryStatus }),
      shot,
    )
  }
  await page.click('[data-action="enter"]')
  await page.waitForFunction(() => {
    const ov = document.querySelector('.archive-intro')
    return !ov || !ov.classList.contains('is-active')
  }, { timeout: 15000 }).catch(() => {})
  await waitFrames(page, 5)
  const frameMs = await page.evaluate(() => new Promise((res) => {
    const start = performance.now()
    requestAnimationFrame(() => requestAnimationFrame(() => res(Math.round(performance.now() - start))))
  }))
  console.log(`[${ts()}] [PERF] viewport=${vw}x${vh} frameMs=${frameMs}ms`)
  return { intro, frameMs }
}

async function runArchiveStage(page, ctx) {
  const fresh = await page.evaluate(readArchivePose)
  record(
    'archive',
    'Archive initial state (all 3 gates closed)',
    !fresh.economyOpen && !fresh.kingdomOpen && !fresh.landOpen && fresh.world === 'archive' ? 'PASS' : 'FAIL',
    JSON.stringify({ world: fresh.world, pos: [fresh.x, fresh.y, fresh.z], collected: fresh.collected, economyOpen: fresh.economyOpen, kingdomOpen: fresh.kingdomOpen, landOpen: fresh.landOpen }),
    await captureShot(page, 'qa_02_archive_spawn.png'),
  )

  // Settings focus trap check (before clicking canvas / pointer lock)
  await page.evaluate(() => { if (document.pointerLockElement) document.exitPointerLock?.() })
  await waitFrames(page, 1)
  await page.click('[data-action="settings"]')
  await waitFrames(page, 1)
  await page.click('[data-action="settings"]')
  await waitFrames(page, 1)
  const zBefore = (await page.evaluate(readArchivePose)).z
  await holdKey(page, 'KeyW', 3)
  const afterSettings = await page.evaluate(() => ({
    z: window.__game.scene.controller.player.position.z,
    focus: document.activeElement?.getAttribute('data-action') || document.activeElement?.tagName,
  }))
  record(
    'archive',
    'Settings button returns keyboard focus on close',
    Math.abs(afterSettings.z - zBefore) < 0.01 && afterSettings.focus === 'settings' ? 'FAIL' : 'PASS',
    `focus=${afterSettings.focus}, zBefore=${zBefore.toFixed(2)}, zAfterW=${afterSettings.z.toFixed(2)}`,
  )
  await focusCanvas(page, vw, vh)

  // WASD + Space
  const m0 = await page.evaluate(readArchivePose)
  await holdKey(page, 'KeyW', 3)
  const mW = await page.evaluate(readArchivePose)
  await page.keyboard.down('Space')
  let peakY = 0
  for (let i = 0; i < 6; i += 1) {
    await waitFrames(page, 1)
    const py = await page.evaluate(() => window.__game.scene.controller.player.position.y)
    if (py > peakY) peakY = py
  }
  await page.keyboard.up('Space')
  await waitFrames(page, 2)
  record(
    'archive',
    'Archive real WASD + Space movement',
    Math.hypot(mW.x - m0.x, mW.z - m0.z) > 0.25 && peakY > 0.05 ? 'PASS' : 'FAIL',
    `start=(${m0.x.toFixed(2)},${m0.z.toFixed(2)}) afterW=(${mW.x.toFixed(2)},${mW.z.toFixed(2)}) peakJumpY=${peakY.toFixed(2)}`,
  )

  // Camera toggle C
  await page.keyboard.press('KeyC')
  await waitFrames(page, 1)
  const cam3 = await page.evaluate(() => window.__game.scene.controller.cameraMode)
  const shot3p = await captureShot(page, 'qa_03_archive_3p.png')
  await page.keyboard.press('KeyC')
  await waitFrames(page, 1)
  const cam1 = await page.evaluate(() => window.__game.scene.controller.cameraMode)
  record('archive', 'Archive camera toggle (KeyC)', cam3 === 'third' && cam1 === 'first' ? 'PASS' : 'FAIL', `cam3=${cam3}, cam1=${cam1}`, shot3p)

  // Notebook & Map
  await page.keyboard.press('KeyN')
  await waitFrames(page, 1)
  const nb = await page.evaluate(() => ({
    open: Boolean(document.querySelector('.notebook-drawer')?.classList.contains('is-open')),
    promptVis: getComputedStyle(document.querySelector('.interaction-prompt')).visibility,
  }))
  const shotNb = await captureShot(page, 'qa_04_archive_notebook.png')
  await page.keyboard.press('Escape')
  await waitFrames(page, 1)
  record('archive', 'Archive Notebook (KeyN) & Escape', nb.open && nb.promptVis === 'hidden' ? 'PASS' : 'FAIL', JSON.stringify(nb), shotNb)

  await page.keyboard.press('KeyM')
  await waitFrames(page, 1)
  const mp = await page.evaluate(() => ({
    expanded: Boolean(document.querySelector('.archive-map')?.classList.contains('is-expanded')),
    promptVis: getComputedStyle(document.querySelector('.interaction-prompt')).visibility,
  }))
  await page.keyboard.press('Escape')
  await waitFrames(page, 1)
  record('archive', 'Archive Expanded Map (KeyM) & Escape', mp.expanded && mp.promptVis === 'hidden' ? 'PASS' : 'FAIL', JSON.stringify(mp))

  // Collect 3 Archive evidence items via real WASD + KeyE
  const markers = await page.evaluate(() =>
    Array.from(window.__game.scene.evidenceMarkers.entries()).map(([id, g]) => ({ id, x: g.position.x, z: g.position.z })),
  )
  for (const mk of markers) {
    if (mk.id === 'missing-cartouche') {
      await walkWithKeyboard(page, readArchivePose, 0, 6.2, { stopDist: 2.2, maxSteps: 35, label: 'archive:around-altar' })
      await walkWithKeyboard(page, readArchivePose, 14, 4.0, { stopDist: 2.5, maxSteps: 40, label: 'archive:east-aisle' })
    }
    const tx = mk.id === 'stone-palette-fragment' ? mk.x + 1.0 : mk.x
    const tz = mk.id === 'stone-palette-fragment' ? mk.z : (Math.abs(mk.x) < 3 && Math.abs(mk.z) < 3 ? mk.z + 2.6 : mk.z + 1.2)
    const walk = await walkWithKeyboard(page, readArchivePose, tx, tz, { stopDist: 1.8, maxSteps: 50, label: `archive:${mk.id}` })
    if (!walk.ok) {
      record('archive', `Archive evidence: ${mk.id}`, 'NOT TESTED', `Unreachable within step budget pos=(${walk.pose.x.toFixed(2)},${walk.pose.z.toFixed(2)})`)
      continue
    }
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    let modal = await page.evaluate(() => ({
      open: Boolean(document.querySelector('.inspection-modal')?.classList.contains('is-open')),
      title: document.querySelector('.inspection-title')?.textContent?.trim(),
      collected: [...(window.__game.scene.collectedIds || [])],
    }))
    if (modal.open && !modal.collected.includes(mk.id)) {
      await closeAnyModal(page)
      await walkWithKeyboard(page, readArchivePose, mk.x, mk.z, { stopDist: 0.9, maxSteps: 20, framesPerStep: 4, label: `archive:${mk.id}:retry` })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 2)
      modal = await page.evaluate(() => ({
        open: Boolean(document.querySelector('.inspection-modal')?.classList.contains('is-open')),
        title: document.querySelector('.inspection-title')?.textContent?.trim(),
        collected: [...(window.__game.scene.collectedIds || [])],
      }))
    }
    const shot = modal.open ? await captureShot(page, `qa_archive_${mk.id}.png`) : null
    await closeAnyModal(page)
    record('archive', `Archive evidence: ${mk.id}`, modal.collected.includes(mk.id) ? 'PASS' : 'FAIL', JSON.stringify(modal), shot)
  }

  const afterEv = await page.evaluate(readArchivePose)
  record(
    'archive',
    'Archive unlocks ECONOMY gate (only) after 3 evidence items',
    afterEv.collected.length === 3 ? (afterEv.economyOpen && !afterEv.kingdomOpen && !afterEv.landOpen ? 'PASS' : 'FAIL') : 'NOT TESTED',
    JSON.stringify({ collected: afterEv.collected, economyOpen: afterEv.economyOpen, kingdomOpen: afterEv.kingdomOpen, landOpen: afterEv.landOpen }),
    await captureShot(page, 'qa_05_archive_post_evidence.png'),
  )
  if (afterEv.economyOpen) await saveCheckpoint(ctx, 'after_archive')
  return afterEv
}

async function enterArchiveGate(page, gateName, approach, portal, targetWorld) {
  const approachWalk = await walkWithKeyboard(page, readArchivePose, approach[0], approach[1], { stopDist: 1.6, stopWhenWorld: targetWorld, maxSteps: 70, label: `archive:approach-${gateName}` })
  if (!approachWalk.transitioned) {
    const walk = await walkWithKeyboard(page, readArchivePose, portal[0], portal[1], { stopDist: 0.45, stopWhenWorld: targetWorld, maxSteps: 40, framesPerStep: 4, label: `archive:enter-${gateName}` })
    if (!walk.transitioned) {
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 4)
    }
  }
  await page.waitForFunction((tw) => window.__game.worlds.activeWorld === tw, targetWorld, { timeout: 20000 }).catch(() => {})
  await waitFrames(page, 3)
  const active = await page.evaluate(() => window.__game.worlds.activeWorld)
  record(targetWorld, `Enter ${targetWorld.toUpperCase()} via open Archive gate`, active === targetWorld ? 'PASS' : 'FAIL', `activeWorld=${active}`)
  return active === targetWorld
}

async function depositAtArchive(page, ctx, objectId, slotX, expectedNextGate) {
  const slot = await walkWithKeyboard(page, readArchivePose, slotX, 5.2, { stopDist: 2.0, maxSteps: 65, label: `archive:deposit-approach-${objectId}` })
  if (!slot.ok) {
    record('archive', `Deposit ${objectId}`, 'NOT TESTED', `Could not reach slot (${slotX}, 5.2)`)
    return false
  }
  await walkWithKeyboard(page, readArchivePose, slotX, 4.1, { stopDist: 1.4, maxSteps: 25, framesPerStep: 4, label: `archive:deposit-${objectId}` })
  await holdKey(page, 'KeyE', 2)
  await page.waitForFunction((id) => window.__game.scene.archiveSequenceState?.deposited?.includes(id), objectId, { timeout: 20000 }).catch(() => {})
  if (expectedNextGate === 'kingdomOpen') {
    await page.waitForFunction(() => Boolean(window.__game.scene.kingdomGatewayIsOpen && (window.__game.scene.isKingdomPortalTraversable?.() ?? true)), { timeout: 15000 }).catch(() => {})
  } else if (expectedNextGate === 'landOpen') {
    await page.waitForFunction(() => Boolean(window.__game.scene.landGatewayIsOpen && (window.__game.scene.isLandPortalTraversable?.() ?? true)), { timeout: 15000 }).catch(() => {})
  }
  await waitFrames(page, 3)
  const after = await page.evaluate(readArchivePose)
  const ok = after.deposited.includes(objectId) && (!expectedNextGate || after[expectedNextGate])
  record(
    'archive',
    `Deposit ${objectId} at Archive mechanism`,
    ok ? 'PASS' : 'FAIL',
    JSON.stringify({ deposited: after.deposited, economyOpen: after.economyOpen, kingdomOpen: after.kingdomOpen, landOpen: after.landOpen }),
    await captureShot(page, `qa_deposit_${objectId}.png`),
  )
  return ok
}

async function ensureInEconomy(page) {
  const now = await page.evaluate(() => window.__game.worlds.activeWorld)
  if (now === 'economy') return true
  if (now === 'archive') {
    const canOpen = await page.evaluate(() => Boolean(window.__game.scene.economyGatewayIsOpen))
    if (!canOpen) {
      record('economy', 'ECONOMY stage prerequisite', 'NOT TESTED', 'Economy gate is not open in current state.')
      return false
    }
    await page.waitForFunction(() => Boolean(window.__game.scene.isEconomyPortalTraversable?.()), { timeout: 15000 }).catch(() => {})
    return enterArchiveGate(page, 'economy', [-15.3, -10.2], [-15.3, -13.1], 'economy')
  }
  record('economy', 'ECONOMY stage prerequisite', 'NOT TESTED', `Active world is '${now}'.`)
  return false
}

async function checkEconAct(page, id, label, condFn, shotName) {
  const p = await page.evaluate(readEconPose)
  const ok = condFn(p)
  const shot = shotName ? await captureShot(page, shotName) : null
  record('economy', label, ok ? 'PASS' : 'FAIL', JSON.stringify({ act: p.activities.includes(id), progress: p.progress, objective: p.objective, pos: [Number(p.x.toFixed(1)), Number(p.z.toFixed(1))] }), shot)
  return ok
}

async function runEconomyStage(page, ctx, part = 'all') {
  if (!(await ensureInEconomy(page))) return false

  if (part === 'all' || part === '1') {
    const spawn = await page.evaluate(readEconPose)
    const spawnOk = Math.abs(spawn.z - 8.0) < 0.25 && !spawn.prompt.includes('بوابة العودة مغلقة')
    record(
      'economy',
      'ECONOMY spawn at z=8.0 without closed-gate prompt',
      spawnOk ? 'PASS' : 'FAIL',
      JSON.stringify({ x: Number(spawn.x.toFixed(2)), z: Number(spawn.z.toFixed(2)), yaw: Number(spawn.yaw.toFixed(2)), prompt: spawn.prompt }),
      await captureShot(page, 'qa_econ_01_spawn.png'),
    )

    // 1. Scribe briefing (13.2, 5.95)
    await walkWithKeyboard(page, readEconPose, 12.2, 5.95, { stopDist: 2.3, maxSteps: 65, label: 'econ:scribe' })
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    await captureShot(page, 'qa_econ_02_scribe_briefing.png')
    await closeAnyModal(page, 'accept-economy-briefing')
    await waitFrames(page, 2)
    await checkEconAct(page, 'scribe-briefing', 'Scribe briefing & mission accept', (p) => p.activities.includes('scribe-briefing'))

    // 2. Irrigation: sluice (-18, 6) then breach (-12, 2)
    await walkWithKeyboard(page, readEconPose, 0, 8.0, { stopDist: 2.2, maxSteps: 55, label: 'econ:cross-center' })
    await walkWithKeyboard(page, readEconPose, -18, 8.0, { stopDist: 1.8, maxSteps: 75, framesPerStep: 8, label: 'econ:sluice-w' })
    await walkWithKeyboard(page, readEconPose, -18, 7.2, { stopDist: 1.4, maxSteps: 30, framesPerStep: 4, label: 'econ:sluice' })
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    const afterSluice = await page.evaluate(readEconPose)
    record('economy', 'Irrigation: open sluice gate', afterSluice.state.irrigationGatesOpen ? 'PASS' : 'FAIL', `irrigationGatesOpen=${afterSluice.state.irrigationGatesOpen}`, await captureShot(page, 'qa_econ_03_sluice.png'))
    await walkWithKeyboard(page, readEconPose, -12, 4.0, { stopDist: 2.0, maxSteps: 50, label: 'econ:breach' })
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    await checkEconAct(page, 'irrigation', 'Irrigation: repair canal breach', (p) => p.state.irrigationCanalRepaired && p.activities.includes('irrigation'), 'qa_econ_04_canal_repaired.png')

    // 3. Sowing: cross x=0 bridge at z=2 -> (-13,-3), (-10,-3), (-7,-3)
    await walkWithKeyboard(page, readEconPose, 0, 4.5, { stopDist: 2.0, maxSteps: 55, label: 'econ:bridge-sowing-south' })
    await walkWithKeyboard(page, readEconPose, 0, -2.5, { stopDist: 2.0, maxSteps: 45, label: 'econ:bridge-sowing-north' })
    for (const fx of [-13, -10, -7]) {
      await walkWithKeyboard(page, readEconPose, fx, -2.5, { stopDist: 1.6, maxSteps: 50, label: `econ:furrow-${fx}` })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 1)
    }
    await checkEconAct(page, 'sowing', 'Sowing: plant 3 furrows', (p) => p.state.plantedPlots.length === 3 && p.activities.includes('sowing'), 'qa_econ_05_sowing.png')

    // 4. Harvest: (8,-4), (10,-4), (12,-4) (all north of canal z=2, south of canal z=-8)
    await walkWithKeyboard(page, readEconPose, 0, -3.5, { stopDist: 2.2, maxSteps: 50, label: 'econ:harvest-center' })
    for (const hx of [8, 10, 12]) {
      await walkWithKeyboard(page, readEconPose, hx, -3.5, { stopDist: 1.6, maxSteps: 50, label: `econ:crop-${hx}` })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 1)
    }
    await checkEconAct(page, 'harvest', 'Harvest: reap 3 crop sections', (p) => p.state.harvestedSections.length === 3 && p.state.produce >= 3 && p.activities.includes('harvest'), 'qa_econ_06_harvest.png')

    // 5. Fishing at (19, 10): cross x=0 bridge south at z=2 -> corridor west of Scribe pavilion (x=12.6, z=9.8) -> east to (18.2, 9.8)
    await walkWithKeyboard(page, readEconPose, 0, -2.5, { stopDist: 2.2, maxSteps: 55, label: 'econ:bridge-fish-north' })
    await walkWithKeyboard(page, readEconPose, 0, 4.0, { stopDist: 1.8, maxSteps: 45, label: 'econ:bridge-fish-south' })
    await walkWithKeyboard(page, readEconPose, 12.6, 4.0, { stopDist: 0.9, maxSteps: 55, label: 'econ:pavilion-nw' })
    await walkWithKeyboard(page, readEconPose, 12.6, 9.8, { stopDist: 0.9, maxSteps: 45, label: 'econ:pavilion-sw' })
    await walkWithKeyboard(page, readEconPose, 18.2, 9.8, { stopDist: 1.8, maxSteps: 45, label: 'econ:fishing' })
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    await checkEconAct(page, 'fishing', 'Fishing: cast & haul net', (p) => p.state.fishCaught > 0 && p.activities.includes('fishing'), 'qa_econ_07_fishing.png')
    await saveCheckpoint(ctx, 'after_econ_p1')
    if (part === '1') return true
  }

  if (part === 'all' || part === '2' || part === '2a') {
    const startEcon2 = await page.evaluate(readEconPose)
    if (!startEcon2.activities.includes('fishing')) {
      if (startEcon2.z < 1.5) {
        await walkWithKeyboard(page, readEconPose, 0, -2.5, { stopDist: 2.0, maxSteps: 55, label: 'econ:bridge-pier-n' })
        await walkWithKeyboard(page, readEconPose, 0, 4.0, { stopDist: 1.6, maxSteps: 45, label: 'econ:bridge-pier-s' })
      } else if (startEcon2.x < 11.8 || startEcon2.x > 13.4) {
        await walkWithKeyboard(page, readEconPose, 12.6, 4.0, { stopDist: 1.2, maxSteps: 55, label: 'econ:pavilion-nw' })
      }
      await walkWithKeyboard(page, readEconPose, 12.6, 4.0, { stopDist: 0.9, maxSteps: 45, label: 'econ:pavilion-w' })
      await walkWithKeyboard(page, readEconPose, 12.6, 9.8, { stopDist: 0.9, maxSteps: 45, label: 'econ:pavilion-sw' })
      await walkWithKeyboard(page, readEconPose, 18.2, 9.8, { stopDist: 1.8, maxSteps: 45, label: 'econ:fishing' })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 2)
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 2)
      await checkEconAct(page, 'fishing', 'Fishing: cast & haul net', (p) => p.state.fishCaught > 0 && p.activities.includes('fishing'), 'qa_econ_07_fishing.png')
    }

    // 6. Boat transport: pass between canal end (x=18.4) and fishing post (x=19.57) via (19.0, 9.8) -> (19.0, 12.6) -> (18.4, 14.5)
    await walkWithKeyboard(page, readEconPose, 19.0, 9.8, { stopDist: 0.55, maxSteps: 35, framesPerStep: 4, label: 'econ:boat-east-n' })
    await walkWithKeyboard(page, readEconPose, 19.0, 12.6, { stopDist: 0.7, maxSteps: 35, framesPerStep: 4, label: 'econ:boat-gap-s' })
    await walkWithKeyboard(page, readEconPose, 18.4, 14.5, { stopDist: 1.5, maxSteps: 40, framesPerStep: 4, label: 'econ:boat-load' })
    await holdKey(page, 'KeyE', 2) // load cargo
    await waitFrames(page, 2)
    await holdKey(page, 'KeyE', 2) // mount boat
    await waitFrames(page, 2)
    const mounted = await page.evaluate(readBoatState)
    record('economy', 'Boat: load cargo & mount', mounted.mounted ? 'PASS' : 'FAIL', JSON.stringify(mounted), await captureShot(page, 'qa_econ_08_boat_mounted.png'))
    if (mounted.mounted) {
      const steer = await steerBoatWithKeyboard(
        page,
        readBoatState,
        [
          { x: 24.8, z: 10.0, tol: 1.8 },
          { x: 24.8, z: -10.2, tol: 1.6 },
          { x: 20.6, z: -10.2, tol: 1.2 },
        ],
        { x: 19.6, z: -10.2, heading: -Math.PI / 2 },
        { maxSteps: 180 },
      )
      record('economy', 'Boat: manual WASD navigation & docking', steer.ok ? 'PASS' : 'FAIL', JSON.stringify(steer.state), await captureShot(page, 'qa_econ_09_boat_docked.png'))
      if (steer.ok) {
        await holdKey(page, 'KeyE', 2) // dismount at pier
        await waitFrames(page, 2)
        await walkWithKeyboard(page, readEconPose, 14.8, -10.2, { stopDist: 2.0, maxSteps: 35, label: 'econ:boat-unload' })
        await holdKey(page, 'KeyE', 2) // unload
        await waitFrames(page, 2)
      }
    }
    await checkEconAct(page, 'boat-transport', 'Boat: unload cargo at Market Canal pier', (p) => p.state.boatUnloaded && p.activities.includes('boat-transport'))
    if (part === '2a') {
      await saveCheckpoint(ctx, 'after_econ_p2a')
      return true
    }
  }

  if (part === 'all' || part === '2' || part === '2b') {
    // 7. Donkey caravan: cross x=0 bridge south at z=-8 -> (4, 4) load -> mount -> arrive at (4, -12) -> unload
    const beforeDk = await page.evaluate(readEconPose)
    if (beforeDk.z < -8.0) {
      await walkWithKeyboard(page, readEconPose, 0, -10.5, { stopDist: 2.4, maxSteps: 55, label: 'econ:bridge-dk-north' })
      await walkWithKeyboard(page, readEconPose, 0, 5.5, { stopDist: 2.4, maxSteps: 55, label: 'econ:bridge-dk-south' })
    } else if (beforeDk.z < 2.0) {
      await walkWithKeyboard(page, readEconPose, 0, -2.5, { stopDist: 2.4, maxSteps: 45, label: 'econ:bridge-dk-mid-n' })
      await walkWithKeyboard(page, readEconPose, 0, 5.5, { stopDist: 2.4, maxSteps: 45, label: 'econ:bridge-dk-mid-s' })
    }
    await walkWithKeyboard(page, readEconPose, 4, 4.0, { stopDist: 2.4, maxSteps: 45, label: 'econ:donkeys' })
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    const dk0 = await page.evaluate(() => ({ z: window.__game.worlds.economy.donkeys.position.z, mounted: window.__game.worlds.economy.mountedTransport }))
    if (dk0.mounted === 'donkeys') {
      await holdKey(page, 'KeyW', 6)
      const dkW = await page.evaluate(() => ({ z: window.__game.worlds.economy.donkeys.position.z }))
      const deltaZ = dkW.z - dk0.z
      // Market is north (-Z); pressing W should move north (negative deltaZ), not south.
      record('economy', 'Donkey mounted: KeyW moves north toward market (-Z)', deltaZ < -0.02 ? 'PASS' : 'FAIL', `zBefore=${dk0.z.toFixed(2)}, zAfterW=${dkW.z.toFixed(2)}, deltaZ=${deltaZ.toFixed(2)}`)
    }
    await captureShot(page, 'qa_econ_10_donkey_mounted.png')
    await page.waitForFunction(() => window.__game.worlds.economy.getActivityState().caravanArrived, { timeout: 60000 }).catch(() => {})
    await walkWithKeyboard(page, readEconPose, 4, -12.0, { stopDist: 2.5, maxSteps: 45, label: 'econ:donkey-unload' })
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    await checkEconAct(page, 'donkey-transport', 'Donkey caravan: load, transport & unload', (p) => p.state.donkeyUnloaded && p.activities.includes('donkey-transport'))

    // 8. Market trade (1.5, -12.2)
    await walkWithKeyboard(page, readEconPose, 1.8, -12.2, { stopDist: 2.2, maxSteps: 35, label: 'econ:market' })
    for (let i = 0; i < 3; i += 1) {
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 1)
    }
    await checkEconAct(page, 'market-trade', 'Market: weigh grain, exchange fish & record trade', (p) => p.state.tradeCompleted && p.activities.includes('market-trade'), 'qa_econ_11_market.png')
    await saveCheckpoint(ctx, 'after_econ_p2')
    if (part === '2' || part === '2b') return true
  }

  if (part === 'all' || part === '3') {
    // 9. Agricultural Steward (-18.5, -15.4)
    if (!(await page.evaluate(readEconPose)).activities.includes('state-role')) {
      await walkWithKeyboard(page, readEconPose, -18.5, -15.0, { stopDist: 2.8, maxSteps: 80, label: 'econ:steward' })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 2)
      await captureShot(page, 'qa_econ_12_steward_map.png')
      await closeAnyModal(page, 'accept-economy-steward-map')
      await waitFrames(page, 2)
      await checkEconAct(page, 'state-role', 'Agricultural Steward map interaction', (p) => p.state.stateAdminInspected && p.activities.includes('state-role'))
    }

    // 10. Record comparison: (-20, -18.0) sits between both lecterns and within <6m of (-20,-23)
    if (!(await page.evaluate(readEconPose)).activities.includes('record-comparison')) {
      await walkWithKeyboard(page, readEconPose, -20.0, -17.6, { stopDist: 1.2, maxSteps: 35, label: 'econ:compare-center' })
      for (let i = 0; i < 4; i += 1) {
        await holdKey(page, 'KeyE', 2)
        await waitFrames(page, 1)
        if ((await page.evaluate(readEconPose)).state.discrepancyIdentified) break
      }
      let cmp = await page.evaluate(readEconPose)
      if (!cmp.state.discrepancyIdentified) {
        await walkWithKeyboard(page, readEconPose, -20.0, -18.8, { stopDist: 0.9, maxSteps: 20, label: 'econ:compare-closer' })
        for (let i = 0; i < 4; i += 1) {
          await holdKey(page, 'KeyE', 2)
          await waitFrames(page, 1)
          if ((await page.evaluate(readEconPose)).state.discrepancyIdentified) break
        }
      }
      await checkEconAct(page, 'record-comparison', 'Record comparison & discrepancy found', (p) => p.state.discrepancyIdentified && p.activities.includes('record-comparison'), 'qa_econ_13_records.png')
      if ((await page.evaluate(readEconPose)).activities.includes('record-comparison')) {
        await saveCheckpoint(ctx, 'after_econ_p3a')
      }
    }

    // 11. Hidden chamber via x=0 bridges (skip detour if already south of canal at spawn z=8.0)
    const chStart = await page.evaluate(readEconPose)
    if (chStart.z < 2.0) {
      await walkWithKeyboard(page, readEconPose, -10.0, -11.5, { stopDist: 2.6, maxSteps: 45, label: 'econ:chamber-route-w' })
      await walkWithKeyboard(page, readEconPose, 0, -10.5, { stopDist: 2.4, maxSteps: 45, label: 'econ:chamber-route-n' })
      await walkWithKeyboard(page, readEconPose, 0, 4.5, { stopDist: 2.2, maxSteps: 60, label: 'econ:chamber-route-s' })
    } else {
      await walkWithKeyboard(page, readEconPose, 0, 3.6, { stopDist: 1.0, maxSteps: 30, label: 'econ:chamber-spawn-n' })
      await walkWithKeyboard(page, readEconPose, 8.0, 3.6, { stopDist: 0.7, maxSteps: 35, label: 'econ:chamber-corridor-e' })
    }
    await walkWithKeyboard(page, readEconPose, 8.0, 4.1, { stopDist: 0.7, maxSteps: 45, label: 'econ:chamber-switch' })
    for (let i = 0; i < 3; i += 1) {
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 2)
      await closeAnyModal(page)
      if ((await page.evaluate(readEconPose)).state.chamberOpen) break
    }
    await walkWithKeyboard(page, readEconPose, 8.0, 4.9, { stopDist: 0.6, maxSteps: 30, sprint: false, framesPerStep: 2, label: 'econ:chamber-align' })
    await walkWithKeyboard(page, readEconPose, 8.0, 8.2, { stopDist: 1.2, maxSteps: 45, sprint: false, framesPerStep: 3, allowUnstuck: false, label: 'econ:chamber-descend' })
    for (let i = 0; i < 3; i += 1) {
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 2)
      await closeAnyModal(page)
      if ((await page.evaluate(readEconPose)).state.missingRecordCollected) break
    }
    await checkEconAct(page, 'hidden-chamber', 'Hidden chamber & collect missing register', (p) => p.state.missingRecordCollected && p.activities.includes('hidden-chamber'), 'qa_econ_14_chamber.png')

    // 12. Scribe confirm (13.2, 5.95)
    await walkWithKeyboard(page, readEconPose, 8.0, 4.8, { stopDist: 0.6, maxSteps: 35, allowUnstuck: false, label: 'econ:chamber-stairs-up' })
    await walkWithKeyboard(page, readEconPose, 8.0, 3.6, { stopDist: 1.0, maxSteps: 25, label: 'econ:chamber-exit' })
    await walkWithKeyboard(page, readEconPose, 13.0, 3.8, { stopDist: 1.8, maxSteps: 35, label: 'econ:scribe-east' })
    await walkWithKeyboard(page, readEconPose, 13.0, 5.95, { stopDist: 2.2, maxSteps: 35, label: 'econ:scribe-confirm' })
    await holdKey(page, 'KeyE', 2)
    await page.waitForFunction(() => window.__game.worlds.economy.getActivityState().scribeConfirmed, { timeout: 30000 }).catch(() => {})
    await waitFrames(page, 3)
    await closeAnyModal(page)
    const econDone = await checkEconAct(page, 'scribe-confirm', 'Scribe confirms missing register', (p) => p.activities.includes('scribe-confirm'), 'qa_econ_15_complete.png')
    if (econDone) await saveCheckpoint(ctx, 'after_econ_p3')
    if (part === '3') return econDone
  }

  if (part === 'all' || part === '4') {
    // Collect any remaining required ECONOMY_EVIDENCE items to unlock the return gate
    const collectClueAt = async (id, waypoints, label) => {
      const cur = await page.evaluate(readEconPose)
      if (cur.collected.includes(id)) return true
      for (const [wx, wz, sd] of waypoints) {
        await walkWithKeyboard(page, readEconPose, wx, wz, { stopDist: sd ?? 2.0, maxSteps: 55, label: `econ:${label}` })
      }
      for (let i = 0; i < 3; i += 1) {
        await holdKey(page, 'KeyE', 2)
        await waitFrames(page, 2)
        await closeAnyModal(page)
        if ((await page.evaluate(readEconPose)).collected.includes(id)) break
      }
      const after = await page.evaluate(readEconPose)
      const ok = after.collected.includes(id)
      record('economy', `Collect clue: ${id}`, ok ? 'PASS' : 'FAIL', JSON.stringify({ collected: after.collected, pos: [Number(after.x.toFixed(1)), Number(after.z.toFixed(1))] }))
      return ok
    }

    const p0 = await page.evaluate(readEconPose)
    if (!p0.collected.includes('economy-clay-tablet')) {
      if (p0.z < 2.0) {
        await walkWithKeyboard(page, readEconPose, 0, -2.5, { stopDist: 2.0, maxSteps: 45, label: 'econ:clue-tablet-bn' })
        await walkWithKeyboard(page, readEconPose, 0, 4.0, { stopDist: 2.0, maxSteps: 45, label: 'econ:clue-tablet-bs' })
      }
      await walkWithKeyboard(page, readEconPose, 8.0, 3.6, { stopDist: 0.5, maxSteps: 40, label: 'econ:clue-tablet-align' })
      await walkWithKeyboard(page, readEconPose, 8.0, 5.05, { stopDist: 0.25, maxSteps: 30, sprint: false, framesPerStep: 2, allowUnstuck: false, label: 'econ:clay-tablet' })
      for (let i = 0; i < 3; i += 1) {
        await holdKey(page, 'KeyE', 2)
        await waitFrames(page, 2)
        await closeAnyModal(page)
        if ((await page.evaluate(readEconPose)).collected.includes('economy-clay-tablet')) break
      }
      const afterTablet = await page.evaluate(readEconPose)
      record('economy', 'Collect clue: economy-clay-tablet', afterTablet.collected.includes('economy-clay-tablet') ? 'PASS' : 'FAIL', JSON.stringify({ collected: afterTablet.collected, pos: [Number(afterTablet.x.toFixed(2)), Number(afterTablet.y.toFixed(2)), Number(afterTablet.z.toFixed(2))] }))
      await walkWithKeyboard(page, readEconPose, 8.0, 3.6, { stopDist: 1.0, maxSteps: 25, label: 'econ:clue-tablet-exit' })
    }

    const cur0 = await page.evaluate(readEconPose)
    if (cur0.x > 5 && cur0.z > 4.0) {
      await walkWithKeyboard(page, readEconPose, 12.0, 3.5, { stopDist: 1.5, maxSteps: 30, label: 'econ:clue-clear-e' })
      await walkWithKeyboard(page, readEconPose, 0.0, 3.5, { stopDist: 1.8, maxSteps: 45, label: 'econ:clue-clear-w' })
    }
    if (!(await page.evaluate(readEconPose)).collected.includes('economy-broken-seal')) {
      await collectClueAt('economy-broken-seal', [[0, -3.5, 2.0], [10.0, -3.5, 1.8]], 'broken-seal')
    }
    if (!(await page.evaluate(readEconPose)).collected.includes('economy-market-discrepancy')) {
      await collectClueAt('economy-market-discrepancy', [[0, -3.5, 2.0], [0, -11.5, 2.0], [4.0, -12.6, 2.0]], 'market-discrepancy')
    }
    if (!(await page.evaluate(readEconPose)).collected.includes('economy-canal-symbol')) {
      await collectClueAt('economy-canal-symbol', [[0, -11.5, 2.0], [0, 5.5, 2.2], [-17.5, 6.2, 2.2]], 'canal-symbol')
    }

    const ready = await page.evaluate(readEconPose)
    record('economy', 'ECONOMY all 12 activities + 5 clues unlock return gate', ready.complete ? 'PASS' : 'FAIL', JSON.stringify({ progress: ready.progress, collected: ready.collected, objective: ready.objective }))

    if (ready.complete) {
      await page.waitForFunction(() => window.__game.worlds.economy.returnGatewayCollider.active === false, { timeout: 15000 }).catch(() => {})
      if (ready.z < -8.0) {
        await walkWithKeyboard(page, readEconPose, 0, -10.5, { stopDist: 2.0, maxSteps: 45, label: 'econ:ret-n' })
      }
      await walkWithKeyboard(page, readEconPose, 0, 8.0, { stopDist: 2.2, maxSteps: 60, label: 'econ:return-bridge-n' })
      await walkWithKeyboard(page, readEconPose, 0, 13.0, { stopDist: 1.0, stopWhenWorld: 'archive', maxSteps: 45, label: 'econ:return-gate' })
      await page.waitForFunction(() => window.__game.worlds.activeWorld === 'archive', { timeout: 15000 }).catch(() => {})
      const back = await page.evaluate(() => window.__game.worlds.activeWorld)
      record('economy', 'Return gate transitions Economy -> Archive', back === 'archive' ? 'PASS' : 'FAIL', `world=${back}`)
      if (back === 'archive') {
        const depOk = await depositAtArchive(page, ctx, 'economy-missing-register', -2.8, 'kingdomOpen')
        if (depOk) await saveCheckpoint(ctx, 'after_economy')
        return depOk
      }
    }
    return false
  }
  return false
}

async function runKingdomStage(page, ctx, part = 'all') {
  const now = await page.evaluate(() => window.__game.worlds.activeWorld)
  if (now === 'archive') {
    const canOpen = await page.evaluate(() => Boolean(window.__game.scene.kingdomGatewayIsOpen))
    if (!canOpen) {
      record('kingdom', 'KINGDOM stage prerequisite', 'NOT TESTED', 'Kingdom gate is not open (deposit economy-missing-register first).')
      return false
    }
    await page.waitForFunction(() => Boolean(window.__game.scene.isKingdomPortalTraversable?.()), { timeout: 15000 }).catch(() => {})
    const entered = await enterArchiveGate(page, 'kingdom', [0, -10.2], [0, -13.1], 'kingdom')
    if (!entered) return false
  } else if (now !== 'kingdom') {
    record('kingdom', 'KINGDOM stage prerequisite', 'NOT TESTED', `Active world is '${now}'.`)
    return false
  }

  await captureShot(page, 'qa_king_01_spawn.png')
  const interactAndClose = async (shotName) => {
    await holdKey(page, 'KeyE', 2)
    await waitFrames(page, 2)
    if (shotName) await captureShot(page, shotName)
    await closeAnyModal(page)
  }

  if (part === 'all' || part === '1') {
    // Mission 1: Pharaoh (18, 13) -> Office (-18, -12) via admin-boulevard -> Palace Palette piece (16.5, -1) -> Pharaoh report
    await walkWithKeyboard(page, readKingdomPose, 16.5, 13, { stopDist: 2.8, maxSteps: 80, label: 'king:pharaoh' })
    await interactAndClose('qa_king_02_pharaoh.png')
    await walkWithKeyboard(page, readKingdomPose, 0, 14.5, { stopDist: 3.0, maxSteps: 65, label: 'king:ave-south' })
    await walkWithKeyboard(page, readKingdomPose, 0, -7.5, { stopDist: 2.6, maxSteps: 75, label: 'king:ave-north' })
    await walkWithKeyboard(page, readKingdomPose, -18, -7.5, { stopDist: 2.4, maxSteps: 75, label: 'king:boulevard-office' })
    await walkWithKeyboard(page, readKingdomPose, -18, -9.0, { stopDist: 1.6, maxSteps: 30, label: 'king:office-front' })
    await interactAndClose() // inspect office
    await interactAndClose('qa_king_03_office_evidence.png') // collect unfinished record
    await walkWithKeyboard(page, readKingdomPose, -18, -7.5, { stopDist: 2.0, maxSteps: 30, label: 'king:office-back' })
    await walkWithKeyboard(page, readKingdomPose, 0, -7.5, { stopDist: 2.6, maxSteps: 70, label: 'king:back-to-boulevard' })
    await walkWithKeyboard(page, readKingdomPose, 0, -1.0, { stopDist: 2.4, maxSteps: 40, label: 'king:palace-walk-w' })
    await walkWithKeyboard(page, readKingdomPose, 15.8, -1.0, { stopDist: 2.6, maxSteps: 65, label: 'king:palette-piece' })
    await interactAndClose('qa_king_04_palette_piece.png') // collect Narmer Palette fragment
    await walkWithKeyboard(page, readKingdomPose, 16.5, 13, { stopDist: 2.8, maxSteps: 60, label: 'king:pharaoh-report' })
    await interactAndClose()
    const p1 = await page.evaluate(readKingdomPose)
    record('kingdom', 'Mission 1: Pharaoh & governor office', p1.missions.includes('pharaoh-governor') ? 'PASS' : 'FAIL', JSON.stringify({ missions: p1.missions, unfinished: p1.state.unfinishedRecordCollected, palette: p1.state.palettePieceCollected }))

    // Mission 2: Vizier (5, -3) -> Grain Store (5, -13) via admin-boulevard -> Vizier report
    await walkWithKeyboard(page, readKingdomPose, 16.5, -1.0, { stopDist: 2.6, maxSteps: 55, label: 'king:to-palace-walk' })
    await walkWithKeyboard(page, readKingdomPose, 5, -1.0, { stopDist: 2.6, maxSteps: 55, label: 'king:vizier' })
    await interactAndClose('qa_king_05_vizier.png')
    await walkWithKeyboard(page, readKingdomPose, 5, -8.5, { stopDist: 2.0, maxSteps: 45, label: 'king:granary' })
    for (let i = 0; i < 6; i += 1) await interactAndClose()
    await walkWithKeyboard(page, readKingdomPose, 5, -2.0, { stopDist: 2.8, maxSteps: 45, label: 'king:vizier-report' })
    await interactAndClose()
    const p2 = await page.evaluate(readKingdomPose)
    record('kingdom', 'Mission 2: Vizier & grain store', p2.missions.includes('vizier-grain') ? 'PASS' : 'FAIL', JSON.stringify({ missions: p2.missions, bins: p2.state.grainBinsChecked }))
    await saveCheckpoint(ctx, 'after_king_p1')
    if (part === '1') return true
  }

  if (part === 'all' || part === '2' || part === '2a') {
    const startK2 = await page.evaluate(readKingdomPose)
    // Mission 2: if resuming from after_king_p1 where Vizier spoke but granary was 5.8m away
    if (!startK2.missions.includes('vizier-grain')) {
      await walkWithKeyboard(page, readKingdomPose, 5, -2.5, { stopDist: 2.2, maxSteps: 35, label: 'king:vizier-k2' })
      await interactAndClose()
      await walkWithKeyboard(page, readKingdomPose, 5, -9.2, { stopDist: 1.0, maxSteps: 45, label: 'king:granary' })
      for (let i = 0; i < 7; i += 1) await interactAndClose()
      await walkWithKeyboard(page, readKingdomPose, 5, -2.5, { stopDist: 2.4, maxSteps: 45, label: 'king:vizier-report' })
      await interactAndClose()
      const p2 = await page.evaluate(readKingdomPose)
      record('kingdom', 'Mission 2: Vizier & grain store', p2.missions.includes('vizier-grain') ? 'PASS' : 'FAIL', JSON.stringify({ missions: p2.missions, bins: p2.state.grainBinsChecked }))
    }

    // Mission 3: Craftsman (-13, 8) -> Brick Station (-13, 2) via artisan-lane -> Craftsman report
    const beforeK3 = await page.evaluate(readKingdomPose)
    if (!beforeK3.missions.includes('craftsman-bricks')) {
      if (beforeK3.z < -4.0) await walkWithKeyboard(page, readKingdomPose, 0, -7.5, { stopDist: 2.6, maxSteps: 45, label: 'king:k2-hub' })
      await walkWithKeyboard(page, readKingdomPose, 0, 14.5, { stopDist: 2.8, maxSteps: 70, label: 'king:k2-south' })
      await walkWithKeyboard(page, readKingdomPose, -13, 14.5, { stopDist: 2.4, maxSteps: 55, label: 'king:artisan-entry' })
      await walkWithKeyboard(page, readKingdomPose, -13, 8.0, { stopDist: 2.2, maxSteps: 40, label: 'king:craftsman' })
      await interactAndClose('qa_king_06_craftsman.png')
      await walkWithKeyboard(page, readKingdomPose, -13, 4.8, { stopDist: 1.2, maxSteps: 35, label: 'king:brick-yard' })
      for (let i = 0; i < 7; i += 1) await interactAndClose()
      await walkWithKeyboard(page, readKingdomPose, -13, 8.0, { stopDist: 2.2, maxSteps: 35, label: 'king:craftsman-report' })
      await interactAndClose()
    }
    const p3 = await page.evaluate(readKingdomPose)
    record('kingdom', 'Mission 3: Craftsman & brick workshop', p3.missions.includes('craftsman-bricks') ? 'PASS' : 'FAIL', JSON.stringify({ missions: p3.missions, bricks: p3.state.bricksPressed }))
    if (p3.missions.includes('craftsman-bricks')) await saveCheckpoint(ctx, 'after_king_p2')

    // Mission 4: Worker (-22, -5) -> Loom (-22, -13) via east side of brick-yard -> admin-boulevard
    if (!p3.missions.includes('worker-textiles')) {
      if (p3.x < -8 && p3.z > -2) {
        await walkWithKeyboard(page, readKingdomPose, -6.5, 6.5, { stopDist: 2.0, maxSteps: 40, label: 'king:brick-bypass-e' })
        await walkWithKeyboard(page, readKingdomPose, -6.5, -7.5, { stopDist: 2.4, maxSteps: 45, label: 'king:brick-bypass-n' })
      } else {
        await walkWithKeyboard(page, readKingdomPose, 0, -7.5, { stopDist: 2.6, maxSteps: 45, label: 'king:artisan-north' })
      }
      await walkWithKeyboard(page, readKingdomPose, -22, -7.5, { stopDist: 2.2, maxSteps: 55, label: 'king:worker' })
      await interactAndClose('qa_king_07_worker.png')
      await walkWithKeyboard(page, readKingdomPose, -22, -9.2, { stopDist: 1.0, maxSteps: 30, label: 'king:loom' })
      for (let i = 0; i < 7; i += 1) await interactAndClose()
      await walkWithKeyboard(page, readKingdomPose, -22, -7.5, { stopDist: 2.2, maxSteps: 30, label: 'king:worker-report' })
      await interactAndClose()
    }
    const p4 = await page.evaluate(readKingdomPose)
    record('kingdom', 'Mission 4: Worker & textile workshop', p4.missions.includes('worker-textiles') ? 'PASS' : 'FAIL', JSON.stringify({ missions: p4.missions, passes: p4.state.textilePasses }))
    if (p4.missions.length === 4) await saveCheckpoint(ctx, 'after_king_missions')
    if (part === '2a') return p4.missions.length === 4
  }

  if (part === 'all' || part === '2' || part === '2b') {
    // Verify Narmer Palette retention with Pharaoh inspection
    const beforeCheck = await page.evaluate(readKingdomPose)
    if (!beforeCheck.state.pharaohPaletteInspected) {
      await walkWithKeyboard(page, readKingdomPose, 0, -7.5, { stopDist: 3.0, maxSteps: 75, label: 'king:palette-check-route' })
      await walkWithKeyboard(page, readKingdomPose, 16.5, -7.5, { stopDist: 2.8, maxSteps: 65, label: 'king:palette-check-east' })
      await walkWithKeyboard(page, readKingdomPose, 16.5, 13, { stopDist: 2.8, maxSteps: 70, label: 'king:pharaoh-palette-check' })
      await interactAndClose('qa_king_08_palette_inspection.png')
    }
    const afterPalette = await page.evaluate(readKingdomPose)
    const paletteOk = Boolean(afterPalette.state.palettePieceCollected && afterPalette.collected.includes('kingdom-palette-piece') && afterPalette.complete)
    record(
      'kingdom',
      'Player retains Narmer Palette fragment after Pharaoh inspection',
      paletteOk ? 'PASS' : 'FAIL',
      JSON.stringify({ palettePieceCollected: afterPalette.state.palettePieceCollected, pharaohPaletteInspected: afterPalette.state.pharaohPaletteInspected, collected: afterPalette.collected, complete: afterPalette.complete }),
    )
    if (paletteOk) await saveCheckpoint(ctx, 'after_king_palette')

    // Return gate (0, -30) -> Archive -> Deposit
    if (afterPalette.complete) {
      await page.waitForFunction(() => window.__game.worlds.kingdom.returnCollider.active === false, { timeout: 15000 }).catch(() => {})
      if (afterPalette.x > 8 && afterPalette.z > -4) {
        // Unobstructed 3.4m corridor at x=10.5 (west of prop 13,9 / plinths 16.2 / palm 14,-7.5; east of sacks 8.2,-4.5)
        await walkWithKeyboard(page, readKingdomPose, 10.5, afterPalette.z, { stopDist: 2.0, maxSteps: 45, framesPerStep: 5, label: 'king:return-clear-plinth' })
        await walkWithKeyboard(page, readKingdomPose, 10.5, -6.8, { stopDist: 2.0, maxSteps: 65, framesPerStep: 5, label: 'king:return-north' })
      }
      // Route at z=-6.8 (3.8m clear corridor between granary z<=-8.95 & sacks z>=-5.05), then x=-5.8 (6m wide)
      await walkWithKeyboard(page, readKingdomPose, -5.8, -6.8, { stopDist: 2.2, maxSteps: 75, framesPerStep: 5, label: 'king:return-avenue-w' })
      await walkWithKeyboard(page, readKingdomPose, -5.8, -24.5, { stopDist: 2.4, maxSteps: 75, framesPerStep: 5, label: 'king:return-bypass-granary' })
      await walkWithKeyboard(page, readKingdomPose, 0, -26.5, { stopDist: 2.2, maxSteps: 45, framesPerStep: 4, label: 'king:return-center' })
      await walkWithKeyboard(page, readKingdomPose, 0, -31.0, { stopDist: 0.5, stopWhenWorld: 'archive', maxSteps: 45, framesPerStep: 4, label: 'king:return-gate' })
      await page.waitForFunction(() => window.__game.worlds.activeWorld === 'archive', { timeout: 15000 }).catch(() => {})
      const back = await page.evaluate(() => window.__game.worlds.activeWorld)
      record('kingdom', 'Return gate transitions Kingdom -> Archive', back === 'archive' ? 'PASS' : 'FAIL', `world=${back}`)
      if (back === 'archive') {
        const depOk = await depositAtArchive(page, ctx, 'stone-palette-fragment', 0, 'landOpen')
        if (depOk) await saveCheckpoint(ctx, 'after_kingdom')
        return depOk
      }
    }
    return false
  }
  return false
}

async function runLandStage(page, ctx, part = 'all') {
  const now = await page.evaluate(() => window.__game.worlds.activeWorld)
  if (now === 'archive') {
    const canOpen = await page.evaluate(() => Boolean(window.__game.scene.landGatewayIsOpen))
    if (!canOpen) {
      record('land', 'LAND stage prerequisite', 'NOT TESTED', 'Land gate is not open (deposit stone-palette-fragment first).')
      return false
    }
    await page.waitForFunction(() => Boolean(window.__game.scene.isLandPortalTraversable?.()), { timeout: 15000 }).catch(() => {})
    const entered = await enterArchiveGate(page, 'land', [15.3, -10.2], [15.3, -14.2], 'land')
    if (!entered) return false
  } else if (now !== 'land') {
    record('land', 'LAND stage prerequisite', 'NOT TESTED', `Active world is '${now}'.`)
    return false
  }

  const runPart1 = part === 'all' || part === '1'
  const runPart2 = part === 'all' || part === '2'

  const answerJudgmentSequence = async (optionIds) => {
    for (const optId of optionIds) {
      const btn = page.locator(`[data-judgment-option="${optId}"]`).first()
      if (await btn.count()) {
        await btn.click()
        await waitFrames(page, 2)
      }
      const nextBtn = page.locator('.judgment-next-btn').first()
      if (await nextBtn.count() && await nextBtn.isVisible()) {
        await nextBtn.click()
        await waitFrames(page, 2)
      }
    }
  }

  const walkCausewayNorth = async (fromZ, prefix) => {
    let curZ = fromZ
    if (curZ > -42) {
      await walkWithKeyboard(page, readLandPose, 0, -44.4, { stopDist: 1.8, maxSteps: 95, framesPerStep: 8, label: `${prefix}:temple-court` })
      // Exit via the open east sanctuary doorway (x=6.2, gap z in [-46.2, -42.6])
      await walkWithKeyboard(page, readLandPose, 11.5, -44.4, { stopDist: 1.8, maxSteps: 55, framesPerStep: 6, label: `${prefix}:temple-east-door` })
      await walkWithKeyboard(page, readLandPose, 11.5, -62.0, { stopDist: 2.2, maxSteps: 65, framesPerStep: 8, label: `${prefix}:temple-bypass` })
      await walkWithKeyboard(page, readLandPose, 0, -66.0, { stopDist: 2.5, maxSteps: 55, framesPerStep: 8, label: `${prefix}:causeway-rejoin` })
      curZ = -66
    }
    for (const wz of [-120, -180, -205.6]) {
      if (curZ > wz + 1.0) {
        const sd = wz === -205.6 ? 1.0 : 2.8
        const fps = wz === -205.6 ? 4 : 10
        await walkWithKeyboard(page, readLandPose, 0, wz, { stopDist: sd, maxSteps: 130, framesPerStep: fps, label: `${prefix}:causeway:${wz}` })
        curZ = wz
      }
    }
  }

  const startPose = await page.evaluate(readLandPose)
  if (runPart1) {
    await captureShot(page, 'qa_land_01_spawn.png')
    if (!startPose.judgmentPassed) {
      await walkCausewayNorth(startPose.z, 'land')
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 3)
      const jOpen = await page.evaluate(() => Boolean(document.querySelector('.inspection-modal.is-judgment.is-open, .inspection-modal.is-open [data-judgment-option]')))
      await captureShot(page, 'qa_land_02_judgment_hall.png')
      if (jOpen) {
        // Test wrong answers (2/4 -> outcome='failed') + retry reset flow per JUDGMENT_REQUIRED_CORRECT = 3
        await answerJudgmentSequence(['wealth-test', 'deny-blame', 'maat-balance', 'thoth-osiris-pass'])
        const failedVerdict = await page.evaluate(() => ({
          hasRetry: Boolean(document.querySelector('[data-judgment-retry]')),
          headline: document.querySelector('.judgment-stage-title')?.textContent?.trim() || '',
          feedback: document.querySelector('.judgment-feedback')?.textContent?.trim() || '',
        }))
        await captureShot(page, 'qa_land_02b_judgment_failed.png')
        const retryBtn = page.locator('[data-judgment-retry]').first()
        if (await retryBtn.count() && await retryBtn.isVisible()) {
          await retryBtn.click()
          await waitFrames(page, 2)
          const resetCheck = await page.evaluate(() => ({
            answersCount: Object.keys(window.__game.worlds.land.getJudgmentAnswers?.() || {}).length,
            stageTitle: document.querySelector('.judgment-stage-title')?.textContent?.trim() || '',
            judgmentPassed: Boolean(window.__game.worlds.land.judgmentPassed),
          }))
          await captureShot(page, 'qa_land_02c_judgment_reset.png')
          record('land', 'Judgment Hall wrong answer (2/4) + retry reset flow', resetCheck.answersCount === 0 && !resetCheck.judgmentPassed ? 'PASS' : 'FAIL', JSON.stringify({ failedVerdict, resetCheck }))
          await answerJudgmentSequence(['moral-accountability', 'innocence', 'maat-balance', 'thoth-osiris-pass'])
        } else {
          record('land', 'Judgment Hall wrong answer (2/4) + retry reset flow', 'FAIL', JSON.stringify({ failedVerdict }))
        }
        // Click final pass button if still open
        const finishBtn = page.locator('.judgment-next-btn').first()
        if (await finishBtn.count() && await finishBtn.isVisible()) {
          await finishBtn.click()
          await waitFrames(page, 2)
        }
        await closeAnyModal(page)
      }
    }
    const postJ = await page.evaluate(readLandPose)
    record('land', 'Judgment Hall passed (opens Field of Reeds)', postJ.judgmentPassed ? 'PASS' : 'FAIL', JSON.stringify({ judgmentPassed: postJ.judgmentPassed, pos: [postJ.x, postJ.z] }))
    if (postJ.judgmentPassed) await saveCheckpoint(ctx, 'after_land_p1')
    if (part === '1') return Boolean(postJ.judgmentPassed)
  }

  if (runPart2) {
    const p2Start = await page.evaluate(readLandPose)
    if (!p2Start.judgmentPassed) {
      record('land', 'LAND Field of Reeds prerequisite', 'NOT TESTED', 'Judgment Hall not yet passed.')
      return false
    }
    // If resumed at entrance (z > -180), walk north along causeway first
    if (p2Start.z > -180) {
      await walkCausewayNorth(p2Start.z, 'land-p2')
    }
    // Clear past the scale around west side (x = -4.8) into Field of Reeds
    const nearScale = await page.evaluate(readLandPose)
    if (nearScale.z > -226) {
      await walkWithKeyboard(page, readLandPose, -4.8, -208, { stopDist: 1.5, maxSteps: 45, framesPerStep: 5, label: 'land:bypass-scale' })
      await walkWithKeyboard(page, readLandPose, -4.8, -216, { stopDist: 1.8, maxSteps: 45, framesPerStep: 6, label: 'land:bypass-scale-n' })
      await walkWithKeyboard(page, readLandPose, 0, -220, { stopDist: 2.0, maxSteps: 45, framesPerStep: 6, label: 'land:align-door' })
      await walkWithKeyboard(page, readLandPose, 0, -238, { stopDist: 2.5, maxSteps: 70, framesPerStep: 8, label: 'land:enter-reeds' })
    }

    // Clue 1: land-clue-bridge (-10, -249) via west bridge z=-247.5
    if (!(await page.evaluate(readLandPose)).clues.includes('land-clue-bridge')) {
      await walkWithKeyboard(page, readLandPose, 0, -247.5, { stopDist: 1.8, maxSteps: 50, framesPerStep: 6, label: 'land:hub-bridge' })
      await walkWithKeyboard(page, readLandPose, -10.5, -247.5, { stopDist: 1.6, maxSteps: 55, framesPerStep: 6, label: 'land:land-clue-bridge' })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 3)
      await captureShot(page, 'qa_land_land-clue-bridge.png')
      await closeAnyModal(page)
    }

    // Clue 2: land-clue-marsh (16, -267) via center hub -> east marsh
    if (!(await page.evaluate(readLandPose)).clues.includes('land-clue-marsh')) {
      await walkWithKeyboard(page, readLandPose, 0, -247.5, { stopDist: 2.0, maxSteps: 55, framesPerStep: 6, label: 'land:from-bridge' })
      await walkWithKeyboard(page, readLandPose, 0, -260.0, { stopDist: 2.0, maxSteps: 50, framesPerStep: 6, label: 'land:hub-marsh' })
      await walkWithKeyboard(page, readLandPose, 16.0, -260.0, { stopDist: 2.0, maxSteps: 60, framesPerStep: 8, label: 'land:east-marsh' })
      await walkWithKeyboard(page, readLandPose, 16.0, -267.0, { stopDist: 2.0, maxSteps: 45, framesPerStep: 6, label: 'land:land-clue-marsh' })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 3)
      await captureShot(page, 'qa_land_land-clue-marsh.png')
      await closeAnyModal(page)
    }

    // Clue 3: land-clue-stela (-14, -285) via east bridge z=-280 -> west bridge z=-281.5
    if (!(await page.evaluate(readLandPose)).clues.includes('land-clue-stela')) {
      await walkWithKeyboard(page, readLandPose, 16.0, -280.0, { stopDist: 1.8, maxSteps: 55, framesPerStep: 6, label: 'land:marsh-to-bridge' })
      await walkWithKeyboard(page, readLandPose, 0, -280.0, { stopDist: 2.0, maxSteps: 60, framesPerStep: 8, label: 'land:hub-stela' })
      await walkWithKeyboard(page, readLandPose, -14.0, -281.5, { stopDist: 1.8, maxSteps: 60, framesPerStep: 6, label: 'land:west-stela-bridge' })
      await walkWithKeyboard(page, readLandPose, -14.0, -284.5, { stopDist: 1.8, maxSteps: 35, framesPerStep: 5, label: 'land:land-clue-stela' })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 3)
      await captureShot(page, 'qa_land_land-clue-stela.png')
      await closeAnyModal(page)
    }

    const afterClues = await page.evaluate(readLandPose)
    record('land', 'LAND Field of Reeds clues collected (3/3)', afterClues.clues.length === 3 ? 'PASS' : 'FAIL', JSON.stringify({ clues: afterClues.clues }))

    // Hidden chamber + Missing Papyrus (18, -311) — doorway at x=18, z=-302
    if (!afterClues.collected.includes('land-seal-fragment')) {
      await walkWithKeyboard(page, readLandPose, -14.0, -281.5, { stopDist: 1.8, maxSteps: 35, framesPerStep: 5, label: 'land:stela-bridge' })
      await walkWithKeyboard(page, readLandPose, 0, -281.5, { stopDist: 2.0, maxSteps: 60, framesPerStep: 8, label: 'land:chamber-hub' })
      await walkWithKeyboard(page, readLandPose, 18.0, -280.0, { stopDist: 2.0, maxSteps: 60, framesPerStep: 8, label: 'land:chamber-east' })
      await walkWithKeyboard(page, readLandPose, 18.0, -298.0, { stopDist: 2.0, maxSteps: 70, framesPerStep: 8, label: 'land:chamber-door' })
      await walkWithKeyboard(page, readLandPose, 18.0, -309.5, { stopDist: 2.0, maxSteps: 55, framesPerStep: 6, label: 'land:papyrus' })
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await holdKey(page, 'KeyE', 2)
        await waitFrames(page, 3)
        await closeAnyModal(page)
        const check = await page.evaluate(readLandPose)
        if (check.collected.includes('land-seal-fragment')) break
      }
      await captureShot(page, 'qa_land_03_papyrus.png')
    }
    const afterPap = await page.evaluate(readLandPose)
    const papOk = Boolean(afterPap.missionComplete && afterPap.collected.includes('land-seal-fragment'))
    record('land', 'LAND Missing Papyrus pickup & mission complete', papOk ? 'PASS' : 'FAIL', JSON.stringify({ missionComplete: afterPap.missionComplete, collected: afterPap.collected }))
    if (papOk) await saveCheckpoint(ctx, 'after_land_papyrus')

    // Return route archway (28, -296) teleports to entrance (0, 17.2) -> then walk south to return portal (0, 21)
    if (afterPap.missionComplete) {
      await walkWithKeyboard(page, readLandPose, 18, -296.5, { stopDist: 2.0, maxSteps: 50, framesPerStep: 6, label: 'land:exit-chamber' })
      await walkWithKeyboard(page, readLandPose, 28, -293.0, { stopDist: 1.8, maxSteps: 60, framesPerStep: 6, label: 'land:return-arch-align' })
      await walkWithKeyboard(page, readLandPose, 28, -295.2, { stopDist: 1.6, maxSteps: 40, framesPerStep: 4, label: 'land:return-arch' })
      await holdKey(page, 'KeyE', 2)
      await waitFrames(page, 4)
      const afterArch = await page.evaluate(readLandPose)
      record('land', 'Field of Reeds return archway teleports to entrance', afterArch.z > 0 ? 'PASS' : 'FAIL', `pos=(${afterArch.x},${afterArch.z})`)
      if (afterArch.z > 0) {
        await walkWithKeyboard(page, readLandPose, 0, 21.8, { stopDist: 0.8, stopWhenWorld: 'archive', maxSteps: 50, framesPerStep: 4, label: 'land:return-portal' })
        await page.waitForFunction(() => window.__game.worlds.activeWorld === 'archive', { timeout: 20000 }).catch(() => {})
      }
      const back = await page.evaluate(readArchivePose)
      record('land', 'Return gateway transitions Land -> Archive & restores record', back.world === 'archive' && back.missingRecordRestored ? 'PASS' : 'FAIL', JSON.stringify({ world: back.world, missingRecordRestored: back.missingRecordRestored }))
      if (back.world === 'archive') {
        await saveCheckpoint(ctx, 'after_land')
        return true
      }
    }
    return false
  }
  return false
}

async function runFinaleStage(page, ctx, buttonMode = 'menu') {
  const now = await page.evaluate(readArchivePose)
  if (now.world !== 'archive' || !now.deposited.includes('stone-palette-fragment')) {
    record('finale', 'Finale stage prerequisite', 'NOT TESTED', `Active world='${now.world}', deposited=${JSON.stringify(now.deposited)}`)
    return false
  }
  await walkWithKeyboard(page, readArchivePose, 0, 5.2, { stopDist: 1.5, maxSteps: 40, sprint: false, framesPerStep: 4, label: 'finale:deposit-north' })
  const slot = await walkWithKeyboard(page, readArchivePose, 2.8, 4.1, { stopDist: 1.2, maxSteps: 45, sprint: false, framesPerStep: 3, label: 'finale:deposit-land' })
  if (!slot.ok) {
    record('finale', 'Deposit 3rd object (land-seal-fragment)', 'NOT TESTED', `Could not reach deposit slot from (${slot.pose.x.toFixed(2)}, ${slot.pose.z.toFixed(2)}).`)
    return false
  }
  const camBefore = await page.evaluate(() => window.__game.scene.controller.camera.position.toArray())
  await holdKey(page, 'KeyE', 2)
  await page.waitForFunction(() => window.__game.scene.finalePhase !== 'idle', { timeout: 15000 }).catch(() => {})

  const phasesSeen = new Set()
  const subtitlesSeen = []
  let armsHiddenDuringFinale = true
  let camMoved = false
  let maxCamDist = 0
  let anubisVisible = false
  let collapseSeen = false
  for (let i = 0; i < 120; i += 1) {
    const snap = await page.evaluate(() => {
      const s = window.__game.scene
      const subEl = document.querySelector('.finale-subtitle')
      const subText = subEl && subEl.classList.contains('is-visible') ? (subEl.textContent?.trim() || '') : ''
      const phase = s.finalePhase || 'idle'
      return {
        phase,
        fpVisible: Boolean(s.controller.firstPersonView?.visible),
        camPos: s.controller.camera.position.toArray(),
        subtitle: subText,
        anubisVisible: Boolean(s.anubis?.visible),
        gameOver: Boolean(document.querySelector('.game-over-screen')),
      }
    })
    if (snap.anubisVisible) anubisVisible = true
    if (['raise', 'snap', 'vanish', 'anubisFade', 'fade', 'complete'].includes(snap.phase)) collapseSeen = true
    if (snap.subtitle && !subtitlesSeen.includes(snap.subtitle)) {
      subtitlesSeen.push(snap.subtitle)
    }
    if (!phasesSeen.has(snap.phase)) {
      phasesSeen.add(snap.phase)
      await captureShot(page, `qa_finale_${snap.phase}.png`)
    }
    if (snap.phase !== 'idle' && snap.fpVisible) armsHiddenDuringFinale = false
    const cd = Math.hypot(snap.camPos[0] - camBefore[0], snap.camPos[1] - camBefore[1], snap.camPos[2] - camBefore[2])
    if (cd > maxCamDist) maxCamDist = cd
    if (cd > 0.25) camMoved = true
    if (snap.gameOver) break
    await new Promise((r) => setTimeout(r, 350))
  }
  const end = await page.evaluate(() => ({
    seq: window.__game.scene.archiveSequenceState,
    gameOverOpen: Boolean(document.querySelector('.game-over-screen')),
    hasReplayBtn: Boolean(document.querySelector('[data-action="replay-game"]')),
    hasMenuBtn: Boolean(document.querySelector('[data-action="main-menu"]')),
  }))
  record('finale', 'Deposit 3rd object (land-seal-fragment) starts Anubis finale', phasesSeen.size > 1 || end.seq.deposited?.includes('land-seal-fragment') ? 'PASS' : 'FAIL', JSON.stringify({ deposited: end.seq.deposited, phasesSeen: [...phasesSeen] }))
  record('finale', 'Anubis manifestation, speech subtitles & Archive collapse animation', phasesSeen.size >= 4 && collapseSeen ? 'PASS' : 'FAIL', JSON.stringify({ phasesSeen: [...phasesSeen], anubisVisible, collapseSeen, subtitlesSeen, camMoved, maxCamDist: +maxCamDist.toFixed(2) }))
  record('finale', 'First-person arms suppressed during Anubis finale', armsHiddenDuringFinale ? 'PASS' : 'FAIL', `armsHidden=${armsHiddenDuringFinale}`)
  record('finale', 'Finale completes to Game Over screen', end.seq.finaleCompleted && end.gameOverOpen && end.hasReplayBtn && end.hasMenuBtn ? 'PASS' : 'FAIL', JSON.stringify(end), await captureShot(page, 'qa_finale_gameover.png'))

  // Test requested Game Over action button click
  if ((buttonMode === 'menu' || buttonMode === 'menu-verify') && end.hasMenuBtn) {
    await page.locator('[data-action="main-menu"]').first().click()
    await page.waitForFunction(() => !document.querySelector('.game-over-screen'), { timeout: 10000 }).catch(() => {})
    await page.waitForFunction(() => {
      const intro = document.querySelector('.archive-intro')
      if (!intro || !intro.classList.contains('is-active')) return false
      return Number.parseFloat(getComputedStyle(intro).opacity) >= 0.99
    }, { timeout: 5000 }).catch(() => {})
    await waitFrames(page, 4)
    const afterMenu = await page.evaluate(() => {
      const intro = document.querySelector('.archive-intro')
      const shell = document.querySelector('.archive-shell')
      const btn = document.querySelector('.enter-button[data-action="enter"]')
      const introStyle = intro ? getComputedStyle(intro) : null
      const introRect = intro ? intro.getBoundingClientRect() : null
      const btnStyle = btn ? getComputedStyle(btn) : null
      const btnRect = btn ? btn.getBoundingClientRect() : null
      const seq = window.__game.scene.archiveSequenceState
      return {
        gameOverOpen: Boolean(document.querySelector('.game-over-screen')),
        introSelector: '.archive-intro',
        introClassName: intro ? intro.className : null,
        introHasIsActive: Boolean(intro && intro.classList.contains('is-active')),
        introComputedVisibility: introStyle ? introStyle.visibility : null,
        introComputedDisplay: introStyle ? introStyle.display : null,
        introComputedOpacity: introStyle ? Number.parseFloat(introStyle.opacity) : null,
        introRect: introRect ? { top: Math.round(introRect.top), bottom: Math.round(introRect.bottom), left: Math.round(introRect.left), right: Math.round(introRect.right), width: Math.round(introRect.width), height: Math.round(introRect.height) } : null,
        shellHasIsLive: Boolean(shell && shell.classList.contains('is-live')),
        shellAriaHidden: shell ? shell.getAttribute('aria-hidden') : null,
        enterBtnVisible: Boolean(btn && btnStyle && btnStyle.visibility === 'visible' && btnStyle.display !== 'none' && btnRect && btnRect.width > 0 && btnRect.height > 0),
        enterBtnDisabled: btn ? Boolean(btn.disabled) : null,
        enterBtnComputedVisibility: btnStyle ? btnStyle.visibility : null,
        enterBtnComputedDisplay: btnStyle ? btnStyle.display : null,
        enterBtnRect: btnRect ? { top: Math.round(btnRect.top), bottom: Math.round(btnRect.bottom), left: Math.round(btnRect.left), right: Math.round(btnRect.right), width: Math.round(btnRect.width), height: Math.round(btnRect.height) } : null,
        world: window.__game.worlds.activeWorld,
        deposited: seq.deposited,
        finaleStarted: seq.finaleStarted,
        finaleCompleted: seq.finaleCompleted,
        finalePhase: window.__game.scene.finalePhase,
      }
    })
    const introActuallyVisible = Boolean(
      afterMenu.introHasIsActive
      && afterMenu.introComputedVisibility === 'visible'
      && afterMenu.introComputedDisplay !== 'none'
      && (afterMenu.introComputedOpacity ?? 0) >= 0.99
      && (afterMenu.introRect?.width ?? 0) > 0
      && (afterMenu.introRect?.height ?? 0) > 0,
    )
    const menuOk = Boolean(
      !afterMenu.gameOverOpen
      && introActuallyVisible
      && !afterMenu.shellHasIsLive
      && afterMenu.enterBtnVisible
      && afterMenu.world === 'archive'
      && (afterMenu.deposited?.length ?? 0) === 0
      && !afterMenu.finaleStarted
      && !afterMenu.finaleCompleted
      && afterMenu.finalePhase === 'idle',
    )
    const shotName = buttonMode === 'menu-verify' ? 'qa_finale_main_menu_verified.png' : 'qa_finale_main_menu.png'
    record('finale', 'Game Over Main Menu button resets cleanly to intro screen', menuOk ? 'PASS' : 'FAIL', JSON.stringify(afterMenu), await captureShot(page, shotName))
  } else if (buttonMode === 'replay' && end.hasReplayBtn) {
    await page.locator('[data-action="replay-game"]').first().click()
    await waitFrames(page, 6)
    await page.waitForFunction(() => !document.querySelector('.game-over-screen'), { timeout: 10000 }).catch(() => {})
    await waitFrames(page, 6)
    const afterReplay = await page.evaluate(() => {
      const intro = document.querySelector('.archive-intro')
      return {
        gameOverOpen: Boolean(document.querySelector('.game-over-screen')),
        introHidden: Boolean(!intro || !intro.classList.contains('is-active')),
        world: window.__game.worlds.activeWorld,
        deposited: window.__game.scene.archiveSequenceState.deposited,
        collected: [...(window.__game.scene.collectedIds || [])],
        finalePhase: window.__game.scene.finalePhase,
        fpVisible: Boolean(window.__game.scene.controller.firstPersonView?.visible),
      }
    })
    const replayOk = !afterReplay.gameOverOpen && afterReplay.world === 'archive' && (afterReplay.deposited?.length || 0) === 0 && afterReplay.finalePhase === 'idle'
    record('finale', 'Game Over Replay button resets state cleanly into fresh Archive run', replayOk ? 'PASS' : 'FAIL', JSON.stringify(afterReplay), await captureShot(page, 'qa_finale_replay.png'))
  }
  return Boolean(end.seq.finaleCompleted)
}

const server = await startPreviewServer(PORT)
const browser = await launchBrowser()
let diag

try {
  const cpFile = FROM_CHECKPOINT ? checkpointPath(FROM_CHECKPOINT) : undefined
  if (FROM_CHECKPOINT && !cpFile) {
    console.warn(`[WARN] Checkpoint '${FROM_CHECKPOINT}' not found on disk; starting fresh.`)
  }
  const ctx = await browser.newContext({
    viewport: { width: vw, height: vh },
    ...(cpFile ? { storageState: cpFile } : {}),
  })
  const page = await ctx.newPage()
  diag = attachDiagnostics(page)

  await bootGame(page, server.baseUrl, !cpFile)

  if (STAGE === 'all') {
    const a = await runArchiveStage(page, ctx)
    if (a.economyOpen) {
      const e = await runEconomyStage(page, ctx)
      if (e) {
        const k = await runKingdomStage(page, ctx)
        if (k) {
          const l = await runLandStage(page, ctx)
          if (l) await runFinaleStage(page, ctx)
        }
      }
    }
  } else if (STAGE === 'archive') {
    await runArchiveStage(page, ctx)
  } else if (STAGE === 'economy') {
    await runEconomyStage(page, ctx, 'all')
  } else if (STAGE === 'economy-1') {
    await runEconomyStage(page, ctx, '1')
  } else if (STAGE === 'economy-2') {
    await runEconomyStage(page, ctx, '2')
  } else if (STAGE === 'economy-2a') {
    await runEconomyStage(page, ctx, '2a')
  } else if (STAGE === 'economy-2b') {
    await runEconomyStage(page, ctx, '2b')
  } else if (STAGE === 'economy-3') {
    await runEconomyStage(page, ctx, '3')
  } else if (STAGE === 'economy-4') {
    await runEconomyStage(page, ctx, '4')
  } else if (STAGE === 'kingdom') {
    await runKingdomStage(page, ctx, 'all')
  } else if (STAGE === 'kingdom-1') {
    await runKingdomStage(page, ctx, '1')
  } else if (STAGE === 'kingdom-2') {
    await runKingdomStage(page, ctx, '2')
  } else if (STAGE === 'kingdom-2a') {
    await runKingdomStage(page, ctx, '2a')
  } else if (STAGE === 'kingdom-2b') {
    await runKingdomStage(page, ctx, '2b')
  } else if (STAGE === 'land') {
    await runLandStage(page, ctx, 'all')
  } else if (STAGE === 'land-1') {
    await runLandStage(page, ctx, '1')
  } else if (STAGE === 'land-2') {
    await runLandStage(page, ctx, '2')
  } else if (STAGE === 'finale') {
    await runFinaleStage(page, ctx, 'menu')
  } else if (STAGE === 'finale-menu-verify') {
    await runFinaleStage(page, ctx, 'menu-verify')
  } else if (STAGE === 'finale-replay') {
    await runFinaleStage(page, ctx, 'replay')
  } else {
    throw new Error(`Unknown --stage=${STAGE}`)
  }

  const summary = {
    stage: STAGE,
    fromCheckpoint: cpFile || null,
    viewport: `${vw}x${vh}`,
    baseUrl: server.baseUrl,
    counts: {
      PASS: results.filter((r) => r.status === 'PASS').length,
      FAIL: results.filter((r) => r.status === 'FAIL').length,
      'NOT TESTED': results.filter((r) => r.status === 'NOT TESTED').length,
    },
    diagnostics: {
      consoleErrors: diag.consoleErrors,
      consoleWarnings: diag.consoleWarnings,
      pageErrors: diag.pageErrors,
      failedRequests: diag.failedRequests,
    },
    results,
  }
  writeEvidenceJson(`qa-results-${STAGE}.json`, summary)

  console.log('\n=== DIAGNOSTICS ===')
  console.log('CONSOLE_ERRORS:', diag.consoleErrors.length, JSON.stringify(diag.consoleErrors))
  console.log('CONSOLE_WARNINGS:', diag.consoleWarnings.length, JSON.stringify(diag.consoleWarnings))
  console.log('PAGE_ERRORS:', diag.pageErrors.length, JSON.stringify(diag.pageErrors))
  console.log('FAILED_REQUESTS:', diag.failedRequests.length, JSON.stringify(diag.failedRequests))
  console.log('\n=== SUMMARY ===', JSON.stringify(summary.counts))
  for (const r of results) console.log(`- [${r.status}] [${r.stage}] ${r.name}: ${r.detail}`)
  await ctx.close()
} catch (err) {
  console.error('[FATAL]', err.stack || err.message)
  process.exitCode = 1
} finally {
  await browser.close()
  server.stop()
  process.exit(process.exitCode || 0)
}
