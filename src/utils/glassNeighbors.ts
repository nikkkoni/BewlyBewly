// ShadowRoot-scoped neighbor rim color mirroring (MIRROR) and active drag
// cohesive liquid-merge bridge (melt), adapted conceptually from
// bilalgursen/liquid-glass v3.2.11 (MIT) without DOM backdrop snapshotting.
// Demand-driven only: runs zero rAF loops or intervals when idle.

import { clamp, smoothstep } from '~/utils/liquidGlassOptics'

export const MIRROR_MIN_REACH = 24
export const MIRROR_MAX_REACH = 96
export const MIRROR_DEFAULT_REACH = 80
export const MIRROR_THROTTLE_MS = 400

export const MELT_CONNECT_GAP = 14
export const MELT_BREAK_GAP = 20
export const MELT_APPROACH_GAP = 42
export const MELT_MAX_SYMPATHY_PX = 3.6

const MIN_COLOR_ALPHA = 0.08
const MIN_COLOR_CHROMA = 0.14
const LUMINOUS_WEIGHT = 0.28
const MAX_MIRROR_ALPHA = 0.92
const MIN_MIRROR_ALPHA = 0.015
const MIRROR_BOOST_MULTIPLIER = 1.18
const SVG_NS = 'http://www.w3.org/2000/svg'

const ZERO_SYMPATHY: GlassSympathyOffset = { tx: 0, ty: 0, sx: 1, sy: 1 }

const EMPTY_COHESION: GlassDragCohesionResult = {
  connected: false,
  peerEl: null,
  strength: 0,
  snappedApart: false,
  recoilX: 0,
  recoilY: 0,
}

export type GlassRoot = ShadowRoot | Document

export interface GlassRectLike {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export interface GlassChromaColor {
  r: number
  g: number
  b: number
  alpha: number
  chroma: number
  luminance: number
  luminous: boolean
  strength: number
  css: string
}

export interface GlassMirrorSlot {
  color: string
  xPct: number
  yPct: number
  alpha: number
}

export interface GlassMirrorState {
  a: GlassMirrorSlot | null
  b: GlassMirrorSlot | null
}

export interface GlassMirrorPeerInput {
  el?: HTMLElement | null
  rect: GlassRectLike
  color: GlassChromaColor
  boost?: boolean
}

export interface GlassSympathyOffset {
  tx: number
  ty: number
  sx: number
  sy: number
}

export interface GlassMotionSympathyHandlers {
  onSympathy?: (sympathy: GlassSympathyOffset) => void
  onRecoil?: (vx: number, vy: number) => void
}

export interface GlassNeighborOptions extends GlassMotionSympathyHandlers {
  reach?: number
  canMelt?: boolean
  color?: () => string | null
  onMirror?: (state: GlassMirrorState) => void
}

export interface GlassMeltBridgeGeometry {
  axis: 'x' | 'y'
  gap: number
  strength: number
  bodyPath: string
  rimTopPath: string
  rimBottomPath: string
  bounds: { x: number, y: number, width: number, height: number }
  gradient: { x1: number, y1: number, x2: number, y2: number }
  sympathy: GlassSympathyOffset
  dirX: number
  dirY: number
}

export interface GlassDragCohesionResult {
  connected: boolean
  peerEl: HTMLElement | null
  strength: number
  snappedApart: boolean
  recoilX: number
  recoilY: number
}

interface ParsedRgba {
  r: number
  g: number
  b: number
  alpha: number
}

interface NeighborEntry {
  el: HTMLElement
  options: GlassNeighborOptions
  lastMirrorKey: string
}

interface ActiveDragState {
  sourceEl: HTMLElement
  peerEl: HTMLElement | null
  strength: number
  dirX: number
  dirY: number
}

interface MeltBridgeDom {
  uid: string
  container: HTMLDivElement
  backdrop: HTMLDivElement
  svg: SVGSVGElement
  fillGrad: SVGLinearGradientElement
  rimGrad: SVGLinearGradientElement
  causticGrad: SVGLinearGradientElement
  fillStops: SVGStopElement[]
  rimStops: SVGStopElement[]
  causticStops: SVGStopElement[]
  body: SVGPathElement
  contourTop: SVGPathElement
  contourBottom: SVGPathElement
  causticTop: SVGPathElement
  causticBottom: SVGPathElement
  rimTop: SVGPathElement
  rimBottom: SVGPathElement
}

interface RootState {
  root: GlassRoot
  entries: Map<HTMLElement, NeighborEntry>
  timer: ReturnType<typeof setTimeout> | null
  lastRefresh: number
  dragMirrorFrame: number
  listenersAttached: boolean
  scrollListenerTarget: EventTarget | null
  themeObserver: MutationObserver | null
  probe: HTMLSpanElement | null
  activeDrag: ActiveDragState | null
  bridge: MeltBridgeDom | null
  onViewportChange: () => void
}

interface Point2D {
  x: number
  y: number
}

type PathSegment
  = { op: 'M', x: number, y: number }
  | { op: 'Q', cx: number, cy: number, x: number, y: number }
  | { op: 'C', x1: number, y1: number, x2: number, y2: number, x: number, y: number }
  | { op: 'Z' }

const roots = new WeakMap<GlassRoot, RootState>()
const motionSympathyBindings = new WeakMap<HTMLElement, GlassMotionSympathyHandlers>()
let bridgeSeq = 0

function isShadowRoot(node: Node): node is ShadowRoot {
  return typeof ShadowRoot !== 'undefined' && node instanceof ShadowRoot
}

function getGlassRoot(el: Node | null | undefined): GlassRoot | null {
  if (!el || typeof el.getRootNode !== 'function')
    return null
  const root = el.getRootNode()
  if (isShadowRoot(root))
    return root
  if (root.nodeType === 9)
    return root as Document
  return null
}

function getOwnerDocument(root: GlassRoot): Document | null {
  if (isShadowRoot(root))
    return root.host.ownerDocument
  return root
}

function getMountContainer(root: GlassRoot): ParentNode | null {
  if (isShadowRoot(root))
    return root
  return root.body ?? root.documentElement
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

function isRootGlassDisabled(root: GlassRoot): boolean {
  if (isShadowRoot(root)) {
    return root.host.classList.contains('disable-frosted-glass')
      || Boolean(root.querySelector('.bewly-wrapper.disable-frosted-glass'))
      || Boolean(root.host.ownerDocument?.documentElement.classList.contains('disable-frosted-glass'))
  }
  return root.documentElement.classList.contains('disable-frosted-glass')
}

function isRootDark(root: GlassRoot): boolean {
  if (isShadowRoot(root)) {
    return root.host.classList.contains('dark')
      || Boolean(root.querySelector('.bewly-wrapper.dark'))
      || Boolean(root.host.ownerDocument?.documentElement.classList.contains('dark'))
  }
  return root.documentElement.classList.contains('dark')
}

function isNonEmptyRect(rect: GlassRectLike): boolean {
  return Number.isFinite(rect.width) && Number.isFinite(rect.height) && rect.width > 0 && rect.height > 0
}

function isElementBoosted(el: HTMLElement): boolean {
  if (el.hasAttribute('data-glass-active'))
    return true
  try {
    return el.matches(':hover, :active')
  }
  catch {
    return false
  }
}

export function isAncestorOrDescendant(a: Node | null | undefined, b: Node | null | undefined): boolean {
  if (!a || !b)
    return false
  return a === b || a.contains(b) || b.contains(a)
}

function parseHexColor(raw: string): ParsedRgba | null {
  const hex = raw.slice(1)
  if (!/^[\da-f]+$/i.test(hex))
    return null
  if (hex.length === 3 || hex.length === 4) {
    const r = Number.parseInt(hex[0] + hex[0], 16)
    const g = Number.parseInt(hex[1] + hex[1], 16)
    const b = Number.parseInt(hex[2] + hex[2], 16)
    const alpha = hex.length === 4 ? Number.parseInt(hex[3] + hex[3], 16) / 255 : 1
    return { r, g, b, alpha }
  }
  if (hex.length === 6 || hex.length === 8) {
    const r = Number.parseInt(hex.slice(0, 2), 16)
    const g = Number.parseInt(hex.slice(2, 4), 16)
    const b = Number.parseInt(hex.slice(4, 6), 16)
    const alpha = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1
    return { r, g, b, alpha }
  }
  return null
}

function parseRgbChannel(token: string): number {
  const trimmed = token.trim()
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1))
    return Number.isFinite(pct) ? clamp(Math.round((pct / 100) * 255), 0, 255) : Number.NaN
  }
  const value = Number.parseFloat(trimmed)
  return Number.isFinite(value) ? clamp(Math.round(value), 0, 255) : Number.NaN
}

