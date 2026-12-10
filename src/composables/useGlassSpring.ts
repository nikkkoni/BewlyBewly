// Idle-free damped harmonic oscillator and interaction helpers adapted from
// bilalgursen/liquid-glass v3.2.11 (MIT). Cancels rAF immediately on settle
// and snaps without motion when prefers-reduced-motion is active.

import type { CSSProperties, MaybeRefOrGetter, Ref } from 'vue'
import { computed, getCurrentScope, onScopeDispose, ref, toValue, watch } from 'vue'

import type { GlassSympathyOffset } from '~/utils/glassNeighbors'
import {
  bindGlassMotionSympathy,
  hasNearbyMeltPeer,
  updateGlassDragCohesion,
} from '~/utils/glassNeighbors'
import { clamp } from '~/utils/liquidGlassOptics'

export interface GlassSpringConfig {
  omega: number
  zeta: number
}

export interface GlassSpringState {
  value: number
  velocity: number
}

export const GLASS_SPRINGS = {
  press: { omega: 16, zeta: 0.6 },
  hoverX: { omega: 17, zeta: 0.42 },
  hoverY: { omega: 12, zeta: 0.34 },
  slide: { omega: 14, zeta: 0.75 },
  drag: { omega: 38, zeta: 0.92 },
  pullRelease: { omega: 20, zeta: 0.44 },
  light: { omega: 18, zeta: 0.85 },
} as const satisfies Record<string, GlassSpringConfig>

export const BASE_RIM_ANGLE = 135
export const MAX_RIM_LEAN_DEG = 42

const MAX_DT = 1 / 30
const GLOW_SPRING: GlassSpringConfig = { omega: 12, zeta: 0.9 }
const HOVER_GLOW_LEVEL = 0.42
const COHESION_MAX_PULL_PX = 14
const PRESS_LIGHT_RISE_MS = 220
const PRESS_LIGHT_FADE_MS = 380
const REST_LIGHT_X = 22
const REST_LIGHT_Y = 8

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function isCoarsePointer(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
}

/**
 * Rotate the 135deg diagonal Fresnel rim up to +/-42deg leaning 40% toward
 * pointer position expressed as percentages in [0, 100] across the glass box.
 */
export function computeRimAngle(rawXPercent: number, rawYPercent: number): number {
  const dx = clamp((rawXPercent - 50) / 50, -1, 1)
  const dy = clamp((rawYPercent - 50) / 50, -1, 1)
  const radial = Math.min(1, Math.hypot(dx, dy))
  if (radial <= 1e-4)
    return BASE_RIM_ANGLE
  const pointerAngle = (Math.atan2(dx, -dy) * 180) / Math.PI + 180
  const shortestDelta = ((pointerAngle - BASE_RIM_ANGLE + 540) % 360) - 180
  const lean = clamp(shortestDelta * 0.4 * radial, -MAX_RIM_LEAN_DEG, MAX_RIM_LEAN_DEG)
  return Math.round((BASE_RIM_ANGLE + lean) * 2) / 2
}

/** Advance a 1D damped harmonic oscillator analytically over dt seconds (clamped to 1/30s). */
export function stepSpring(
  state: GlassSpringState,
  target: number,
  config: GlassSpringConfig,
  dt: number,
): GlassSpringState & { settled: boolean } {
  const h = clamp(dt, 0, MAX_DT)
  const { omega, zeta } = config
  const x0 = state.value - target
  const v0 = state.velocity
  const scale = Math.max(1, Math.abs(target))

  if (omega <= 0 || h === 0) {
    const settled = Math.abs(x0) < 5e-4 * scale && Math.abs(v0) < 0.005 * scale
    return settled
      ? { value: target, velocity: 0, settled: true }
      : { value: state.value, velocity: v0, settled: false }
  }

  let x: number
  let v: number

  if (zeta < 1 - 1e-4) {
    const wd = omega * Math.sqrt(1 - zeta * zeta)
    const decay = Math.exp(-zeta * omega * h)
    const cos = Math.cos(wd * h)
    const sin = Math.sin(wd * h)
    const c = (v0 + zeta * omega * x0) / wd
    x = decay * (x0 * cos + c * sin)
    v = decay * ((c * wd - x0 * zeta * omega) * cos - (x0 * wd + c * zeta * omega) * sin)
  }
  else if (zeta <= 1 + 1e-4) {
    const decay = Math.exp(-omega * h)
    const c = v0 + omega * x0
    x = decay * (x0 + c * h)
    v = decay * (c - omega * (x0 + c * h))
  }
  else {
    const root = omega * Math.sqrt(zeta * zeta - 1)
    const r1 = -zeta * omega + root
    const r2 = -zeta * omega - root
    const c1 = (v0 - r2 * x0) / (r1 - r2)
    const c2 = x0 - c1
    const e1 = Math.exp(r1 * h)
    const e2 = Math.exp(r2 * h)
    x = c1 * e1 + c2 * e2
    v = c1 * r1 * e1 + c2 * r2 * e2
  }

  if (Math.abs(x) < 5e-4 * scale && Math.abs(v) < 0.005 * scale)
    return { value: target, velocity: 0, settled: true }

  return { value: target + x, velocity: v, settled: false }
}

function registerDispose(fn: () => void) {
  if (getCurrentScope())
    onScopeDispose(fn)
}

