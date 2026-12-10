// Firefox's live element images avoid page screenshots and DOM clones.
// See https://developer.mozilla.org/docs/Web/API/Document/mozSetImageElement
// and Meapri/liquid-glass-web (THIRD_PARTY_NOTICES.md).

import type { GlassRect, GlassRoot } from './glassGeometry'
import {
  createDeferredMutationHandler,
  type GlassFrameContext,
  observeGlassScroll,
  scheduleGlassFrame,
} from './glassMotion'
import type { GlassEdges } from './liquidGlassOptics'

interface FirefoxDocument extends Document {
  mozSetImageElement?: (id: string, element: Element | null) => void
}

interface ImageRegistration {
  id: string
  users: number
  doc: FirefoxDocument
}

interface PendingPlacement {
  element: HTMLElement
  backgroundPosition: string
  backgroundSize: string
  clipPath: string
}

interface SlotEntry {
  el: HTMLElement
  priority: number
  order: number
  intersecting: boolean
  granted: boolean
  released: boolean
  onGrantChange: (granted: boolean) => void
}

export type FirefoxGlassTier = 'auto' | 'surface' | 'micro'

export interface FirefoxLiveRefractionOptions {
  tier?: FirefoxGlassTier
  variant?: string
}

export interface GlassSceneLayer {
  id: string
  backgroundImage: string
  backgroundPosition: string
  backgroundSize: string
  clipPath: string
}

export const MAX_FIREFOX_LIVE_SURFACES = 8

const EXCLUDED_SOURCE_SELECTOR = '#bewly, .bew-liquid-glass, .bew-glass-melt-bridge, script, style, link, svg'
const SPLIT_DESCENDANT_SELECTOR = '.bew-liquid-glass, .bew-glass-melt-bridge'
const REFRACTING_ANCESTOR_SELECTOR = '.bew-refracting-popup, .bew-liquid-dialog, .settings-content, .bew-glass-surface'

const VARIANT_PRIORITY: Record<string, number> = {
  chrome: 95,
  modal: 90,
  popover: 85,
  search: 80,
  control: 70,
  lens: 60,
}

const registrations = new WeakMap<Element, ImageRegistration>()
const slotPools = new WeakMap<GlassRoot, ReturnType<typeof createSlotPool>>()
const prefix = `bew-scene-${Math.random().toString(36).slice(2)}`
let nextId = 0
let nextSlotOrder = 0

export function supportsFirefoxGlass(doc: Document = document): boolean {
  return typeof (doc as FirefoxDocument).mozSetImageElement === 'function'
    && CSS.supports('background-image', '-moz-element(#bew-scene)')
}

/** Rank Firefox live `-moz-element()` candidates so macro chrome retains slots under budget pressure. */
export function getFirefoxSurfacePriority(variant = 'chrome', edges: GlassEdges = 'all'): number {
  if (variant === 'chrome' && edges === 'bottom')
    return 100
  return VARIANT_PRIORITY[variant] ?? 60
}

/**
 * Gate Firefox live `-moz-element()` refraction so compact micro-lenses and nested controls
 * inside refracting macro panels fall back cleanly to frosted bevel glass without recursive capture.
 */
export function shouldUseFirefoxLiveRefraction(
  el: HTMLElement | null | undefined,
  options: FirefoxLiveRefractionOptions = {},
): boolean {
  const { tier = 'auto', variant } = options
  if (tier === 'micro' || !el)
    return false
  if (tier === 'surface')
    return true
  if (variant === 'lens')
    return false
  const parent = el.parentElement
  if (!parent)
    return true
  const ancestor = parent.closest(REFRACTING_ANCESTOR_SELECTOR)
  if (!ancestor)
    return true
  if (ancestor === parent && el.classList.contains('bew-liquid-glass'))
    return !ancestor.parentElement?.closest(REFRACTING_ANCESTOR_SELECTOR)
  return false
}