function parseAlphaChannel(token: string): number {
  const trimmed = token.trim()
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1))
    return Number.isFinite(pct) ? clamp(pct / 100, 0, 1) : Number.NaN
  }
  const value = Number.parseFloat(trimmed)
  return Number.isFinite(value) ? clamp(value, 0, 1) : Number.NaN
}

function parseRgbColor(raw: string): ParsedRgba | null {
  const match = raw.match(/^rgba?\(([^)]+)\)$/i)
  if (!match)
    return null
  const body = match[1].trim()
  let rgbTokens: string[]
  let alphaToken: string | undefined

  if (body.includes('/')) {
    const [rgbPart, alphaPart, extra] = body.split('/')
    if (extra !== undefined)
      return null
    rgbTokens = rgbPart.trim().split(/[\s,]+/).filter(Boolean)
    alphaToken = alphaPart.trim()
  }
  else {
    const parts = body.includes(',') ? body.split(',') : body.split(/\s+/)
    rgbTokens = parts.map(part => part.trim()).filter(Boolean)
    if (rgbTokens.length === 4)
      alphaToken = rgbTokens.pop()
  }

  if (rgbTokens.length !== 3)
    return null
  const r = parseRgbChannel(rgbTokens[0])
  const g = parseRgbChannel(rgbTokens[1])
  const b = parseRgbChannel(rgbTokens[2])
  const alpha = alphaToken !== undefined ? parseAlphaChannel(alphaToken) : 1
  if ([r, g, b, alpha].some(Number.isNaN))
    return null
  return { r, g, b, alpha }
}

function parseDirectCssColor(raw: string): ParsedRgba | null {
  const trimmed = raw.trim()
  if (!trimmed)
    return null
  const lower = trimmed.toLowerCase()
  if (lower === 'transparent' || lower === 'none')
    return { r: 0, g: 0, b: 0, alpha: 0 }
  if (trimmed.startsWith('#'))
    return parseHexColor(trimmed)
  if (lower.startsWith('rgb'))
    return parseRgbColor(trimmed)
  return null
}

function lookupCustomProperty(el: HTMLElement, propName: string): string {
  let current: Element | null = el
  while (current) {
    if ('style' in current) {
      const inlineValue = (current as HTMLElement).style.getPropertyValue(propName).trim()
      if (inlineValue)
        return inlineValue
    }
    if (typeof getComputedStyle === 'function') {
      const computedValue = getComputedStyle(current).getPropertyValue(propName).trim()
      if (computedValue)
        return computedValue
    }
    if (current.parentElement) {
      current = current.parentElement
    }
    else {
      const root = current.getRootNode()
      current = isShadowRoot(root) ? root.host : null
    }
  }
  return ''
}

function splitVarCall(raw: string): { name: string, fallback: string } | null {
  const trimmed = raw.trim()
  if (!trimmed.startsWith('var(') || !trimmed.endsWith(')'))
    return null
  const inner = trimmed.slice(4, -1).trim()
  let depth = 0
  let commaIndex = -1
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (ch === '(') {
      depth++
    }
    else if (ch === ')') {
      depth--
    }
    else if (ch === ',' && depth === 0) {
      commaIndex = i
      break
    }
  }
  const name = (commaIndex === -1 ? inner : inner.slice(0, commaIndex)).trim()
  const fallback = commaIndex === -1 ? '' : inner.slice(commaIndex + 1).trim()
  return name.startsWith('--') ? { name, fallback } : null
}

function resolveVarChain(el: HTMLElement, raw: string, depth = 0): string {
  if (depth > 4)
    return ''
  const parsed = splitVarCall(raw)
  if (!parsed)
    return raw.trim()
  const value = lookupCustomProperty(el, parsed.name)
  if (value)
    return resolveVarChain(el, value, depth + 1)
  if (parsed.fallback)
    return resolveVarChain(el, parsed.fallback, depth + 1)
  return ''
}

function createProbeElement(doc: Document): HTMLSpanElement {
  const probe = doc.createElement('span')
  probe.setAttribute('aria-hidden', 'true')
  probe.setAttribute('data-glass-color-probe', 'true')
  probe.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:0;height:0;visibility:hidden;pointer-events:none;contain:strict;'
  return probe
}

function resolveColorViaShadowProbe(el: HTMLElement, raw: string): ParsedRgba | null {
  if (typeof getComputedStyle !== 'function')
    return null
  const root = getGlassRoot(el)
  if (!root)
    return null
  const doc = getOwnerDocument(root)
  if (!doc)
    return null
  const hostContainer = isShadowRoot(root)
    ? (root.querySelector('.bewly-wrapper') ?? root)
    : (root.body ?? root.documentElement)
  if (!hostContainer)
    return null

  const rootState = roots.get(root)
  let probe = rootState?.probe ?? null
  const ephemeral = !rootState
  if (!probe || !probe.isConnected) {
    probe = createProbeElement(doc)
    hostContainer.appendChild(probe)
    if (rootState)
      rootState.probe = probe
  }

  probe.style.color = ''
  probe.style.color = raw
  const resolved = probe.style.color ? getComputedStyle(probe).color : ''
  if (ephemeral)
    probe.remove()
  return resolved ? parseDirectCssColor(resolved) : null
}

function resolveCssColor(el: HTMLElement, raw: string): ParsedRgba | null {
  const trimmed = raw.trim()
  if (!trimmed)
    return null
  const direct = parseDirectCssColor(trimmed)
  if (direct)
    return direct
  const viaProbe = resolveColorViaShadowProbe(el, trimmed)
  if (viaProbe)
    return viaProbe
  if (trimmed.includes('var(')) {
    const expanded = resolveVarChain(el, trimmed)
    if (expanded && expanded !== trimmed)
      return parseDirectCssColor(expanded) ?? resolveColorViaShadowProbe(el, expanded)
  }
  return null
}

function toChromaColor(rgba: ParsedRgba, allowLuminous: boolean): GlassChromaColor | null {
  if (rgba.alpha < MIN_COLOR_ALPHA)
    return null
  const rNorm = rgba.r / 255
  const gNorm = rgba.g / 255
  const bNorm = rgba.b / 255
  const max = Math.max(rNorm, gNorm, bNorm)
  const min = Math.min(rNorm, gNorm, bNorm)
  const delta = max - min
  const chroma = delta * clamp(rgba.alpha, 0, 1)
  const luminance = 0.2126 * rNorm + 0.7152 * gNorm + 0.0722 * bNorm
  const css = `rgb(${rgba.r} ${rgba.g} ${rgba.b})`

  if (chroma < MIN_COLOR_CHROMA) {
    if (!allowLuminous || luminance < 0.65 || rgba.alpha < 0.25)
      return null
    return {
      r: rgba.r,
      g: rgba.g,
      b: rgba.b,
      alpha: rgba.alpha,
      chroma,
      luminance,
      luminous: true,
      strength: LUMINOUS_WEIGHT * clamp(rgba.alpha, 0, 1),
      css,
    }
  }

  const saturation = max > 0 ? delta / max : 0
  const strength = clamp(
    (0.45 + 0.55 * saturation) * clamp(rgba.alpha, 0, 1) * clamp((chroma - 0.08) / 0.36, 0.35, 1),
    0.25,
    1,
  )
  return {
    r: rgba.r,
    g: rgba.g,
    b: rgba.b,
    alpha: rgba.alpha,
    chroma,
    luminance,
    luminous: false,
    strength,
    css,
  }
}