export function useGlassSpring(initial: number, config: GlassSpringConfig) {
  const value = ref(initial)
  const target = ref(initial)
  const settled = ref(true)
  let velocity = 0
  let frame = 0
  let lastTime = 0

  function stop() {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    lastTime = 0
  }

  function snap(next: number) {
    stop()
    target.value = next
    value.value = next
    velocity = 0
    settled.value = true
  }

  function tick(now: number) {
    frame = 0
    const dt = lastTime ? (now - lastTime) / 1000 : 1 / 60
    lastTime = now
    const result = stepSpring({ value: value.value, velocity }, target.value, config, dt)
    value.value = result.value
    velocity = result.velocity
    settled.value = result.settled
    if (!result.settled)
      frame = requestAnimationFrame(tick)
    else
      lastTime = 0
  }

  function ensureRunning() {
    if (!frame) {
      settled.value = false
      lastTime = 0
      frame = requestAnimationFrame(tick)
    }
  }

  function setTarget(next: number) {
    target.value = next
    if (prefersReducedMotion()) {
      snap(next)
      return
    }
    if (value.value === next && velocity === 0) {
      settled.value = true
      return
    }
    ensureRunning()
  }

  function impulse(deltaVelocity: number) {
    if (prefersReducedMotion())
      return
    velocity += deltaVelocity
    ensureRunning()
  }

  registerDispose(stop)

  return { value, target, settled, setTarget, snap, impulse, stop }
}

export interface UseGlassMotionOptions {
  pressScale?: number
  hoverScale?: number
  maxGrowPx?: number
  hoverWobble?: number
  pull?: boolean
  cohesion?: boolean
  pullResistance?: number
  maxPullPx?: number
  stretchMax?: number
  disabled?: MaybeRefOrGetter<boolean>
}

function rubberBandPull(delta: number, resistance: number, maxPullPx: number): number {
  if (maxPullPx <= 0 || resistance <= 0 || delta === 0)
    return 0
  return clamp((delta * resistance) / (1 + Math.abs(delta) / (maxPullPx * 2.5)), -maxPullPx, maxPullPx)
}

/**
 * Water-drop anisotropic hover wobble, elastic press bloom, asymptotic gel PULL
 * drag with area-preserving squash-and-stretch, and rotating cursor-leaning Fresnel
 * rim CSS variables. Emits `{}` at rest so idle elements stay zero-overhead.
 */
