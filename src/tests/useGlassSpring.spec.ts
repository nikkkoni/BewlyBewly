import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'

import {
  BASE_RIM_ANGLE,
  computeRimAngle,
  GLASS_SPRINGS,
  MAX_RIM_LEAN_DEG,
  stepSpring,
  useGlassMotion,
  useGlassPressLight,
  useGlassSpring,
  useSlidingGlassLens,
} from '../composables/useGlassSpring'
import { registerGlassNeighbor } from '../utils/glassNeighbors'

function pointerEvt(type: string, init: Record<string, any> = {}): Event {
  return Object.assign(new Event(type, { bubbles: true, composed: true }), {
    pointerType: 'mouse',
    button: 0,
    ...init,
  })
}

function parseTransform(transform: unknown) {
  const match = String(transform).match(/translate3d\((-?[\d.]+)px,\s*(-?[\d.]+)px,\s*0\)\s*scale\((-?[\d.]+),\s*(-?[\d.]+)\)/)
  if (!match)
    throw new Error(`Unexpected transform: ${String(transform)}`)
  return {
    tx: Number(match[1]),
    ty: Number(match[2]),
    sx: Number(match[3]),
    sy: Number(match[4]),
  }
}

let reducedMotion = false
let now = 0
let nextFrame = 0
const frames = new Map<number, FrameRequestCallback>()

function flushFrames(count: number, stepMs = 16.6667) {
  for (let i = 0; i < count && frames.size > 0; i++) {
    now += stepMs
    const pending = [...frames.entries()]
    frames.clear()
    for (const [, cb] of pending)
      cb(now)
  }
}

