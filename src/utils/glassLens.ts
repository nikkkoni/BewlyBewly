// Rounded-rectangle displacement and sculpted bevel shading maps built on the
// shared liquidGlassOptics SDF math (bilalgursen/liquid-glass v3.2.11, MIT).
// See THIRD_PARTY_NOTICES.md.

import { createCurvedGlassLensMap } from './curvedGlassLens'
import {
  bevelHeightAndNormal,
  clamp,
  computeMapDimensions,
  encodeSymmetricChannel,
  evaluateBendVector,
  GLASS_VARIANTS,
  type GlassBendMode,
  type GlassEdges,
  type GlassTheme,
  type GlassVariant,
  quantizeGlassDimensions,
  resolveBevel,
  smoothedGradient,
  smoothstep,
  surfaceDistance,
} from './liquidGlassOptics'

export interface GlassLensMap {
  width: number
  height: number
  pixels: Uint8ClampedArray
}

export interface GlassLensOptions {
  bendMode?: GlassBendMode
  bevel?: number
  edges?: GlassEdges
}

export interface GlassLensUrlOptions extends GlassLensOptions {
  curved?: boolean
}

export interface GlassShadingOptions {
  theme: GlassTheme
  bevel?: number
  edges?: GlassEdges
  variant?: GlassVariant
}

const MAX_CACHE_ENTRIES = 48

function lruGet<K, V>(cache: Map<K, V>, key: K): V | undefined {
  const value = cache.get(key)
  if (value === undefined)
    return undefined
  cache.delete(key)
  cache.set(key, value)
  return value
}

function lruSet<K, V>(cache: Map<K, V>, key: K, value: V): void {
  if (cache.has(key))
    cache.delete(key)
  else if (cache.size >= MAX_CACHE_ENTRIES)
    cache.delete(cache.keys().next().value!)
  cache.set(key, value)
}

/** Encode a crease-free rounded lens's inward edge refraction in R/G; interior stays neutral 128. */
export function createGlassLensMap(
  width: number,
  height: number,
  cornerRadius: number,
  options: GlassLensOptions = {},
): GlassLensMap {
  const { mapWidth, mapHeight } = computeMapDimensions(width, height, cornerRadius)
  const edges = options.edges ?? 'all'
  const bendMode = options.bendMode ?? 'bezel'
  const halfW = width / 2
  const halfH = height / 2
  const radius = edges === 'bottom' ? 0 : clamp(cornerRadius, 0, Math.min(halfW, halfH))
  const bevel = resolveBevel(width, height, options.bevel ?? GLASS_VARIANTS.chrome.bevel, edges)
  const pixels = new Uint8ClampedArray(mapWidth * mapHeight * 4)

  for (let y = 0; y < mapHeight; y++) {
    const py = (y + 0.5) * height / mapHeight - halfH
    for (let x = 0; x < mapWidth; x++) {
      const px = (x + 0.5) * width / mapWidth - halfW
      const offset = (y * mapWidth + x) * 4
      const distance = surfaceDistance(px, py, halfW, halfH, radius, edges)
      if (distance >= 0) {
        pixels[offset] = 128
        pixels[offset + 1] = 128
        pixels[offset + 2] = 128
        pixels[offset + 3] = 255
        continue
      }
      const way = smoothedGradient(px, py, halfW, halfH, radius, bevel, edges)
      const bend = evaluateBendVector(px, py, halfW, halfH, distance, way.x, way.y, bevel, bendMode, edges)
      pixels[offset] = encodeSymmetricChannel(bend.dx)
      pixels[offset + 1] = encodeSymmetricChannel(bend.dy)
      pixels[offset + 2] = 128
      pixels[offset + 3] = 255
    }
  }

  return { width: mapWidth, height: mapHeight, pixels }
}

/**
 * Bake molded 3D glass lighting (upper crown gleam, inner dark refraction groove,
 * diagonal Glisse specular rim, Fresnel glint, warm #ffebdb caustic bounce, and
 * hairline outer edge) from the same corner-smoothed SDF + normal field.
 */