export function useGlassMotion(
  elRef: Ref<HTMLElement | null | undefined>,
  options: UseGlassMotionOptions = {},
) {
  const pressScale = options.pressScale ?? 1.08
  const hoverScale = options.hoverScale ?? 1.045
  const maxGrowPx = options.maxGrowPx ?? 6
  const hoverWobble = options.hoverWobble ?? 0.032
  const pullEnabled = options.pull ?? true
  const cohesionEnabled = options.cohesion ?? pullEnabled
  const pullResistance = options.pullResistance ?? 0.55
  const maxPullPx = options.maxPullPx ?? 8
  const explicitStretchMax = options.stretchMax
  const defaultStretchMax = explicitStretchMax ?? 0.14
  const hoverSpan = Math.max(Math.abs(hoverScale - 1), 0.04)

  let pressState: GlassSpringState = { value: 0, velocity: 0 }
  let hoverXState: GlassSpringState = { value: 0, velocity: 0 }
  let hoverYState: GlassSpringState = { value: 0, velocity: 0 }
  let pullXState: GlassSpringState = { value: 0, velocity: 0 }
  let pullYState: GlassSpringState = { value: 0, velocity: 0 }
  let sympathyXState: GlassSpringState = { value: 0, velocity: 0 }
  let sympathyYState: GlassSpringState = { value: 0, velocity: 0 }
  let lightXState: GlassSpringState = { value: REST_LIGHT_X, velocity: 0 }
  let lightYState: GlassSpringState = { value: REST_LIGHT_Y, velocity: 0 }
  let rimAngleState: GlassSpringState = { value: BASE_RIM_ANGLE, velocity: 0 }
  let glowState: GlassSpringState = { value: 0, velocity: 0 }
  let sympathySxState: GlassSpringState = { value: 1, velocity: 0 }
  let sympathySyState: GlassSpringState = { value: 1, velocity: 0 }

  let pressTarget = 0
  let hoverTarget = 0
  let pullTargetX = 0
  let pullTargetY = 0
  let sympathyTx = 0
  let sympathyTy = 0
  let sympathySxTarget = 1
  let sympathySyTarget = 1
  let lightTargetX = REST_LIGHT_X
  let lightTargetY = REST_LIGHT_Y
  let rimAngleTarget = BASE_RIM_ANGLE
  let glowTarget = 0

  let activeMaxPullPx = maxPullPx
  let cohesionActive = false
  let dragDeltaX = 0
  let dragDeltaY = 0
  let recoilHandledInUpdate = false
  let pressOriginX = 0
  let pressOriginY = 0
  let lastMoveX = 0
  let lastMoveY = 0
  let lastMoveTime = 0
  let hasLastMove = false
  let pointerTracked = false
  let frame = 0
  let lastTime = 0

  const translateX = ref(0)
  const translateY = ref(0)
  const scaleX = ref(1)
  const scaleY = ref(1)
  const lightX = ref(REST_LIGHT_X)
  const lightY = ref(REST_LIGHT_Y)
  const rimAngle = ref(BASE_RIM_ANGLE)
  const hoverLevel = ref(0)
  const pressLevel = ref(0)
  const glowLevel = ref(0)
  const isActive = ref(false)
  const hovered = ref(false)
  const pressed = ref(false)
  const pulling = ref(false)

  const style = computed<CSSProperties>(() => {
    if (!isActive.value)
      return {}
    return {
      'transform': `translate3d(${translateX.value.toFixed(2)}px, ${translateY.value.toFixed(2)}px, 0) scale(${scaleX.value.toFixed(4)}, ${scaleY.value.toFixed(4)})`,
      '--lens-light-x': `${lightX.value.toFixed(1)}%`,
      '--lens-light-y': `${lightY.value.toFixed(1)}%`,
      '--lens-rim-angle': `${rimAngle.value.toFixed(1)}deg`,
      '--lens-hover': hoverLevel.value.toFixed(3),
      '--lens-press': pressLevel.value.toFixed(3),
      '--lens-glow': glowLevel.value.toFixed(3),
    } as CSSProperties
  })

  function stop() {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    lastTime = 0
  }

  function detachWindowDrag() {
    if (!pointerTracked || typeof window === 'undefined')
      return
    pointerTracked = false
    window.removeEventListener('pointermove', onWindowPointerMove)
    window.removeEventListener('pointerup', onWindowPointerUp)
    window.removeEventListener('pointercancel', onWindowPointerUp)
  }

  function syncGlowTarget() {
    glowTarget = pressed.value ? 1 : hovered.value ? HOVER_GLOW_LEVEL : 0
  }

  function releaseCohesionSilently(targetEl: HTMLElement | null | undefined) {
    if (!cohesionActive || !targetEl) {
      cohesionActive = false
      return
    }
    cohesionActive = false
    recoilHandledInUpdate = true
    updateGlassDragCohesion(targetEl, false)
  }

  function syncCohesion(active: boolean, pointerState?: { dx: number, dy: number }) {
    if (!cohesionEnabled)
      return
    const el = elRef.value
    if (!el || (!active && !cohesionActive))
      return
    cohesionActive = active
    recoilHandledInUpdate = false
    const result = updateGlassDragCohesion(el, active, pointerState)
    if (result.snappedApart && !recoilHandledInUpdate)
      triggerRecoil(result.recoilX, result.recoilY)
  }

  function reset() {
    stop()
    detachWindowDrag()
    releaseCohesionSilently(elRef.value)
    pressState = { value: 0, velocity: 0 }
    hoverXState = { value: 0, velocity: 0 }
    hoverYState = { value: 0, velocity: 0 }
    pullXState = { value: 0, velocity: 0 }
    pullYState = { value: 0, velocity: 0 }
    sympathyXState = { value: 0, velocity: 0 }
    sympathyYState = { value: 0, velocity: 0 }
    lightXState = { value: REST_LIGHT_X, velocity: 0 }
    lightYState = { value: REST_LIGHT_Y, velocity: 0 }
    rimAngleState = { value: BASE_RIM_ANGLE, velocity: 0 }
    glowState = { value: 0, velocity: 0 }
    sympathySxState = { value: 1, velocity: 0 }
    sympathySyState = { value: 1, velocity: 0 }
    pressTarget = 0
    hoverTarget = 0
    pullTargetX = 0
    pullTargetY = 0
    sympathyTx = 0
    sympathyTy = 0
    sympathySxTarget = 1
    sympathySyTarget = 1
    lightTargetX = REST_LIGHT_X
    lightTargetY = REST_LIGHT_Y
    rimAngleTarget = BASE_RIM_ANGLE
    glowTarget = 0
    activeMaxPullPx = maxPullPx
    dragDeltaX = 0
    dragDeltaY = 0
    hasLastMove = false
    translateX.value = 0
    translateY.value = 0
    scaleX.value = 1
    scaleY.value = 1
    lightX.value = REST_LIGHT_X
    lightY.value = REST_LIGHT_Y
    rimAngle.value = BASE_RIM_ANGLE
    hoverLevel.value = 0
    pressLevel.value = 0
    glowLevel.value = 0
    hovered.value = false
    pressed.value = false
    pulling.value = false
    isActive.value = false
  }

  function updatePointerLight(clientX: number, clientY: number) {
    const el = elRef.value
    if (!el || !Number.isFinite(clientX) || !Number.isFinite(clientY))
      return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height)
      return
    const rawX = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100)
    const rawY = clamp(((clientY - rect.top) / rect.height) * 100, 0, 100)
    lightTargetX = REST_LIGHT_X + (rawX - REST_LIGHT_X) * 0.4
    lightTargetY = REST_LIGHT_Y + (rawY - REST_LIGHT_Y) * 0.4
    rimAngleTarget = computeRimAngle(rawX, rawY)
  }

  function resetLightTargets() {
    lightTargetX = REST_LIGHT_X
    lightTargetY = REST_LIGHT_Y
    rimAngleTarget = BASE_RIM_ANGLE
  }

  function applyState() {
    const el = elRef.value
    const width = el?.offsetWidth || 80
    const height = el?.offsetHeight || 40
    const minSide = Math.min(width, height)
    const capX = 1 + maxGrowPx / Math.max(width, 1)
    const capY = 1 + maxGrowPx / Math.max(height, 1)
    const hoverDeltaX = hoverXState.value * (hoverScale - 1)
    const hoverDeltaY = hoverYState.value * (hoverScale - 1)
    const pressMix = 1 - clamp(pressState.value, 0, 1) * 0.55
    const pressDelta = pressState.value * (pressScale - 1)
    const baseScaleX = clamp(1 + hoverDeltaX * pressMix + pressDelta, 0.88, capX)
    const baseScaleY = clamp(1 + hoverDeltaY * pressMix + pressDelta, 0.88, capY)

    const effectiveStretch = explicitStretchMax ?? (minSide <= 52 ? Math.max(defaultStretchMax, 0.18) : defaultStretchMax)
    const pullSpan = Math.max(activeMaxPullPx, maxPullPx)
    const normX = pullSpan > 0 ? clamp(Math.abs(pullXState.value) / pullSpan, 0, 1.35) : 0
    const normY = pullSpan > 0 ? clamp(Math.abs(pullYState.value) / pullSpan, 0, 1.35) : 0
    const kx = normX * effectiveStretch
    const ky = normY * effectiveStretch
    const stretchX = (1 + kx) / Math.sqrt(1 + ky)
    const stretchY = (1 + ky) / Math.sqrt(1 + kx)

    translateX.value = pullXState.value + sympathyXState.value
    translateY.value = pullYState.value + sympathyYState.value
    scaleX.value = clamp(baseScaleX * stretchX * sympathySxState.value, 0.84, capX + effectiveStretch)
    scaleY.value = clamp(baseScaleY * stretchY * sympathySyState.value, 0.84, capY + effectiveStretch)
    lightX.value = lightXState.value
    lightY.value = lightYState.value
    rimAngle.value = rimAngleState.value
    hoverLevel.value = clamp((hoverXState.value + hoverYState.value) * 0.5, 0, 1)
    pressLevel.value = clamp(pressState.value, 0, 1)
    glowLevel.value = clamp(glowState.value, 0, 1)

    const displaced = Math.abs(translateX.value) > 0.02
      || Math.abs(translateY.value) > 0.02
      || Math.abs(scaleX.value - 1) > 0.0004
      || Math.abs(scaleY.value - 1) > 0.0004
      || Math.abs(rimAngle.value - BASE_RIM_ANGLE) > 0.08
      || hoverLevel.value > 0.002
      || pressLevel.value > 0.002
      || glowLevel.value > 0.002
    isActive.value = displaced || hovered.value || pressed.value || pulling.value
  }

  function tick(now: number) {
    frame = 0
    const dt = lastTime ? (now - lastTime) / 1000 : 1 / 60
    lastTime = now
    const hasSympathy = sympathyTx !== 0 || sympathyTy !== 0 || sympathySxTarget !== 1 || sympathySyTarget !== 1
    const pullSpring = pressed.value ? GLASS_SPRINGS.drag : GLASS_SPRINGS.pullRelease
    const sympathySpring = hasSympathy ? GLASS_SPRINGS.drag : GLASS_SPRINGS.pullRelease
    const targetSympathyX = pressed.value ? 0 : sympathyTx
    const targetSympathyY = pressed.value ? 0 : sympathyTy
    const p = stepSpring(pressState, pressTarget, GLASS_SPRINGS.press, dt)
    const hx = stepSpring(hoverXState, hoverTarget, GLASS_SPRINGS.hoverX, dt)
    const hy = stepSpring(hoverYState, hoverTarget, GLASS_SPRINGS.hoverY, dt)
    const px = stepSpring(pullXState, pullTargetX, pullSpring, dt)
    const py = stepSpring(pullYState, pullTargetY, pullSpring, dt)
    const symX = stepSpring(sympathyXState, targetSympathyX, sympathySpring, dt)
    const symY = stepSpring(sympathyYState, targetSympathyY, sympathySpring, dt)
    const lx = stepSpring(lightXState, lightTargetX, GLASS_SPRINGS.light, dt)
    const ly = stepSpring(lightYState, lightTargetY, GLASS_SPRINGS.light, dt)
    const ra = stepSpring(rimAngleState, rimAngleTarget, GLASS_SPRINGS.light, dt)
    const gl = stepSpring(glowState, glowTarget, GLOW_SPRING, dt)
    const sxS = stepSpring(sympathySxState, sympathySxTarget, sympathySpring, dt)
    const syS = stepSpring(sympathySyState, sympathySyTarget, sympathySpring, dt)

    pressState = { value: p.value, velocity: p.velocity }
    hoverXState = { value: hx.value, velocity: hx.velocity }
    hoverYState = { value: hy.value, velocity: hy.velocity }
    pullXState = { value: px.value, velocity: px.velocity }
    pullYState = { value: py.value, velocity: py.velocity }
    sympathyXState = { value: symX.value, velocity: symX.velocity }
    sympathyYState = { value: symY.value, velocity: symY.velocity }
    lightXState = { value: lx.value, velocity: lx.velocity }
    lightYState = { value: ly.value, velocity: ly.velocity }
    rimAngleState = { value: ra.value, velocity: ra.velocity }
    glowState = { value: gl.value, velocity: gl.velocity }
    sympathySxState = { value: sxS.value, velocity: sxS.velocity }
    sympathySyState = { value: syS.value, velocity: syS.velocity }

    applyState()
    if (cohesionActive && pressed.value && pulling.value)
      syncCohesion(true, { dx: dragDeltaX, dy: dragDeltaY })

    const allSettled = p.settled && hx.settled && hy.settled && px.settled && py.settled
      && symX.settled && symY.settled && lx.settled && ly.settled && ra.settled && gl.settled && sxS.settled && syS.settled
    if (!allSettled) {
      frame = requestAnimationFrame(tick)
    }
    else {
      lastTime = 0
      if (pressTarget === 0 && hoverTarget === 0 && pullTargetX === 0 && pullTargetY === 0 && glowTarget === 0 && !hasSympathy)
        isActive.value = false
    }
  }

  function kick() {
    if (toValue(options.disabled) || prefersReducedMotion()) {
      reset()
      return
    }
    if (!frame) {
      lastTime = 0
      frame = requestAnimationFrame(tick)
    }
  }

  function setSympathyOffset(offset: GlassSympathyOffset) {
    if (toValue(options.disabled) || prefersReducedMotion()) {
      sympathyTx = 0
      sympathyTy = 0
      sympathySxTarget = 1
      sympathySyTarget = 1
      return
    }
    const nextTx = clamp(offset.tx, -12, 12)
    const nextTy = clamp(offset.ty, -12, 12)
    const nextSx = clamp(offset.sx, 0.88, 1.12)
    const nextSy = clamp(offset.sy, 0.88, 1.12)
    if (
      Math.abs(nextTx - sympathyTx) < 1e-3
      && Math.abs(nextTy - sympathyTy) < 1e-3
      && Math.abs(nextSx - sympathySxTarget) < 1e-4
      && Math.abs(nextSy - sympathySyTarget) < 1e-4
    ) {
      return
    }
    sympathyTx = nextTx
    sympathyTy = nextTy
    sympathySxTarget = nextSx
    sympathySyTarget = nextSy
    kick()
  }

  function triggerRecoil(vx: number, vy: number) {
    if (toValue(options.disabled) || prefersReducedMotion())
      return
    const clampedVx = clamp(vx, -320, 320)
    const clampedVy = clamp(vy, -320, 320)
    pullXState.velocity += clampedVx
    pullYState.velocity += clampedVy
    const speed = Math.hypot(clampedVx, clampedVy)
    if (speed > 1) {
      const axisSign = Math.abs(clampedVx) >= Math.abs(clampedVy) ? 1 : -1
      const wobbleMag = clamp(speed / 120, 0.35, 1.8)
      const ratio = Math.max(hoverWobble, 0.028) / hoverSpan
      hoverXState.velocity += ratio * GLASS_SPRINGS.hoverX.omega * 1.65 * wobbleMag * axisSign
      hoverYState.velocity -= ratio * GLASS_SPRINGS.hoverY.omega * 1.45 * wobbleMag * axisSign
    }
    kick()
  }

  function onPointerEnter(event: PointerEvent) {
    if (event.pointerType === 'touch' || isCoarsePointer() || toValue(options.disabled))
      return
    hovered.value = true
    hoverTarget = 1
    syncGlowTarget()
    let axisSign = 1
    const rect = elRef.value?.getBoundingClientRect()
    if (rect && rect.width > 0 && rect.height > 0 && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      const nx = Math.abs((event.clientX - rect.left) / rect.width - 0.5)
      const ny = Math.abs((event.clientY - rect.top) / rect.height - 0.5)
      axisSign = ny > nx ? -1 : 1
    }
    if (hoverWobble > 0) {
      const ratio = hoverWobble / hoverSpan
      hoverXState.velocity += ratio * GLASS_SPRINGS.hoverX.omega * 1.45 * axisSign
      hoverYState.velocity -= ratio * GLASS_SPRINGS.hoverY.omega * 1.25 * axisSign
    }
    hasLastMove = Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
    lastMoveX = event.clientX
    lastMoveY = event.clientY
    lastMoveTime = performance.now()
    updatePointerLight(event.clientX, event.clientY)
    kick()
  }

  function onPointerMove(event: PointerEvent) {
    if (event.pointerType === 'touch' || isCoarsePointer() || toValue(options.disabled))
      return
    if (!hovered.value && !pressed.value) {
      hovered.value = true
      hoverTarget = 1
      syncGlowTarget()
    }
    const now = performance.now()
    if (hoverWobble > 0 && hasLastMove && !pressed.value) {
      const elapsed = Math.max(8, now - lastMoveTime)
      const speedX = Math.abs(event.clientX - lastMoveX) / elapsed
      const speedY = Math.abs(event.clientY - lastMoveY) / elapsed
      const deltaBias = clamp((speedX - speedY) * 0.35, -0.4, 0.4)
      if (Math.abs(deltaBias) > 0.04) {
        const ratio = hoverWobble / hoverSpan
        hoverXState.velocity += ratio * GLASS_SPRINGS.hoverX.omega * deltaBias
        hoverYState.velocity -= ratio * GLASS_SPRINGS.hoverY.omega * deltaBias * 0.8
      }
    }
    hasLastMove = true
    lastMoveX = event.clientX
    lastMoveY = event.clientY
    lastMoveTime = now
    updatePointerLight(event.clientX, event.clientY)
    kick()
  }

  function onPointerLeave() {
    hovered.value = false
    hoverTarget = 0
    syncGlowTarget()
    hasLastMove = false
    if (!pressed.value)
      resetLightTargets()
    kick()
  }

  function onWindowPointerMove(event: PointerEvent) {
    if (!pressed.value || toValue(options.disabled))
      return
    if (pullEnabled && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      const dx = event.clientX - pressOriginX
      const dy = event.clientY - pressOriginY
      const dist = Math.hypot(dx, dy)
      dragDeltaX = dx
      dragDeltaY = dy
      if (!pulling.value && dist > 1.5)
        pulling.value = true
      pullTargetX = rubberBandPull(dx, pullResistance, activeMaxPullPx)
      pullTargetY = rubberBandPull(dy, pullResistance, activeMaxPullPx)
      if (cohesionEnabled && dist >= 2)
        syncCohesion(true, { dx, dy })
    }
    if (event.pointerType !== 'touch' && !isCoarsePointer())
      updatePointerLight(event.clientX, event.clientY)
    kick()
  }

  function onWindowPointerUp() {
    detachWindowDrag()
    syncCohesion(false)
    activeMaxPullPx = maxPullPx
    dragDeltaX = 0
    dragDeltaY = 0
    if (!pressed.value && !pulling.value)
      return
    pressed.value = false
    pulling.value = false
    pressTarget = 0
    pullTargetX = 0
    pullTargetY = 0
    syncGlowTarget()
    if (!hovered.value)
      resetLightTargets()
    kick()
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse')
      return
    if (toValue(options.disabled))
      return
    pressed.value = true
    pulling.value = false
    pressTarget = 1
    syncGlowTarget()
    const el = elRef.value
    activeMaxPullPx = pullEnabled && cohesionEnabled && el && !prefersReducedMotion() && hasNearbyMeltPeer(el)
      ? Math.max(maxPullPx, COHESION_MAX_PULL_PX)
      : maxPullPx
    dragDeltaX = 0
    dragDeltaY = 0
    pressOriginX = Number.isFinite(event.clientX) ? event.clientX : 0
    pressOriginY = Number.isFinite(event.clientY) ? event.clientY : 0
    pullTargetX = 0
    pullTargetY = 0
    if (event.pointerType !== 'touch' && !isCoarsePointer())
      updatePointerLight(event.clientX, event.clientY)
    if (!pointerTracked && typeof window !== 'undefined' && !prefersReducedMotion()) {
      pointerTracked = true
      window.addEventListener('pointermove', onWindowPointerMove, { passive: true })
      window.addEventListener('pointerup', onWindowPointerUp, { passive: true })
      window.addEventListener('pointercancel', onWindowPointerUp, { passive: true })
    }
    kick()
  }

  const stopWatch = watch(
    () => [elRef.value, toValue(options.disabled)] as const,
    ([el, disabled], _, onCleanup) => {
      if (!el || disabled) {
        reset()
        return
      }
      const unbindSympathy = cohesionEnabled
        ? bindGlassMotionSympathy(el, {
          onSympathy: setSympathyOffset,
          onRecoil: (vx, vy) => {
            recoilHandledInUpdate = true
            triggerRecoil(vx, vy)
          },
        })
        : undefined
      el.addEventListener('pointerenter', onPointerEnter, { passive: true })
      el.addEventListener('pointermove', onPointerMove, { passive: true })
      el.addEventListener('pointerleave', onPointerLeave, { passive: true })
      el.addEventListener('pointerdown', onPointerDown, { passive: true })
      el.addEventListener('pointerup', onWindowPointerUp, { passive: true })
      el.addEventListener('pointercancel', onWindowPointerUp, { passive: true })
      onCleanup(() => {
        detachWindowDrag()
        releaseCohesionSilently(el)
        unbindSympathy?.()
        el.removeEventListener('pointerenter', onPointerEnter)
        el.removeEventListener('pointermove', onPointerMove)
        el.removeEventListener('pointerleave', onPointerLeave)
        el.removeEventListener('pointerdown', onPointerDown)
        el.removeEventListener('pointerup', onWindowPointerUp)
        el.removeEventListener('pointercancel', onWindowPointerUp)
      })
    },
    { immediate: true },
  )

  registerDispose(() => {
    stopWatch()
    reset()
  })

  return {
    style,
    active: isActive,
    hovered,
    pressed,
    pulling,
    glow: glowLevel,
    setSympathyOffset,
    triggerRecoil,
    reset,
  }
}

