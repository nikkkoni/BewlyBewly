import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  acquireFirefoxLiveSlot,
  collectGlassSources,
  getFirefoxSurfacePriority,
  glassScenePlacement,
  MAX_FIREFOX_LIVE_SURFACES,
  observeFirefoxGlass,
  shouldUseFirefoxLiveRefraction,
} from '../utils/firefoxGlass'
import {
  createDeferredMutationHandler,
  type GlassFrameContext,
  observeGlassScroll,
  subscribeGlassScrollActivity,
} from '../utils/glassMotion'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document, 'mozSetImageElement')
  document.body.replaceChildren()
})

function scrollingScene() {
  vi.useFakeTimers()
  const frames = new Map<number, FrameRequestCallback>()
  let nextFrame = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback)
    return nextFrame
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  const register = vi.fn()
  Object.defineProperty(document, 'mozSetImageElement', { value: register, configurable: true })
  const host = document.createElement('div')
  document.body.append(host)
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = '<div id="scroller"><main data-glass-scene></main></div><div class="bew-liquid-glass"></div>'
  const source = root.querySelector<HTMLElement>('main')!
  const surface = root.querySelector<HTMLElement>('.bew-liquid-glass')!
  const scroller = root.querySelector<HTMLElement>('#scroller')!
  for (const element of [source, surface, scroller]) {
    element.getBoundingClientRect = vi.fn(() => new DOMRect(0, 0, 300, 100))
    Object.defineProperties(element, { clientWidth: { value: 300 }, clientHeight: { value: 100 } })
  }
  const publish = vi.fn()
  const stop = observeFirefoxGlass(surface, publish)
  const tick = () => {
    const pending = [...frames.values()]
    frames.clear()
    pending.forEach(callback => callback(performance.now()))
  }
  tick()
  publish.mockClear()
  vi.mocked(source.getBoundingClientRect).mockClear()
  return { root, scroller, source, surface, publish, stop, tick, register }
}