/**
 * Sample an element's chromatic color safely across Shadow DOM boundaries.
 * Returns null for transparent or low-chroma neutral colors unless
 * `data-glass-neighbor-luminous="true"` opts a bright white/silver surface in
 * at reduced weight.
 */
export function extractGlassChromaColor(
  el: HTMLElement,
  overrideColor?: string | null,
): GlassChromaColor | null {
  const allowLuminous = el.getAttribute('data-glass-neighbor-luminous') === 'true'
  const explicitAttr = el.getAttribute('data-glass-neighbor-color')?.trim() ?? ''
  if (explicitAttr.toLowerCase() === 'none' || explicitAttr.toLowerCase() === 'transparent')
    return null

  const computed = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null
  const candidates = [
    overrideColor?.trim() ?? '',
    explicitAttr,
    el.style.getPropertyValue('--bew-glass-tint-color').trim()
    || computed?.getPropertyValue('--bew-glass-tint-color').trim()
    || '',
    el.style.getPropertyValue('--b-button-color').trim()
    || computed?.getPropertyValue('--b-button-color').trim()
    || '',
    computed?.backgroundColor ?? el.style.backgroundColor ?? '',
  ]

  for (const candidate of candidates) {
    if (!candidate)
      continue
    const parsed = resolveCssColor(el, candidate)
    if (!parsed)
      continue
    const chromatic = toChromaColor(parsed, allowLuminous)
    if (chromatic)
      return chromatic
  }
  return null
}

function sampleBridgeRgb(
  el: HTMLElement,
  overrideColor: string | null | undefined,
  dark: boolean,
): { r: number, g: number, b: number, tinted: boolean } {
  const chromatic = extractGlassChromaColor(el, overrideColor)
  if (chromatic && !chromatic.luminous)
    return { r: chromatic.r, g: chromatic.g, b: chromatic.b, tinted: true }
  return dark
    ? { r: 222, g: 234, b: 248, tinted: false }
    : { r: 255, g: 255, b: 255, tinted: false }
}

function readCornerRadius(el: HTMLElement, rect: GlassRectLike): number {
  const maxRadius = Math.min(rect.width, rect.height) * 0.5
  if (typeof getComputedStyle !== 'function')
    return maxRadius
  const raw = getComputedStyle(el).borderTopLeftRadius
  const parsed = Number.parseFloat(raw)
  return Number.isFinite(parsed) ? clamp(parsed, 0, maxRadius) : maxRadius
}

function computePerimeterAnchor(targetRect: GlassRectLike, peerRect: GlassRectLike): { xPct: number, yPct: number } {
  const peerCx = peerRect.left + peerRect.width * 0.5
  const peerCy = peerRect.top + peerRect.height * 0.5
  let anchorX = clamp(peerCx, targetRect.left, targetRect.right)
  let anchorY = clamp(peerCy, targetRect.top, targetRect.bottom)

  if (anchorX > targetRect.left && anchorX < targetRect.right && anchorY > targetRect.top && anchorY < targetRect.bottom) {
    const distLeft = anchorX - targetRect.left
    const distRight = targetRect.right - anchorX
    const distTop = anchorY - targetRect.top
    const distBottom = targetRect.bottom - anchorY
    const minDist = Math.min(distLeft, distRight, distTop, distBottom)
    if (minDist === distLeft)
      anchorX = targetRect.left
    else if (minDist === distRight)
      anchorX = targetRect.right
    else if (minDist === distTop)
      anchorY = targetRect.top
    else
      anchorY = targetRect.bottom
  }

  return {
    xPct: clamp(((anchorX - targetRect.left) / targetRect.width) * 100, 0, 100),
    yPct: clamp(((anchorY - targetRect.top) / targetRect.height) * 100, 0, 100),
  }
}

/**
 * Pure mirror contribution solver returning the two strongest chromatic neighbor
 * rim reflections for `targetRect`, with smooth proximity falloff, overlap
 * weighting, facing perimeter anchor coordinates, and ancestor exclusion.
 */
export function computeMirrorContributions(
  targetRect: GlassRectLike & { el?: HTMLElement | null },
  peers: readonly GlassMirrorPeerInput[],
  reach = MIRROR_DEFAULT_REACH,
  targetEl: HTMLElement | null = targetRect.el ?? null,
  targetBoost = false,
): GlassMirrorState {
  if (!isNonEmptyRect(targetRect) || peers.length === 0)
    return { a: null, b: null }

  const clampedReach = clamp(reach, MIRROR_MIN_REACH, MIRROR_MAX_REACH)
  const ranked: Array<{ weight: number, gap: number, slot: GlassMirrorSlot }> = []

  for (const peer of peers) {
    if (isAncestorOrDescendant(targetEl, peer.el))
      continue
    if (!isNonEmptyRect(peer.rect) || peer.color.strength <= 0)
      continue

    const gapX = Math.max(peer.rect.left - targetRect.right, targetRect.left - peer.rect.right, 0)
    const gapY = Math.max(peer.rect.top - targetRect.bottom, targetRect.top - peer.rect.bottom, 0)
    const gap = Math.hypot(gapX, gapY)
    if (gap >= clampedReach)
      continue

    const overlapX = Math.max(0, Math.min(targetRect.right, peer.rect.right) - Math.max(targetRect.left, peer.rect.left))
    const overlapY = Math.max(0, Math.min(targetRect.bottom, peer.rect.bottom) - Math.max(targetRect.top, peer.rect.top))

    let overlapFactor: number
    if (gapX === 0 && gapY === 0) {
      overlapFactor = 1
    }
    else if (gapX >= gapY) {
      const align = overlapY / Math.max(1, Math.min(targetRect.height, peer.rect.height))
      overlapFactor = gapY === 0
        ? 0.35 + 0.65 * align
        : clamp(1 - gapY / clampedReach, 0, 1) * 0.35
    }
    else {
      const align = overlapX / Math.max(1, Math.min(targetRect.width, peer.rect.width))
      overlapFactor = gapX === 0
        ? 0.35 + 0.65 * align
        : clamp(1 - gapX / clampedReach, 0, 1) * 0.35
    }

    if (overlapFactor < 0.06)
      continue

    const proximity = clamp(1 - gap / clampedReach, 0, 1) ** 1.45
    const weight = proximity * overlapFactor * peer.color.strength
    const boostFactor = targetBoost || peer.boost ? MIRROR_BOOST_MULTIPLIER : 1
    const alpha = clamp(weight * MAX_MIRROR_ALPHA * boostFactor, 0, MAX_MIRROR_ALPHA)
    if (alpha < MIN_MIRROR_ALPHA)
      continue

    const { xPct, yPct } = computePerimeterAnchor(targetRect, peer.rect)
    ranked.push({
      weight,
      gap,
      slot: {
        color: peer.color.css,
        xPct,
        yPct,
        alpha,
      },
    })
  }

  ranked.sort((left, right) => right.weight - left.weight || left.gap - right.gap)
  return {
    a: ranked[0]?.slot ?? null,
    b: ranked[1]?.slot ?? null,
  }
}

function writeMirrorSlotVars(style: CSSStyleDeclaration, prefix: string, slot: GlassMirrorSlot | null) {
  if (slot && slot.alpha > 0) {
    style.setProperty(prefix, slot.color)
    style.setProperty(`${prefix}-x`, `${slot.xPct.toFixed(1)}%`)
    style.setProperty(`${prefix}-y`, `${slot.yPct.toFixed(1)}%`)
    style.setProperty(`${prefix}-alpha`, clamp(slot.alpha, 0, MAX_MIRROR_ALPHA).toFixed(3))
    return
  }
  style.removeProperty(prefix)
  style.removeProperty(`${prefix}-x`)
  style.removeProperty(`${prefix}-y`)
  style.removeProperty(`${prefix}-alpha`)
}

