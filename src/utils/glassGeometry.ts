export type GlassRoot = Document | ShadowRoot

export type GlassFrameReason = 'scroll' | 'scrollend' | 'layout'

export interface GlassRect {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export interface GlassMeasurementsOptions {
  root?: GlassRoot
  reason?: GlassFrameReason
  scrollTargets?: Iterable<EventTarget>
}

interface TrackedAncestor {
  element: HTMLElement
  scrollLeft: number
  scrollTop: number
}

interface CachedElementMetrics {
  left: number
  top: number
  width: number
  height: number
  parent: HTMLElement | null
  rootNode: Node
  windowScrollX: number
  windowScrollY: number
  ancestors: TrackedAncestor[]
  fixedToViewport: boolean
  dynamic: boolean
}

interface CachedStyleMetrics {
  parent: HTMLElement | null
  hidden: boolean
  clipX: boolean
  clipY: boolean
}

interface RootGeometryCache {
  viewportWidth: number
  viewportHeight: number
  lastWindowX: number
  lastWindowY: number
  entries: WeakMap<HTMLElement, CachedElementMetrics>
  styles: WeakMap<HTMLElement, CachedStyleMetrics>
  scrollerOffsets: WeakMap<Element, { x: number, y: number }>
}

export type GlassMeasurements = ReturnType<typeof createGlassMeasurements>

const CLIP_OVERFLOW_RE = /hidden|clip|auto|scroll/
const FIXED_WILL_CHANGE_RE = /\b(?:transform|perspective|filter|backdrop-filter)\b/
const FIXED_CONTAIN_RE = /\b(?:layout|paint|strict|content)\b/

const rootCaches = new WeakMap<GlassRoot, RootGeometryCache>()

function isActiveCssValue(value: string | undefined): boolean {
  return Boolean(value) && value !== 'none'
}

function createsFixedContainingBlock(css: CSSStyleDeclaration): boolean {
  return isActiveCssValue(css.transform)
    || isActiveCssValue(css.perspective)
    || isActiveCssValue(css.filter)
    || isActiveCssValue(css.backdropFilter)
    || FIXED_WILL_CHANGE_RE.test(css.willChange || '')
    || FIXED_CONTAIN_RE.test(css.contain || '')
}

function isStickyPosition(position: string): boolean {
  return position === 'sticky' || position === '-webkit-sticky'
}

function getOwnerDocument(root: GlassRoot): Document {
  return root instanceof Document ? root : root.ownerDocument
}

function getWindowScroll(doc: Document): { x: number, y: number } {
  const win = doc.defaultView
  if (win)
    return { x: win.scrollX || 0, y: win.scrollY || 0 }
  const scrolling = doc.scrollingElement
  return { x: scrolling?.scrollLeft || 0, y: scrolling?.scrollTop || 0 }
}

function getViewportSize(doc: Document | null): { width: number, height: number } {
  const win = doc?.defaultView
  return {
    width: win ? win.innerWidth : innerWidth,
    height: win ? win.innerHeight : innerHeight,
  }
}

function getContainingParent(element: HTMLElement): HTMLElement | null {
  if (element.parentElement)
    return element.parentElement
  const rootNode = element.getRootNode()
  if (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot && rootNode.host instanceof HTMLElement)
    return rootNode.host
  return null
}

function containsAcrossShadow(container: Element, target: Node): boolean {
  let current: Node | null = target
  while (current) {
    if (container.contains(current))
      return true
    const rootNode = current.getRootNode()
    if (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot)
      current = rootNode.host
    else
      return false
  }
  return false
}

function isDocumentScroller(element: Element, doc: Document): boolean {
  return element === doc.documentElement || element === doc.scrollingElement
}

function createRootCache(viewportWidth: number, viewportHeight: number, lastWindowX: number, lastWindowY: number): RootGeometryCache {
  return {
    viewportWidth,
    viewportHeight,
    lastWindowX,
    lastWindowY,
    entries: new WeakMap(),
    styles: new WeakMap(),
    scrollerOffsets: new WeakMap(),
  }
}

/** Drop cached baseline geometry for a root so the next measurement performs fresh layout reads. */
export function invalidateGlassGeometry(root: GlassRoot) {
  rootCaches.delete(root)
}

/**
 * Share layout reads within a frame. When scoped to a root during a pure `scroll`
 * tick with an observed scroll-offset change, reuse baseline rects shifted by the
 * inverse scroll delta for connected, non-sticky elements.
 */
export function createGlassMeasurements(options?: GlassMeasurementsOptions) {
  const root = options?.root
  const doc = root ? getOwnerDocument(root) : null
  const vp = getViewportSize(doc)
  const winScroll = doc ? getWindowScroll(doc) : { x: 0, y: 0 }
  const viewport: GlassRect = { left: 0, top: 0, right: vp.width, bottom: vp.height, width: vp.width, height: vp.height }
  const empty: GlassRect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }

  let cache: RootGeometryCache | null = null
  let isScrollFrame = false
  let frameHasScrollDelta = false
  const changedScrollElements: Element[] = []

  if (root && doc) {
    cache = rootCaches.get(root) ?? null
    const viewportChanged = !cache || cache.viewportWidth !== vp.width || cache.viewportHeight !== vp.height
    if (!cache || viewportChanged || options?.reason !== 'scroll') {
      cache = createRootCache(vp.width, vp.height, winScroll.x, winScroll.y)
      rootCaches.set(root, cache)
    }
    else {
      isScrollFrame = true
      if (winScroll.x !== cache.lastWindowX || winScroll.y !== cache.lastWindowY) {
        frameHasScrollDelta = true
        cache.lastWindowX = winScroll.x
        cache.lastWindowY = winScroll.y
      }
      if (options.scrollTargets) {
        for (const target of options.scrollTargets) {
          if (!(target instanceof Element) || isDocumentScroller(target, doc))
            continue
          const x = target.scrollLeft
          const y = target.scrollTop
          const previous = cache.scrollerOffsets.get(target)
          if (previous) {
            if (previous.x !== x || previous.y !== y) {
              frameHasScrollDelta = true
              changedScrollElements.push(target)
              previous.x = x
              previous.y = y
            }
          }
          else if (x !== 0 || y !== 0) {
            frameHasScrollDelta = true
            changedScrollElements.push(target)
            cache.scrollerOffsets.set(target, { x, y })
          }
        }
      }
    }
  }

  const bounds = new Map<HTMLElement, DOMRect>()
  const styles = new Map<HTMLElement, CSSStyleDeclaration>()
  const frameStyles = new Map<HTMLElement, CachedStyleMetrics>()
  const clips = new Map<HTMLElement, GlassRect>()

  function style(element: HTMLElement) {
    let value = styles.get(element)
    if (!value) {
      value = getComputedStyle(element)
      styles.set(element, value)
    }
    return value
  }

  function recordScrollerOffset(element: Element) {
    if (!cache || isDocumentScroller(element, element.ownerDocument) || cache.scrollerOffsets.has(element))
      return
    cache.scrollerOffsets.set(element, { x: element.scrollLeft, y: element.scrollTop })
  }

  function probeAncestorScrollDelta(element: HTMLElement) {
    if (!isScrollFrame || !cache || frameHasScrollDelta)
      return
    let current = getContainingParent(element)
    while (current) {
      const previous = cache.scrollerOffsets.get(current)
      if (previous) {
        const x = current.scrollLeft
        const y = current.scrollTop
        if (previous.x !== x || previous.y !== y) {
          frameHasScrollDelta = true
          previous.x = x
          previous.y = y
          return
        }
      }
      current = getContainingParent(current)
    }
  }

  function getReusableEntry(element: HTMLElement): CachedElementMetrics | null {
    if (!isScrollFrame || !cache || !element.isConnected)
      return null
    const entry = cache.entries.get(element)
    if (!entry || entry.dynamic || entry.parent !== element.parentElement || entry.rootNode !== element.getRootNode()) {
      if (entry)
        cache.entries.delete(element)
      return null
    }
    for (const ancestor of entry.ancestors) {
      if (!ancestor.element.isConnected) {
        cache.entries.delete(element)
        return null
      }
      const x = ancestor.element.scrollLeft
      const y = ancestor.element.scrollTop
      const previous = cache.scrollerOffsets.get(ancestor.element)
      const changed = previous ? (previous.x !== x || previous.y !== y) : (x !== ancestor.scrollLeft || y !== ancestor.scrollTop)
      if (changed) {
        frameHasScrollDelta = true
        cache.scrollerOffsets.set(ancestor.element, { x, y })
      }
    }
    if (!frameHasScrollDelta)
      return null
    if (!entry.fixedToViewport && changedScrollElements.length > 0) {
      for (const scroller of changedScrollElements) {
        if (
          scroller !== element
          && containsAcrossShadow(scroller, element)
          && !entry.ancestors.some(ancestor => ancestor.element === scroller)
        ) {
          cache.entries.delete(element)
          return null
        }
      }
    }
    return entry
  }