export interface UseGlassPressLightOptions {
  riseMs?: number
  fadeMs?: number
  disabled?: MaybeRefOrGetter<boolean>
}

/** Radial white press illumination (220ms rise / 380ms fade, radius clamped 36-180px). */
export function useGlassPressLight(
  elRef: Ref<HTMLElement | null | undefined>,
  options: UseGlassPressLightOptions = {},
) {
  const riseMs = options.riseMs ?? PRESS_LIGHT_RISE_MS
  const fadeMs = options.fadeMs ?? PRESS_LIGHT_FADE_MS

  const x = ref(50)
  const y = ref(50)
  const radius = ref(96)
  const opacity = ref(0)
  const active = computed(() => opacity.value > 0.001)

  let phase: 'idle' | 'rising' | 'held' | 'fading' = 'idle'
  let phaseStart = 0
  let startOpacity = 0
  let releaseQueued = false
  let frame = 0

  const style = computed<Record<string, string>>(() => ({
    '--lens-press-x': `${x.value.toFixed(1)}px`,
    '--lens-press-y': `${y.value.toFixed(1)}px`,
    '--lens-press-radius': `${radius.value.toFixed(1)}px`,
    '--lens-press-opacity': opacity.value.toFixed(3),
  }))

  function stop() {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }

  function reset() {
    stop()
    phase = 'idle'
    releaseQueued = false
    opacity.value = 0
  }

  function step(now: number) {
    frame = 0
    if (phase === 'rising') {
      const progress = clamp((now - phaseStart) / riseMs, 0, 1)
      const eased = 1 - (1 - progress) ** 3
      opacity.value = startOpacity + (1 - startOpacity) * eased
      if (progress < 1) {
        frame = requestAnimationFrame(step)
      }
      else if (releaseQueued) {
        phase = 'fading'
        phaseStart = now
        startOpacity = 1
        releaseQueued = false
        frame = requestAnimationFrame(step)
      }
      else {
        phase = 'held'
      }
    }
    else if (phase === 'fading') {
      const progress = clamp((now - phaseStart) / fadeMs, 0, 1)
      const eased = 1 - (1 - progress) ** 2
      opacity.value = startOpacity * (1 - eased)
      if (progress < 1) {
        frame = requestAnimationFrame(step)
      }
      else {
        phase = 'idle'
        opacity.value = 0
      }
    }
  }

  function trigger(clientX: number, clientY: number) {
    const el = elRef.value
    if (!el || toValue(options.disabled) || prefersReducedMotion())
      return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height)
      return
    x.value = clamp(clientX - rect.left, 0, rect.width)
    y.value = clamp(clientY - rect.top, 0, rect.height)
    radius.value = clamp(0.9 * Math.max(rect.width, rect.height), 36, 180)
    phase = 'rising'
    phaseStart = performance.now()
    startOpacity = opacity.value
    releaseQueued = false
    if (!frame)
      frame = requestAnimationFrame(step)
  }

  function release() {
    if (phase === 'idle' || phase === 'fading')
      return
    if (phase === 'rising' && opacity.value < 0.72) {
      releaseQueued = true
      return
    }
    phase = 'fading'
    phaseStart = performance.now()
    startOpacity = opacity.value
    if (!frame)
      frame = requestAnimationFrame(step)
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 && event.pointerType === 'mouse')
      return
    trigger(event.clientX, event.clientY)
  }

  const stopWatch = watch(
    () => [elRef.value, toValue(options.disabled)] as const,
    ([el, disabled], _, onCleanup) => {
      if (!el || disabled) {
        reset()
        return
      }
      el.addEventListener('pointerdown', onPointerDown, { passive: true })
      el.addEventListener('pointerup', release, { passive: true })
      el.addEventListener('pointercancel', release, { passive: true })
      el.addEventListener('pointerleave', release, { passive: true })
      onCleanup(() => {
        el.removeEventListener('pointerdown', onPointerDown)
        el.removeEventListener('pointerup', release)
        el.removeEventListener('pointercancel', release)
        el.removeEventListener('pointerleave', release)
      })
    },
    { immediate: true },
  )

  registerDispose(() => {
    stopWatch()
    reset()
  })

  return { style, active, opacity, trigger, release, reset }
}

