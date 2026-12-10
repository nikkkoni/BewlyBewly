import type { GlassSceneLayer } from './firefoxGlass'

export const SUBPIXEL_POSITION_EPSILON = 0.25

const PIXEL_PAIR_RE = /^(-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)px\s+(-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)px$/i

function isSubpixelPositionNoise(previous: string, next: string): boolean {
  if (previous === next)
    return true
  const prevMatch = PIXEL_PAIR_RE.exec(previous)
  const nextMatch = PIXEL_PAIR_RE.exec(next)
  if (!prevMatch || !nextMatch)
    return false
  return Math.abs(Number(nextMatch[1]) - Number(prevMatch[1])) < SUBPIXEL_POSITION_EPSILON
    && Math.abs(Number(nextMatch[2]) - Number(prevMatch[2])) < SUBPIXEL_POSITION_EPSILON
}

/** Promote the scene container strictly while scrolling so WebRender does not retain idle GPU tiles. */
export function setScrollingHint(container: HTMLElement | null | undefined, scrolling: boolean) {
  if (!container)
    return
  const next = scrolling ? 'transform' : ''
  if (container.style.willChange !== next)
    container.style.willChange = next
}

/** Vue owns layer membership; position updates only touch changed CSS values above the sub-pixel floor. */
export function createGlassSceneRenderer(publish: (layers: GlassSceneLayer[]) => void) {
  let layers: GlassSceneLayer[] = []
  const elements = new Map<string, HTMLElement>()
  const applied = new WeakMap<HTMLElement, GlassSceneLayer>()

  function patch(element: HTMLElement, layer: GlassSceneLayer) {
    const previous = applied.get(element)
    if (
      previous
      && previous.backgroundImage === layer.backgroundImage
      && previous.backgroundSize === layer.backgroundSize
      && previous.clipPath === layer.clipPath
      && isSubpixelPositionNoise(previous.backgroundPosition, layer.backgroundPosition)
    ) {
      // Keep `applied` anchored to the last written coordinates so consecutive micro-deltas do not drift.
      return
    }
    for (const property of ['backgroundImage', 'backgroundPosition', 'backgroundSize', 'clipPath'] as const) {
      if (previous?.[property] !== layer[property])
        element.style[property] = layer[property]
    }
    applied.set(element, layer)
  }

  function bind(id: string, element: HTMLElement | null) {
    if (!element) {
      elements.delete(id)
      return
    }
    elements.set(id, element)
    const layer = layers.find(layer => layer.id === id)
    if (layer)
      patch(element, layer)
  }

  function render(next: GlassSceneLayer[]) {
    const changed = next.length !== layers.length || next.some((layer, index) => layer.id !== layers[index].id)
    layers = next
    if (changed) {
      for (const id of elements.keys()) {
        if (!layers.some(layer => layer.id === id))
          elements.delete(id)
      }
      publish(next)
    }
    for (const layer of layers) {
      const element = elements.get(layer.id)
      if (element)
        patch(element, layer)
    }
  }

  return { bind, render }
}
