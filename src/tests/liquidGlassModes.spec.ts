import { existsSync, readFileSync } from 'node:fs'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, KeepAlive, nextTick, ref } from 'vue'

import LiquidGlass from '../components/LiquidGlass.vue'
import { settings } from '../logic'
import {
  acquireFirefoxLiveSlot,
  getFirefoxSurfacePriority,
  observeFirefoxGlass,
  shouldUseFirefoxLiveRefraction,
  supportsFirefoxGlass,
} from '../utils/firefoxGlass'
import { glassLensDataUrl, glassShadingDataUrl } from '../utils/glassLens'
import { subscribeGlassScrollActivity } from '../utils/glassMotion'

vi.mock('../logic', async () => {
  const { ref } = await import('vue')
  return { settings: ref({ firefoxPreferScrollSync: false }) }
})
vi.mock('../utils/firefoxGlass', () => ({
  supportsFirefoxGlass: vi.fn(() => true),
  observeFirefoxGlass: vi.fn(),
  shouldUseFirefoxLiveRefraction: vi.fn(() => true),
  getFirefoxSurfacePriority: vi.fn(() => 95),
  acquireFirefoxLiveSlot: vi.fn(),
}))
vi.mock('../utils/glassLens', () => ({
  glassLensDataUrl: vi.fn(() => 'data:image/png;base64,AA=='),
  glassShadingDataUrl: vi.fn(() => 'data:image/png;base64,BB=='),
}))
vi.mock('../utils/glassMotion', () => ({
  subscribeGlassScrollActivity: vi.fn(),
}))

const frames = new Map<number, FrameRequestCallback>()
const mediaQueries = new Map<string, EventTarget & { matches: boolean }>()
const sceneStops: (() => void)[] = []
const slotStops: (() => void)[] = []
const slotGrantCallbacks: ((granted: boolean) => void)[] = []
const scrollActivityCallbacks: ((scrolling: boolean) => void)[] = []
const scrollActivityStops: (() => void)[] = []
let app: ReturnType<typeof createApp> | undefined
let host: HTMLDivElement
let nextFrame = 0

beforeEach(() => {
  vi.clearAllMocks()
  frames.clear()
  mediaQueries.clear()
  sceneStops.length = 0
  slotStops.length = 0
  slotGrantCallbacks.length = 0
  scrollActivityCallbacks.length = 0
  scrollActivityStops.length = 0
  nextFrame = 0
  settings.value.firefoxPreferScrollSync = false
  Reflect.deleteProperty(settings.value, 'firefoxWebGL')
  document.documentElement.classList.remove('dark')
  vi.mocked(supportsFirefoxGlass).mockReturnValue(true)
  vi.mocked(shouldUseFirefoxLiveRefraction).mockReturnValue(true)
  vi.mocked(getFirefoxSurfacePriority).mockReturnValue(95)
  vi.mocked(acquireFirefoxLiveSlot).mockImplementation((_root, _el, _priority, onGrantChange) => {
    slotGrantCallbacks.push(onGrantChange)
    onGrantChange(true)
    const stop = vi.fn()
    slotStops.push(stop)
    return stop
  })
  vi.mocked(subscribeGlassScrollActivity).mockImplementation((_root, onChange) => {
    scrollActivityCallbacks.push(onChange)
    const stop = vi.fn()
    scrollActivityStops.push(stop)
    return stop
  })
  vi.mocked(observeFirefoxGlass).mockImplementation((_element, publish) => {
    publish([{ id: 'test-scene', backgroundImage: 'none', backgroundPosition: '0px 0px', backgroundSize: '300px 100px', clipPath: 'none' }])
    const stop = vi.fn(() => publish([]))
    sceneStops.push(stop)
    return stop
  })
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Firefox/157.0')
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(300)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(100)
  vi.stubGlobal('CSS', { supports: () => true })
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback)
    return nextFrame
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  vi.stubGlobal('matchMedia', (query: string) => {
    const media = Object.assign(new EventTarget(), { matches: false })
    mediaQueries.set(query, media)
    return media
  })
  host = document.createElement('div')
  document.body.append(host)
})