/** Apply or clear `--lens-mirror-{a,b}*` custom properties on an element or style declaration. */
export function applyGlassMirrorVars(
  styleTarget: CSSStyleDeclaration | HTMLElement,
  state: GlassMirrorState,
): void {
  const style = 'setProperty' in styleTarget ? styleTarget : styleTarget.style
  writeMirrorSlotVars(style, '--lens-mirror-a', state.a)
  writeMirrorSlotVars(style, '--lens-mirror-b', state.b)
}

function serializeMirrorState(state: GlassMirrorState): string {
  const fmt = (slot: GlassMirrorSlot | null) =>
    slot ? `${slot.color}@${slot.xPct.toFixed(1)},${slot.yPct.toFixed(1)}:${slot.alpha.toFixed(3)}` : ''
  return `${fmt(state.a)}|${fmt(state.b)}`
}

function pillWallInset(halfSpan: number, crossSize: number, radius: number, maxInset: number): number {
  const flatHalf = Math.max(0, crossSize * 0.5 - radius)
  const offset = Math.max(0, halfSpan - flatHalf)
  const curveInset = radius > 0.5 && offset > 0
    ? radius - Math.sqrt(Math.max(0, radius * radius - Math.min(offset, radius * 0.96) ** 2))
    : 0
  return clamp(curveInset + 1.5, 1.5, Math.max(1.5, maxInset))
}

function serializePath(segments: readonly PathSegment[], offsetX = 0, offsetY = 0): string {
  const f = (value: number) => (Math.round(value * 100) / 100).toString()
  return segments.map((seg) => {
    switch (seg.op) {
      case 'M':
        return `M ${f(seg.x + offsetX)} ${f(seg.y + offsetY)}`
      case 'Q':
        return `Q ${f(seg.cx + offsetX)} ${f(seg.cy + offsetY)} ${f(seg.x + offsetX)} ${f(seg.y + offsetY)}`
      case 'C':
        return `C ${f(seg.x1 + offsetX)} ${f(seg.y1 + offsetY)} ${f(seg.x2 + offsetX)} ${f(seg.y2 + offsetY)} ${f(seg.x + offsetX)} ${f(seg.y + offsetY)}`
      case 'Z':
      default:
        return 'Z'
    }
  }).join(' ')
}