describe('firefox live glass scenes', () => {
  it('keeps registered images alive and shares a scroll listener across surfaces', () => {
    const { root, scroller, source, surface, stop, tick, register } = scrollingScene()
    const addListener = vi.spyOn(root, 'addEventListener')
    const secondStop = observeFirefoxGlass(surface, vi.fn())
    try {
      tick()
      expect(addListener.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(0)
      expect(register).toHaveBeenCalledTimes(1)
      vi.mocked(source.getBoundingClientRect).mockClear()
      for (let i = 0; i < 8; i++) {
        scroller.dispatchEvent(new Event('scroll'))
        tick()
      }
      expect(register).toHaveBeenCalledTimes(1)
      expect(source.getBoundingClientRect).toHaveBeenCalledTimes(8)
      expect(root.host.hasAttribute('data-glass-scrolling')).toBe(false)
      expect(surface.hasAttribute('data-glass-scrolling')).toBe(false)
    }
    finally {
      secondStop()
      stop()
      addListener.mockRestore()
    }
    expect(register).toHaveBeenLastCalledWith(expect.any(String), null)
  })

  it('keeps live content but excludes glass and its foreground from paint cycles', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' })
    root.innerHTML = `<div data-glass-scene id="wallpaper"></div>
      <main data-glass-scene><div><header><section><div class="bew-liquid-glass"></div><button>Tab</button></section></header>
      <article id="feed"><img><p>Video content</p></article></div></main>`
    expect(collectGlassSources(root).map(element => element.id)).toEqual(['wallpaper', 'feed'])
    expect(collectGlassSources(root).some(element => element.querySelector('.bew-liquid-glass'))).toBe(false)
  })

  it('aligns live images after scrolling and clips content to its scroll viewport', () => {
    const glass = { left: 100, top: 40, right: 300, bottom: 140, width: 200, height: 100 }
    const source = { left: 50, top: -300, right: 450, bottom: 700, width: 400, height: 1000 }
    const clip = { left: 0, top: 64, right: 800, bottom: 600, width: 800, height: 536 }
    expect(glassScenePlacement(source, glass, clip, 200, 100)).toEqual({
      backgroundPosition: '-50px -340px',
      backgroundSize: '400px 1000px',
      clipPath: 'inset(24px 0px 0px 0px)',
    })
  })

  it('uses native page siblings without capturing the extension host', () => {
    document.body.innerHTML = '<main id="native-page"></main><div id="bewly"></div><script></script>'
    const root = document.querySelector('#bewly')!.attachShadow({ mode: 'open' })
    root.innerHTML = '<div class="bew-liquid-glass"></div>'
    expect(collectGlassSources(root).map(element => element.id)).toEqual(['native-page'])
  })

  it('accounts for scaled controls and skips offscreen or zero-size geometry', () => {
    const source = { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }
    const glass = { left: 100, top: 40, right: 500, bottom: 240, width: 400, height: 200 }
    expect(glassScenePlacement(source, glass, source, 200, 100)?.backgroundPosition).toBe('-50px -20px')
    expect(glassScenePlacement(source, glass, source, 200, 100)?.backgroundSize).toBe('400px 300px')
    expect(glassScenePlacement(source, { ...glass, left: 900, right: 1300 }, source, 200, 100)).toBeNull()
    expect(glassScenePlacement(source, { ...glass, width: 0 }, source, 200, 100)).toBeNull()
    expect(glassScenePlacement(source, glass, source, 0, 100)).toBeNull()
  })

  it('shares live images and unregisters them after the last surface stops', () => {
    const callbacks: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => callbacks.push(callback))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
    })
    const register = vi.fn()
    Object.defineProperty(document, 'mozSetImageElement', { value: register, configurable: true })
    const host = document.createElement('div')
    document.body.append(host)
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = '<div data-glass-scene></div><div class="bew-liquid-glass"></div><div class="bew-liquid-glass"></div>'
    for (const element of Array.from(root.children)) {
      element.getBoundingClientRect = () => new DOMRect(0, 0, 300, 100)
      Object.defineProperties(element, { clientWidth: { value: 300 }, clientHeight: { value: 100 } })
    }
    const publish = vi.fn()
    const stops = Array.from(root.querySelectorAll<HTMLElement>('.bew-liquid-glass')).map(element => observeFirefoxGlass(element, publish))
    callbacks.splice(0).forEach(callback => callback(0))
    expect(register).toHaveBeenCalledTimes(1)
    stops[0]()
    expect(register).toHaveBeenCalledTimes(1)
    stops[1]()
    expect(register).toHaveBeenLastCalledWith(expect.any(String), null)
    expect(publish).toHaveBeenLastCalledWith([])
    Reflect.deleteProperty(document, 'mozSetImageElement')
  })

  it('updates moving image coordinates in the next frame without hiding refraction', () => {
    const { scroller, source, surface, publish, stop, tick } = scrollingScene()
    try {
      for (let i = 1; i <= 8; i++) {
        source.getBoundingClientRect = () => new DOMRect(0, -i * 5, 300, 100)
        scroller.dispatchEvent(new Event('scroll'))
        tick()
        expect(publish.mock.lastCall?.[0][0].backgroundPosition).toBe(`0px ${-i * 5}px`)
        expect(surface.hasAttribute('data-glass-scrolling')).toBe(false)
      }
      expect(publish).toHaveBeenCalledTimes(8)
    }
    finally {
      stop()
    }
  })

  it('coalesces repeated scroll events and synchronizes the final scrollend position', () => {
    const { scroller, source, publish, stop, tick } = scrollingScene()
    try {
      source.getBoundingClientRect = vi.fn(() => new DOMRect(0, -20, 300, 100))
      for (let i = 0; i < 8; i++)
        scroller.dispatchEvent(new Event('scroll'))
      expect(publish).not.toHaveBeenCalled()
      tick()
      expect(publish).toHaveBeenCalledTimes(1)
      expect(source.getBoundingClientRect).toHaveBeenCalledTimes(1)
      source.getBoundingClientRect = () => new DOMRect(0, -35, 300, 100)
      scroller.dispatchEvent(new Event('scrollend'))
      tick()
      expect(publish.mock.lastCall?.[0][0].backgroundPosition).toBe('0px -35px')
      tick()
      expect(publish).toHaveBeenCalledTimes(2)
    }
    finally {
      stop()
    }
  })

  it('releases sources outside the surface and registers them again on return', () => {
    const { scroller, source, publish, stop, tick, register } = scrollingScene()
    try {
      source.getBoundingClientRect = () => new DOMRect(0, -200, 300, 100)
      scroller.dispatchEvent(new Event('scroll'))
      tick()
      expect(publish).toHaveBeenLastCalledWith([])
      expect(register).toHaveBeenLastCalledWith(expect.any(String), null)
      source.getBoundingClientRect = () => new DOMRect(0, -10, 300, 100)
      scroller.dispatchEvent(new Event('scroll'))
      tick()
      expect(register).toHaveBeenLastCalledWith(expect.any(String), source)
      expect(publish.mock.lastCall?.[0][0].backgroundPosition).toBe('0px -10px')
    }
    finally {
      stop()
    }
  })

  it('captures nested and native scrollers and cancels queued updates on cleanup', () => {
    const { scroller, source, publish, stop, tick } = scrollingScene()
    const nativeScroller = document.createElement('div')
    document.body.append(nativeScroller)
    source.getBoundingClientRect = () => new DOMRect(0, -10, 300, 100)
    scroller.dispatchEvent(new Event('scroll'))
    nativeScroller.dispatchEvent(new Event('scroll'))
    tick()
    expect(publish).toHaveBeenCalledTimes(1)
    source.getBoundingClientRect = () => new DOMRect(0, -20, 300, 100)
    nativeScroller.dispatchEvent(new Event('scroll'))
    tick()
    expect(publish.mock.lastCall?.[0][0].backgroundPosition).toBe('0px -20px')
    nativeScroller.dispatchEvent(new Event('scroll'))
    stop()
    publish.mockClear()
    nativeScroller.dispatchEvent(new Event('scroll'))
    nativeScroller.dispatchEvent(new Event('scrollend'))
    tick()
    expect(publish).not.toHaveBeenCalled()
  })

  it('excludes melt-bridge overlays from collected glass sources without dropping sibling content', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' })
    root.innerHTML = `
      <div class="bew-glass-melt-bridge" id="portal"></div>
      <main data-glass-scene>
        <div class="bew-glass-melt-bridge" id="nested-bridge"></div>
        <article id="feed"><p>Video content</p></article>
      </main>
    `
    expect(collectGlassSources(root).map(element => element.id)).toEqual(['feed'])
  })

  it('batches every 2-phase read before any write within one animation frame', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    const host = document.createElement('div')
    document.body.append(host)
    const root = host.attachShadow({ mode: 'open' })
    const scroller = document.createElement('div')
    root.append(scroller)
    const order: string[] = []
    const reasons: GlassFrameContext['reason'][] = []

    const stopFirst = observeGlassScroll(root, {
      read(context) {
        order.push('read-1')
        reasons.push(context.reason)
        return 'payload-1'
      },
      write(value) {
        order.push(`write-1:${value}`)
      },
    })
    const stopSecond = observeGlassScroll(root, {
      read() {
        order.push('read-2')
        return 'payload-2'
      },
      write(value) {
        order.push(`write-2:${value}`)
      },
    })

    try {
      scroller.dispatchEvent(new Event('scroll'))
      frames.splice(0).forEach(callback => callback(0))
      expect(order).toEqual(['read-1', 'read-2', 'write-1:payload-1', 'write-2:payload-2'])
      expect(reasons).toEqual(['scroll'])

      scroller.dispatchEvent(new Event('scrollend'))
      frames.splice(0).forEach(callback => callback(16))
      expect(reasons).toEqual(['scroll', 'scrollend'])
    }
    finally {
      stopFirst()
      stopSecond()
    }
  })

  it('tracks shared scroll activity across scrollend and idle timer fallback', () => {
    vi.useFakeTimers()
    const host = document.createElement('div')
    document.body.append(host)
    const root = host.attachShadow({ mode: 'open' })
    const scroller = document.createElement('div')
    root.append(scroller)
    const states: boolean[] = []
    const stop = subscribeGlassScrollActivity(root, scrolling => states.push(scrolling), 140)

    try {
      scroller.dispatchEvent(new Event('scroll'))
      scroller.dispatchEvent(new Event('scroll'))
      expect(states).toEqual([true])

      vi.advanceTimersByTime(100)
      scroller.dispatchEvent(new Event('scroll'))
      vi.advanceTimersByTime(100)
      expect(states).toEqual([true])

      vi.advanceTimersByTime(40)
      expect(states).toEqual([true, false])

      scroller.dispatchEvent(new Event('scroll'))
      scroller.dispatchEvent(new Event('scrollend'))
      scroller.dispatchEvent(new Event('scrollend'))
      expect(states).toEqual([true, false, true, false])
    }
    finally {
      stop()
    }

    scroller.dispatchEvent(new Event('scroll'))
    expect(states).toEqual([true, false, true, false])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores glass overlay mutations, throttles bursts while scrolling, and flushes once on scrollend', () => {
    vi.useFakeTimers()
    const host = document.createElement('div')
    document.body.append(host)
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `
      <div id="scroller"><main id="feed"></main></div>
      <div class="bew-liquid-glass"><span id="inner-glass"></span></div>
      <div class="bew-glass-melt-bridge"><span id="inner-bridge"></span></div>
    `
    const scroller = root.querySelector<HTMLElement>('#scroller')!
    const feed = root.querySelector<HTMLElement>('#feed')!
    const innerGlass = root.querySelector<HTMLElement>('#inner-glass')!
    const innerBridge = root.querySelector<HTMLElement>('#inner-bridge')!
    const portalBridge = document.createElement('div')
    portalBridge.className = 'bew-glass-melt-bridge'

    const recordFor = (target: Node, addedNodes: Node[] = []): MutationRecord => ({
      type: 'childList',
      target,
      addedNodes: addedNodes as unknown as NodeList,
      removedNodes: [] as unknown as NodeList,
      previousSibling: null,
      nextSibling: null,
      attributeName: null,
      attributeNamespace: null,
      oldValue: null,
    })

    const onMutate = vi.fn()
    const handler = createDeferredMutationHandler(root, onMutate, 180)

    try {
      handler.handle([recordFor(innerGlass), recordFor(innerBridge), recordFor(root, [portalBridge])])
      expect(onMutate).not.toHaveBeenCalled()

      scroller.dispatchEvent(new Event('scroll'))
      handler.handle([recordFor(feed)])
      vi.advanceTimersByTime(60)
      scroller.dispatchEvent(new Event('scroll'))
      handler.handle([recordFor(feed)])
      vi.advanceTimersByTime(60)
      scroller.dispatchEvent(new Event('scroll'))
      expect(onMutate).not.toHaveBeenCalled()

      vi.advanceTimersByTime(60)
      expect(onMutate).toHaveBeenCalledTimes(1)

      handler.handle([recordFor(feed)])
      expect(onMutate).toHaveBeenCalledTimes(1)
      scroller.dispatchEvent(new Event('scrollend'))
      expect(onMutate).toHaveBeenCalledTimes(2)

      vi.advanceTimersByTime(300)
      expect(onMutate).toHaveBeenCalledTimes(2)
    }
    finally {
      handler.disconnect()
    }

    expect(vi.getTimerCount()).toBe(0)
  })

  it('enforces the Firefox live slot budget by priority and frees slots when elements leave the viewport', () => {
    let observerCallback: IntersectionObserverCallback | undefined
    const disconnected = vi.fn()
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) {
        observerCallback = callback
      }

      observe() {}
      unobserve() {}
      disconnect() {
        disconnected()
      }
    })

    const root = document.createElement('div').attachShadow({ mode: 'open' })
    document.body.append(root.host)
    const emit = (entries: Array<{ target: Element, isIntersecting: boolean }>) => {
      observerCallback?.(
        entries.map(item => ({
          target: item.target,
          isIntersecting: item.isIntersecting,
          intersectionRatio: item.isIntersecting ? 1 : 0,
        })) as IntersectionObserverEntry[],
        {} as IntersectionObserver,
      )
    }

    const granted = new Map<number, boolean>()
    const events: string[] = []
    const elements: HTMLDivElement[] = []
    const releases: Array<() => void> = []
    const priorities = [
      getFirefoxSurfacePriority('control'),
      getFirefoxSurfacePriority('search'),
      getFirefoxSurfacePriority('popover'),
      getFirefoxSurfacePriority('modal'),
      getFirefoxSurfacePriority('chrome'),
      getFirefoxSurfacePriority('chrome', 'bottom'),
      getFirefoxSurfacePriority('control'),
      getFirefoxSurfacePriority('search'),
      getFirefoxSurfacePriority('popover'),
      getFirefoxSurfacePriority('lens'),
    ]

    for (let i = 0; i < priorities.length; i++) {
      const el = document.createElement('div')
      root.append(el)
      elements.push(el)
      granted.set(i, false)
      releases.push(acquireFirefoxLiveSlot(root, el, priorities[i], (next) => {
        granted.set(i, next)
        events.push(`${i}:${next}`)
      }))
    }

    try {
      emit(elements.map(target => ({ target, isIntersecting: true })))
      const activeIndices = [...granted.entries()].filter(([, value]) => value).map(([index]) => index)
      expect(activeIndices).toHaveLength(MAX_FIREFOX_LIVE_SURFACES)
      // Lowest priority lens (index 9, 60) and second control (index 6, 70 FIFO tie-break) wait for a slot.
      expect(granted.get(9)).toBe(false)
      expect(granted.get(6)).toBe(false)
      expect(granted.get(0)).toBe(true)
      expect(granted.get(5)).toBe(true)

      events.length = 0
      emit([{ target: elements[5], isIntersecting: false }])
      expect(granted.get(5)).toBe(false)
      expect(granted.get(6)).toBe(true)
      expect(events).toEqual(['5:false', '6:true'])
    }
    finally {
      releases.forEach(release => release())
    }

    expect(disconnected).toHaveBeenCalledTimes(1)
  })

  it('gates Firefox live refraction for micro tiers, lenses, and nested controls while keeping outer macro panels', () => {
    document.body.innerHTML = `
      <header id="topbar"><div class="bew-liquid-glass" id="topbar-glass"></div></header>
      <div class="bew-glass-surface bew-refracting-popup">
        <div class="bew-liquid-glass" id="popup-glass"></div>
        <button><div class="bew-liquid-glass" id="nested-btn-glass"></div></button>
      </div>
      <div class="settings-content">
        <div class="bew-liquid-glass" id="settings-glass"></div>
        <div class="bew-glass-surface"><div class="bew-liquid-glass" id="nested-surface-glass"></div></div>
      </div>
    `
    const topbarGlass = document.querySelector<HTMLElement>('#topbar-glass')!
    const popupGlass = document.querySelector<HTMLElement>('#popup-glass')!
    const nestedBtnGlass = document.querySelector<HTMLElement>('#nested-btn-glass')!
    const settingsGlass = document.querySelector<HTMLElement>('#settings-glass')!
    const nestedSurfaceGlass = document.querySelector<HTMLElement>('#nested-surface-glass')!

    expect(shouldUseFirefoxLiveRefraction(topbarGlass, { variant: 'chrome' })).toBe(true)
    expect(shouldUseFirefoxLiveRefraction(popupGlass, { variant: 'popover' })).toBe(true)
    expect(shouldUseFirefoxLiveRefraction(settingsGlass, { variant: 'modal' })).toBe(true)
    expect(shouldUseFirefoxLiveRefraction(topbarGlass, { tier: 'micro', variant: 'chrome' })).toBe(false)
    expect(shouldUseFirefoxLiveRefraction(topbarGlass, { variant: 'lens' })).toBe(false)
    expect(shouldUseFirefoxLiveRefraction(nestedBtnGlass, { variant: 'control' })).toBe(false)
    expect(shouldUseFirefoxLiveRefraction(nestedSurfaceGlass, { variant: 'popover' })).toBe(false)
    expect(shouldUseFirefoxLiveRefraction(nestedBtnGlass, { tier: 'surface', variant: 'control' })).toBe(true)
  })
})
