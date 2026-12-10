// Idle-free damped harmonic oscillator and interaction helpers adapted from
// bilalgursen/liquid-glass v3.2.11 (MIT). Cancels rAF immediately on settle
// and snaps without motion when prefers-reduced-motion is active.

import type { CSSProperties, MaybeRefOrGetter, Ref } from 'vue'
import { computed, getCurrentScope, onScopeDispose, ref, toValue, watch } from 'vue'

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
} as const satisfies Record<string, GlassSpringConfig>

const MAX_DT = 1 / 30
const PRESS_LIGHT_RISE_MS = 240
const PRESS_LIGHT_FADE_MS = 420

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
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
  disabled?: MaybeRefOrGetter<boolean>
}

/**
 * Restrained tactile press bloom and out-of-phase anisotropic hover drop wobble.
 * Emits an empty style object at rest so idle surfaces stay un-transformed.
 */
export function useGlassMotion(
  elRef: Ref<HTMLElement | null | undefined>,
  options: UseGlassMotionOptions = {},
) {
  const pressScale = options.pressScale ?? 1.045
  const hoverScale = options.hoverScale ?? 1.022
  const maxGrowPx = options.maxGrowPx ?? 4
  const hoverWobble = options.hoverWobble ?? 0.2

  let pressState: GlassSpringState = { value: 0, velocity: 0 }
  let hoverXState: GlassSpringState = { value: 0, velocity: 0 }
  let hoverYState: GlassSpringState = { value: 0, velocity: 0 }
  let pressTarget = 0
  let hoverTarget = 0
  let frame = 0
  let lastTime = 0

  const scaleX = ref(1)
  const scaleY = ref(1)
  const isActive = ref(false)

  const style = computed<CSSProperties>(() => {
    if (!isActive.value)
      return {}
    return {
      transform: `scale3d(${scaleX.value.toFixed(4)}, ${scaleY.value.toFixed(4)}, 1)`,
    }
  })

  function stop() {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    lastTime = 0
  }

  function reset() {
    stop()
    pressState = { value: 0, velocity: 0 }
    hoverXState = { value: 0, velocity: 0 }
    hoverYState = { value: 0, velocity: 0 }
    pressTarget = 0
    hoverTarget = 0
    scaleX.value = 1
    scaleY.value = 1
    isActive.value = false
  }

  function applyScale() {
    const el = elRef.value
    const width = el?.offsetWidth || 80
    const height = el?.offsetHeight || 40
    const capX = 1 + maxGrowPx / Math.max(width, 1)
    const capY = 1 + maxGrowPx / Math.max(height, 1)
    const rawX = 1 + hoverXState.value * (hoverScale - 1) + pressState.value * (pressScale - 1)
    const rawY = 1 + hoverYState.value * (hoverScale - 1) + pressState.value * (pressScale - 1)
    scaleX.value = clamp(rawX, 0.94, capX)
    scaleY.value = clamp(rawY, 0.94, capY)
    isActive.value = Math.abs(scaleX.value - 1) > 0.0004 || Math.abs(scaleY.value - 1) > 0.0004
  }

  function tick(now: number) {
    frame = 0
    const dt = lastTime ? (now - lastTime) / 1000 : 1 / 60
    lastTime = now
    const p = stepSpring(pressState, pressTarget, GLASS_SPRINGS.press, dt)
    const hx = stepSpring(hoverXState, hoverTarget, GLASS_SPRINGS.hoverX, dt)
    const hy = stepSpring(hoverYState, hoverTarget, GLASS_SPRINGS.hoverY, dt)
    pressState = { value: p.value, velocity: p.velocity }
    hoverXState = { value: hx.value, velocity: hx.velocity }
    hoverYState = { value: hy.value, velocity: hy.velocity }
    applyScale()
    if (!p.settled || !hx.settled || !hy.settled) {
      frame = requestAnimationFrame(tick)
    }
    else {
      lastTime = 0
      if (pressTarget === 0 && hoverTarget === 0)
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

  function onPointerEnter(event: PointerEvent) {
    if (event.pointerType === 'touch' || toValue(options.disabled))
      return
    hoverTarget = 1
    hoverXState.velocity += hoverWobble
    hoverYState.velocity -= hoverWobble * 0.7
    kick()
  }

  function onPointerLeave() {
    hoverTarget = 0
    pressTarget = 0
    kick()
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 && event.pointerType === 'mouse')
      return
    if (toValue(options.disabled))
      return
    pressTarget = 1
    kick()
  }

  function onPointerUp() {
    pressTarget = 0
    kick()
  }

  const stopWatch = watch(
    () => [elRef.value, toValue(options.disabled)] as const,
    ([el, disabled], _, onCleanup) => {
      if (!el || disabled) {
        reset()
        return
      }
      el.addEventListener('pointerenter', onPointerEnter, { passive: true })
      el.addEventListener('pointerleave', onPointerLeave, { passive: true })
      el.addEventListener('pointerdown', onPointerDown, { passive: true })
      el.addEventListener('pointerup', onPointerUp, { passive: true })
      el.addEventListener('pointercancel', onPointerUp, { passive: true })
      onCleanup(() => {
        el.removeEventListener('pointerenter', onPointerEnter)
        el.removeEventListener('pointerleave', onPointerLeave)
        el.removeEventListener('pointerdown', onPointerDown)
        el.removeEventListener('pointerup', onPointerUp)
        el.removeEventListener('pointercancel', onPointerUp)
      })
    },
    { immediate: true },
  )

  registerDispose(() => {
    stopWatch()
    reset()
  })

  return { style, active: isActive, reset }
}

export interface UseGlassPressLightOptions {
  riseMs?: number
  fadeMs?: number
  disabled?: MaybeRefOrGetter<boolean>
}

/** Radial white press illumination (240ms rise / 420ms fade, radius clamped 36-180px). */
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
}