function buildMeltBridgeSegments(
  sourceRect: GlassRectLike,
  targetRect: GlassRectLike,
  sourceRadius: number,
  targetRadius: number,
  wasConnected: boolean,
): {
  geometry: GlassMeltBridgeGeometry
  bodySegments: PathSegment[]
} | null {
  if (!isNonEmptyRect(sourceRect) || !isNonEmptyRect(targetRect))
    return null

  const rawGapX = Math.max(targetRect.left - sourceRect.right, sourceRect.left - targetRect.right)
  const rawGapY = Math.max(targetRect.top - sourceRect.bottom, sourceRect.top - targetRect.bottom)
  const axis: 'x' | 'y' = rawGapX >= rawGapY ? 'x' : 'y'
  const gap = rawGapX > 0 && rawGapY > 0
    ? Math.hypot(rawGapX, rawGapY)
    : Math.max(rawGapX, rawGapY)

  const threshold = wasConnected ? MELT_BREAK_GAP : MELT_CONNECT_GAP
  if (gap > threshold)
    return null

  const sourceCx = sourceRect.left + sourceRect.width * 0.5
  const sourceCy = sourceRect.top + sourceRect.height * 0.5
  const targetCx = targetRect.left + targetRect.width * 0.5
  const targetCy = targetRect.top + targetRect.height * 0.5
  const centerDx = sourceCx - targetCx
  const centerDy = sourceCy - targetCy
  const centerDist = Math.hypot(centerDx, centerDy)
  if (centerDist < 1e-3)
    return null

  const horizontal = axis === 'x'
  const sign = (horizontal ? targetCx - sourceCx : targetCy - sourceCy) >= 0 ? 1 : -1
  const sEdge = horizontal
    ? (sign > 0 ? sourceRect.right : sourceRect.left)
    : (sign > 0 ? sourceRect.bottom : sourceRect.top)
  const tEdge = horizontal
    ? (sign > 0 ? targetRect.left : targetRect.right)
    : (sign > 0 ? targetRect.top : targetRect.bottom)
  const sCrossMin = horizontal ? sourceRect.top : sourceRect.left
  const sCrossMax = horizontal ? sourceRect.bottom : sourceRect.right
  const tCrossMin = horizontal ? targetRect.top : targetRect.left
  const tCrossMax = horizontal ? targetRect.bottom : targetRect.right
  const sCrossSize = horizontal ? sourceRect.height : sourceRect.width
  const tCrossSize = horizontal ? targetRect.height : targetRect.width
  const sPrimarySize = horizontal ? sourceRect.width : sourceRect.height
  const tPrimarySize = horizontal ? targetRect.width : targetRect.height

  const overlapMin = Math.max(sCrossMin, tCrossMin)
  const overlapMax = Math.min(sCrossMax, tCrossMax)
  const overlap = overlapMax - overlapMin
  const minCross = Math.min(sCrossSize, tCrossSize)
  if (overlap < minCross * 0.25)
    return null

  const strength = smoothstep(MELT_BREAK_GAP + 0.5, -2, gap)
  const sRad = clamp(sourceRadius, 0, Math.min(sourceRect.width, sourceRect.height) * 0.5)
  const tRad = clamp(targetRadius, 0, Math.min(targetRect.width, targetRect.height) * 0.5)

  const overlapMid = (overlapMin + overlapMax) * 0.5
  const sMidV = overlapMid * 0.72 + (sCrossMin + sCrossMax) * 0.14
  const tMidV = overlapMid * 0.72 + (tCrossMin + tCrossMax) * 0.14
  const neckMidV = (sMidV + tMidV) * 0.5

  const sHalfSpan = clamp(Math.min(sCrossSize * 0.44, overlap * 0.52) * (0.62 + 0.38 * strength), 4, sCrossSize * 0.48)
  const tHalfSpan = clamp(Math.min(tCrossSize * 0.44, overlap * 0.52) * (0.62 + 0.38 * strength), 4, tCrossSize * 0.48)

  const sInset = pillWallInset(sHalfSpan, sCrossSize, sRad, sPrimarySize * 0.42)
  const tInset = pillWallInset(tHalfSpan, tCrossSize, tRad, tPrimarySize * 0.42)
  const midU = (sEdge + tEdge) * 0.5
  const minHalfSpanU = Math.min(6, sPrimarySize * 0.2, tPrimarySize * 0.2)
  const sHalfSpanU = Math.max(minHalfSpanU, sign * (midU - (sEdge - sign * sInset)))
  const tHalfSpanU = Math.max(minHalfSpanU, sign * ((tEdge + sign * tInset) - midU))
  const sU = midU - sign * sHalfSpanU
  const tU = midU + sign * tHalfSpanU

  const baseSpan = Math.min(sHalfSpan, tHalfSpan)
  const neckHalf = Math.max(2.2, baseSpan * (0.18 + 0.64 * (strength ** 0.82)))

  const sTopV = clamp(sMidV - sHalfSpan, sCrossMin + 0.5, sCrossMax - 0.5)
  const sBotV = clamp(sMidV + sHalfSpan, sCrossMin + 0.5, sCrossMax - 0.5)
  const tTopV = clamp(tMidV - tHalfSpan, tCrossMin + 0.5, tCrossMax - 0.5)
  const tBotV = clamp(tMidV + tHalfSpan, tCrossMin + 0.5, tCrossMax - 0.5)
  const wTopV = neckMidV - neckHalf
  const wBotV = neckMidV + neckHalf

  const toPoint = (u: number, v: number): Point2D => horizontal ? { x: u, y: v } : { x: v, y: u }
  const duLeft = midU - sU
  const duRight = tU - midU

  const st = toPoint(sU, sTopV)
  const stC1 = toPoint(sU + duLeft * 0.52, sTopV + (wTopV - sTopV) * 0.16)
  const stC2 = toPoint(midU - duLeft * 0.46, wTopV)
  const wt = toPoint(midU, wTopV)
  const ttC1 = toPoint(midU + duRight * 0.46, wTopV)
  const ttC2 = toPoint(tU - duRight * 0.52, tTopV + (wTopV - tTopV) * 0.16)
  const tt = toPoint(tU, tTopV)

  const tb = toPoint(tU, tBotV)
  const tbC1 = toPoint(tU - duRight * 0.52, tBotV + (wBotV - tBotV) * 0.16)
  const tbC2 = toPoint(midU + duRight * 0.46, wBotV)
  const wb = toPoint(midU, wBotV)
  const sbC1 = toPoint(midU - duLeft * 0.46, wBotV)
  const sbC2 = toPoint(sU + duLeft * 0.52, sBotV + (wBotV - sBotV) * 0.16)
  const sb = toPoint(sU, sBotV)

  // Bow endcaps gently along each pill's facing perimeter while keeping both
  // quadratic control points strictly on their own side of midU when overlapping.
  const capMargin = Math.min(1, sHalfSpanU * 0.25, tHalfSpanU * 0.25)
  const overlapBlend = smoothstep(2, -14, gap)
  const targetGapCapS = sEdge + sign * 0.5
  const targetOverlapCapS = sU + sign * sHalfSpanU * 0.62
  const rawSCapU = targetGapCapS + (targetOverlapCapS - targetGapCapS) * overlapBlend
  const targetGapCapT = tEdge - sign * 0.5
  const targetOverlapCapT = tU - sign * tHalfSpanU * 0.62
  const rawTCapU = targetGapCapT + (targetOverlapCapT - targetGapCapT) * overlapBlend
  const sCapOffset = clamp(sign * (rawSCapU - sU), 0, Math.max(0, sHalfSpanU - capMargin))
  const tCapOffset = clamp(sign * (tU - rawTCapU), 0, Math.max(0, tHalfSpanU - capMargin))
  const tCapCtrl = toPoint(tU - sign * tCapOffset, tMidV)
  const sCapCtrl = toPoint(sU + sign * sCapOffset, sMidV)

  const bodySegments: PathSegment[] = [
    { op: 'M', x: st.x, y: st.y },
    { op: 'C', x1: stC1.x, y1: stC1.y, x2: stC2.x, y2: stC2.y, x: wt.x, y: wt.y },
    { op: 'C', x1: ttC1.x, y1: ttC1.y, x2: ttC2.x, y2: ttC2.y, x: tt.x, y: tt.y },
    { op: 'Q', cx: tCapCtrl.x, cy: tCapCtrl.y, x: tb.x, y: tb.y },
    { op: 'C', x1: tbC1.x, y1: tbC1.y, x2: tbC2.x, y2: tbC2.y, x: wb.x, y: wb.y },
    { op: 'C', x1: sbC1.x, y1: sbC1.y, x2: sbC2.x, y2: sbC2.y, x: sb.x, y: sb.y },
    { op: 'Q', cx: sCapCtrl.x, cy: sCapCtrl.y, x: st.x, y: st.y },
    { op: 'Z' },
  ]

  const rimTopSegments: PathSegment[] = [
    { op: 'M', x: st.x, y: st.y },
    { op: 'C', x1: stC1.x, y1: stC1.y, x2: stC2.x, y2: stC2.y, x: wt.x, y: wt.y },
    { op: 'C', x1: ttC1.x, y1: ttC1.y, x2: ttC2.x, y2: ttC2.y, x: tt.x, y: tt.y },
  ]

  const rimBottomSegments: PathSegment[] = [
    { op: 'M', x: sb.x, y: sb.y },
    { op: 'C', x1: sbC2.x, y1: sbC2.y, x2: sbC1.x, y2: sbC1.y, x: wb.x, y: wb.y },
    { op: 'C', x1: tbC2.x, y1: tbC2.y, x2: tbC1.x, y2: tbC1.y, x: tb.x, y: tb.y },
  ]

  const controlPts = [st, stC1, stC2, wt, ttC1, ttC2, tt, tCapCtrl, tb, tbC1, tbC2, wb, sbC1, sbC2, sb, sCapCtrl]
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const pt of controlPts) {
    if (pt.x < minX)
      minX = pt.x
    if (pt.y < minY)
      minY = pt.y
    if (pt.x > maxX)
      maxX = pt.x
    if (pt.y > maxY)
      maxY = pt.y
  }
  const pad = 4
  const bounds = {
    x: Math.floor(minX - pad),
    y: Math.floor(minY - pad),
    width: Math.max(1, Math.ceil(maxX - minX + pad * 2)),
    height: Math.max(1, Math.ceil(maxY - minY + pad * 2)),
  }

  const gradStart = toPoint(sU, sMidV)
  const gradEnd = toPoint(tU, tMidV)

  const dirX = centerDx / centerDist
  const dirY = centerDy / centerDist
  const pullMag = MELT_MAX_SYMPATHY_PX * (strength ** 0.9)
  const stretch = 0.048 * strength
  const kx = stretch * Math.abs(dirX)
  const ky = stretch * Math.abs(dirY)

  return {
    bodySegments,
    geometry: {
      axis,
      gap,
      strength,
      bodyPath: serializePath(bodySegments),
      rimTopPath: serializePath(rimTopSegments),
      rimBottomPath: serializePath(rimBottomSegments),
      bounds,
      gradient: {
        x1: gradStart.x,
        y1: gradStart.y,
        x2: gradEnd.x,
        y2: gradEnd.y,
      },
      sympathy: {
        tx: dirX * pullMag,
        ty: dirY * pullMag,
        sx: (1 + kx) / Math.sqrt(1 + ky),
        sy: (1 + ky) / Math.sqrt(1 + kx),
      },
      dirX,
      dirY,
    },
  }
}

/**
 * Compute concave hourglass capillary bridge geometry between two glass pills
 * with connect/break gap hysteresis (`MELT_CONNECT_GAP` / `MELT_BREAK_GAP`) and
 * area-preserving magnetic sympathy pull directed toward `sourceRect`.
 */
export function computeMeltBridgeGeometry(
  sourceRect: GlassRectLike,
  targetRect: GlassRectLike,
  sourceRadius: number,
  targetRadius: number,
  wasConnected: boolean,
): GlassMeltBridgeGeometry | null {
  return buildMeltBridgeSegments(sourceRect, targetRect, sourceRadius, targetRadius, wasConnected)?.geometry ?? null
}

function createLinearGradient(doc: Document, id: string, offsets: readonly string[]): {
  element: SVGLinearGradientElement
  stops: SVGStopElement[]
} {
  const element = doc.createElementNS(SVG_NS, 'linearGradient')
  element.setAttribute('id', id)
  element.setAttribute('gradientUnits', 'userSpaceOnUse')
  const stops = offsets.map((offset) => {
    const stop = doc.createElementNS(SVG_NS, 'stop')
    stop.setAttribute('offset', offset)
    element.appendChild(stop)
    return stop
  })
  return { element, stops }
}

function createStrokePath(doc: Document, className: string, width: string): SVGPathElement {
  const path = doc.createElementNS(SVG_NS, 'path')
  path.setAttribute('class', className)
  path.setAttribute('fill', 'none')
  path.setAttribute('stroke-width', width)
  path.setAttribute('stroke-linecap', 'round')
  path.setAttribute('stroke-linejoin', 'round')
  return path
}

