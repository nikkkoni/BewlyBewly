import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  clearGlassLensCaches,
  createGlassLensMap,
  createGlassShadingMap,
  glassLensDataUrl,
  glassShadingDataUrl,
  MAX_CACHE_ENTRIES,
} from '../utils/glassLens'

afterEach(() => {
  clearGlassLensCaches()
  vi.restoreAllMocks()
})

describe('glass lens geometry', () => {
  it('bends the outer rim monotonically inward with no crease while keeping the center neutral', () => {
    const map = createGlassLensMap(300, 100, 30)
    const pixel = (x: number, y: number) => Array.from(map.pixels.slice((y * map.width + x) * 4, (y * map.width + x) * 4 + 4))
    expect(pixel(150, 50)).toEqual([128, 128, 128, 255])
    expect(pixel(0, 0)).toEqual([128, 128, 128, 255])
    expect(pixel(0, 50)[0]).toBeGreaterThan(220)
    expect(pixel(299, 50)[0]).toBeLessThan(36)
    expect(pixel(150, 0)[1]).toBeGreaterThan(220)
    expect(pixel(150, 99)[1]).toBeLessThan(36)
    for (let x = 1; x <= 22; x++)
      expect(pixel(x, 50)[0]).toBeLessThanOrEqual(pixel(x - 1, 50)[0])
  })

  it('supports edge, radial, and bottom-only modes without side edge seams', () => {
    const edge = createGlassLensMap(180, 48, 24, { bendMode: 'edge', bevel: 16 })
    const center = (edge.height / 2 * edge.width + edge.width / 2) * 4
    expect(Array.from(edge.pixels.slice(center, center + 4))).toEqual([128, 128, 128, 255])
    expect(edge.pixels[(24 * edge.width + 1) * 4]).toBeGreaterThan(200)

    const bottom = createGlassLensMap(400, 64, 0, { bendMode: 'bezel', edges: 'bottom', bevel: 18 })
    const leftMid = (32 * bottom.width + 0) * 4
    const topMid = (0 * bottom.width + 200) * 4
    const bottomMid = (63 * bottom.width + 200) * 4
    expect(Array.from(bottom.pixels.slice(leftMid, leftMid + 4))).toEqual([128, 128, 128, 255])
    expect(Array.from(bottom.pixels.slice(topMid, topMid + 4))).toEqual([128, 128, 128, 255])
    expect(bottom.pixels[bottomMid]).toBe(128)
    expect(bottom.pixels[bottomMid + 1]).toBeLessThan(40)

    const radial = createGlassLensMap(320, 220, 24, { bendMode: 'radial' })
    const radialCorner = (10 * radial.width + 10) * 4
    expect(radial.pixels[radialCorner]).toBeGreaterThanOrEqual(128)
    expect(radial.pixels[radialCorner + 1]).toBeGreaterThanOrEqual(128)
    const radialCenter = (110 * radial.width + 160) * 4
    expect(Array.from(radial.pixels.slice(radialCenter, radialCenter + 4))).toEqual([128, 128, 128, 255])
  })

  it('keeps opposite edges symmetric, including very wide pills', () => {
    const map = createGlassLensMap(1400, 52, 24)
    const channel = (x: number, y: number, c: number) => map.pixels[(y * map.width + x) * 4 + c]
    for (const [x, y] of [[1, 26], [5, 26], [12, 9], [700, 7]]) {
      expect(channel(x, y, 0) + channel(map.width - x - 1, y, 0)).toBe(256)
      expect(channel(x, y, 1) + channel(x, map.height - y - 1, 1)).toBe(256)
    }
  })

  it('bounds memory for large panels and validates dimensions', () => {
    const map = createGlassLensMap(3840, 2160, 24)
    expect(map.width).toBeLessThanOrEqual(1536)
    expect(map.width * map.height).toBeLessThan(181000)
    expect(map.pixels.length).toBe(map.width * map.height * 4)
    expect(() => createGlassLensMap(0, 10, 2)).toThrow(RangeError)
    expect(() => createGlassLensMap(Number.NaN, 10, 2)).toThrow(RangeError)
  })

  it('supersamples compact pills and droplet thumbs at 2x with symmetric neutral centers', () => {
    const pill = createGlassLensMap(88, 36, 18, { bendMode: 'edge', bevel: 14 })
    expect(pill.width).toBe(176)
    expect(pill.height).toBe(72)
    const center = (36 * pill.width + 88) * 4
    expect(Array.from(pill.pixels.slice(center, center + 4))).toEqual([128, 128, 128, 255])
    expect(pill.pixels[36 * pill.width * 4] + pill.pixels[(36 * pill.width + pill.width - 1) * 4]).toBe(256)

    const thumb = createGlassShadingMap(32, 32, 16, { theme: 'light', variant: 'lens' })
    expect(thumb.width).toBe(64)
    expect(thumb.height).toBe(64)
  })

  it('renders transparent reading interior and distinct light/dark molded bevel shading', () => {
    const light = createGlassShadingMap(220, 80, 30, { theme: 'light', variant: 'control' })
    const dark = createGlassShadingMap(220, 80, 30, { theme: 'dark', variant: 'control' })
    const bottomOnly = createGlassShadingMap(400, 64, 0, { theme: 'dark', edges: 'bottom', variant: 'chrome' })
    const alpha = (map: typeof light, x: number, y: number) => map.pixels[(y * map.width + x) * 4 + 3]

    // Outside corner and both upper/lower flat interior centers stay completely transparent (alpha 0).
    expect(alpha(light, 0, 0)).toBe(0)
    expect(alpha(light, 110, 32)).toBe(0)
    expect(alpha(light, 110, 48)).toBe(0)
    expect(alpha(dark, 110, 32)).toBe(0)
    expect(alpha(dark, 110, 48)).toBe(0)
    // Outer specular rim draws visible molding in both themes.
    expect(alpha(light, 1, 40)).toBeGreaterThan(80)
    expect(alpha(dark, 1, 40)).toBeGreaterThan(60)
    // Light-mode bevel trough stays subtle so it does not frame the clear interior as a stark cutout.
    expect(alpha(light, 6, 40)).toBeGreaterThan(8)
    expect(alpha(light, 6, 40)).toBeLessThan(28)
    expect(alpha(dark, 6, 40)).toBeGreaterThan(alpha(light, 6, 40) * 2)
    // Bottom-only mode avoids painting side or top seams.
    expect(alpha(bottomOnly, 0, 20)).toBe(0)
    expect(alpha(bottomOnly, 200, 0)).toBe(0)
    expect(alpha(bottomOnly, 200, 62)).toBeGreaterThan(40)
  })

  it('evicts least-recently-used data URLs beyond 96 entries and quantizes panels over 64px', () => {
    expect(MAX_CACHE_ENTRIES).toBe(96)
    let generated = 0
    const mockCtx = {
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: vi.fn(),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx as any)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => `data:image/png;base64,${++generated}`)

    // Dimensions > 64px quantize to the same 8px cache bucket (200x96).
    const a = glassLensDataUrl(201, 97, 20)
    const b = glassLensDataUrl(203, 99, 20)
    expect(a).toBe(b)

    // Pills <= 64px tall remain pixel-exact (including 2x supersampled small pills).
    const pillA = glassLensDataUrl(96, 36, 18)
    const pillB = glassLensDataUrl(97, 36, 18)
    expect(pillA).not.toBe(pillB)
    expect(glassLensDataUrl(96, 36, 18)).toBe(pillA)

    // Fill shading cache past 96 while touching entry 0 so entry 1 is evicted instead of entry 0.
    clearGlassLensCaches()
    generated = 0
    const first = glassShadingDataUrl(100, 40, 16, { theme: 'dark' })
    const second = glassShadingDataUrl(101, 40, 16, { theme: 'dark' })
    for (let i = 2; i < 96; i++)
      glassShadingDataUrl(100 + i, 40, 16, { theme: 'dark' })
    expect(glassShadingDataUrl(100, 40, 16, { theme: 'dark' })).toBe(first)
    glassShadingDataUrl(400, 40, 16, { theme: 'dark' })
    expect(glassShadingDataUrl(100, 40, 16, { theme: 'dark' })).toBe(first)
    expect(glassShadingDataUrl(101, 40, 16, { theme: 'dark' })).not.toBe(second)

    // Fill lens cache past 96 with the same LRU order check.
    clearGlassLensCaches()
    generated = 0
    const firstLens = glassLensDataUrl(100, 40, 16)
    const secondLens = glassLensDataUrl(101, 40, 16)
    for (let i = 2; i < 96; i++)
      glassLensDataUrl(100 + i, 40, 16)
    expect(glassLensDataUrl(100, 40, 16)).toBe(firstLens)
    glassLensDataUrl(400, 40, 16)
    expect(glassLensDataUrl(100, 40, 16)).toBe(firstLens)
    expect(glassLensDataUrl(101, 40, 16)).not.toBe(secondLens)
  })
})