  function captureEntry(element: HTMLElement, live: DOMRect) {
    if (!cache || !element.isConnected)
      return
    const elementDoc = element.ownerDocument
    const elementWinScroll = doc && elementDoc === doc ? winScroll : getWindowScroll(elementDoc)
    const ancestors: TrackedAncestor[] = []
    let seenFixed = false
    let seenAbsolute = false
    let dynamic = false
    let current: HTMLElement | null = element

    while (current) {
      const css = style(current)
      const position = css.position
      if (current === element) {
        if (isStickyPosition(position)) {
          dynamic = true
          break
        }
        if (position === 'fixed')
          seenFixed = true
        else if (position === 'absolute')
          seenAbsolute = true
      }
      else if (seenFixed) {
        if (createsFixedContainingBlock(css)) {
          dynamic = true
          break
        }
      }
      else {
        if (isStickyPosition(position)) {
          dynamic = true
          break
        }
        if (!isDocumentScroller(current, elementDoc)) {
          const isScrollable = CLIP_OVERFLOW_RE.test(css.overflowX)
            || CLIP_OVERFLOW_RE.test(css.overflowY)
            || current.scrollLeft !== 0
            || current.scrollTop !== 0
          if (isScrollable) {
            if (seenAbsolute && (!position || position === 'static')) {
              dynamic = true
              break
            }
            ancestors.push({ element: current, scrollLeft: current.scrollLeft, scrollTop: current.scrollTop })
            recordScrollerOffset(current)
          }
        }
        if (seenAbsolute && position && position !== 'static')
          seenAbsolute = false
        if (position === 'fixed')
          seenFixed = true
        else if (position === 'absolute')
          seenAbsolute = true
      }
      current = getContainingParent(current)
    }

    cache.entries.set(element, {
      left: live.left,
      top: live.top,
      width: live.width,
      height: live.height,
      parent: element.parentElement,
      rootNode: element.getRootNode(),
      windowScrollX: elementWinScroll.x,
      windowScrollY: elementWinScroll.y,
      ancestors,
      fixedToViewport: seenFixed,
      dynamic,
    })
  }

  function rect(element: HTMLElement): DOMRect {
    let value = bounds.get(element)
    if (value)
      return value

    const cached = getReusableEntry(element)
    if (cached) {
      const elementWinScroll = doc && element.ownerDocument === doc ? winScroll : getWindowScroll(element.ownerDocument)
      let dx = cached.fixedToViewport ? 0 : elementWinScroll.x - cached.windowScrollX
      let dy = cached.fixedToViewport ? 0 : elementWinScroll.y - cached.windowScrollY
      for (const ancestor of cached.ancestors) {
        dx += ancestor.element.scrollLeft - ancestor.scrollLeft
        dy += ancestor.element.scrollTop - ancestor.scrollTop
      }
      value = new DOMRect(cached.left - dx, cached.top - dy, cached.width, cached.height)
      bounds.set(element, value)
      return value
    }

    value = element.getBoundingClientRect()
    bounds.set(element, value)
    captureEntry(element, value)
    return value
  }

  function styleInfo(element: HTMLElement): CachedStyleMetrics {
    const existing = frameStyles.get(element)
    if (existing)
      return existing
    if (isScrollFrame && cache && frameHasScrollDelta && element.isConnected) {
      const cached = cache.styles.get(element)
      if (cached && cached.parent === element.parentElement) {
        frameStyles.set(element, cached)
        return cached
      }
    }
    const css = style(element)
    const info: CachedStyleMetrics = {
      parent: element.parentElement,
      hidden: css.visibility === 'hidden' || css.display === 'none' || css.opacity === '0',
      clipX: CLIP_OVERFLOW_RE.test(css.overflowX),
      clipY: CLIP_OVERFLOW_RE.test(css.overflowY),
    }
    frameStyles.set(element, info)
    if (cache && element.isConnected) {
      cache.styles.set(element, info)
      if (info.clipX || info.clipY)
        recordScrollerOffset(element)
    }
    return info
  }

  function childClip(element: HTMLElement): GlassRect {
    const cached = clips.get(element)
    if (cached)
      return cached
    const info = styleInfo(element)
    let value = empty
    if (!info.hidden) {
      const parent = element.parentElement ? childClip(element.parentElement) : viewport
      value = parent
      if (info.clipX || info.clipY) {
        const box = rect(element)
        const left = info.clipX ? Math.max(parent.left, box.left) : parent.left
        const right = info.clipX ? Math.min(parent.right, box.right) : parent.right
        const top = info.clipY ? Math.max(parent.top, box.top) : parent.top
        const bottom = info.clipY ? Math.min(parent.bottom, box.bottom) : parent.bottom
        value = { left, right, top, bottom, width: right - left, height: bottom - top }
      }
    }
    clips.set(element, value)
    return value
  }

  function clip(element: HTMLElement) {
    probeAncestorScrollDelta(element)
    if (styleInfo(element).hidden)
      return empty
    return element.parentElement ? childClip(element.parentElement) : viewport
  }

  return { rect, clip }
}