function ensureMeltBridgeDom(state: RootState): MeltBridgeDom | null {
  if (state.bridge && state.bridge.container.isConnected)
    return state.bridge
  const doc = getOwnerDocument(state.root)
  const mount = getMountContainer(state.root)
  if (!doc || !mount)
    return null

  const uid = `bew-glass-melt-${++bridgeSeq}`
  const container = doc.createElement('div')
  container.className = 'bew-glass-melt-bridge'
  container.setAttribute('aria-hidden', 'true')
  container.setAttribute('data-glass-melt-active', 'true')

  const backdrop = doc.createElement('div')
  backdrop.className = 'bew-glass-melt-bridge__backdrop'

  const svg = doc.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('class', 'bew-glass-melt-bridge__svg')
  svg.setAttribute('focusable', 'false')

  const defs = doc.createElementNS(SVG_NS, 'defs')
  const fill = createLinearGradient(doc, `${uid}-fill`, ['0%', '22%', '50%', '78%', '100%'])
  const rim = createLinearGradient(doc, `${uid}-rim`, ['0%', '30%', '50%', '70%', '100%'])
  const caustic = createLinearGradient(doc, `${uid}-caustic`, ['0%', '50%', '100%'])
  defs.append(fill.element, rim.element, caustic.element)

  const body = doc.createElementNS(SVG_NS, 'path')
  body.setAttribute('class', 'bew-glass-melt-bridge__body')
  body.setAttribute('fill', `url(#${uid}-fill)`)

  const contourTop = createStrokePath(doc, 'bew-glass-melt-bridge__contour', '2.15')
  const contourBottom = createStrokePath(doc, 'bew-glass-melt-bridge__contour', '2.15')
  const causticTop = createStrokePath(doc, 'bew-glass-melt-bridge__caustic', '1.75')
  const causticBottom = createStrokePath(doc, 'bew-glass-melt-bridge__caustic', '1.75')
  causticTop.setAttribute('stroke', `url(#${uid}-caustic)`)
  causticBottom.setAttribute('stroke', `url(#${uid}-caustic)`)
  const rimTop = createStrokePath(doc, 'bew-glass-melt-bridge__rim', '1.25')
  const rimBottom = createStrokePath(doc, 'bew-glass-melt-bridge__rim', '1.25')
  rimTop.setAttribute('stroke', `url(#${uid}-rim)`)
  rimBottom.setAttribute('stroke', `url(#${uid}-rim)`)

  svg.append(defs, body, contourTop, contourBottom, causticTop, causticBottom, rimTop, rimBottom)
  container.append(backdrop, svg)
  mount.appendChild(container)

  state.bridge = {
    uid,
    container,
    backdrop,
    svg,
    fillGrad: fill.element,
    rimGrad: rim.element,
    causticGrad: caustic.element,
    fillStops: fill.stops,
    rimStops: rim.stops,
    causticStops: caustic.stops,
    body,
    contourTop,
    contourBottom,
    causticTop,
    causticBottom,
    rimTop,
    rimBottom,
  }
  return state.bridge
}

function removeMeltBridgeDom(state: RootState) {
  if (!state.bridge)
    return
  state.bridge.container.remove()
  state.bridge = null
}

function applyGradientCoords(grad: SVGLinearGradientElement, coords: GlassMeltBridgeGeometry['gradient']) {
  grad.setAttribute('x1', coords.x1.toFixed(2))
  grad.setAttribute('y1', coords.y1.toFixed(2))
  grad.setAttribute('x2', coords.x2.toFixed(2))
  grad.setAttribute('y2', coords.y2.toFixed(2))
}

function renderMeltBridge(
  state: RootState,
  sourceEl: HTMLElement,
  peerEl: HTMLElement,
  geometry: GlassMeltBridgeGeometry,
  bodySegments: readonly PathSegment[],
) {
  const dom = ensureMeltBridgeDom(state)
  if (!dom)
    return

  const dark = isRootDark(state.root)
  const sourceEntry = state.entries.get(sourceEl)
  const peerEntry = state.entries.get(peerEl)
  const srcRgb = sampleBridgeRgb(sourceEl, sourceEntry?.options.color?.(), dark)
  const dstRgb = sampleBridgeRgb(peerEl, peerEntry?.options.color?.(), dark)
  const midR = Math.round((srcRgb.r + dstRgb.r) * 0.5)
  const midG = Math.round((srcRgb.g + dstRgb.g) * 0.5)
  const midB = Math.round((srcRgb.b + dstRgb.b) * 0.5)
  const s = geometry.strength
  const alphaCurve = clamp(0.28 + 0.72 * (s ** 0.72), 0, 1)
  const fillCurve = alphaCurve * (smoothstep(-26, -2, geometry.gap) * 0.45 + 0.55)

  const srcAlpha = (srcRgb.tinted ? 0.52 : (dark ? 0.2 : 0.4)) * fillCurve
  const dstAlpha = (dstRgb.tinted ? 0.52 : (dark ? 0.2 : 0.4)) * fillCurve
  const midAlpha = ((srcRgb.tinted || dstRgb.tinted) ? 0.42 : (dark ? 0.26 : 0.48)) * fillCurve

  dom.container.setAttribute('data-glass-melt-active', 'true')
  dom.container.setAttribute('data-melt-strength', s.toFixed(2))
  dom.container.setAttribute('data-glass-theme', dark ? 'dark' : 'light')

  const { x, y, width, height } = geometry.bounds
  const localBodyPath = serializePath(bodySegments, -x, -y)
  dom.backdrop.style.left = `${x}px`
  dom.backdrop.style.top = `${y}px`
  dom.backdrop.style.width = `${width}px`
  dom.backdrop.style.height = `${height}px`
  dom.backdrop.style.clipPath = `path("${localBodyPath}")`
  dom.backdrop.style.setProperty('-webkit-clip-path', `path("${localBodyPath}")`)
  const filterValue = dark
    ? 'blur(1px) saturate(1.88) brightness(1.04)'
    : 'blur(1px) saturate(1.88) brightness(1.06)'
  dom.backdrop.style.setProperty('backdrop-filter', filterValue)
  dom.backdrop.style.setProperty('-webkit-backdrop-filter', filterValue)
  dom.backdrop.style.opacity = alphaCurve.toFixed(3)

  dom.svg.style.left = `${x}px`
  dom.svg.style.top = `${y}px`
  dom.svg.style.width = `${width}px`
  dom.svg.style.height = `${height}px`
  dom.svg.setAttribute('width', String(width))
  dom.svg.setAttribute('height', String(height))
  dom.svg.setAttribute('viewBox', `${x} ${y} ${width} ${height}`)

  applyGradientCoords(dom.fillGrad, geometry.gradient)
  applyGradientCoords(dom.rimGrad, geometry.gradient)
  applyGradientCoords(dom.causticGrad, geometry.gradient)

  const fillSpecs: Array<[string, number]> = [
    [`rgb(${srcRgb.r} ${srcRgb.g} ${srcRgb.b})`, srcAlpha * 0.28],
    [`rgb(${srcRgb.r} ${srcRgb.g} ${srcRgb.b})`, srcAlpha],
    [`rgb(${midR} ${midG} ${midB})`, midAlpha],
    [`rgb(${dstRgb.r} ${dstRgb.g} ${dstRgb.b})`, dstAlpha],
    [`rgb(${dstRgb.r} ${dstRgb.g} ${dstRgb.b})`, dstAlpha * 0.28],
  ]
  fillSpecs.forEach(([color, opacity], index) => {
    dom.fillStops[index].setAttribute('stop-color', color)
    dom.fillStops[index].setAttribute('stop-opacity', opacity.toFixed(3))
  })

  const rimColor = dark ? 'rgb(236 246 255)' : 'rgb(255 255 255)'
  const rimPeak = (dark ? 0.86 : 0.96) * alphaCurve
  const rimOpacities = [rimPeak * 0.14, rimPeak * 0.78, rimPeak, rimPeak * 0.78, rimPeak * 0.14]
  rimOpacities.forEach((opacity, index) => {
    dom.rimStops[index].setAttribute('stop-color', rimColor)
    dom.rimStops[index].setAttribute('stop-opacity', opacity.toFixed(3))
  })

  const causticPeak = (dark ? 0.34 : 0.44) * alphaCurve
  const causticOpacities = [0, causticPeak, 0]
  causticOpacities.forEach((opacity, index) => {
    dom.causticStops[index].setAttribute('stop-color', '#ffebdb')
    dom.causticStops[index].setAttribute('stop-opacity', opacity.toFixed(3))
  })

  const contourColor = dark
    ? `rgb(0 0 0 / ${(0.44 * alphaCurve).toFixed(3)})`
    : `rgb(15 23 42 / ${(0.22 * alphaCurve).toFixed(3)})`
  dom.contourTop.setAttribute('stroke', contourColor)
  dom.contourBottom.setAttribute('stroke', contourColor)

  dom.body.setAttribute('d', geometry.bodyPath)
  dom.contourTop.setAttribute('d', geometry.rimTopPath)
  dom.contourBottom.setAttribute('d', geometry.rimBottomPath)
  dom.causticTop.setAttribute('d', geometry.rimTopPath)
  dom.causticBottom.setAttribute('d', geometry.rimBottomPath)
  dom.rimTop.setAttribute('d', geometry.rimTopPath)
  dom.rimBottom.setAttribute('d', geometry.rimBottomPath)
}