function createSlotPool(root: GlassRoot) {
  const entries = new Set<SlotEntry>()
  const entriesByElement = new Map<Element, Set<SlotEntry>>()
  const hasObserver = typeof IntersectionObserver === 'function'

  function reconcile() {
    const eligible: SlotEntry[] = []
    for (const entry of entries) {
      if (!entry.released && entry.intersecting && entry.el.isConnected)
        eligible.push(entry)
    }
    eligible.sort((a, b) => (b.priority - a.priority) || (a.order - b.order))
    const winners = new Set(eligible.slice(0, MAX_FIREFOX_LIVE_SURFACES))
    const toRevoke: SlotEntry[] = []
    const toGrant: SlotEntry[] = []
    for (const entry of entries) {
      if (entry.released)
        continue
      const nextGranted = winners.has(entry)
      if (entry.granted && !nextGranted)
        toRevoke.push(entry)
      else if (!entry.granted && nextGranted)
        toGrant.push(entry)
    }
    // Revoke displaced slots before granting replacements so active count never exceeds the budget.
    for (const entry of toRevoke) {
      if (entry.released || !entry.granted)
        continue
      entry.granted = false
      entry.onGrantChange(false)
    }
    for (const entry of toGrant) {
      if (entry.released || entry.granted)
        continue
      entry.granted = true
      entry.onGrantChange(true)
    }
  }

  const observer = hasObserver
    ? new IntersectionObserver((records) => {
      for (const record of records) {
        const group = entriesByElement.get(record.target)
        if (!group)
          continue
        const intersecting = record.isIntersecting || record.intersectionRatio > 0
        for (const entry of group)
          entry.intersecting = intersecting
      }
      reconcile()
    }, { rootMargin: '48px 0px' })
    : null

  return {
    acquire(el: HTMLElement, priority: number, onGrantChange: (granted: boolean) => void) {
      const entry: SlotEntry = {
        el,
        priority,
        order: ++nextSlotOrder,
        intersecting: !hasObserver,
        granted: false,
        released: false,
        onGrantChange,
      }
      entries.add(entry)
      let group = entriesByElement.get(el)
      if (!group) {
        group = new Set()
        entriesByElement.set(el, group)
        observer?.observe(el)
      }
      group.add(entry)
      if (!hasObserver)
        reconcile()

      return () => {
        if (entry.released)
          return
        entry.released = true
        entry.granted = false
        entries.delete(entry)
        const currentGroup = entriesByElement.get(el)
        if (currentGroup) {
          currentGroup.delete(entry)
          if (currentGroup.size === 0) {
            entriesByElement.delete(el)
            observer?.unobserve(el)
          }
        }
        if (entries.size === 0) {
          observer?.disconnect()
          slotPools.delete(root)
          return
        }
        reconcile()
      }
    },
  }
}

/**
 * Subscribe a Firefox surface to the root's viewport-culled live slot budget
 * (`MAX_FIREFOX_LIVE_SURFACES = 8`). Falls back to always-visible when
 * `IntersectionObserver` is unavailable.
 */
export function acquireFirefoxLiveSlot(
  root: GlassRoot,
  el: HTMLElement,
  priority: number,
  onGrantChange: (granted: boolean) => void,
): () => void {
  let pool = slotPools.get(root)
  if (!pool) {
    pool = createSlotPool(root)
    slotPools.set(root, pool)
  }
  return pool.acquire(el, priority, onGrantChange)
}

// A source must never include a glass layer or melt-bridge overlay: that creates cyclic paint graphs.
// Split only around glass controls, keeping video lists as one live source.
export function collectGlassSources(root: ParentNode): HTMLElement[] {
  const result: HTMLElement[] = []
  function visit(element: HTMLElement) {
    if (result.length >= 24 || element.matches(EXCLUDED_SOURCE_SELECTOR))
      return
    if (element.querySelector(':scope > .bew-liquid-glass'))
      return
    if (!element.querySelector(SPLIT_DESCENDANT_SELECTOR)) {
      result.push(element)
      return
    }
    Array.from(element.children).forEach((child) => {
      if (child instanceof HTMLElement)
        visit(child)
    })
  }
  const scenes = root.querySelectorAll<HTMLElement>('[data-glass-scene]')
  scenes.forEach((element) => {
    if (!element.parentElement?.closest('[data-glass-scene]'))
      visit(element)
  })
  // Native Bilibili pages live outside the extension's shadow root. Paint their
  // separate body children, never the body/host that contains the glass itself.
  if (!scenes.length && root instanceof ShadowRoot) {
    Array.from(root.ownerDocument.body?.children || []).forEach((element) => {
      if (element instanceof HTMLElement && !element.contains(root.host))
        visit(element)
    })
  }
  return result
}

