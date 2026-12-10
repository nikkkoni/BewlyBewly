import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  applyGlassMirrorVars,
  computeMeltBridgeGeometry,
  computeMirrorContributions,
  extractGlassChromaColor,
  type GlassMirrorPeerInput,
  type GlassMirrorState,
  type GlassRectLike,
  type GlassSympathyOffset,
  hasNearbyMeltPeer,
  MELT_BREAK_GAP,
  MELT_CONNECT_GAP,
  MELT_MAX_SYMPATHY_PX,
  registerGlassNeighbor,
  requestGlassMirrorRefresh,
  updateGlassDragCohesion,
} from '../utils/glassNeighbors'

function makeRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
}

function mockRect(el: HTMLElement, rect: GlassRectLike) {
  return vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(
    makeRect(rect.left, rect.top, rect.width, rect.height),
  )
}

const cleanups: Array<() => void> = []

function mountInBody<T extends HTMLElement>(el: T): T {
  document.body.appendChild(el)
  cleanups.push(() => el.remove())
  return el
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})

afterEach(() => {
  while (cleanups.length > 0)
    cleanups.pop()?.()
  document.documentElement.classList.remove('dark', 'disable-frosted-glass')
  document.querySelectorAll('.bew-glass-melt-bridge, [data-glass-color-probe]').forEach(node => node.remove())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('extractGlassChromaColor', () => {
  it('accepts vibrant rgb, hex, and ShadowRoot-scoped CSS custom properties', () => {
    const hexEl = mountInBody(document.createElement('button'))
    hexEl.setAttribute('data-glass-neighbor-color', '#2563eb')
    const cobalt = extractGlassChromaColor(hexEl)
    expect(cobalt).not.toBeNull()
    expect(cobalt!.css).toBe('rgb(37 99 235)')
    expect(cobalt!.luminous).toBe(false)
    expect(cobalt!.strength).toBeGreaterThan(0.75)

    const rgbEl = mountInBody(document.createElement('button'))
    rgbEl.style.backgroundColor = 'rgb(124, 58, 237)'
    const violet = extractGlassChromaColor(rgbEl)
    expect(violet).not.toBeNull()
    expect(violet!.css).toBe('rgb(124 58 237)')

    const host = mountInBody(document.createElement('div'))
    host.style.setProperty('--bew-theme-color', '#fb7299')
    const shadow = host.attachShadow({ mode: 'open' })
    const shadowBtn = document.createElement('button')
    shadowBtn.style.setProperty('--bew-glass-tint-color', 'var(--bew-theme-color)')
    shadow.appendChild(shadowBtn)
    const pink = extractGlassChromaColor(shadowBtn)
    expect(pink).not.toBeNull()
    expect(pink!.css).toBe('rgb(251 114 153)')
    expect(document.body.querySelector('[data-glass-color-probe]')).toBeNull()
  })

  it('filters transparent and near-neutral gray, white, and black unless opted in as luminous', () => {
    for (const value of ['transparent', 'rgba(37, 99, 235, 0.04)', '#808488', '#ffffff', '#111215']) {
      const el = mountInBody(document.createElement('button'))
      el.setAttribute('data-glass-neighbor-color', value)
      expect(extractGlassChromaColor(el)).toBeNull()
    }

    const whiteChip = mountInBody(document.createElement('button'))
    whiteChip.setAttribute('data-glass-neighbor-color', '#ffffff')
    whiteChip.setAttribute('data-glass-neighbor-luminous', 'true')
    const luminous = extractGlassChromaColor(whiteChip)
    expect(luminous).not.toBeNull()
    expect(luminous!.luminous).toBe(true)
    expect(luminous!.strength).toBeCloseTo(0.28, 3)
  })
})

describe('computeMirrorContributions', () => {
  function chromaticPeer(rect: GlassRectLike, hex: string, el?: HTMLElement): GlassMirrorPeerInput {
    const node = el ?? document.createElement('button')
    node.setAttribute('data-glass-neighbor-color', hex)
    return { el: node, rect, color: extractGlassChromaColor(node)! }
  }

  it('computes facing edge anchor, monotonic distance falloff, top-2 ranking, and reach cutoff', () => {
    const target = makeRect(100, 100, 100, 40)
    const closeRight = chromaticPeer(makeRect(210, 100, 100, 40), '#2563eb')
    const midLeft = chromaticPeer(makeRect(-32, 100, 100, 40), '#7c3aed')
    const farBottom = chromaticPeer(makeRect(100, 195, 100, 40), '#f59e0b')
    const outside = chromaticPeer(makeRect(290, 100, 100, 40), '#ef4444')

    const result = computeMirrorContributions(target, [outside, farBottom, midLeft, closeRight], 80)
    expect(result.a).not.toBeNull()
    expect(result.b).not.toBeNull()
    expect(result.a!.color).toBe('rgb(37 99 235)')
    expect(result.a!.xPct).toBe(100)
    expect(result.a!.yPct).toBe(50)
    expect(result.b!.color).toBe('rgb(124 58 237)')
    expect(result.b!.xPct).toBe(0)
    expect(result.b!.yPct).toBe(50)
    expect(result.a!.alpha).toBeGreaterThan(result.b!.alpha)
    expect(result.a!.alpha).toBeLessThanOrEqual(0.92)

    const onlyOutside = computeMirrorContributions(target, [outside], 80)
    expect(onlyOutside).toEqual({ a: null, b: null })
  })

  it('weights aligned overlap higher and excludes ancestors and descendants', () => {
    const parent = mountInBody(document.createElement('div'))
    const child = document.createElement('button')
    parent.appendChild(child)
    const sibling = mountInBody(document.createElement('button'))

    const targetRect = makeRect(0, 0, 100, 40)
    const excluded = computeMirrorContributions(
      targetRect,
      [
        chromaticPeer(makeRect(-10, -10, 200, 80), '#2563eb', parent),
        chromaticPeer(makeRect(10, 8, 40, 24), '#7c3aed', child),
      ],
      80,
      child,
    )
    expect(excluded).toEqual({ a: null, b: null })

    const parentExcluded = computeMirrorContributions(
      makeRect(-10, -10, 200, 80),
      [chromaticPeer(makeRect(10, 8, 40, 24), '#7c3aed', child)],
      80,
      parent,
    )
    expect(parentExcluded).toEqual({ a: null, b: null })

    const aligned = computeMirrorContributions(targetRect, [chromaticPeer(makeRect(110, 0, 100, 40), '#2563eb', sibling)], 80, child)
    const offset = computeMirrorContributions(targetRect, [chromaticPeer(makeRect(110, 28, 100, 40), '#2563eb', sibling)], 80, child)
    expect(aligned.a!.alpha).toBeGreaterThan(offset.a!.alpha)
  })

  it('writes and clears --lens-mirror CSS custom properties', () => {
    const el = document.createElement('div')
    applyGlassMirrorVars(el, {
      a: { color: 'rgb(37 99 235)', xPct: 100, yPct: 50, alpha: 0.72 },
      b: null,
    })
    expect(el.style.getPropertyValue('--lens-mirror-a')).toBe('rgb(37 99 235)')
    expect(el.style.getPropertyValue('--lens-mirror-a-x')).toBe('100.0%')
    expect(el.style.getPropertyValue('--lens-mirror-a-y')).toBe('50.0%')
    expect(el.style.getPropertyValue('--lens-mirror-a-alpha')).toBe('0.720')
    expect(el.style.getPropertyValue('--lens-mirror-b')).toBe('')

    applyGlassMirrorVars(el.style, { a: null, b: null })
    expect(el.style.getPropertyValue('--lens-mirror-a')).toBe('')
    expect(el.style.getPropertyValue('--lens-mirror-a-alpha')).toBe('')
  })
})

describe('computeMeltBridgeGeometry', () => {
  it('applies connect/break gap hysteresis and generates concave hourglass paths plus sympathy toward source', () => {
    const source = makeRect(0, 0, 100, 40)

    const atConnect = computeMeltBridgeGeometry(source, makeRect(100 + MELT_CONNECT_GAP, 0, 100, 40), 20, 20, false)
    expect(atConnect).not.toBeNull()
    expect(atConnect!.axis).toBe('x')
    expect(atConnect!.strength).toBeGreaterThan(0)
    expect(atConnect!.strength).toBeLessThanOrEqual(1)
    expect(atConnect!.bodyPath).toContain('M ')
    expect(atConnect!.bodyPath).toContain('C ')
    expect(atConnect!.bodyPath.endsWith('Z')).toBe(true)
    expect(atConnect!.rimTopPath).toContain('C ')
    expect(atConnect!.rimBottomPath).toContain('C ')
    expect(atConnect!.bounds.width).toBeGreaterThan(0)
    expect(atConnect!.bounds.height).toBeGreaterThan(0)
    expect(atConnect!.sympathy.tx).toBeLessThan(0)
    expect(Math.abs(atConnect!.sympathy.tx)).toBeLessThanOrEqual(MELT_MAX_SYMPATHY_PX)
    expect(atConnect!.sympathy.sx).toBeGreaterThan(1)
    expect(atConnect!.sympathy.sy).toBeLessThan(1)

    const midHysteresis = makeRect(117, 0, 100, 40)
    expect(computeMeltBridgeGeometry(source, midHysteresis, 20, 20, false)).toBeNull()
    const held = computeMeltBridgeGeometry(source, midHysteresis, 20, 20, true)
    expect(held).not.toBeNull()
    expect(held!.strength).toBeLessThan(atConnect!.strength)

    const beyondBreak = makeRect(100 + MELT_BREAK_GAP + 1, 0, 100, 40)
    expect(computeMeltBridgeGeometry(source, beyondBreak, 20, 20, true)).toBeNull()
  })

  it('keeps anchors ordered and quadratic endcap controls on their own side of midU when pills overlap (gap <= 0)', () => {
    for (const [source, target, sign] of [
      [makeRect(0, 0, 120, 48), makeRect(108, 0, 150, 48), 1],
      [makeRect(0, 0, 120, 48), makeRect(96, 0, 150, 48), 1],
      [makeRect(108, 0, 120, 48), makeRect(0, 0, 120, 48), -1],
      [makeRect(0, 0, 120, 48), makeRect(120, 0, 150, 48), 1],
    ] as const) {
      const geom = computeMeltBridgeGeometry(source, target, 24, 24, true)
      expect(geom).not.toBeNull()
      const sEdge = sign > 0 ? source.right : source.left
      const tEdge = sign > 0 ? target.left : target.right
      const midU = (sEdge + tEdge) * 0.5
      expect(sign * (geom!.gradient.x1 - midU)).toBeLessThan(0)
      expect(sign * (geom!.gradient.x2 - midU)).toBeGreaterThan(0)
      expect(sign * (geom!.gradient.x1 - geom!.gradient.x2)).toBeLessThan(0)

      const qControls = Array.from(geom!.bodyPath.matchAll(/Q (-?[\d.]+) (-?[\d.]+)/g), match => Number(match[1]))
      expect(qControls).toHaveLength(2)
      const [tCapCx, sCapCx] = qControls
      expect(sign * (sCapCx - midU)).toBeLessThanOrEqual(0)
      expect(sign * (tCapCx - midU)).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('registerGlassNeighbor and updateGlassDragCohesion runtime', () => {
  it('mirrors inside a ShadowRoot, mounts melt bridge lazily, respects break hysteresis, recoils both peers, and cleans up', () => {
    const host = mountInBody(document.createElement('div'))
    const shadow = host.attachShadow({ mode: 'open' })
    const clearBtn = document.createElement('button')
    const saveBtn = document.createElement('button')
    saveBtn.setAttribute('data-glass-neighbor-color', '#2563eb')
    shadow.append(clearBtn, saveBtn)

    let clearRect = makeRect(0, 0, 100, 40)
    const saveRect = makeRect(110, 0, 100, 40)
    vi.spyOn(clearBtn, 'getBoundingClientRect').mockImplementation(() => clearRect)
    mockRect(saveBtn, saveRect)

    const mirrors: GlassMirrorState[] = []
    const sympathies: GlassSympathyOffset[] = []
    const clearRecoils: Array<[number, number]> = []
    const saveRecoils: Array<[number, number]> = []

    const unregClear = registerGlassNeighbor(clearBtn, {
      onMirror: state => mirrors.push(state),
      onRecoil: (vx, vy) => clearRecoils.push([vx, vy]),
    })
    const unregSave = registerGlassNeighbor(saveBtn, {
      onSympathy: offset => sympathies.push({ ...offset }),
      onRecoil: (vx, vy) => saveRecoils.push([vx, vy]),
    })
    cleanups.push(unregClear, unregSave)

    requestGlassMirrorRefresh(shadow, true)
    expect(mirrors.at(-1)?.a?.color).toBe('rgb(37 99 235)')
    expect(hasNearbyMeltPeer(clearBtn)).toBe(true)
    expect(shadow.querySelector('.bew-glass-melt-bridge')).toBeNull()

    // Connect across 10px gap inside the ShadowRoot (never polluting document.body).
    const connected = updateGlassDragCohesion(clearBtn, true, { dx: 8, dy: 0 })
    expect(connected.connected).toBe(true)
    expect(connected.peerEl).toBe(saveBtn)
    expect(connected.snappedApart).toBe(false)
    const bridge = shadow.querySelector('.bew-glass-melt-bridge')
    expect(bridge).not.toBeNull()
    expect(bridge!.getAttribute('data-glass-melt-active')).toBe('true')
    expect(document.body.querySelector('.bew-glass-melt-bridge')).toBeNull()
    expect(sympathies.at(-1)!.tx).toBeLessThan(0)

    // Hold bridge at 17px via hysteresis.
    clearRect = makeRect(-7, 0, 100, 40)
    const held = updateGlassDragCohesion(clearBtn, true, { dx: -7, dy: 0 })
    expect(held.connected).toBe(true)
    expect(shadow.querySelector('.bew-glass-melt-bridge')).not.toBeNull()

    // Snap apart past 20px break threshold -> clear sympathy, recoil away, remove overlay.
    clearRect = makeRect(-12, 0, 100, 40)
    const snapped = updateGlassDragCohesion(clearBtn, true, { dx: -12, dy: 0 })
    expect(snapped.connected).toBe(false)
    expect(snapped.snappedApart).toBe(true)
    expect(snapped.recoilX).toBeLessThan(0)
    expect(sympathies.at(-1)).toEqual({ tx: 0, ty: 0, sx: 1, sy: 1 })
    expect(clearRecoils).toHaveLength(1)
    expect(saveRecoils).toHaveLength(1)
    expect(clearRecoils[0][0]).toBeLessThan(0)
    expect(saveRecoils[0][0]).toBeGreaterThan(0)
    expect(shadow.querySelector('.bew-glass-melt-bridge')).toBeNull()

    // Reconnect and release via unregister teardown -> zero lingering bridge DOM nodes.
    clearRect = makeRect(2, 0, 100, 40)
    expect(updateGlassDragCohesion(clearBtn, true, { dx: 6, dy: 0 }).connected).toBe(true)
    expect(shadow.querySelector('.bew-glass-melt-bridge')).not.toBeNull()
    unregClear()
    unregSave()
    expect(shadow.querySelector('.bew-glass-melt-bridge')).toBeNull()
    expect(sympathies.at(-1)).toEqual({ tx: 0, ty: 0, sx: 1, sy: 1 })
  })
})
