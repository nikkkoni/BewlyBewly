// Shared rounded-rectangle SDF, crease-free corner field, height curve, and
// bend profiles adapted from bilalgursen/liquid-glass v3.2.11 (MIT), including
// its Glisse circular-arc bezel profile. See THIRD_PARTY_NOTICES.md.

export const DESIGN_HEIGHT = 120
export const MAX_LENS_SIDE = 1536
export const MAX_LENS_AREA = 180_000
export const SUPERSAMPLE_MAX_SIDE = 120
export const QUANTIZE_THRESHOLD = 64
export const QUANTIZE_STEP = 8

export type GlassBendMode = 'bezel' | 'edge' | 'radial'
export type GlassEdges = 'all' | 'bottom'
export type GlassVariant = 'chrome' | 'search' | 'popover' | 'modal' | 'control' | 'lens'
export type GlassTheme = 'light' | 'dark'

export interface GlassVariantConfig {
  bendMode: GlassBendMode
  strength: number
  bottomStrength: number
  frost: number
  bottomFrost: number
  dispersion: number
  saturate: number
  bevel: number
  shadingWeight: number
}

export const GLASS_VARIANTS: Record<GlassVariant, GlassVariantConfig> = {
  chrome: {
    bendMode: 'bezel',
    strength: 52,
    bottomStrength: 34,
    frost: 0.25,
    bottomFrost: 0.9,
    dispersion: 0.11,
    saturate: 1.88,
    bevel: 24,
    shadingWeight: 1.05,
  },
  control: {
    bendMode: 'edge',
    strength: 56,
    bottomStrength: 34,
    frost: 0,
    bottomFrost: 0.8,
    dispersion: 0.125,
    saturate: 1.92,
    bevel: 22,
    shadingWeight: 1.15,
  },
  lens: {
    bendMode: 'edge',
    strength: 62,
    bottomStrength: 36,
    frost: 0,
    bottomFrost: 0.6,
    dispersion: 0.14,
    saturate: 2.0,
    bevel: 20,
    shadingWeight: 1.2,
  },
  search: {
    bendMode: 'bezel',
    strength: 46,
    bottomStrength: 28,
    frost: 0.7,
    bottomFrost: 0.8,
    dispersion: 0.08,
    saturate: 1.95,
    bevel: 22,
    shadingWeight: 1.0,
  },
  popover: {
    bendMode: 'bezel',
    strength: 44,
    bottomStrength: 26,
    frost: 2.0,
    bottomFrost: 1.6,
    dispersion: 0.055,
    saturate: 1.84,
    bevel: 26,
    shadingWeight: 0.95,
  },
  modal: {
    bendMode: 'bezel',
    strength: 48,
    bottomStrength: 28,
    frost: 3.2,
    bottomFrost: 2.2,
    dispersion: 0.04,
    saturate: 1.76,
    bevel: 30,
    shadingWeight: 0.9,
  },
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1)
    return x < edge0 ? 0 : 1
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

export function validateGlassDimensions(width: number, height: number, cornerRadius: number): void {
  if (![width, height, cornerRadius].every(Number.isFinite) || width <= 0 || height <= 0)
    throw new RangeError('A glass lens needs finite positive dimensions')
}

export function computeMapDimensions(width: number, height: number, cornerRadius: number) {
  validateGlassDimensions(width, height, cornerRadius)
  const baseScale = Math.max(width, height) <= SUPERSAMPLE_MAX_SIDE ? 2 : 1
  const ratio = Math.min(baseScale, MAX_LENS_SIDE / Math.max(width, height), Math.sqrt(MAX_LENS_AREA / (width * height)))
  return {
    mapWidth: Math.max(1, Math.round(width * ratio)),
    mapHeight: Math.max(1, Math.round(height * ratio)),
    ratio,
  }
}

/** Quantize larger surfaces to 8px buckets while keeping pills <= 64px exact. */
export function quantizeGlassDimensions(width: number, height: number): { width: number, height: number } {
  if (Math.min(width, height) <= QUANTIZE_THRESHOLD) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    }
  }
  return {
    width: Math.max(QUANTIZE_STEP, Math.round(width / QUANTIZE_STEP) * QUANTIZE_STEP),
    height: Math.max(QUANTIZE_STEP, Math.round(height / QUANTIZE_STEP) * QUANTIZE_STEP),
  }
}

