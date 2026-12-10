import {
  createGlassMeasurements,
  type GlassFrameReason,
  type GlassMeasurements,
  type GlassRoot,
  invalidateGlassGeometry,
} from './glassGeometry'

export interface GlassFrameContext {
  reason: GlassFrameReason
  scrollChanged: boolean
  layoutChanged: boolean
  measurements: GlassMeasurements
}

export interface GlassMotionTask<T = unknown> {
  read: (context: GlassFrameContext) => T
  write: (result: T, context: GlassFrameContext) => void
}

export type GlassScrollListener = (measurements: GlassMeasurements, context: GlassFrameContext) => void

export type GlassScrollSubscriber<T = unknown> = GlassScrollListener | GlassMotionTask<T>

export interface DeferredMutationHandler {
  handle: (records: MutationRecord[], observer?: MutationObserver) => void
  flush: () => void
  disconnect: () => void
}

interface ActivityEntry {
  onChange: (scrolling: boolean) => void
  idleMs: number
  active: boolean
  timer: ReturnType<typeof setTimeout> | undefined
}

const DEFAULT_SCROLL_IDLE_MS = 140
const DEFAULT_MUTATION_THROTTLE_MS = 180
const IGNORED_MUTATION_SELECTOR = '.bew-liquid-glass, .bew-glass-melt-bridge'

const scopes = new WeakMap<GlassRoot, ReturnType<typeof createScope>>()

function createScope(root: GlassRoot) {
  const doc = root instanceof Document ? root : root.ownerDocument
  const win = doc.defaultView ?? (typeof window !== 'undefined' ? window : null)
  const targets = new Set<GlassRoot>([root, doc])
  const subscribers = new Set<GlassScrollSubscriber<any>>()
  const activityEntries = new Set<ActivityEntry>()
  const pendingScrollTargets = new Set<EventTarget>()
  let frame = 0
  let hasScroll = false
  let hasScrollEnd = false
  let hasLayout = false
  let lastScrollEvent: 'scroll' | 'scrollend' | null = null

  function maybeDispose() {
    if (subscribers.size > 0 || activityEntries.size > 0)
      return
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    pendingScrollTargets.clear()
    for (const target of targets) {
      target.removeEventListener('scroll', onScroll, true)
      target.removeEventListener('scrollend', onScrollEnd, true)
    }
    win?.removeEventListener('resize', onResize)
    scopes.delete(root)
  }

  function queueFrame() {
    if (!frame && subscribers.size > 0)
      frame = requestAnimationFrame(update)
  }

  function update() {
    frame = 0
    const reason: GlassFrameReason = hasLayout
      ? 'layout'
      : hasScrollEnd && lastScrollEvent === 'scrollend'
        ? 'scrollend'
        : 'scroll'
    const scrollChanged = hasScroll || hasScrollEnd
    const layoutChanged = hasLayout
    const scrollTargets = pendingScrollTargets.size > 0 ? [...pendingScrollTargets] : undefined
    pendingScrollTargets.clear()
    hasScroll = false
    hasScrollEnd = false
    hasLayout = false
    lastScrollEvent = null

    if (subscribers.size === 0)
      return

    const measurements = createGlassMeasurements({ root, reason, scrollTargets })
    const context: GlassFrameContext = { reason, scrollChanged, layoutChanged, measurements }
    const snapshot = [...subscribers]
    const reads: { task: GlassMotionTask<any>, result: any }[] = []
    const legacy: GlassScrollListener[] = []

    // Run every 2-phase read before any write to prevent cross-surface layout thrashing.
    for (const subscriber of snapshot) {
      if (!subscribers.has(subscriber))
        continue
      if (typeof subscriber === 'function')
        legacy.push(subscriber)
      else
        reads.push({ task: subscriber, result: subscriber.read(context) })
    }

    for (const { task, result } of reads) {
      if (subscribers.has(task))
        task.write(result, context)
    }

    for (const listener of legacy) {
      if (subscribers.has(listener))
        listener(measurements, context)
    }
  }

  function setActivity(entry: ActivityEntry, next: boolean) {
    if (!activityEntries.has(entry) || entry.active === next)
      return
    entry.active = next
    entry.onChange(next)
  }

  function markScrolling() {
    if (activityEntries.size === 0)
      return
    for (const entry of [...activityEntries]) {
      if (!activityEntries.has(entry))
        continue
      if (entry.timer !== undefined)
        clearTimeout(entry.timer)
      entry.timer = setTimeout(() => {
        entry.timer = undefined
        setActivity(entry, false)
      }, entry.idleMs)
      setActivity(entry, true)
    }
  }

  function markScrollIdle() {
    if (activityEntries.size === 0)
      return
    for (const entry of [...activityEntries]) {
      if (!activityEntries.has(entry))
        continue
      if (entry.timer !== undefined) {
        clearTimeout(entry.timer)
        entry.timer = undefined
      }
      setActivity(entry, false)
    }
  }

  function onScroll(event: Event) {
    if (event.target)
      pendingScrollTargets.add(event.target)
    hasScroll = true
    lastScrollEvent = 'scroll'
    markScrolling()
    queueFrame()
  }

  function onScrollEnd(event: Event) {
    if (event.target)
      pendingScrollTargets.add(event.target)
    hasScrollEnd = true
    lastScrollEvent = 'scrollend'
    markScrollIdle()
    queueFrame()
  }

  function schedule(reason: GlassFrameReason = 'layout') {
    if (reason === 'layout') {
      hasLayout = true
      invalidateGlassGeometry(root)
    }
    else if (reason === 'scrollend') {
      hasScrollEnd = true
      lastScrollEvent = 'scrollend'
    }
    else {
      hasScroll = true
      lastScrollEvent = 'scroll'
    }
    queueFrame()
  }

  function onResize() {
    invalidateGlassGeometry(root)
    if (subscribers.size > 0) {
      hasLayout = true
      queueFrame()
    }
  }

  for (const target of targets) {
    target.addEventListener('scroll', onScroll, { capture: true, passive: true })
    target.addEventListener('scrollend', onScrollEnd, { capture: true, passive: true })
  }
  win?.addEventListener('resize', onResize, { passive: true })

  return {
    add<T>(subscriber: GlassScrollSubscriber<T>) {
      subscribers.add(subscriber)
      return () => {
        subscribers.delete(subscriber)
        if (subscribers.size === 0 && frame) {
          cancelAnimationFrame(frame)
          frame = 0
          pendingScrollTargets.clear()
        }
        maybeDispose()
      }
    },
    addActivity(onChange: (scrolling: boolean) => void, idleMs: number) {
      const entry: ActivityEntry = {
        onChange,
        idleMs: Math.max(0, Number.isFinite(idleMs) ? idleMs : DEFAULT_SCROLL_IDLE_MS),
        active: false,
        timer: undefined,
      }
      activityEntries.add(entry)
      return () => {
        if (entry.timer !== undefined) {
          clearTimeout(entry.timer)
          entry.timer = undefined
        }
        activityEntries.delete(entry)
        maybeDispose()
      }
    },
    schedule,
  }
}

