import {
  clamp,
  type GlassEdges,
  smoothedGradient,
  surfaceDistance,
  validateGlassDimensions,
} from './liquidGlassOptics'

export const MIN_FIREFOX_OFFSET_PX = 0.75

const DEFAULT_FIREFOX_STRENGTH = 44
const DEFAULT_FIREFOX_BOTTOM_STRENGTH = 34

interface FilterRect {
  x: number
  y: number
  width: number
  height: number
}

export interface GlassOffsetPatch extends FilterRect {
  dx: number
  dy: number
}

export interface GlassOffsetGroup extends FilterRect {
  patches: GlassOffsetPatch[]
}

/**
 * Approximate glassLens.ts's rounded bevel with Firefox's accelerated feOffset.
 * feImage/feDisplacementMap force a software fallback that backdrop-filter skips.
 * Normalized patch offsets (<= 0.5) are pruned when scaled displacement falls below
 * `MIN_FIREFOX_OFFSET_PX`, keeping the graph lean and native (<= 44 patches).
 */
export function createFirefoxGlassFilter(
  width: number,
  height: number,
  cornerRadius: number,
  edges: GlassEdges = 'all',
  strength: number = edges === 'bottom' ? DEFAULT_FIREFOX_BOTTOM_STRENGTH : DEFAULT_FIREFOX_STRENGTH,
): GlassOffsetGroup[] {
  validateGlassDimensions(width, height, cornerRadius)
  if (!Number.isFinite(strength))
    throw new RangeError('A glass lens needs finite displacement strength')
  const scale = Math.abs(strength)
  if (scale === 0)
    return []

  const halfW = width / 2
  const halfH = height / 2
  const radius = edges === 'bottom' ? 0 : clamp(cornerRadius, 0, Math.min(halfW, halfH))
  const bevel = edges === 'bottom'
    ? Math.min(18, height * 0.45)
    : Math.min(18, radius || 8, halfW, halfH)
  const corner = Math.min(Math.max(radius, bevel), halfW, halfH)

  function offset(x: number, y: number) {
    const px = x - halfW
    const py = y - halfH
    const distance = surfaceDistance(px, py, halfW, halfH, radius, edges)
    if (distance >= 0 || distance <= -bevel || bevel <= 0)
      return { dx: 0, dy: 0 }

    const way = smoothedGradient(px, py, halfW, halfH, radius, bevel, edges)
    const u = clamp(-distance / bevel, 0, 1)
    // feOffset moves the output while displacement maps shift the sample, so sign follows outward normal.
    const bend = (1 - Math.sqrt(Math.max(0, (2 - u) * u))) * 0.5
    return { dx: way.x * bend, dy: way.y * bend }
  }

  function build(cornerSteps: number) {
    const groups: GlassOffsetGroup[] = []
    function add(x: number, y: number, w: number, h: number, columns: number, rows: number) {
      if (w <= 0 || h <= 0)
        return
      const patches: GlassOffsetPatch[] = []
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const patch = { x: x + column * w / columns, y: y + row * h / rows, width: w / columns, height: h / rows }
          const shift = offset(patch.x + patch.width / 2, patch.y + patch.height / 2)
          // Quantize to 1e-9 px before thresholding so opposite symmetric patches match across float ULPs.
          const effectiveOffset = Math.round(Math.hypot(shift.dx, shift.dy) * scale * 1e9) / 1e9
          if (effectiveOffset >= MIN_FIREFOX_OFFSET_PX)
            patches.push({ ...patch, ...shift })
        }
      }
      if (patches.length)
        groups.push({ x, y, width: w, height: h, patches })
    }

    const steps = Math.min(6, Math.max(1, Math.ceil(bevel)))
    if (edges === 'bottom') {
      add(0, height - bevel, width, bevel, 1, steps)
      return groups
    }

    add(corner, 0, width - corner * 2, bevel, 1, steps)
    add(corner, height - bevel, width - corner * 2, bevel, 1, steps)
    add(0, corner, bevel, height - corner * 2, steps, 1)
    add(width - bevel, corner, bevel, height - corner * 2, steps, 1)
    for (const x of [0, width - corner]) {
      for (const y of [0, height - corner])
        add(x, y, corner, corner, cornerSteps, cornerSteps)
    }
    return groups
  }

  let groups = build(Math.min(3, Math.max(1, Math.ceil(corner / 4))))
  // WebRender expands offsets, clipping and merges into additional graph nodes.
  // Stay well below its 256-node limit, beyond which backdrop-filter disappears.
  if (groups.reduce((count, group) => count + group.patches.length, 0) > 44)
    groups = build(2)
  return groups
}

export function supportsFirefoxBackdrop(userAgent = navigator.userAgent): boolean {
  // Firefox 132 enabled feOffset/feMerge acceleration; CSS.supports alone also
  // returns true on older releases whose compositor cannot render this graph.
  const version = /Firefox\/(\d+)/.exec(userAgent)
  return !!version && Number(version[1]) >= 132 && CSS.supports('backdrop-filter', 'url("#bew-lens")')
}