/** Track an active segmented/tab child via GLASS_SPRINGS.slide with subtle bounded transit stretch. */
export function useSlidingGlassLens(
  containerRef: Ref<HTMLElement | null | undefined>,
  activeSelector: string,
  options: UseSlidingGlassLensOptions = {},
) {
  const maxStretchX = options.maxStretchX ?? 0.1
  const maxStretchY = options.maxStretchY ?? 0.18
  const padding = options.padding ?? 0

  let xState: GlassSpringState = { value: 0, velocity: 0 }
  let yState: GlassSpringState = { value: 0, velocity: 0 }
  let wState: GlassSpringState = { value: 0, velocity: 0 }
  let hState: GlassSpringState = { value: 0, velocity: 0 }
  let targetX = 0
  let targetY = 0
  let targetW = 0
  let targetH = 0
  let frame = 0
  let lastTime = 0

  const ready = ref(false)
  const moving = ref(false)
  const box = ref({ x: 0, y: 0, width: 0, height: 0 })

  const style = computed<CSSProperties>(() => {
    if (!ready.value || box.value.width <= 0 || box.value.height <= 0)
      return { opacity: 0, pointerEvents: 'none' }
    return {
      transform: `translate3d(${box.value.x.toFixed(2)}px, ${box.value.y.toFixed(2)}px, 0)`,
      width: `${box.value.width.toFixed(2)}px`,
      height: `${box.value.height.toFixed(2)}px`,
      opacity: 1,
    }
  })

  function stop() {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    lastTime = 0
  }

  function publish(withStretch: boolean) {
    const container = containerRef.value
    const maxW = container ? Math.max(0, container.clientWidth - padding * 2) : wState.value
    const maxH = container ? Math.max(0, container.clientHeight - padding * 2) : hState.value
    let stretchX = 0
    let stretchY = 0
    if (withStretch) {
      const speedX = Math.abs(xState.velocity)
      const speedY = Math.abs(yState.velocity)
      const motionX = clamp(speedX / 1200, 0, 1)
      const motionY = clamp(speedY / 1200, 0, 1)
      stretchX = motionX * maxStretchX + motionY * maxStretchY
      stretchY = motionX * maxStretchY + motionY * maxStretchX
    }
    const width = clamp(wState.value * (1 + stretchX), 0, maxW || wState.value)
    const height = clamp(hState.value * (1 + stretchY), 0, maxH || hState.value)
    const cx = xState.value + wState.value / 2
    const cy = yState.value + hState.value / 2
    const x = container ? clamp(cx - width / 2, padding, Math.max(padding, container.clientWidth - padding - width)) : cx - width / 2
    const y = container ? clamp(cy - height / 2, padding, Math.max(padding, container.clientHeight - padding - height)) : cy - height / 2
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
    const activeEl = container?.querySelector<HTMLElement>(activeSelector)
    if (!container || !activeEl) {
      stop()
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

    if (!ready.value || immediate || prefersReducedMotion()) {
      stop()
      xState = { value: targetX, velocity: 0 }
      yState = { value: targetY, velocity: 0 }
      wState = { value: targetW, velocity: 0 }
      hState = { value: targetH, velocity: 0 }
      ready.value = true
      moving.value = false
      publish(false)
      return
    }

    if (!frame) {
      moving.value = true
      lastTime = 0
      frame = requestAnimationFrame(tick)
    }
  }

  const stopWatch = watch(containerRef, (container, _, onCleanup) => {
    if (!container) {
      stop()
      ready.value = false
      return
    }
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => update(true)) : undefined
    resize?.observe(container)
    const mutations = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => update(false))
      : undefined
    mutations?.observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-current', 'data-active'] })
    update(true)
    onCleanup(() => {
      resize?.disconnect()
      mutations?.disconnect()
    })
  }, { immediate: true, flush: 'post' })

  registerDispose(() => {
    stopWatch()
    stop()
  })

  return { style, ready, moving, update }
}