export function glassScenePlacement(source: GlassRect, glass: GlassRect, clip: GlassRect, width: number, height: number) {
  if (width <= 0 || height <= 0 || glass.width <= 0 || glass.height <= 0)
    return null
  const sx = glass.width / width
  const sy = glass.height / height
  const left = Math.max(clip.left, source.left, glass.left)
  const top = Math.max(clip.top, source.top, glass.top)
  const right = Math.min(clip.right, source.right, glass.right)
  const bottom = Math.min(clip.bottom, source.bottom, glass.bottom)
  if (sx <= 0 || sy <= 0 || right <= left || bottom <= top)
    return null
  return {
    backgroundPosition: `${(source.left - glass.left) / sx}px ${(source.top - glass.top) / sy}px`,
    backgroundSize: `${source.width / sx}px ${source.height / sy}px`,
    clipPath: `inset(${(top - glass.top) / sy}px ${(glass.right - right) / sx}px ${(glass.bottom - bottom) / sy}px ${(left - glass.left) / sx}px)`,
  }
}

export function observeFirefoxGlass(surface: HTMLElement, publish: (layers: GlassSceneLayer[]) => void) {
  const doc = surface.ownerDocument as FirefoxDocument
  const root = surface.getRootNode() as GlassRoot
  const owned = new Map<HTMLElement, string>()
  let sources: HTMLElement[] = []
  let sourcesDirty = true
  let motionUntil = 0
  let stopped = false

  function scheduleLayout() {
    if (!stopped)
      scheduleGlassFrame(root, 'layout')
  }

  const resize = new ResizeObserver(() => scheduleLayout())

  function release(element: HTMLElement) {
    if (!owned.has(element))
      return
    const registration = registrations.get(element)
    if (registration && --registration.users <= 0) {
      registration.doc.mozSetImageElement?.(registration.id, null)
      registrations.delete(element)
    }
    resize.unobserve(element)
    owned.delete(element)
  }

  function readScene(context: GlassFrameContext): PendingPlacement[] | null {
    if (stopped)
      return null
    if (sourcesDirty) {
      sources = collectGlassSources(root)
      sourcesDirty = false
    }
    const { measurements } = context
    const glass = measurements.rect(surface)
    const width = surface.clientWidth
    const height = surface.clientHeight
    const placements: PendingPlacement[] = []
    for (const element of sources) {
      const placement = glassScenePlacement(measurements.rect(element), glass, measurements.clip(element), width, height)
      if (placement)
        placements.push({ element, ...placement })
    }
    return placements
  }

  function writeScene(placements: PendingPlacement[] | null) {
    if (stopped || !placements)
      return
    const visible = new Set(placements.map(item => item.element))
    for (const element of [...owned.keys()]) {
      if (!visible.has(element))
        release(element)
    }
    const layers: GlassSceneLayer[] = []
    for (const item of placements) {
      let id = owned.get(item.element)
      if (!id) {
        let registration = registrations.get(item.element)
        if (!registration) {
          registration = { id: `${prefix}-${++nextId}`, users: 0, doc }
          doc.mozSetImageElement?.(registration.id, item.element)
          registrations.set(item.element, registration)
        }
        registration.users++
        id = registration.id
        owned.set(item.element, id)
        resize.observe(item.element)
      }
      layers.push({
        id,
        backgroundImage: `-moz-element(#${id})`,
        backgroundPosition: item.backgroundPosition,
        backgroundSize: item.backgroundSize,
        clipPath: item.clipPath,
      })
    }
    publish(layers)
    if (performance.now() < motionUntil)
      scheduleLayout()
  }

  function transition(event: Event) {
    if (event.target instanceof Element && event.target.contains(surface)) {
      // Follow finite control transitions (e.g. Dock hover / top-bar hiding).
      motionUntil = performance.now() + 600
      scheduleLayout()
    }
  }

  const mutationHandler = createDeferredMutationHandler(root, () => {
    sourcesDirty = true
    scheduleLayout()
  })
  const mutations = new MutationObserver(mutationHandler.handle)
  mutations.observe(root, { childList: true, subtree: true })
  if (typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot && doc.body)
    mutations.observe(doc.body, { childList: true })
  resize.observe(surface)
  // Subscribe as a split read->write task on the root's shared scheduler so all
  // surfaces measure before any layer mutates styles within the same frame.
  const stopMotion = observeGlassScroll(root, { read: readScene, write: writeScene })
  root.addEventListener('transitionrun', transition, true)
  root.addEventListener('transitionend', scheduleLayout, true)
  scheduleLayout()

  return () => {
    if (stopped)
      return
    stopped = true
    stopMotion()
    mutationHandler.disconnect()
    mutations.disconnect()
    for (const element of [...owned.keys()])
      release(element)
    resize.disconnect()
    root.removeEventListener('transitionrun', transition, true)
    root.removeEventListener('transitionend', scheduleLayout, true)
    publish([])
  }
}