export function createGlassShadingMap(
  width: number,
  height: number,
  cornerRadius: number,
  options: GlassShadingOptions,
): GlassLensMap {
  const { mapWidth, mapHeight } = computeMapDimensions(width, height, cornerRadius)
  const edges = options.edges ?? 'all'
  const isDark = options.theme === 'dark'
  const variant = options.variant ?? 'chrome'
  const variantConfig = GLASS_VARIANTS[variant]
  const depthScale = variantConfig.shadingWeight
  const halfW = width / 2
  const halfH = height / 2
  const radius = edges === 'bottom' ? 0 : clamp(cornerRadius, 0, Math.min(halfW, halfH))
  const bevel = resolveBevel(width, height, options.bevel ?? variantConfig.bevel, edges)
  const pxSize = Math.max(width / mapWidth, height / mapHeight)
  const pixels = new Uint8ClampedArray(mapWidth * mapHeight * 4)

  for (let y = 0; y < mapHeight; y++) {
    const py = (y + 0.5) * height / mapHeight - halfH
    const nyBox = halfH > 0 ? py / halfH : 0
    for (let x = 0; x < mapWidth; x++) {
      const px = (x + 0.5) * width / mapWidth - halfW
      const distance = surfaceDistance(px, py, halfW, halfH, radius, edges)
      if (distance >= 0)
        continue

      const inset = -distance
      const u = clamp(inset / bevel, 0, 1)
      let outR = 0
      let outG = 0
      let outB = 0
      let outA = 0

      const over = (sr: number, sg: number, sb: number, sa: number) => {
        const a = clamp(sa, 0, 1)
        if (a <= 0.0005)
          return
        const inv = 1 - a
        const nextA = a + outA * inv
        if (nextA <= 0)
          return
        outR = (sr * a + outR * outA * inv) / nextA
        outG = (sg * a + outG * outA * inv) / nextA
        outB = (sb * a + outB * outA * inv) / nextA
        outA = nextA
      }

      // Soft upper crown reflection across the top dome (skipped for bottom-only edge bars).
      if (edges === 'all' && nyBox < 0) {
        const topDome = smoothstep(0, -1, nyBox) ** 1.45 * smoothstep(0, Math.max(2, pxSize * 2), inset)
        const domeAlpha = (isDark ? 0.085 : 0.21) * topDome * depthScale * (variant === 'modal' ? 0.6 : 1)
        over(255, 255, 255, domeAlpha)
      }

      if (u < 1 || inset <= pxSize * 3) {
        const way = smoothedGradient(px, py, halfW, halfH, radius, bevel, edges)
        const { nz } = bevelHeightAndNormal(distance, way.x, way.y, bevel, height)

        // Inner sculpted refraction groove creates visible molded glass wall thickness.
        const ring = Math.exp(-(((u - 0.42) / 0.23) ** 2))
        const innerBand = smoothstep(0.03, 0.16, u) * (1 - smoothstep(0.16, 0.34, u))
        const shoulder = edges === 'bottom'
          ? 0.52
          : 0.46 + 0.36 * Math.max(0, -way.y) + 0.34 * (way.x * way.x)
        if (isDark)
          over(0, 4, 12, (0.28 * ring + 0.13 * innerBand) * shoulder * depthScale)
        else
          over(16, 22, 34, (0.14 * ring + 0.062 * innerBand) * shoulder * depthScale)

        // Bright inner shoulder counter-arc framing the groove (stronger on curved capsule sides).
        const shoulderArc = smoothstep(0.01, 0.11, u) * (1 - smoothstep(0.12, 0.3, u))
        if (edges === 'all') {
          const sideBias = 0.22 + 0.68 * (way.x * way.x) + 0.36 * Math.max(0, -way.y)
          over(255, 255, 255, (isDark ? 0.13 : 0.28) * shoulderArc * sideBias * depthScale)
        }
        else {
          over(255, 255, 255, (isDark ? 0.08 : 0.18) * shoulderArc)
        }

        // Warm bottom caustic echo (#ffebdb).
        const causticBand = smoothstep(0.04, 0.24, u) * (1 - smoothstep(0.32, 0.86, u))
        const down = Math.max(0, way.y)
        if (down > 0 && causticBand > 0) {
          const causticAlpha = causticBand * (down ** 1.4) * (edges === 'bottom' ? (isDark ? 0.09 : 0.16) : (isDark ? 0.15 : 0.24) * depthScale)
          over(255, 235, 219, causticAlpha)
        }

        // Grazing-angle Fresnel glint near the outer slope.
        const fresnel = ((1 - nz) ** 6) * (1 - smoothstep(0.24, 0.7, u))
        over(255, 255, 255, fresnel * (isDark ? 0.18 : 0.24))

        // Crisp ~1.22px diagonal Glisse specular rim blended with directional studio shoulders.
        if (edges === 'all') {
          const toLight = Math.abs(way.x + way.y) * Math.SQRT1_2
          const studio = 0.44 * (way.x * way.x) + 0.3 * Math.max(0, -way.y) + 0.16 * down
          const diagonalBias = way.x + way.y < 0 ? 1.16 : 0.88
          const rimWidth = Math.max(1.22, pxSize * 1.15) * (0.9 + 0.3 * toLight)
          const rimCenter = rimWidth * 0.82
          const rimProfile = Math.exp(-(((inset - rimCenter) / (rimWidth * 0.56)) ** 2))
          const intensity = clamp(0.7 * (toLight ** 1.5) * diagonalBias + 0.38 * studio, 0.14, 1)
          over(255, 255, 255, rimProfile * intensity * (isDark ? 0.68 : 0.94))
        }
        else {
          const rimWidth = Math.max(1.22, pxSize * 1.15)
          const rimCenter = rimWidth * 0.85
          const rimProfile = Math.exp(-(((inset - rimCenter) / (rimWidth * 0.58)) ** 2))
          over(255, 255, 255, rimProfile * (isDark ? 0.38 : 0.78))
        }

        // Fine outer containment hairline keeps light pills legible on pure white pages.
        const outerLine = 1 - smoothstep(0, Math.max(0.95, pxSize), inset)
        if (isDark)
          over(0, 0, 0, outerLine * (edges === 'bottom' ? 0.24 : 0.3))
        else
          over(15, 23, 42, outerLine * (edges === 'bottom' ? 0.11 : 0.14))
      }

      if (outA > 0.001) {
        const offset = (y * mapWidth + x) * 4
        pixels[offset] = clamp(Math.round(outR), 0, 255)
        pixels[offset + 1] = clamp(Math.round(outG), 0, 255)
        pixels[offset + 2] = clamp(Math.round(outB), 0, 255)
        pixels[offset + 3] = clamp(Math.round(outA * 255), 0, 255)
      }
    }
  }

  return { width: mapWidth, height: mapHeight, pixels }
}

