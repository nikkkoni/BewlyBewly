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

export const MAX_CACHE_ENTRIES = 96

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
    for (let x = 0; x < mapWidth; x++) {
      const px = (x + 0.5) * width / mapWidth - halfW
      const distance = surfaceDistance(px, py, halfW, halfH, radius, edges)
      if (distance >= 0)
        continue

      const inset = -distance
      const u = clamp(inset / bevel, 0, 1)
      // Keep the flat interior crystal clear (alpha 0) with zero milky film across text.
      if (u >= 1 && inset > pxSize * 3.5)
        continue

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

      const way = smoothedGradient(px, py, halfW, halfH, radius, bevel, edges)
      const { nz } = bevelHeightAndNormal(distance, way.x, way.y, bevel, height)
      const up = Math.max(0, -way.y)
      const down = Math.max(0, way.y)
      const side = way.x * way.x

      // Crisp narrow refractive dark contour right inside the curved bevel wall.
      const contour = Math.exp(-(((u - 0.28) / 0.15) ** 2))
      const undercut = smoothstep(0.03, 0.11, u) * (1 - smoothstep(0.12, 0.24, u))
      const wallWeight = edges === 'bottom'
        ? 0.56
        : 0.42 + 0.34 * up + 0.46 * side + 0.18 * down
      if (isDark)
        over(0, 5, 14, (0.34 * contour + 0.18 * undercut) * wallWeight * depthScale)
      else
        over(12, 20, 36, (0.17 * contour + 0.095 * undercut) * wallWeight * depthScale)

      // Tight jewel-like upper crown meniscus & cool-aqua caustic bounce hugging the top lip.
      if (edges === 'all' && up > 0) {
        const crownLip = smoothstep(0.02, 0.1, u) * (1 - smoothstep(0.14, 0.38, u))
        const aquaBounce = smoothstep(0.14, 0.34, u) * (1 - smoothstep(0.42, 0.82, u))
        over(205, 244, 255, aquaBounce * (up ** 1.35) * (isDark ? 0.12 : 0.18) * depthScale)
        over(244, 252, 255, crownLip * (up ** 1.45) * (isDark ? 0.28 : 0.46) * depthScale)
      }

      // Bright inner shoulder counter-arc framing curved left/right capsule caps.
      const shoulderArc = smoothstep(0.01, 0.09, u) * (1 - smoothstep(0.1, 0.25, u))
      if (edges === 'all') {
        const sideBias = 0.16 + 0.82 * side + 0.26 * up
        over(255, 255, 255, (isDark ? 0.2 : 0.34) * shoulderArc * sideBias * depthScale)
      }
      else {
        over(255, 255, 255, (isDark ? 0.14 : 0.26) * shoulderArc)
      }

      // Sunlit warm lower caustic arc (#ffebdb) inside the bottom meniscus.
      if (down > 0) {
        const causticBand = smoothstep(0.04, 0.22, u) * (1 - smoothstep(0.32, 0.84, u))
        const causticAlpha = causticBand * (down ** 1.3)
          * (edges === 'bottom' ? (isDark ? 0.15 : 0.24) : (isDark ? 0.22 : 0.32) * depthScale)
        over(255, 235, 219, causticAlpha)
      }

      // Grazing-angle Fresnel highlight ((1 - nz)^5) sharpening outer liquid curvature.
      const fresnel = ((1 - nz) ** 5) * (1 - smoothstep(0.22, 0.68, u))
      over(255, 255, 255, fresnel * (isDark ? 0.28 : 0.36))

      // Razor-clean 1.35px diagonal Fresnel rim weighted on the 135deg / 315deg axis.
      if (edges === 'all') {
        const toLight = clamp(Math.abs(way.x + way.y) * Math.SQRT1_2, 0, 1)
        const studio = 0.48 * side + 0.32 * up + 0.18 * down
        const diagonalBias = way.x + way.y < 0 ? 1.18 : 0.9
        const rimWidth = Math.max(1.35, pxSize * 1.15) * (0.88 + 0.34 * toLight)
        const rimCenter = rimWidth * 0.78
        const rimProfile = Math.exp(-(((inset - rimCenter) / (rimWidth * 0.52)) ** 2))
        const intensity = clamp(0.74 * (toLight ** 1.45) * diagonalBias + 0.36 * studio, 0.16, 1)
        const tintWarm = way.x + way.y > 0.35 ? 1 : 0
        over(255, tintWarm ? 245 : 255, tintWarm ? 236 : 255, rimProfile * intensity * (isDark ? 0.82 : 0.98))
      }
      else {
        const rimWidth = Math.max(1.35, pxSize * 1.15)
        const rimCenter = rimWidth * 0.8
        const rimProfile = Math.exp(-(((inset - rimCenter) / (rimWidth * 0.54)) ** 2))
        over(255, 255, 255, rimProfile * (isDark ? 0.56 : 0.88))
      }

      // Fine outer containment hairline separates crystal glass over bright or jet-black scenes.
      const outerLine = 1 - smoothstep(0, Math.max(0.85, pxSize * 0.9), inset)
      if (isDark)
        over(0, 0, 0, outerLine * (edges === 'bottom' ? 0.28 : 0.36))
      else
        over(12, 20, 38, outerLine * (edges === 'bottom' ? 0.12 : 0.16))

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
