// Continuous circle bevel and B-channel glint reusing the shared smoothed-corner
// SDF field from liquidGlassOptics.ts (adapted from Amir Abushanab's liquid-glass-js
// and bilalgursen/liquid-glass v3.2.11, MIT). See THIRD_PARTY_NOTICES.md.

import type { GlassLensMap } from './glassLens'
import {
  clamp,
  computeMapDimensions,
  encodeSymmetricChannel,
  type GlassEdges,
  smoothedGradient,
  surfaceDistance,
} from './liquidGlassOptics'

export interface CurvedGlassLensOptions {
  bevel?: number
  edges?: GlassEdges
}

export function createCurvedGlassLensMap(
  width: number,
  height: number,
  cornerRadius: number,
  options: CurvedGlassLensOptions = {},
): GlassLensMap {
  const { mapWidth, mapHeight } = computeMapDimensions(width, height, cornerRadius)
  const edges = options.edges ?? 'all'
  const halfW = width / 2
  const halfH = height / 2
  const radius = edges === 'bottom' ? 0 : clamp(cornerRadius, 0, Math.min(halfW, halfH))
  const defaultBand = Math.min(18, Math.max(8, radius * 0.65), halfW, halfH)
  const band = options.bevel !== undefined && Number.isFinite(options.bevel) && options.bevel > 0
    ? Math.min(30, options.bevel, edges === 'bottom' ? height * 0.48 : Math.min(halfW, halfH))
    : defaultBand
  const pixels = new Uint8ClampedArray(mapWidth * mapHeight * 4)

  for (let y = 0; y < mapHeight; y++) {
    const py = (y + 0.5) * height / mapHeight - halfH
    for (let x = 0; x < mapWidth; x++) {
      const px = (x + 0.5) * width / mapWidth - halfW
      const distance = surfaceDistance(px, py, halfW, halfH, radius, edges)
      const i = (y * mapWidth + x) * 4
      if (distance >= 0 || band <= 0 || -distance >= band) {
        pixels[i] = 128
        pixels[i + 1] = 128
        pixels[i + 2] = 128
        pixels[i + 3] = 255
        continue
      }
      const way = smoothedGradient(px, py, halfW, halfH, radius, band, edges)
      const t = clamp(1 + distance / band, 0, 1)
      // Fuller quarter-circle compression peaks at the rim and eases smoothly to
      // zero at the inside of the bevel, keeping the reading interior neutral 128.
      const arc = 1 - Math.sqrt(Math.max(0, 1 - t * t))
      const bend = arc > 0 ? arc ** 0.78 : 0
      const light = Math.abs((way.x + way.y) * Math.SQRT1_2) ** 1.45
      const rim = Math.max(0, 1 + distance / 3.2) ** 1.45
      const specular = (0.48 * rim + 0.08 * bend) * light
      pixels[i] = encodeSymmetricChannel(-way.x * bend)
      pixels[i + 1] = encodeSymmetricChannel(-way.y * bend)
      pixels[i + 2] = encodeSymmetricChannel(specular)
      pixels[i + 3] = 255
    }
  }
  return { width: mapWidth, height: mapHeight, pixels }
}