afterEach(() => {
  app?.unmount()
  app = undefined
  host.remove()
  document.documentElement.classList.remove('dark')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function settle() {
  for (let i = 0; i < 3; i++) {
    await nextTick()
    const pending = [...frames.values()]
    frames.clear()
    pending.forEach(callback => callback(performance.now()))
  }
  await nextTick()
}

async function mountGlass(initialProps: Record<string, any> = {}) {
  const props = ref<Record<string, any>>({ disabled: false, reduced: false, ...initialProps })
  const visible = ref(true)
  app = createApp({
    render: () => h('section', [h(KeepAlive, null, {
      default: () => visible.value ? h(LiquidGlass, props.value) : null,
    })]),
  })
  app.mount(host)
  await settle()
  return { props, visible }
}

function glass() {
  return host.querySelector<HTMLElement>('.bew-liquid-glass')!
}

function changeMedia(query: string, matches: boolean) {
  const media = mediaQueries.get(query)!
  media.matches = matches
  media.dispatchEvent(new Event('change'))
}

describe('retained liquid glass renderers', () => {
  it.each([undefined, false, true])('keeps SVG as the default with legacy WebGL=%s', async (legacy) => {
    if (legacy !== undefined)
      Object.assign(settings.value, { firefoxWebGL: legacy })
    await mountGlass()
    expect(glass().dataset.refraction).toBe('firefox')
    expect(glass().dataset.glassVariant).toBe('chrome')
    expect(glass().dataset.glassMode).toBe('refract')
    expect(glass().querySelectorAll('feDisplacementMap')).toHaveLength(3)
    expect(glass().querySelector('.lens-source')).not.toBeNull()
    expect(glassLensDataUrl).toHaveBeenCalledWith(300, 100, 24, {
      curved: true,
      bendMode: 'bezel',
      bevel: 24,
      edges: 'all',
    })
    expect(glass().querySelector('canvas, .lens-webgl')).toBeNull()
  })

  it.each([undefined, false, true])('preserves explicit native synchronization with legacy WebGL=%s', async (legacy) => {
    if (legacy !== undefined)
      Object.assign(settings.value, { firefoxWebGL: legacy })
    settings.value.firefoxPreferScrollSync = true
    await mountGlass()
    expect(glass().dataset.refraction).toBe('firefox-native')
    expect(glass().dataset.glassMode).toBe('refract')
    expect(glass().querySelectorAll('feOffset').length).toBeGreaterThan(0)
    expect(glass().querySelector('.lens-source, feDisplacementMap')).toBeNull()
    expect(observeFirefoxGlass).not.toHaveBeenCalled()
    expect(glassLensDataUrl).not.toHaveBeenCalled()
  })

  it('releases SVG scenes on mode changes, cache deactivation and unmount', async () => {
    const { visible } = await mountGlass()
    for (let i = 0; i < 3; i++) {
      settings.value.firefoxPreferScrollSync = true
      await settle()
      expect(sceneStops[i]).toHaveBeenCalledTimes(1)
      expect(glass().dataset.refraction).toBe('firefox-native')
      expect(glass().querySelector('.lens-source')).toBeNull()
      settings.value.firefoxPreferScrollSync = false
      await settle()
      expect(glass().dataset.refraction).toBe('firefox')
    }
    visible.value = false
    await settle()
    expect(sceneStops[3]).toHaveBeenCalledTimes(1)
    visible.value = true
    await settle()
    expect(glass().dataset.refraction).toBe('firefox')
    app!.unmount()
    app = undefined
    expect(sceneStops[4]).toHaveBeenCalledTimes(1)
    settings.value.firefoxPreferScrollSync = true
    await settle()
    expect(observeFirefoxGlass).toHaveBeenCalledTimes(5)
    expect(frames.size).toBe(0)
  })

  it.each([
    ['Firefox/131.0', true, true, 'firefox', 'refract'],
    ['Firefox/157.0', false, false, 'firefox-native', 'refract'],
    ['Firefox/131.0', false, true, 'fallback', 'frost'],
    ['Version/18.0 Safari/605.1', false, true, 'fallback', 'frost'],
    ['Chrome/140.0 CriOS/140.0', false, true, 'fallback', 'frost'],
  ] as const)('retains capability fallback for %s (live=%s, sync=%s)', async (agent, live, sync, expected, expectedMode) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(`Mozilla/5.0 ${agent}`)
    vi.mocked(supportsFirefoxGlass).mockReturnValue(live)
    settings.value.firefoxPreferScrollSync = sync
    await mountGlass()
    expect(glass().dataset.refraction).toBe(expected)
    expect(glass().dataset.glassMode).toBe(expectedMode)
  })

  it.each(['Chrome/140.0', 'Edg/140.0'])('keeps Chromium SVG pipeline and drops to single-pass when reduced for %s', async (agent) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(`Mozilla/5.0 ${agent}`)
    vi.mocked(supportsFirefoxGlass).mockReturnValue(false)
    Object.assign(settings.value, { firefoxWebGL: true, firefoxPreferScrollSync: true })
    const { props } = await mountGlass()
    expect(glass().dataset.refraction).toBe('svg')
    expect(glass().dataset.glassMode).toBe('refract')
    expect(glass().querySelector('filter')?.getAttribute('color-interpolation-filters')).toBe('sRGB')
    expect(glass().querySelectorAll('feDisplacementMap')).toHaveLength(3)
    expect(glassLensDataUrl).toHaveBeenCalledWith(300, 100, 24, {
      curved: false,
      bendMode: 'bezel',
      bevel: 24,
      edges: 'all',
    })
    props.value.reduced = true
    settings.value.firefoxPreferScrollSync = false
    await settle()
    expect(glass().dataset.refraction).toBe('svg')
    expect(glass().querySelectorAll('feDisplacementMap')).toHaveLength(1)
    expect(observeFirefoxGlass).not.toHaveBeenCalled()
  })

  it('applies variant presets, explicit overrides, bottom edges, active/clear props, rotating interactive Fresnel rim, and dark sync', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/140.0')
    vi.mocked(supportsFirefoxGlass).mockReturnValue(false)
    const { props } = await mountGlass({ variant: 'modal', interactive: true, active: true, clear: true })
    expect(glass().dataset.glassVariant).toBe('modal')
    expect(glass().classList.contains('is-active')).toBe(true)
    expect(glass().classList.contains('is-clear')).toBe(true)
    expect(glass().style.getPropertyValue('--lens-filter')).toContain('saturate(1.76)')
    expect(glass().style.getPropertyValue('--lens-filter')).not.toContain('brightness(')
    expect(glass().querySelectorAll('feDisplacementMap')).toHaveLength(3)
    expect(glass().querySelector('feDisplacementMap:nth-of-type(2)')?.getAttribute('scale')).toBe('48')
    expect(glass().querySelector('feGaussianBlur')?.getAttribute('stdDeviation')).toBe('3.2')
    expect(glass().querySelector('.lens-press-light')).not.toBeNull()
    expect(glassShadingDataUrl).toHaveBeenLastCalledWith(300, 100, 24, expect.objectContaining({ theme: 'light', variant: 'modal' }))

    // Interactive pointer tracking rotates --lens-rim-angle and lifts --lens-hover / --lens-press.
    vi.spyOn(glass(), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 100))
    const parent = glass().parentElement!
    parent.dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType: 'mouse', clientX: 290, clientY: 10 }))
    parent.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'mouse', button: 0, clientX: 290, clientY: 10 }))
    await settle()
    expect(Number.parseFloat(glass().style.getPropertyValue('--lens-rim-angle'))).toBeGreaterThan(135)
    expect(Number.parseFloat(glass().style.getPropertyValue('--lens-hover'))).toBeGreaterThan(0)
    expect(Number.parseFloat(glass().style.getPropertyValue('--lens-press'))).toBeGreaterThan(0)
    window.dispatchEvent(new Event('pointerup'))

    props.value.strength = 19
    props.value.frost = 4
    props.value.dispersion = 0
    props.value.edges = 'bottom'
    props.value.active = false
    document.documentElement.classList.add('dark')
    await settle()
    expect(glass().classList.contains('is-bottom-edge')).toBe(true)
    expect(glass().querySelectorAll('feDisplacementMap')).toHaveLength(1)
    expect(glass().querySelector('feDisplacementMap')?.getAttribute('scale')).toBe('19')
    expect(glass().querySelector('feGaussianBlur')?.getAttribute('stdDeviation')).toBe('4')
    expect(glass().style.getPropertyValue('--lens-filter')).toContain('brightness(1.04)')
    expect(glassLensDataUrl).toHaveBeenLastCalledWith(300, 100, 0, expect.objectContaining({ edges: 'bottom' }))
    expect(glassShadingDataUrl).toHaveBeenLastCalledWith(300, 100, 0, expect.objectContaining({ theme: 'dark', edges: 'bottom' }))
  })

  it('keeps reduced SVG, disabled glass and reduced transparency behavior', async () => {
    const { props } = await mountGlass()
    props.value.reduced = true
    await settle()
    expect(glass().querySelectorAll('feDisplacementMap')).toHaveLength(1)
    expect(glass().querySelector('feDisplacementMap')?.getAttribute('scale')).toBe('26')
    props.value.disabled = true
    await settle()
    expect(glass().classList.contains('is-opaque')).toBe(true)
    expect(glass().dataset.refraction).toBe('fallback')
    expect(glass().dataset.glassMode).toBe('solid')
    expect(sceneStops[0]).toHaveBeenCalledTimes(1)
    props.value.disabled = false
    await settle()
    expect(glass().dataset.refraction).toBe('firefox')
    expect(glass().dataset.glassMode).toBe('refract')
    changeMedia('(prefers-reduced-transparency: reduce)', true)
    await settle()
    expect(glass().dataset.refraction).toBe('fallback')
    expect(glass().dataset.glassMode).toBe('solid')
    expect(sceneStops[1]).toHaveBeenCalledTimes(1)
    changeMedia('(prefers-reduced-transparency: reduce)', false)
    await settle()
    expect(glass().dataset.refraction).toBe('firefox')
  })

  it('removes the experiment without hiding the native setting or resetting storage', () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
    const general = read('../components/Settings/General/General.vue')
    expect(general).not.toMatch(/firefoxWebGL|firefox_webgl/)
    expect(general).toContain('v-if="canChooseFirefoxGlass && !settings.disableFrostedGlass"')
    expect(general).toContain('v-model="settings.firefoxPreferScrollSync"')
    const storage = read('../logic/storage.ts')
    expect(storage).not.toContain('firefoxWebGL')
    expect(storage).toContain('firefoxPreferScrollSync: false')
    for (const locale of ['cmn-CN', 'cmn-TW', 'en', 'jyut']) {
      const text = read(`../_locales/${locale}.yml`)
      expect(text).not.toMatch(/^\s+firefox_webgl(?:_desc)?:/m)
      expect(text).toContain('firefox_prefer_scroll_sync:')
    }
    for (const path of ['../utils/firefoxGlassWebGL.ts', '../utils/glassWebGLGeometry.ts', '../vendor/glassRasterizer.js', '../vendor/glassRasterizer.d.ts'])
      expect(existsSync(new URL(path, import.meta.url))).toBe(false)
  })

  it('routes tier="micro" to frost fallback on Firefox modes while preserving Chromium SVG refraction', async () => {
    await mountGlass({ variant: 'control', tier: 'micro' })
    expect(glass().dataset.glassTier).toBe('micro')
    expect(glass().dataset.refraction).toBe('fallback')
    expect(glass().dataset.glassMode).toBe('frost')
    expect(acquireFirefoxLiveSlot).not.toHaveBeenCalled()
    expect(observeFirefoxGlass).not.toHaveBeenCalled()

    settings.value.firefoxPreferScrollSync = true
    await settle()
    expect(glass().dataset.refraction).toBe('fallback')
    expect(glass().dataset.glassMode).toBe('frost')
    expect(glass().querySelector('feOffset')).toBeNull()

    app!.unmount()
    app = undefined
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/140.0')
    vi.mocked(supportsFirefoxGlass).mockReturnValue(false)
    await mountGlass({ variant: 'control', tier: 'micro' })
    expect(glass().dataset.glassTier).toBe('micro')
    expect(glass().dataset.refraction).toBe('svg')
    expect(glass().dataset.glassMode).toBe('refract')
  })

  it('routes variant="popover" tier="micro" to frost fallback without -moz-element() on Firefox while keeping Chromium SVG frost', async () => {
    await mountGlass({ variant: 'popover', tier: 'micro' })
    expect(glass().dataset.glassVariant).toBe('popover')
    expect(glass().dataset.glassTier).toBe('micro')
    expect(glass().dataset.refraction).toBe('fallback')
    expect(glass().dataset.glassMode).toBe('frost')
    expect(glass().querySelector('.lens-scene, .lens-source')).toBeNull()
    expect(acquireFirefoxLiveSlot).not.toHaveBeenCalled()
    expect(observeFirefoxGlass).not.toHaveBeenCalled()

    settings.value.firefoxPreferScrollSync = true
    await settle()
    expect(glass().dataset.refraction).toBe('fallback')
    expect(glass().dataset.glassMode).toBe('frost')
    expect(glass().querySelector('.lens-scene, .lens-source, feOffset')).toBeNull()
    expect(acquireFirefoxLiveSlot).not.toHaveBeenCalled()
    expect(observeFirefoxGlass).not.toHaveBeenCalled()

    app!.unmount()
    app = undefined
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/140.0')
    vi.mocked(supportsFirefoxGlass).mockReturnValue(false)
    const { props } = await mountGlass({ variant: 'popover', tier: 'micro' })
    expect(glass().dataset.glassVariant).toBe('popover')
    expect(glass().dataset.glassTier).toBe('micro')
    expect(glass().dataset.refraction).toBe('svg')
    expect(glass().dataset.glassMode).toBe('refract')
    expect(glass().querySelector('feGaussianBlur')?.getAttribute('stdDeviation')).toBe('10')

    props.value.reduced = true
    await settle()
    expect(glass().dataset.refraction).toBe('svg')
    expect(glass().querySelector('feGaussianBlur')?.getAttribute('stdDeviation')).toBe('5')
    expect(observeFirefoxGlass).not.toHaveBeenCalled()
  })

  it('falls back cleanly when a Firefox live slot is denied and toggles observation without leaks', async () => {
    vi.mocked(acquireFirefoxLiveSlot).mockImplementation((_root, _el, _priority, onGrantChange) => {
      slotGrantCallbacks.push(onGrantChange)
      onGrantChange(false)
      const stop = vi.fn()
      slotStops.push(stop)
      return stop
    })
    await mountGlass({ variant: 'popover' })
    expect(glass().dataset.refraction).toBe('fallback')
    expect(glass().dataset.glassMode).toBe('frost')
    expect(observeFirefoxGlass).not.toHaveBeenCalled()

    slotGrantCallbacks[0](true)
    slotGrantCallbacks[0](true)
    await settle()
    expect(observeFirefoxGlass).toHaveBeenCalledTimes(1)
    expect(glass().dataset.refraction).toBe('firefox')

    slotGrantCallbacks[0](false)
    await settle()
    expect(sceneStops[0]).toHaveBeenCalledTimes(1)
    expect(scrollActivityStops[0]).toHaveBeenCalledTimes(1)
    expect(glass().dataset.refraction).toBe('fallback')

    slotGrantCallbacks[0](true)
    await settle()
    expect(observeFirefoxGlass).toHaveBeenCalledTimes(2)
    expect(glass().dataset.refraction).toBe('firefox')

    app!.unmount()
    app = undefined
    expect(sceneStops[1]).toHaveBeenCalledTimes(1)
    expect(scrollActivityStops[1]).toHaveBeenCalledTimes(1)
    expect(slotStops[0]).toHaveBeenCalledTimes(1)
  })

  it('downgrades Firefox live mode to single-pass achromatic displacement while scrolling and restores 3 passes at rest', async () => {
    await mountGlass()
    expect(glass().querySelectorAll('feDisplacementMap')).toHaveLength(3)
    expect(glass().dataset.glassFirefoxScrolling).toBeUndefined()

    scrollActivityCallbacks[0](true)
    await settle()
    expect(glass().dataset.glassFirefoxScrolling).toBe('true')
    expect(glass().querySelectorAll('feDisplacementMap')).toHaveLength(1)
    expect(glass().querySelector('feDisplacementMap')?.getAttribute('scale')).toBe('52')
    expect(glass().querySelector<HTMLElement>('.lens-scene')?.style.willChange).toBe('transform')

    scrollActivityCallbacks[0](false)
    await settle()
    expect(glass().dataset.glassFirefoxScrolling).toBeUndefined()
    expect(glass().querySelectorAll('feDisplacementMap')).toHaveLength(3)
    expect(glass().querySelector<HTMLElement>('.lens-scene')?.style.willChange).toBe('')
  })

  it('flattens Chromium feDisplacementMap scales by 0.86 on active press without regenerating maps and restores on release', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/140.0')
    vi.mocked(supportsFirefoxGlass).mockReturnValue(false)
    await mountGlass({ variant: 'control', interactive: true })
    vi.spyOn(glass(), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 100))
    const mapsBefore = vi.mocked(glassLensDataUrl).mock.calls.length
    const scales = () => Array.from(glass().querySelectorAll('feDisplacementMap'), node => Number(node.getAttribute('scale')))

    expect(scales().map(v => Number(v.toFixed(3)))).toEqual([63, 56, 49])
    const parent = glass().parentElement!
    parent.dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType: 'mouse', clientX: 120, clientY: 50 }))
    await settle()
    expect(scales().map(v => Number(v.toFixed(3)))).toEqual([63, 56, 49])

    parent.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'mouse', button: 0, clientX: 120, clientY: 50 }))
    await settle()
    expect(scales()[0]).toBeCloseTo(56 * 0.86 * 1.125, 3)
    expect(scales()[1]).toBeCloseTo(56 * 0.86, 3)
    expect(scales()[2]).toBeCloseTo(56 * 0.86 * 0.875, 3)
    expect(Number.parseFloat(glass().style.getPropertyValue('--lens-glow'))).toBeGreaterThan(0)
    expect(glassLensDataUrl).toHaveBeenCalledTimes(mapsBefore)

    window.dispatchEvent(new Event('pointerup'))
    await settle()
    expect(scales().map(v => Number(v.toFixed(3)))).toEqual([63, 56, 49])
  })

  it('omits clipping brightness lift in light mode while preserving dark-mode rest and active brightness', async () => {
    // Firefox live mode in light theme omits brightness().
    await mountGlass({ variant: 'chrome', active: false })
    expect(glass().dataset.refraction).toBe('firefox')
    expect(glass().style.getPropertyValue('--lens-filter')).toContain('saturate(1.35)')
    expect(glass().style.getPropertyValue('--lens-filter')).not.toContain('brightness(')

    app!.unmount()
    app = undefined
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/140.0')
    vi.mocked(supportsFirefoxGlass).mockReturnValue(false)
    const { props } = await mountGlass({ variant: 'chrome', active: false })
    expect(glass().dataset.refraction).toBe('svg')
    expect(glass().style.getPropertyValue('--lens-filter')).toContain('saturate(1.88)')
    expect(glass().style.getPropertyValue('--lens-filter')).not.toContain('brightness(')

    props.value.active = true
    await settle()
    expect(glass().style.getPropertyValue('--lens-filter')).not.toContain('brightness(')

    document.documentElement.classList.add('dark')
    await settle()
    expect(glass().style.getPropertyValue('--lens-filter')).toContain('brightness(1.09)')

    props.value.active = false
    await settle()
    expect(glass().style.getPropertyValue('--lens-filter')).toContain('brightness(1.04)')
  })
})