export function resolveBevel(
  width: number,
  height: number,
  requestedBevel: number,
  edges: GlassEdges = 'all',
): number {
  const safeRequested = Number.isFinite(requestedBevel) && requestedBevel > 0 ? requestedBevel : 22
  if (edges === 'bottom')
    return clamp(safeRequested, 1, Math.max(1, Math.min(32, height * 0.48)))
  const minHalf = Math.min(width, height) / 2
  return clamp(safeRequested, Math.min(1, minHalf), Math.max(0.001, Math.min(36, minHalf)))
}

/** Exact signed distance to an axis-aligned rounded rectangle centered at the origin. */
export function roundRectSdf(px: number, py: number, halfW: number, halfH: number, radius: number): number {
  const r = clamp(radius, 0, Math.min(halfW, halfH))
  const qx = Math.abs(px) - halfW + r
  const qy = Math.abs(py) - halfH + r
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}

/** Distance to active optical edge(s); negative inside the glass body. */
export function surfaceDistance(
  px: number,
  py: number,
  halfW: number,
  halfH: number,
  radius: number,
  edges: GlassEdges = 'all',
): number {
  if (edges === 'bottom')
    return py - halfH
  return roundRectSdf(px, py, halfW, halfH, radius)
}

/**
 * Corner-smoothed SDF (`fr = max(radius, band)`) that prevents diagonal refraction
 * crease lines when the optical bevel band exceeds the outer corner radius.
 */
export function smoothedCornerField(
  px: number,
  py: number,
  halfW: number,
  halfH: number,
  radius: number,
  band: number,
  edges: GlassEdges = 'all',
): number {
  if (edges === 'bottom')
    return py - halfH
  const minHalf = Math.min(halfW, halfH)
  const maxFieldRadius = Math.max(0, minHalf - Math.min(0.5, minHalf * 0.25))
  const fieldRadius = clamp(Math.max(radius, band), 0, maxFieldRadius)
  const fieldDist = roundRectSdf(px, py, halfW, halfH, fieldRadius)
  if (radius >= fieldRadius)
    return fieldDist
  const exactDist = roundRectSdf(px, py, halfW, halfH, radius)
  // Stay tightly conformed to the physical border while easing smoothly toward the wide arc inward.
  const blend = smoothstep(0, Math.max(1, band * 0.65), Math.max(0, -exactDist))
  return exactDist + (fieldDist - exactDist) * (0.35 + 0.65 * blend)
}

/** Unit outward normal derived from the corner-smoothed field with exact odd symmetry. */
export function smoothedGradient(
  px: number,
  py: number,
  halfW: number,
  halfH: number,
  radius: number,
  band: number,
  edges: GlassEdges = 'all',
): { x: number, y: number } {
  if (edges === 'bottom')
    return { x: 0, y: 1 }

  const eps = clamp(Math.min(halfW, halfH) * 0.2, 0.05, 1)
  const gx = smoothedCornerField(px + eps, py, halfW, halfH, radius, band, edges)
    - smoothedCornerField(px - eps, py, halfW, halfH, radius, band, edges)
  const gy = smoothedCornerField(px, py + eps, halfW, halfH, radius, band, edges)
    - smoothedCornerField(px, py - eps, halfW, halfH, radius, band, edges)
  const len = Math.hypot(gx, gy)
  if (len > 1e-6)
    return { x: gx / len, y: gy / len }

  const r = clamp(radius, 0, Math.min(halfW, halfH))
  const qx = Math.abs(px) - halfW + r
  const qy = Math.abs(py) - halfH + r
  if (qx > qy)
    return { x: Math.sign(px), y: 0 }
  if (qy > qx)
    return { x: 0, y: Math.sign(py) }
  const sx = Math.sign(px)
  const sy = Math.sign(py)
  const diag = Math.hypot(sx, sy)
  return diag > 0 ? { x: sx / diag, y: sy / diag } : { x: 0, y: 0 }
}