function getOrCreateScope(root: GlassRoot) {
  let scope = scopes.get(root)
  if (!scope) {
    scope = createScope(root)
    scopes.set(root, scope)
  }
  return scope
}

/** Batch scroll and layout updates into one 2-phase read->write frame per root. */
export function observeGlassScroll<T = unknown>(root: GlassRoot, subscriber: GlassScrollSubscriber<T>): () => void {
  return getOrCreateScope(root).add(subscriber)
}

/** Coalesce an explicit glass refresh into the root's shared batched animation frame. */
export function scheduleGlassFrame(root: GlassRoot, reason: GlassFrameReason = 'layout') {
  const scope = scopes.get(root)
  if (!scope) {
    if (reason === 'layout')
      invalidateGlassGeometry(root)
    return
  }
  scope.schedule(reason)
}

/**
 * Observe coarse scroll activity (`true` while scrolling, `false` on `scrollend`
 * or after `idleMs` without another scroll event) over the root's passive listeners.
 */
export function subscribeGlassScrollActivity(
  root: GlassRoot,
  onChange: (scrolling: boolean) => void,
  idleMs = DEFAULT_SCROLL_IDLE_MS,
): () => void {
  return getOrCreateScope(root).addActivity(onChange, idleMs)
}

function isIgnoredMutationNode(node: Node | null): boolean {
  if (!node)
    return false
  const element = node instanceof Element ? node : node.parentElement
  return Boolean(element?.closest(IGNORED_MUTATION_SELECTOR))
}

function isMeltBridgePortalMutation(record: MutationRecord): boolean {
  if (record.type !== 'childList' || (record.addedNodes.length === 0 && record.removedNodes.length === 0))
    return false
  const target = record.target
  const isPortalHost = (typeof ShadowRoot !== 'undefined' && target instanceof ShadowRoot)
    || (target instanceof Element && target === target.ownerDocument.body)
  if (!isPortalHost)
    return false
  const changed = [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)]
  return changed.every(node => node instanceof Element && node.matches('.bew-glass-melt-bridge'))
}

function isRelevantMutationRecord(record: MutationRecord): boolean {
  return !isIgnoredMutationNode(record.target) && !isMeltBridgePortalMutation(record)
}

/**
 * Filter overlay mutations inside `.bew-liquid-glass` / `.bew-glass-melt-bridge`,
 * throttle bursts to at most once per `throttleMs` while scrolling, and flush any
 * pending burst once when scrolling settles.
 */
export function createDeferredMutationHandler(
  root: GlassRoot,
  callback: () => void,
  throttleMs = DEFAULT_MUTATION_THROTTLE_MS,
): DeferredMutationHandler {
  const interval = Math.max(0, Number.isFinite(throttleMs) ? throttleMs : DEFAULT_MUTATION_THROTTLE_MS)
  let scrolling = false
  let pending = false
  let lastInvoke = Number.NEGATIVE_INFINITY
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  function invoke() {
    if (disposed)
      return
    pending = false
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    lastInvoke = performance.now()
    callback()
  }

  const stopActivity = subscribeGlassScrollActivity(root, (nextScrolling) => {
    scrolling = nextScrolling
    if (!nextScrolling && pending)
      invoke()
  })

  function handle(records: MutationRecord[]) {
    if (disposed || !records.some(isRelevantMutationRecord))
      return
    if (!scrolling) {
      invoke()
      return
    }
    pending = true
    if (timer !== undefined)
      return
    const elapsed = performance.now() - lastInvoke
    const wait = elapsed >= interval ? interval : Math.max(0, interval - elapsed)
    timer = setTimeout(() => {
      timer = undefined
      if (pending)
        invoke()
    }, wait)
  }

  function flush() {
    if (pending)
      invoke()
  }

  function disconnect() {
    if (disposed)
      return
    disposed = true
    pending = false
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    stopActivity()
  }

  return { handle, flush, disconnect }
}