const lensCache = new Map<string, string>()
const shadingCache = new Map<string, string>()

function rasterizeMapToDataUrl(map: GlassLensMap): string | undefined {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context)
    return undefined

  canvas.width = map.width
  canvas.height = map.height
  // Create the buffer in the canvas's realm and copy numbers individually so
  // Firefox content scripts never cross the Xray boundary with a foreign typed array.
  const image = context.createImageData(map.width, map.height)
  const data = image.data
  for (let i = 0; i < map.pixels.length; i++)
    data[i] = map.pixels[i]
  context.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

export function glassLensDataUrl(
  width: number,
  height: number,
  radius: number,
  curvedOrOptions: boolean | GlassLensUrlOptions = false,
): string | undefined {
  const options: GlassLensUrlOptions = typeof curvedOrOptions === 'boolean'
    ? { curved: curvedOrOptions }
    : curvedOrOptions
  const curved = options.curved ?? false
  const bendMode = options.bendMode ?? 'bezel'
  const edges = options.edges ?? 'all'
  const q = quantizeGlassDimensions(width, height)
  const qRadius = edges === 'bottom' ? 0 : Math.round(clamp(radius, 0, Math.min(q.width, q.height) / 2))
  const qBevel = options.bevel !== undefined ? Math.round(resolveBevel(q.width, q.height, options.bevel, edges)) : -1
  const key = `${q.width}:${q.height}:${qRadius}:${curved ? 'c' : bendMode}:${edges}:${qBevel}`
  const cached = lruGet(lensCache, key)
  if (cached)
    return cached

  const map = curved
    ? createCurvedGlassLensMap(q.width, q.height, qRadius, { bevel: options.bevel, edges })
    : createGlassLensMap(q.width, q.height, qRadius, { bendMode, bevel: options.bevel, edges })
  const url = rasterizeMapToDataUrl(map)
  if (url)
    lruSet(lensCache, key, url)
  return url
}

export function glassShadingDataUrl(
  width: number,
  height: number,
  radius: number,
  options: GlassShadingOptions,
): string | undefined {
  const edges = options.edges ?? 'all'
  const variant = options.variant ?? 'chrome'
  const q = quantizeGlassDimensions(width, height)
  const qRadius = edges === 'bottom' ? 0 : Math.round(clamp(radius, 0, Math.min(q.width, q.height) / 2))
  const qBevel = Math.round(resolveBevel(q.width, q.height, options.bevel ?? GLASS_VARIANTS[variant].bevel, edges))
  const key = `${q.width}:${q.height}:${qRadius}:${options.theme}:${variant}:${edges}:${qBevel}`
  const cached = lruGet(shadingCache, key)
  if (cached)
    return cached

  const map = createGlassShadingMap(q.width, q.height, qRadius, {
    theme: options.theme,
    variant,
    edges,
    bevel: qBevel,
  })
  const url = rasterizeMapToDataUrl(map)
  if (url)
    lruSet(shadingCache, key, url)
  return url
}

export function clearGlassLensCaches(): void {
  lensCache.clear()
  shadingCache.clear()
}