function notifySympathy(state: RootState, el: HTMLElement, offset: GlassSympathyOffset) {
  const entryHandler = state.entries.get(el)?.options.onSympathy
  const motionHandler = motionSympathyBindings.get(el)?.onSympathy
  entryHandler?.(offset)
  if (motionHandler && motionHandler !== entryHandler)
    motionHandler(offset)
}

function notifyRecoil(state: RootState, el: HTMLElement, vx: number, vy: number) {
  const entryHandler = state.entries.get(el)?.options.onRecoil
  const motionHandler = motionSympathyBindings.get(el)?.onRecoil
  entryHandler?.(vx, vy)
  if (motionHandler && motionHandler !== entryHandler)
    motionHandler(vx, vy)
}

function clearEntryMirror(entry: NeighborEntry) {
  if (entry.lastMirrorKey === '|')
    return
  entry.lastMirrorKey = '|'
  entry.options.onMirror?.({ a: null, b: null })
}

function refreshRootState(state: RootState) {
  if (state.timer !== null) {
    clearTimeout(state.timer)
    state.timer = null
  }
  state.lastRefresh = typeof performance !== 'undefined' ? performance.now() : Date.now()

  if (state.entries.size < 2 || isRootGlassDisabled(state.root)) {
    state.entries.forEach(clearEntryMirror)
    return
  }

  // Batch-read bounding boxes once before resolving colors or invoking writers.
  const snapshots: Array<{
    entry: NeighborEntry
    rect: GlassRectLike
    boost: boolean
    color: GlassChromaColor | null
  }> = []

  for (const entry of state.entries.values()) {
    if (!entry.el.isConnected) {
      clearEntryMirror(entry)
      continue
    }
    const rect = entry.el.getBoundingClientRect()
    if (!isNonEmptyRect(rect)) {
      clearEntryMirror(entry)
      continue
    }
    snapshots.push({
      entry,
      rect,
      boost: isElementBoosted(entry.el),
      color: null,
    })
  }

  if (snapshots.length < 2) {
    snapshots.forEach(item => clearEntryMirror(item.entry))
    return
  }

  const chromaticPeers: GlassMirrorPeerInput[] = []
  for (const item of snapshots) {
    item.color = extractGlassChromaColor(item.entry.el, item.entry.options.color?.())
    if (item.color) {
      chromaticPeers.push({
        el: item.entry.el,
        rect: item.rect,
        color: item.color,
        boost: item.boost,
      })
    }
  }

  for (const item of snapshots) {
    if (!item.entry.options.onMirror)
      continue
    const reach = item.entry.options.reach ?? MIRROR_DEFAULT_REACH
    const mirror = chromaticPeers.length > 0
      ? computeMirrorContributions(item.rect, chromaticPeers, reach, item.entry.el, item.boost)
      : { a: null, b: null }
    const key = serializeMirrorState(mirror)
    if (key === item.entry.lastMirrorKey)
      continue
    item.entry.lastMirrorKey = key
    item.entry.options.onMirror(mirror)
  }
}

function scheduleRootStateRefresh(state: RootState, immediate = false) {
  if (immediate) {
    refreshRootState(state)
    return
  }
  if (state.timer !== null)
    return
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const elapsed = now - state.lastRefresh
  const delay = elapsed >= MIRROR_THROTTLE_MS ? 0 : Math.ceil(MIRROR_THROTTLE_MS - elapsed)
  state.timer = setTimeout(() => {
    state.timer = null
    refreshRootState(state)
  }, delay)
}

function scheduleDragMirrorRefresh(state: RootState) {
  if (state.dragMirrorFrame || typeof requestAnimationFrame !== 'function')
    return
  state.dragMirrorFrame = requestAnimationFrame(() => {
    state.dragMirrorFrame = 0
    refreshRootState(state)
  })
}

function syncViewportListeners(state: RootState) {
  const needListeners = state.entries.size >= 2
  if (needListeners === state.listenersAttached || typeof window === 'undefined')
    return

  if (needListeners) {
    window.addEventListener('resize', state.onViewportChange, { passive: true })
    window.addEventListener('scroll', state.onViewportChange, { passive: true, capture: true })
    if (isShadowRoot(state.root)) {
      state.root.addEventListener('scroll', state.onViewportChange, { passive: true, capture: true })
      state.scrollListenerTarget = state.root
    }
    state.listenersAttached = true
    return
  }

  window.removeEventListener('resize', state.onViewportChange)
  window.removeEventListener('scroll', state.onViewportChange, true)
  state.scrollListenerTarget?.removeEventListener('scroll', state.onViewportChange, true)
  state.scrollListenerTarget = null
  state.listenersAttached = false
}

function attachThemeObserver(state: RootState) {
  if (state.themeObserver || typeof MutationObserver === 'undefined')
    return
  const targets = new Set<Element>()
  const doc = getOwnerDocument(state.root)
  if (doc?.documentElement)
    targets.add(doc.documentElement)
  if (isShadowRoot(state.root)) {
    targets.add(state.root.host)
    const wrapper = state.root.querySelector('.bewly-wrapper')
    if (wrapper)
      targets.add(wrapper)
  }
  if (targets.size === 0)
    return
  state.themeObserver = new MutationObserver(state.onViewportChange)
  targets.forEach(target => state.themeObserver!.observe(target, { attributes: true, attributeFilter: ['class'] }))
}

function getOrCreateRootState(root: GlassRoot): RootState {
  const existing = roots.get(root)
  if (existing)
    return existing
  const state: RootState = {
    root,
    entries: new Map(),
    timer: null,
    lastRefresh: Number.NEGATIVE_INFINITY,
    dragMirrorFrame: 0,
    listenersAttached: false,
    scrollListenerTarget: null,
    themeObserver: null,
    probe: null,
    activeDrag: null,
    bridge: null,
    onViewportChange: () => scheduleRootStateRefresh(state, false),
  }
  roots.set(root, state)
  attachThemeObserver(state)
  return state
}

function releaseActiveDrag(state: RootState, emitRecoil: boolean): GlassDragCohesionResult {
  const prev = state.activeDrag
  state.activeDrag = null
  removeMeltBridgeDom(state)

  if (!prev || !prev.peerEl)
    return EMPTY_COHESION

  notifySympathy(state, prev.peerEl, ZERO_SYMPATHY)
  if (!emitRecoil)
    return EMPTY_COHESION

  const recoilSpeed = 95 + 85 * prev.strength
  const recoilX = prev.dirX * recoilSpeed
  const recoilY = prev.dirY * recoilSpeed
  notifyRecoil(state, prev.sourceEl, recoilX, recoilY)
  notifyRecoil(state, prev.peerEl, -recoilX, -recoilY)
  return {
    connected: false,
    peerEl: null,
    strength: 0,
    snappedApart: true,
    recoilX,
    recoilY,
  }
}

