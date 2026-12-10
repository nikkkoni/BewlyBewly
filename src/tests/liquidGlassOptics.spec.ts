import { describe, expect, it } from 'vitest'

import {
  bevelHeightAndNormal,
  computeMapDimensions,
  encodeSymmetricChannel,
  evaluateBendVector,
  GLASS_VARIANTS,
  MAX_LENS_AREA,
  quantizeGlassDimensions,
  roundRectSdf,
  smoothedCornerField,
  smoothedGradient,
} from '../utils/liquidGlassOptics'

describe('liquid glass optical math', () => {
  it('computes signed rounded-rect distances accurately inside, on edges, and outside corners', () => {
    expect(roundRectSdf(0, 0, 100, 40, 20)).toBe(-40)
    expect(roundRectSdf(100, 0, 100, 40, 20)).toBe(0)
    expect(roundRectSdf(100, 40, 100, 40, 20)).toBeCloseTo(20 * (Math.SQRT2 - 1), 5)
  })

  it('smooths corner normals when bevel exceeds border radius and stays strictly bottom-facing in bottom mode', () => {
    const exactSharp = roundRectSdf(94, 44, 100, 50, 4)
    const smoothed = smoothedCornerField(94, 44, 100, 50, 4, 20)
    expect(smoothed).toBeGreaterThan(exactSharp)

    const left = smoothedGradient(-94, 0, 100, 50, 4, 20)
    const right = smoothedGradient(94, 0, 100, 50, 4, 20)
    expect(left.x).toBeCloseTo(-right.x, 6)
    expect(left.y).toBeCloseTo(right.y, 6)

    const bottom = smoothedGradient(-98, 48, 100, 50, 0, 20, 'bottom')
    expect(bottom).toEqual({ x: 0, y: 1 })
  })

  it('produces normalized convex dome normals flattening inside the bevel', () => {
    const rim = bevelHeightAndNormal(-1, -1, 0, 20, 48)
    const flat = bevelHeightAndNormal(-20, -1, 0, 20, 48)
    expect(Math.hypot(rim.nx, rim.ny, rim.nz)).toBeCloseTo(1, 5)
    expect(rim.nx).toBeLessThan(0)
    expect(rim.nz).toBeLessThan(0.95)
    expect(flat).toEqual({ height: 1, nx: 0, ny: 0, nz: 1 })
  })

  it('matches monotonic roll-off across bezel, edge, and radial profiles', () => {
    const bNear = evaluateBendVector(-99, 0, 100, 50, -1, -1, 0, 20, 'bezel')
    const bMid = evaluateBendVector(-90, 0, 100, 50, -10, -1, 0, 20, 'bezel')
    const bCenter = evaluateBendVector(0, 0, 100, 50, -50, -1, 0, 20, 'bezel')
    expect(bNear.mag).toBeGreaterThan(bMid.mag)
    expect(bMid.mag).toBeGreaterThan(0)
    expect(bCenter.mag).toBe(0)

    const eNear = evaluateBendVector(-99, 0, 100, 50, -1, -1, 0, 20, 'edge')
    const eMid = evaluateBendVector(-90, 0, 100, 50, -10, -1, 0, 20, 'edge')
    expect(eNear.mag).toBeGreaterThan(eMid.mag)

    const rNear = evaluateBendVector(-99, -20, 100, 50, -1, -1, 0, 20, 'radial')
    const rCenter = evaluateBendVector(0, 0, 100, 50, -50, 0, 0, 20, 'radial')
    expect(rNear.dx).toBeGreaterThan(0)
    expect(rNear.dy).toBeGreaterThan(0)
    expect(rCenter.mag).toBe(0)
  })

  it('encodes opposite channels symmetrically around 128 and exposes all semantic variants', () => {
    for (const v of [0, 0.125, 0.333, 0.5, 0.789, 1])
      expect(encodeSymmetricChannel(v) + encodeSymmetricChannel(-v)).toBe(256)

    expect(quantizeGlassDimensions(320, 48)).toEqual({ width: 320, height: 48 })
    expect(quantizeGlassDimensions(60, 497)).toEqual({ width: 60, height: 497 })
    expect(quantizeGlassDimensions(406, 213)).toEqual({ width: 408, height: 216 })

    expect(GLASS_VARIANTS.chrome).toEqual({
      bendMode: 'bezel',
      strength: 52,
      bottomStrength: 34,
      frost: 0.25,
      bottomFrost: 0.9,
      dispersion: 0.11,
      saturate: 1.88,
      bevel: 24,
      shadingWeight: 1.05,
    })
    expect(GLASS_VARIANTS.control).toMatchObject({ bendMode: 'edge', strength: 56, frost: 0, dispersion: 0.125, saturate: 1.92, bevel: 22 })
    expect(GLASS_VARIANTS.lens).toMatchObject({ bendMode: 'edge', strength: 62, frost: 0, dispersion: 0.14, saturate: 2.0, bevel: 20 })
    expect(GLASS_VARIANTS.search).toMatchObject({ bendMode: 'bezel', strength: 46, frost: 0.7, dispersion: 0.08, saturate: 1.95, bevel: 22 })
    expect(GLASS_VARIANTS.popover).toMatchObject({ bendMode: 'bezel', strength: 44, frost: 2.0, dispersion: 0.055, saturate: 1.84, bevel: 26 })
    expect(GLASS_VARIANTS.modal).toMatchObject({ bendMode: 'bezel', strength: 48, frost: 3.2, dispersion: 0.04, saturate: 1.76, bevel: 30 })

    // Compact pills and thumbs <= 120px supersample at 2x within MAX_LENS_AREA.
    expect(computeMapDimensions(80, 36, 18)).toEqual({ mapWidth: 160, mapHeight: 72, ratio: 2 })
    expect(computeMapDimensions(120, 120, 24)).toEqual({ mapWidth: 240, mapHeight: 240, ratio: 2 })
    expect(240 * 240).toBeLessThanOrEqual(MAX_LENS_AREA)
    expect(computeMapDimensions(121, 40, 20)).toEqual({ mapWidth: 121, mapHeight: 40, ratio: 1 })

    // Fuller bevel roll-off retains unmistakable refraction deep across the optical lip.
    const quarterBezel = evaluateBendVector(-94, 0, 100, 50, -6, -1, 0, 24, 'bezel')
    expect(quarterBezel.mag).toBeGreaterThan(0.4)
    const halfEdge = evaluateBendVector(-89, 0, 100, 50, -11, -1, 0, 22, 'edge')
    expect(halfEdge.mag).toBeGreaterThan(0.35)
  })
})