beforeEach(() => {
  reducedMotion = false
  now = 0
  nextFrame = 0
  frames.clear()
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++nextFrame, cb)
    return nextFrame
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id)
  })
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useGlassSpring and interaction helpers', () => {
  it('converges all spring presets smoothly and cancels rAF when settled', () => {
    for (const preset of Object.values(GLASS_SPRINGS)) {
      let state = { value: 0, velocity: 0, settled: false }
      for (let i = 0; i < 180 && !state.settled; i++)
        state = stepSpring(state, 1, preset, 1 / 60)
      expect(state.settled).toBe(true)
      expect(state.value).toBe(1)
      expect(state.velocity).toBe(0)
    }

    const scope = effectScope()
    scope.run(() => {
      const spring = useGlassSpring(0, GLASS_SPRINGS.press)
      expect(frames.size).toBe(0)
      spring.setTarget(1)
      expect(frames.size).toBe(1)
      flushFrames(120)
      expect(spring.settled.value).toBe(true)
      expect(spring.value.value).toBe(1)
      expect(frames.size).toBe(0)
    })
    scope.stop()
  })

  it('snaps instantaneously with zero wobble or pull under prefers-reduced-motion', () => {
    reducedMotion = true
    const el = document.createElement('button')
    const elRef = ref<HTMLElement | null>(el)
    const scope = effectScope()
    scope.run(() => {
      const spring = useGlassSpring(0, GLASS_SPRINGS.slide)
      spring.setTarget(120)
      expect(spring.value.value).toBe(120)
      expect(spring.settled.value).toBe(true)

      const motion = useGlassMotion(elRef)
      el.dispatchEvent(pointerEvt('pointerenter', { clientX: 10, clientY: 20 }))
      el.dispatchEvent(pointerEvt('pointerdown', { clientX: 10, clientY: 20 }))
      window.dispatchEvent(pointerEvt('pointermove', { clientX: 50, clientY: 20 }))
      expect(motion.style.value).toEqual({})
      expect(motion.pulling.value).toBe(false)
      expect(frames.size).toBe(0)
    })
    scope.stop()
  })

  it('drives out-of-phase hover wobble, elastic press bloom > 1, gel pull drag stretch, and rim lean before resetting to idle', () => {
    expect(computeRimAngle(0, 0)).toBe(BASE_RIM_ANGLE)
    expect(Math.abs(computeRimAngle(100, 0) - BASE_RIM_ANGLE)).toBeLessThanOrEqual(MAX_RIM_LEAN_DEG)
    expect(computeRimAngle(100, 0)).toBeGreaterThan(BASE_RIM_ANGLE)
    expect(computeRimAngle(0, 100)).toBeLessThan(BASE_RIM_ANGLE)

    const el = document.createElement('button')
    Object.defineProperty(el, 'offsetWidth', { value: 100 })
    Object.defineProperty(el, 'offsetHeight', { value: 40 })
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 100,
      height: 40,
      right: 100,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    const elRef = ref<HTMLElement | null>(el)

    const scope = effectScope()
    const motion = scope.run(() => useGlassMotion(elRef))!
    expect(motion.style.value).toEqual({})

    // Anisotropic water-drop hover wobble excites scaleX and scaleY out of phase.
    el.dispatchEvent(pointerEvt('pointerenter', { clientX: 95, clientY: 20 }))
    expect(motion.hovered.value).toBe(true)
    flushFrames(3)
    const wobble = parseTransform(motion.style.value.transform)
    expect(wobble.sx).not.toBeCloseTo(wobble.sy, 2)
    expect(wobble.sx).toBeGreaterThan(wobble.sy)
    expect(Number.parseFloat((motion.style.value as Record<string, string>)['--lens-rim-angle'])).toBeGreaterThan(BASE_RIM_ANGLE)

    // Elastic press bloom swells above 1 (clamped by maxGrowPx=6: capX=1.06, capY=1.15).
    el.dispatchEvent(pointerEvt('pointerleave'))
    flushFrames(220)
    el.dispatchEvent(pointerEvt('pointerdown', { clientX: 50, clientY: 20 }))
    expect(motion.pressed.value).toBe(true)
    flushFrames(16)
    const bloom = parseTransform(motion.style.value.transform)
    expect(bloom.sx).toBeGreaterThan(1.03)
    expect(bloom.sx).toBeLessThanOrEqual(1.06)
    expect(bloom.sy).toBeGreaterThan(1.05)
    expect(bloom.sy).toBeLessThanOrEqual(1.15)

    // Gel PULL drag shifts asymptotically toward pointer with horizontal stretch & vertical squash.
    window.dispatchEvent(pointerEvt('pointermove', { clientX: 110, clientY: 20 }))
    expect(motion.pulling.value).toBe(true)
    flushFrames(12)
    const pulled = parseTransform(motion.style.value.transform)
    expect(pulled.tx).toBeGreaterThan(3)
    expect(pulled.tx).toBeLessThanOrEqual(8)
    expect(pulled.sx).toBeGreaterThan(bloom.sx)
    expect(pulled.sy).toBeLessThan(bloom.sy)

    window.dispatchEvent(pointerEvt('pointerup'))
    expect(motion.pressed.value).toBe(false)
    expect(motion.pulling.value).toBe(false)
    flushFrames(260)
    expect(motion.style.value).toEqual({})
    expect(frames.size).toBe(0)
    scope.stop()
  })

  it('animates press light radius clamped to 36-180px and fades cleanly to idle', () => {
    const el = document.createElement('div')
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 20,
      width: 300,
      height: 50,
      right: 310,
      bottom: 70,
      x: 10,
      y: 20,
      toJSON: () => ({}),
    })
    const elRef = ref<HTMLElement | null>(el)

    const scope = effectScope()
    const light = scope.run(() => useGlassPressLight(elRef))!
    light.trigger(60, 45)
    expect(light.style.value['--lens-press-radius']).toBe('180.0px')
    flushFrames(20)
    expect(light.opacity.value).toBeCloseTo(1, 2)
    expect(frames.size).toBe(0)
    light.release()
    flushFrames(40)
    expect(light.opacity.value).toBe(0)
    expect(frames.size).toBe(0)
    scope.stop()
  })

  it('tracks active segmented element and clamps sliding lens inside container bounds', () => {
    const container = document.createElement('div')
    Object.defineProperty(container, 'clientWidth', { value: 200 })
    Object.defineProperty(container, 'clientHeight', { value: 40 })
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 40,
      right: 200,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    const tabA = document.createElement('button')
    tabA.className = 'active'
    const tabB = document.createElement('button')
    vi.spyOn(tabA, 'getBoundingClientRect').mockReturnValue({ left: 4, top: 4, width: 90, height: 32, right: 94, bottom: 36, x: 4, y: 4, toJSON: () => ({}) })
    vi.spyOn(tabB, 'getBoundingClientRect').mockReturnValue({ left: 106, top: 4, width: 90, height: 32, right: 196, bottom: 36, x: 106, y: 4, toJSON: () => ({}) })
    container.append(tabA, tabB)

    const containerRef = ref<HTMLElement | null>(container)
    const scope = effectScope()
    const lens = scope.run(() => useSlidingGlassLens(containerRef, '.active'))!
    lens.update(true)
    expect(lens.ready.value).toBe(true)
    expect(lens.style.value.width).toBe('90.00px')

    tabA.className = ''
    tabB.className = 'active'
    lens.update(false)
    flushFrames(6)
    expect(lens.moving.value).toBe(true)
    expect(Number.parseFloat(String(lens.style.value.height))).toBeLessThanOrEqual(40)

    flushFrames(160)
    expect(lens.moving.value).toBe(false)
    expect(lens.style.value.transform).toBe('translate3d(106.00px, 4.00px, 0)')
    expect(frames.size).toBe(0)
    scope.stop()
  })

  it('follows hovered rows smoothly and hides on pointerleave when configured', async () => {
    const container = document.createElement('div')
    Object.defineProperty(container, 'clientWidth', { value: 180 })
    Object.defineProperty(container, 'clientHeight', { value: 96 })
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 180, height: 96, right: 180, bottom: 96, x: 0, y: 0, toJSON: () => ({}) })
    const rowA = document.createElement('a')
    rowA.className = 'menu-row'
    const rowB = document.createElement('a')
    rowB.className = 'menu-row'
    vi.spyOn(rowA, 'getBoundingClientRect').mockReturnValue({ left: 8, top: 8, width: 164, height: 36, right: 172, bottom: 44, x: 8, y: 8, toJSON: () => ({}) })
    vi.spyOn(rowB, 'getBoundingClientRect').mockReturnValue({ left: 8, top: 52, width: 164, height: 36, right: 172, bottom: 88, x: 8, y: 52, toJSON: () => ({}) })
    container.append(rowA, rowB)

    const containerRef = ref<HTMLElement | null>(container)
    const scope = effectScope()
    const lens = scope.run(() => useSlidingGlassLens(containerRef, '', {
      followHover: true,
      itemSelector: '.menu-row',
      hideWhenIdle: true,
    }))!
    await Promise.resolve()
    expect(lens.style.value.opacity).toBe(0)

    rowA.dispatchEvent(pointerEvt('pointerover'))
    expect(lens.visible.value).toBe(true)
    expect(lens.style.value.opacity).toBe(1)
    expect(lens.style.value.transform).toBe('translate3d(8.00px, 8.00px, 0)')

    rowB.dispatchEvent(pointerEvt('pointerover'))
    flushFrames(6)
    expect(lens.moving.value).toBe(true)
    flushFrames(160)
    expect(lens.style.value.transform).toBe('translate3d(8.00px, 52.00px, 0)')

    container.dispatchEvent(pointerEvt('pointerleave'))
    expect(lens.visible.value).toBe(false)
    expect(lens.style.value.opacity).toBe(0)
    expect(frames.size).toBe(0)
    scope.stop()
  })

  it('respects computed container padding mid-glide and clamps vertical travel against scrollHeight when padding is omitted', async () => {
    const container = document.createElement('div')
    container.style.padding = '6px 8px 10px 6px'
    Object.defineProperty(container, 'clientWidth', { value: 180 })
    Object.defineProperty(container, 'scrollWidth', { value: 180 })
    Object.defineProperty(container, 'clientHeight', { value: 120 })
    Object.defineProperty(container, 'scrollHeight', { value: 260 })
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 180, height: 120, right: 180, bottom: 120, x: 0, y: 0, toJSON: () => ({}) })

    const topRow = document.createElement('div')
    topRow.className = 'opt'
    const farRow = document.createElement('div')
    farRow.className = 'opt'
    vi.spyOn(topRow, 'getBoundingClientRect').mockReturnValue({ left: 6, top: 6, width: 166, height: 36, right: 172, bottom: 42, x: 6, y: 6, toJSON: () => ({}) })
    vi.spyOn(farRow, 'getBoundingClientRect').mockReturnValue({ left: 6, top: 204, width: 166, height: 36, right: 172, bottom: 240, x: 6, y: 204, toJSON: () => ({}) })
    container.append(topRow, farRow)

    const containerRef = ref<HTMLElement | null>(container)
    const scope = effectScope()
    const lens = scope.run(() => useSlidingGlassLens(containerRef, '', {
      followHover: true,
      itemSelector: '.opt',
      hideWhenIdle: true,
    }))!
    await Promise.resolve()

    topRow.dispatchEvent(pointerEvt('pointerover'))
    farRow.dispatchEvent(pointerEvt('pointerover'))
    flushFrames(4)
    const match = String(lens.style.value.transform).match(/translate3d\((-?[\d.]+)px,\s*(-?[\d.]+)px,\s*0\)/)!
    expect(Number(match[1])).toBeGreaterThanOrEqual(6)
    expect(Number.parseFloat(String(lens.style.value.width))).toBeLessThanOrEqual(166)

    flushFrames(180)
    expect(lens.style.value.transform).toBe('translate3d(6.00px, 204.00px, 0)')
    expect(frames.size).toBe(0)
    scope.stop()
  })

  it('ramps --lens-glow smoothly across hover and press and clears it at rest', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    Object.defineProperty(el, 'offsetWidth', { value: 100 })
    Object.defineProperty(el, 'offsetHeight', { value: 40 })
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 100,
      height: 40,
      right: 100,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    const elRef = ref<HTMLElement | null>(el)
    const scope = effectScope()
    const motion = scope.run(() => useGlassMotion(elRef))!
    expect(motion.style.value).toEqual({})

    el.dispatchEvent(pointerEvt('pointerenter', { clientX: 50, clientY: 20 }))
    flushFrames(60)
    const hoverGlow = Number.parseFloat((motion.style.value as Record<string, string>)['--lens-glow'])
    expect(hoverGlow).toBeCloseTo(0.42, 2)

    el.dispatchEvent(pointerEvt('pointerdown', { clientX: 50, clientY: 20 }))
    flushFrames(60)
    const pressGlow = Number.parseFloat((motion.style.value as Record<string, string>)['--lens-glow'])
    expect(pressGlow).toBeGreaterThan(hoverGlow)
    expect(pressGlow).toBeCloseTo(1, 2)

    window.dispatchEvent(pointerEvt('pointerup'))
    el.dispatchEvent(pointerEvt('pointerleave'))
    flushFrames(260)
    expect(motion.glow.value).toBe(0)
    expect(motion.style.value).toEqual({})
    expect(frames.size).toBe(0)

    scope.stop()
    el.remove()
  })

  it('expands pull reach beside a registered melt peer, applies sympathy/recoil on snap-apart, and suppresses under reduced motion', () => {
    const leftBtn = document.createElement('button')
    const rightBtn = document.createElement('button')
    document.body.append(leftBtn, rightBtn)
    Object.defineProperty(leftBtn, 'offsetWidth', { value: 100 })
    Object.defineProperty(leftBtn, 'offsetHeight', { value: 40 })
    Object.defineProperty(rightBtn, 'offsetWidth', { value: 100 })
    Object.defineProperty(rightBtn, 'offsetHeight', { value: 40 })

    let leftX = 0
    vi.spyOn(leftBtn, 'getBoundingClientRect').mockImplementation(() => ({
      left: leftX,
      top: 0,
      width: 100,
      height: 40,
      right: leftX + 100,
      bottom: 40,
      x: leftX,
      y: 0,
      toJSON: () => ({}),
    }))
    vi.spyOn(rightBtn, 'getBoundingClientRect').mockReturnValue({
      left: 110,
      top: 0,
      width: 100,
      height: 40,
      right: 210,
      bottom: 40,
      x: 110,
      y: 0,
      toJSON: () => ({}),
    })

    const unregLeft = registerGlassNeighbor(leftBtn)
    const unregRight = registerGlassNeighbor(rightBtn)
    const scope = effectScope()
    const leftMotion = scope.run(() => useGlassMotion(ref<HTMLElement | null>(leftBtn)))!
    const rightMotion = scope.run(() => useGlassMotion(ref<HTMLElement | null>(rightBtn)))!

    leftBtn.dispatchEvent(pointerEvt('pointerdown', { clientX: 50, clientY: 20 }))
    window.dispatchEvent(pointerEvt('pointermove', { clientX: 130, clientY: 20 }))
    flushFrames(24)
    const stretched = parseTransform(leftMotion.style.value.transform)
    expect(stretched.tx).toBeGreaterThan(8)
    expect(stretched.tx).toBeLessThanOrEqual(14)
    expect(document.body.querySelector('.bew-glass-melt-bridge')).not.toBeNull()
    const peerSympathy = parseTransform(rightMotion.style.value.transform)
    expect(peerSympathy.tx).toBeLessThan(0)
    expect(peerSympathy.tx).toBeGreaterThanOrEqual(-3.65)
    // Sympathy translation stays decoupled from rubber-band drag stretchX (no double-counting).
    expect(peerSympathy.sx).toBeLessThanOrEqual(1.05)
    expect(peerSympathy.sy).toBeGreaterThanOrEqual(0.97)

    // Pull past the 20px break threshold while held to trigger snap-apart recoil on both peers.
    leftX = -14
    window.dispatchEvent(pointerEvt('pointermove', { clientX: 55, clientY: 20 }))
    flushFrames(3)
    expect(document.body.querySelector('.bew-glass-melt-bridge')).toBeNull()
    const afterSnap = parseTransform(leftMotion.style.value.transform)
    expect(afterSnap.tx).toBeLessThan(stretched.tx)
    expect(afterSnap.sx).not.toBeCloseTo(afterSnap.sy, 2)
    expect(parseTransform(rightMotion.style.value.transform).tx).toBeGreaterThan(0)

    window.dispatchEvent(pointerEvt('pointerup'))
    flushFrames(280)
    expect(leftMotion.style.value).toEqual({})
    expect(rightMotion.style.value).toEqual({})

    // Direct max sympathy applies only sympathyTx + sympathySx without drag rubber-band stretch.
    rightMotion.setSympathyOffset({ tx: -3.6, ty: 0, sx: 1.048, sy: 0.9768 })
    flushFrames(40)
    const maxSympathy = parseTransform(rightMotion.style.value.transform)
    expect(maxSympathy.tx).toBeCloseTo(-3.6, 1)
    expect(maxSympathy.sx).toBeCloseTo(1.048, 3)
    expect(maxSympathy.sy).toBeCloseTo(0.9768, 3)
    rightMotion.setSympathyOffset({ tx: 0, ty: 0, sx: 1, sy: 1 })
    flushFrames(200)
    expect(rightMotion.style.value).toEqual({})

    // Reduced motion suppresses glow, sympathy, recoil, and melt bridge creation.
    reducedMotion = true
    leftX = 0
    leftMotion.setSympathyOffset({ tx: -3, ty: 0, sx: 1.04, sy: 0.96 })
    leftMotion.triggerRecoil(-150, 0)
    leftBtn.dispatchEvent(pointerEvt('pointerenter', { clientX: 50, clientY: 20 }))
    leftBtn.dispatchEvent(pointerEvt('pointerdown', { clientX: 50, clientY: 20 }))
    window.dispatchEvent(pointerEvt('pointermove', { clientX: 110, clientY: 20 }))
    expect(leftMotion.style.value).toEqual({})
    expect(leftMotion.glow.value).toBe(0)
    expect(document.body.querySelector('.bew-glass-melt-bridge')).toBeNull()

    scope.stop()
    unregLeft()
    unregRight()
    leftBtn.remove()
    rightBtn.remove()
  })
})
