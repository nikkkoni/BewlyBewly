import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'

import {
  GLASS_SPRINGS,
  stepSpring,
  useGlassMotion,
  useGlassPressLight,
  useGlassSpring,
  useSlidingGlassLens,
} from '../composables/useGlassSpring'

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

  it('snaps instantaneously under prefers-reduced-motion', () => {
    reducedMotion = true
    const scope = effectScope()
    scope.run(() => {
      const spring = useGlassSpring(0, GLASS_SPRINGS.slide)
      spring.setTarget(120)
      expect(spring.value.value).toBe(120)
      expect(spring.settled.value).toBe(true)
      expect(frames.size).toBe(0)
    })
    scope.stop()
  })

  it('drives bounded hover/press scale and returns empty style once idle', () => {
    const el = document.createElement('button')
    Object.defineProperty(el, 'offsetWidth', { value: 100 })
    Object.defineProperty(el, 'offsetHeight', { value: 40 })
    const elRef = ref<HTMLElement | null>(el)

    const scope = effectScope()
    const motion = scope.run(() => useGlassMotion(elRef, { maxGrowPx: 4 }))!
    expect(motion.style.value).toEqual({})

    el.dispatchEvent(new Event('pointerdown'))
    flushFrames(10)
    expect(motion.active.value).toBe(true)
    expect(motion.style.value.transform).toContain('scale3d(')

    el.dispatchEvent(new Event('pointerup'))
    flushFrames(180)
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
})