/** Upstream convex-dome bevel height (`t = u^(1/1.4)`, `h = sqrt(1 - (1 - t)^2)`) and 3D normal. */
export function bevelHeightAndNormal(
  distance: number,
  wayX: number,
  wayY: number,
  bevel: number,
  elementHeight: number,
): { height: number, nx: number, ny: number, nz: number } {
  if (distance >= 0 || bevel <= 0)
    return { height: 0, nx: 0, ny: 0, nz: 1 }

  const u = clamp(-distance / bevel, 0, 1)
  if (u >= 1)
    return { height: 1, nx: 0, ny: 0, nz: 1 }

  const t = u ** (1 / 1.4)
  const oneMinusT = 1 - t
  const height = Math.sqrt(Math.max(0, 1 - oneMinusT * oneMinusT))
  const scale = clamp(elementHeight / DESIGN_HEIGHT, 0.25, 2)
  const designBevel = 50.4 * scale
  const slope = u <= 1e-4
    ? 6
    : (oneMinusT / Math.max(height, 0.08)) * (t / (1.4 * u * designBevel))
  const gradMag = slope * 42 * scale
  const invLen = 1 / Math.hypot(gradMag, 1)
  return {
    height,
    nx: wayX * gradMag * invLen,
    ny: wayY * gradMag * invLen,
    nz: invLen,
  }
}

/** Evaluate normalized displacement offset in [-1, 1] (positive moves sample in +x/+y). */
export function evaluateBendVector(
  px: number,
  py: number,
  halfW: number,
  halfH: number,
  distance: number,
  wayX: number,
  wayY: number,
  bevel: number,
  bendMode: GlassBendMode,
  edges: GlassEdges = 'all',
): { dx: number, dy: number, mag: number } {
  if (distance >= 0 || bevel <= 0)
    return { dx: 0, dy: 0, mag: 0 }

  if (bendMode === 'radial') {
    const x = clamp(-distance / bevel, 0, 1)
    const bezelArc = (1 - Math.sqrt(Math.max(0, (2 - x) * x))) ** 0.72
    const span = Math.max(1e-3, (edges === 'bottom' ? halfH : Math.min(halfW, halfH)) * 0.72)
    const ratio = clamp(1 - Math.abs(distance) / span, 0, 1)
    const radialTail = ratio ** 5
    const mag = clamp(bezelArc * 0.88 + radialTail * 0.22, 0, 1)
    if (mag <= 1e-6)
      return { dx: 0, dy: 0, mag: 0 }
    if (edges === 'bottom')
      return { dx: 0, dy: -mag, mag }
    const distFromCenter = Math.hypot(px, py)
    if (distFromCenter <= 1e-4)
      return { dx: 0, dy: 0, mag: 0 }
    const rx = -px / distFromCenter
    const ry = -py / distFromCenter
    const bx = -wayX * bezelArc * 0.72 + rx * (bezelArc * 0.28 + radialTail * 0.35)
    const by = -wayY * bezelArc * 0.72 + ry * (bezelArc * 0.28 + radialTail * 0.35)
    const bLen = Math.hypot(bx, by)
    return bLen > 1e-6
      ? { dx: (bx / bLen) * mag, dy: (by / bLen) * mag, mag }
      : { dx: 0, dy: 0, mag: 0 }
  }

  let mag = 0
  if (bendMode === 'bezel') {
    const x = clamp(-distance / bevel, 0, 1)
    // Fuller convex circular-arc falloff preserves C1 zero slope into the flat center
    // (`arc ~ (1 - x)^2 / 2`, so `arc^0.72 ~ (1 - x)^1.44`) while filling the whole bezel lip.
    const arc = 1 - Math.sqrt(Math.max(0, (2 - x) * x))
    mag = arc > 0 ? arc ** 0.72 : 0
  }
  else {
    const edge = 1 - smoothstep(0, bevel, -distance)
    mag = edge > 0 ? edge ** 1.32 : 0
  }

  if (mag <= 1e-6)
    return { dx: 0, dy: 0, mag: 0 }

  return {
    dx: -wayX * mag,
    dy: -wayY * mag,
    mag,
  }
}

/** Symmetric half-away-from-zero encoding around 128 so opposite edges sum strictly to 256. */
export function encodeSymmetricChannel(normalized: number): number {
  const scaled = clamp(normalized, -1, 1) * 127
  const rounded = scaled < 0 ? -Math.round(-scaled) : Math.round(scaled)
  return clamp(128 + rounded, 0, 255)
}