function teardownRootState(state: RootState) {
  if (state.timer !== null) {
    clearTimeout(state.timer)
    state.timer = null
  }
  if (state.dragMirrorFrame && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(state.dragMirrorFrame)
    state.dragMirrorFrame = 0
  }
  syncViewportListeners(state)
  state.themeObserver?.disconnect()
  state.themeObserver = null
  state.probe?.remove()
  state.probe = null
  releaseActiveDrag(state, false)
  roots.delete(state.root)
}

/** Trigger a neighbor mirror refresh scoped to `root` (throttled to 400ms unless `immediate` is true). */
export function requestGlassMirrorRefresh(root: GlassRoot | null | undefined, immediate = false): void {
  if (!root)
    return
  const state = roots.get(root)
  if (!state)
    return
  scheduleRootStateRefresh(state, immediate)
}

/**
 * Bind internal `useGlassMotion` magnetic sympathy & snap-apart recoil callbacks
 * to an element so neighbors respond automatically during cohesive liquid drags.
 */
export function bindGlassMotionSympathy(
  el: HTMLElement,
  handlers: GlassMotionSympathyHandlers,
): () => void {
  motionSympathyBindings.set(el, handlers)
  return () => {
    if (motionSympathyBindings.get(el) === handlers)
      motionSympathyBindings.delete(el)
  }
}

/**
 * Register a glass element within its ShadowRoot or Document for throttled
 * neighbor rim color mirroring (`MIRROR`) and drag liquid merge (`melt`).
 */
export function registerGlassNeighbor(
  el: HTMLElement,
  options: GlassNeighborOptions = {},
): () => void {
  const root = getGlassRoot(el)
  if (!root)
    return () => {}

  const state = getOrCreateRootState(root)
  const entry: NeighborEntry = {
    el,
    options,
    lastMirrorKey: '|',
  }
  state.entries.set(el, entry)
  syncViewportListeners(state)
  scheduleRootStateRefresh(state, false)

  let active = true
  return () => {
    if (!active)
      return
    active = false
    if (state.entries.get(el) !== entry)
      return
    if (state.activeDrag && (state.activeDrag.sourceEl === el || state.activeDrag.peerEl === el))
      releaseActiveDrag(state, false)
    clearEntryMirror(entry)
    state.entries.delete(el)
    if (state.entries.size === 0) {
      teardownRootState(state)
      return
    }
    syncViewportListeners(state)
    scheduleRootStateRefresh(state, false)
  }
}

/** Return true when another connected, meltable non-ancestor peer lies within `maxGap` px. */
export function hasNearbyMeltPeer(el: HTMLElement, maxGap = MELT_APPROACH_GAP): boolean {
  if (!el.isConnected || maxGap < 0)
    return false
  const root = getGlassRoot(el)
  if (!root)
    return false
  const state = roots.get(root)
  if (!state || state.entries.size === 0 || isRootGlassDisabled(root))
    return false
  const sourceEntry = state.entries.get(el)
  if (sourceEntry?.options.canMelt === false)
    return false
  const sourceRect = el.getBoundingClientRect()
  if (!isNonEmptyRect(sourceRect))
    return false

  for (const peer of state.entries.values()) {
    if (peer.options.canMelt === false || !peer.el.isConnected || isAncestorOrDescendant(el, peer.el))
      continue
    const peerRect = peer.el.getBoundingClientRect()
    if (!isNonEmptyRect(peerRect))
      continue
    const gapX = Math.max(peerRect.left - sourceRect.right, sourceRect.left - peerRect.right, 0)
    const gapY = Math.max(peerRect.top - sourceRect.bottom, sourceRect.top - peerRect.bottom, 0)
    if (Math.hypot(gapX, gapY) <= maxGap)
      return true
  }
  return false
}

/**
 * Update the cohesive liquid hourglass bridge during an active rubber-band drag.
 * Manages hysteresis snapping, neighbor magnetic sympathy pull, rAF-throttled
 * live rim mirror flaring, and recoil impulses upon snap-apart or release.
 */
export function updateGlassDragCohesion(
  el: HTMLElement,
  active: boolean,
  pointerState?: { dx: number, dy: number },
): GlassDragCohesionResult {
  const root = getGlassRoot(el)
  if (!root)
    return EMPTY_COHESION
  const state = roots.get(root)
  if (!state)
    return EMPTY_COHESION

  const isCurrentSource = state.activeDrag?.sourceEl === el
  if (!active || prefersReducedMotion() || isRootGlassDisabled(root) || !el.isConnected)
    return isCurrentSource ? releaseActiveDrag(state, true) : EMPTY_COHESION

  const sourceEntry = state.entries.get(el)
  if (sourceEntry?.options.canMelt === false)
    return isCurrentSource ? releaseActiveDrag(state, true) : EMPTY_COHESION

  scheduleDragMirrorRefresh(state)

  const sourceRect = el.getBoundingClientRect()
  if (!isNonEmptyRect(sourceRect))
    return isCurrentSource ? releaseActiveDrag(state, true) : EMPTY_COHESION
  const sourceRadius = readCornerRadius(el, sourceRect)
  const sourceCx = sourceRect.left + sourceRect.width * 0.5
  const sourceCy = sourceRect.top + sourceRect.height * 0.5
  const moveDx = pointerState?.dx ?? 0
  const moveDy = pointerState?.dy ?? 0
  const moveLen = Math.hypot(moveDx, moveDy)
  const prevPeerEl = isCurrentSource ? state.activeDrag?.peerEl ?? null : null

  let bestPeer: HTMLElement | null = null
  let bestScore = Infinity
  let bestMatch: { geometry: GlassMeltBridgeGeometry, bodySegments: PathSegment[] } | null = null

  for (const peer of state.entries.values()) {
    if (peer.options.canMelt === false || !peer.el.isConnected || isAncestorOrDescendant(el, peer.el))
      continue
    const peerRect = peer.el.getBoundingClientRect()
    if (!isNonEmptyRect(peerRect))
      continue

    const wasConnected = peer.el === prevPeerEl
    const peerCx = peerRect.left + peerRect.width * 0.5
    const peerCy = peerRect.top + peerRect.height * 0.5
    const vecLen = Math.hypot(peerCx - sourceCx, peerCy - sourceCy) || 1
    const alignDot = moveLen >= 1.5
      ? ((peerCx - sourceCx) * moveDx + (peerCy - sourceCy) * moveDy) / (vecLen * moveLen)
      : 0
    if (!wasConnected && moveLen >= 1.5 && alignDot < -0.2)
      continue

    const peerRadius = readCornerRadius(peer.el, peerRect)
    const candidate = buildMeltBridgeSegments(sourceRect, peerRect, sourceRadius, peerRadius, wasConnected)
    if (!candidate)
      continue

    const directionBias = moveLen >= 1.5 ? -alignDot * 3 : 0
    const stickinessBias = wasConnected ? -2.5 : 0
    const score = candidate.geometry.gap + directionBias + stickinessBias
    if (score < bestScore) {
      bestScore = score
      bestPeer = peer.el
      bestMatch = candidate
    }
  }

  if (!bestPeer || !bestMatch)
    return isCurrentSource ? releaseActiveDrag(state, true) : EMPTY_COHESION

  if (state.activeDrag && state.activeDrag.sourceEl !== el)
    releaseActiveDrag(state, false)
  else if (prevPeerEl && prevPeerEl !== bestPeer)
    notifySympathy(state, prevPeerEl, ZERO_SYMPATHY)

  const { geometry, bodySegments } = bestMatch
  state.activeDrag = {
    sourceEl: el,
    peerEl: bestPeer,
    strength: geometry.strength,
    dirX: geometry.dirX,
    dirY: geometry.dirY,
  }
  notifySympathy(state, bestPeer, geometry.sympathy)
  renderMeltBridge(state, el, bestPeer, geometry, bodySegments)

  return {
    connected: true,
    peerEl: bestPeer,
    strength: geometry.strength,
    snappedApart: false,
    recoilX: 0,
    recoilY: 0,
  }
}