export interface UseSlidingGlassLensOptions {
  maxStretchX?: number
  maxStretchY?: number
  padding?: number
  followHover?: boolean
  itemSelector?: string
  hideWhenIdle?: boolean
}

/**
 * Track an active segmented/tab child (and optionally hovered menu rows) via
 * GLASS_SPRINGS.slide with lively bounded droplet elongation mid-flight.
 */
export function useSlidingGlassLens(
  containerRef: Ref<HTMLElement | null | undefined>,
  activeSelector: string,
  options: UseSlidingGlassLensOptions = {},
) {
  const maxStretchX = options.maxStretchX ?? 0.14
  const maxStretchY = options.maxStretchY ?? 0.24
  const explicitPadding = options.padding
  const followHover = options.followHover ?? false
  const hoverSelector = options.itemSelector || activeSelector
  const hideWhenIdle = options.hideWhenIdle ?? false

  let xState: GlassSpringState = { value: 0, velocity: 0 }
  let yState: GlassSpringState = { value: 0, velocity: 0 }
  let wState: GlassSpringState = { value: 0, velocity: 0 }
  let hState: GlassSpringState = { value: 0, velocity: 0 }
  let targetX = 0
  let targetY = 0
  let targetW = 0
  let targetH = 0
  let hoveredEl: HTMLElement | null = null
  let frame = 0
  let lastTime = 0

  const ready = ref(false)
  const visible = ref(false)
  const hovered = ref(false)
  const moving = ref(false)
  const box = ref({ x: 0, y: 0, width: 0, height: 0 })

  const style = computed<CSSProperties>(() => {
    if (!ready.value || box.value.width <= 0 || box.value.height <= 0)
      return { opacity: 0, pointerEvents: 'none' }
    return {
      transform: `translate3d(${box.value.x.toFixed(2)}px, ${box.value.y.toFixed(2)}px, 0)`,
      width: `${box.value.width.toFixed(2)}px`,
      height: `${box.value.height.toFixed(2)}px`,
      opacity: visible.value ? 1 : 0,
      pointerEvents: 'none',
    }
  })

  function stop() {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    lastTime = 0
  }

  function resolvePadding(container: HTMLElement | null | undefined) {
    if (explicitPadding !== undefined)
      return { left: explicitPadding, right: explicitPadding, top: explicitPadding, bottom: explicitPadding }
    if (!container || typeof getComputedStyle !== 'function')
      return { left: 0, right: 0, top: 0, bottom: 0 }
    const css = getComputedStyle(container)
    return {
      left: Number.parseFloat(css.paddingLeft) || 0,
      right: Number.parseFloat(css.paddingRight) || 0,
      top: Number.parseFloat(css.paddingTop) || 0,
      bottom: Number.parseFloat(css.paddingBottom) || 0,
    }
  }

  function publish(withStretch: boolean) {
    const container = containerRef.value
    const pad = resolvePadding(container)
    const extentW = container ? Math.max(container.clientWidth, container.scrollWidth) : wState.value
    const extentH = container ? Math.max(container.clientHeight, container.scrollHeight) : hState.value
    const maxW = container ? Math.max(0, extentW - pad.left - pad.right) : wState.value
    const maxH = container ? Math.max(0, extentH - pad.top - pad.bottom) : hState.value
    let stretchX = 0
    let stretchY = 0
    if (withStretch) {
      const speedX = Math.abs(xState.velocity)
      const speedY = Math.abs(yState.velocity)
      const motionX = clamp(speedX / 1100, 0, 1)
      const motionY = clamp(speedY / 1100, 0, 1)
      stretchX = motionX * maxStretchX + motionY * maxStretchY
      stretchY = motionX * maxStretchY + motionY * maxStretchX
    }
    const width = clamp(wState.value * (1 + stretchX), 0, maxW || wState.value)
    const height = clamp(hState.value * (1 + stretchY), 0, maxH || hState.value)
    const cx = xState.value + wState.value / 2
    const cy = yState.value + hState.value / 2
    const x = container ? clamp(cx - width / 2, pad.left, Math.max(pad.left, extentW - pad.right - width)) : cx - width / 2
    const y = container ? clamp(cy - height / 2, pad.top, Math.max(pad.top, extentH - pad.bottom - height)) : cy - height / 2
    box.value = { x, y, width, height }
  }

  function tick(now: number) {
    frame = 0
    const dt = lastTime ? (now - lastTime) / 1000 : 1 / 60
    lastTime = now
    const nx = stepSpring(xState, targetX, GLASS_SPRINGS.slide, dt)
    const ny = stepSpring(yState, targetY, GLASS_SPRINGS.slide, dt)
    const nw = stepSpring(wState, targetW, GLASS_SPRINGS.slide, dt)
    const nh = stepSpring(hState, targetH, GLASS_SPRINGS.slide, dt)
    xState = { value: nx.value, velocity: nx.velocity }
    yState = { value: ny.value, velocity: ny.velocity }
    wState = { value: nw.value, velocity: nw.velocity }
    hState = { value: nh.value, velocity: nh.velocity }
    const allSettled = nx.settled && ny.settled && nw.settled && nh.settled
    moving.value = !allSettled
    publish(!allSettled)
    if (!allSettled)
      frame = requestAnimationFrame(tick)
    else
      lastTime = 0
  }

  function update(immediate = false) {
    const container = containerRef.value
    if (!container) {
      stop()
      ready.value = false
      visible.value = false
      moving.value = false
      return
    }
    const activeHover = followHover && hoveredEl && container.contains(hoveredEl) ? hoveredEl : null
    const activeEl = activeHover
      ?? (followHover && hideWhenIdle ? null : (activeSelector ? container.querySelector<HTMLElement>(activeSelector) : null))
    if (!activeEl) {
      stop()
      visible.value = false
      if (!hideWhenIdle)
        ready.value = false
      moving.value = false
      return
    }
    const containerRect = container.getBoundingClientRect()
    const activeRect = activeEl.getBoundingClientRect()
    if (!activeRect.width || !activeRect.height)
      return

    targetX = activeRect.left - containerRect.left + container.scrollLeft
    targetY = activeRect.top - containerRect.top + container.scrollTop
    targetW = activeRect.width
    targetH = activeRect.height

    const snapIn = !ready.value || !visible.value || immediate || prefersReducedMotion()
    if (snapIn) {
      stop()
      xState = { value: targetX, velocity: 0 }
      yState = { value: targetY, velocity: 0 }
      wState = { value: targetW, velocity: 0 }
      hState = { value: targetH, velocity: 0 }
      ready.value = true
      visible.value = true
      moving.value = false
      publish(false)
      return
    }

    visible.value = true
    if (!frame) {
      moving.value = true
      lastTime = 0
      frame = requestAnimationFrame(tick)
    }
  }

  function onPointerOver(event: PointerEvent) {
    if (!followHover || !hoverSelector || event.pointerType === 'touch' || isCoarsePointer())
      return
    const container = containerRef.value
    const origin = (typeof event.composedPath === 'function' ? event.composedPath()[0] : event.target)
    if (!container || !(origin instanceof Element))
      return
    const match = origin.closest<HTMLElement>(hoverSelector)
    const next = match && container.contains(match) ? match : null
    if (next === hoveredEl)
      return
    hoveredEl = next
    hovered.value = Boolean(next)
    update(false)
  }

  function onPointerLeave() {
    if (!followHover)
      return
    hoveredEl = null
    hovered.value = false
    update(false)
  }

  const stopWatch = watch(containerRef, (container, _, onCleanup) => {
    hoveredEl = null
    hovered.value = false
    if (!container) {
      stop()
      ready.value = false
      visible.value = false
      return
    }
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => update(true)) : undefined
    resize?.observe(container)
    const mutations = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => update(false))
      : undefined
    mutations?.observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-current', 'data-active'] })
    if (followHover) {
      container.addEventListener('pointerover', onPointerOver, { passive: true })
      container.addEventListener('pointerleave', onPointerLeave, { passive: true })
    }
    update(true)
    onCleanup(() => {
      resize?.disconnect()
      mutations?.disconnect()
      if (followHover) {
        container.removeEventListener('pointerover', onPointerOver)
        container.removeEventListener('pointerleave', onPointerLeave)
      }
    })
  }, { immediate: true, flush: 'post' })

  registerDispose(() => {
    stopWatch()
    stop()
  })

  return { style, ready, visible, hovered, moving, update }
}
