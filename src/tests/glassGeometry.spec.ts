import { afterEach, describe, expect, it, vi } from 'vitest'

import { createGlassMeasurements, invalidateGlassGeometry } from '../utils/glassGeometry'

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe('glass frame measurements', () => {
  it('shares bounds and ancestor clipping reads while keeping the next frame fresh', () => {
    document.body.innerHTML = '<div id="clip" style="overflow-x:hidden;overflow-y:scroll"><main></main><aside></aside></div>'
    const clipper = document.querySelector<HTMLElement>('#clip')!
    const first = document.querySelector<HTMLElement>('main')!
    const second = document.querySelector<HTMLElement>('aside')!
    const bounds = vi.spyOn(clipper, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 30, 200, 100))
    const computed = vi.spyOn(window, 'getComputedStyle')
    const frame = createGlassMeasurements()
    expect(frame.clip(first)).toEqual({ left: 20, top: 30, right: 220, bottom: 130, width: 200, height: 100 })
    expect(frame.clip(second)).toEqual(frame.clip(first))
    frame.rect(clipper)
    expect(bounds).toHaveBeenCalledTimes(1)
    expect(computed.mock.calls.filter(([element]) => element === clipper)).toHaveLength(1)
    bounds.mockReturnValue(new DOMRect(20, 60, 200, 80))
    const next = createGlassMeasurements()
    expect(next.clip(first)).toEqual({ left: 20, top: 60, right: 220, bottom: 140, width: 200, height: 80 })
    expect(bounds).toHaveBeenCalledTimes(2)
  })

  it('intersects nested clipping axes and refreshes visibility changes', () => {
    document.body.innerHTML = '<div id="outer" style="overflow-x:hidden"><div id="inner" style="overflow-y:auto"><main></main></div></div>'
    const outer = document.querySelector<HTMLElement>('#outer')!
    const inner = document.querySelector<HTMLElement>('#inner')!
    const source = document.querySelector<HTMLElement>('main')!
    outer.getBoundingClientRect = () => new DOMRect(30, 0, 200, 500)
    inner.getBoundingClientRect = () => new DOMRect(0, 60, 400, 90)
    expect(createGlassMeasurements().clip(source)).toEqual({ left: 30, top: 60, right: 230, bottom: 150, width: 200, height: 90 })
    inner.style.opacity = '0'
    expect(createGlassMeasurements().clip(source).width).toBe(0)
    inner.style.opacity = '1'
    outer.style.display = 'none'
    const hidden = createGlassMeasurements().clip(source)
    expect(hidden.right <= hidden.left || hidden.bottom <= hidden.top).toBe(true)
    outer.style.display = 'block'
    expect(createGlassMeasurements().clip(source).height).toBe(90)
  })

  it('shifts cached non-sticky rects arithmetically on pure scroll frames without re-reading layout', () => {
    let scrollY = 0
    vi.spyOn(window, 'scrollX', 'get').mockReturnValue(0)
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY)
    document.body.innerHTML = `
      <header id="fixed" style="position:fixed;top:0"></header>
      <div id="scroller" style="overflow-y:auto"><main id="content"></main></div>
    `
    const fixed = document.querySelector<HTMLElement>('#fixed')!
    const scroller = document.querySelector<HTMLElement>('#scroller')!
    const content = document.querySelector<HTMLElement>('#content')!
    scroller.scrollTop = 0
    const fixedBounds = vi.spyOn(fixed, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1280, 64))
    const scrollerBounds = vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 64, 1280, 600))
    const contentBounds = vi.spyOn(content, 'getBoundingClientRect').mockReturnValue(new DOMRect(16, 120, 800, 2000))
    const computed = vi.spyOn(window, 'getComputedStyle')

    try {
      const initial = createGlassMeasurements({ root: document, reason: 'layout' })
      expect(initial.rect(fixed).top).toBe(0)
      expect(initial.rect(content).top).toBe(120)
      expect(initial.clip(content).top).toBe(64)
      expect(fixedBounds).toHaveBeenCalledTimes(1)
      expect(scrollerBounds).toHaveBeenCalledTimes(1)
      expect(contentBounds).toHaveBeenCalledTimes(1)
      computed.mockClear()

      scrollY = 40
      scroller.scrollTop = 75
      const scrolled = createGlassMeasurements({ root: document, reason: 'scroll', scrollTargets: [scroller] })
      expect(scrolled.rect(fixed).top).toBe(0)
      expect(scrolled.rect(content).top).toBe(5)
      expect(scrolled.clip(content).top).toBe(24)
      expect(fixedBounds).toHaveBeenCalledTimes(1)
      expect(scrollerBounds).toHaveBeenCalledTimes(1)
      expect(contentBounds).toHaveBeenCalledTimes(1)
      expect(computed).not.toHaveBeenCalled()

      contentBounds.mockReturnValue(new DOMRect(16, 2, 800, 2000))
      const settled = createGlassMeasurements({ root: document, reason: 'scrollend' })
      expect(settled.rect(content).top).toBe(2)
      expect(contentBounds).toHaveBeenCalledTimes(2)

      invalidateGlassGeometry(document)
      scrollY = 90
      contentBounds.mockReturnValue(new DOMRect(16, -48, 800, 2000))
      const afterInvalidate = createGlassMeasurements({ root: document, reason: 'scroll' })
      expect(afterInvalidate.rect(content).top).toBe(-48)
      expect(contentBounds).toHaveBeenCalledTimes(3)
    }
    finally {
      invalidateGlassGeometry(document)
    }
  })

  it('falls back to live measurement for sticky elements and sticky ancestors during scroll', () => {
    let scrollY = 0
    vi.spyOn(window, 'scrollX', 'get').mockReturnValue(0)
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY)
    document.body.innerHTML = '<nav id="tabs" style="position:sticky;top:64px"><div id="glass" style="position:absolute"></div></nav>'
    const tabs = document.querySelector<HTMLElement>('#tabs')!
    const glass = document.querySelector<HTMLElement>('#glass')!
    const glassBounds = vi.spyOn(glass, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 140, 400, 48))

    try {
      expect(createGlassMeasurements({ root: document, reason: 'layout' }).rect(glass).top).toBe(140)
      scrollY = 200
      glassBounds.mockReturnValue(new DOMRect(0, 64, 400, 48))
      expect(createGlassMeasurements({ root: document, reason: 'scroll' }).rect(glass).top).toBe(64)
      expect(glassBounds).toHaveBeenCalledTimes(2)
      expect(tabs.style.position).toBe('sticky')
    }
    finally {
      invalidateGlassGeometry(document)
    }
  })
})
