<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, watch } from 'vue'

import { BASE_RIM_ANGLE, computeRimAngle, useGlassPressLight } from '~/composables/useGlassSpring'
import { settings } from '~/logic'
import {
  acquireFirefoxLiveSlot,
  type FirefoxGlassTier,
  getFirefoxSurfacePriority,
  type GlassSceneLayer,
  observeFirefoxGlass,
  shouldUseFirefoxLiveRefraction,
  supportsFirefoxGlass,
} from '~/utils/firefoxGlass'
import { createFirefoxGlassFilter, type GlassOffsetGroup, supportsFirefoxBackdrop } from '~/utils/firefoxGlassFilter'
import { glassLensDataUrl, glassShadingDataUrl } from '~/utils/glassLens'
import { subscribeGlassScrollActivity } from '~/utils/glassMotion'
import {
  applyGlassMirrorVars,
  type GlassMirrorState,
  type GlassRoot,
  MIRROR_DEFAULT_REACH,
  registerGlassNeighbor,
  requestGlassMirrorRefresh,
} from '~/utils/glassNeighbors'
import { createGlassSceneRenderer, setScrollingHint } from '~/utils/glassSceneRenderer'
import {
  clamp,
  GLASS_VARIANTS,
  type GlassBendMode,
  type GlassEdges,
  type GlassVariant,
} from '~/utils/liquidGlassOptics'

const props = withDefaults(defineProps<{
  disabled?: boolean
  reduced?: boolean
  strength?: number
  frost?: number
  variant?: GlassVariant
  bendMode?: GlassBendMode
  edges?: GlassEdges
  bevel?: number
  dispersion?: number
  saturate?: number
  interactive?: boolean
  active?: boolean
  clear?: boolean
  neighbors?: boolean
  neighborReach?: number
  canMelt?: boolean
  tier?: FirefoxGlassTier
}>(), {
  variant: 'chrome',
  edges: 'all',
  interactive: false,
  active: false,
  clear: false,
  neighbors: undefined,
  neighborReach: MIRROR_DEFAULT_REACH,
  canMelt: undefined,
  tier: 'auto',
})

const REST_LIGHT_X = 22
const REST_LIGHT_Y = 8
const HOVER_GLOW_LEVEL = 0.42
const PRESS_REFRACT_SCALE = 0.86
const EMPTY_MIRROR: GlassMirrorState = { a: null, b: null }

const surface = ref<HTMLElement>()
const sceneContainer = ref<HTMLElement | null>(null)
const parentRef = ref<HTMLElement | null>(null)
const size = ref({ width: 0, height: 0 })
const mapUrl = ref<string>()
const shadingUrl = ref<string>()
const baseMode = ref<'svg' | 'firefox-native' | 'firefox' | 'fallback'>('fallback')
const mode = computed<'svg' | 'firefox-native' | 'firefox' | 'fallback'>(() => {
  if (props.tier === 'micro' && (baseMode.value === 'firefox' || baseMode.value === 'firefox-native'))
    return 'fallback'
  return baseMode.value
})
const active = ref(true)
const isDark = ref(false)
const isPressed = ref(false)
const firefoxSlotGranted = ref(false)
const isFirefoxScrolling = ref(false)
const sceneLayers = shallowRef<GlassSceneLayer[]>([])
const offsetGroups = shallowRef<GlassOffsetGroup[]>([])
const sceneRenderer = createGlassSceneRenderer(layers => sceneLayers.value = layers)
const reduceTransparency = ref(false)
const reduceMotion = ref(false)
const coarsePointer = ref(false)
const id = `bew-lens-${Math.random().toString(36).slice(2)}`

const preset = computed(() => GLASS_VARIANTS[props.variant])
const effectiveBendMode = computed(() => props.bendMode ?? preset.value.bendMode)
const effectiveBevel = computed(() => props.bevel ?? preset.value.bevel)
const baseStrength = computed(() =>
  props.strength ?? (props.edges === 'bottom' ? preset.value.bottomStrength : preset.value.strength),
)
const strength = computed(() => props.reduced ? baseStrength.value * 0.5 : baseStrength.value)
const displayStrength = computed(() => isPressed.value ? strength.value * PRESS_REFRACT_SCALE : strength.value)
const baseFrost = computed(() =>
  props.frost ?? (props.edges === 'bottom' ? preset.value.bottomFrost : preset.value.frost),
)
const frost = computed(() => Math.max(0, props.reduced ? baseFrost.value * 0.5 : baseFrost.value))
const dispersion = computed(() => {
  if (props.reduced)
    return 0
  return Math.max(0, props.dispersion ?? preset.value.dispersion)
})
const useChromaticSplit = computed(() => dispersion.value > 0 && !(mode.value === 'firefox' && isFirefoxScrolling.value))
const effectiveNeighbors = computed(() => props.neighbors ?? (props.variant === 'control' || props.variant === 'search'))
const effectiveCanMelt = computed(() => props.canMelt ?? props.variant === 'control')
const effectiveSaturate = computed(() => {
  const target = props.saturate ?? preset.value.saturate
  return props.reduced ? 1 + (target - 1) * 0.65 : target
})

const isOpaque = computed(() => Boolean(props.disabled) || reduceTransparency.value)
const enabled = computed(() => active.value && mode.value !== 'fallback' && !isOpaque.value)
const refracting = computed(() => enabled.value && (mode.value === 'firefox-native'
  ? offsetGroups.value.length > 0
  : !!mapUrl.value && (mode.value !== 'firefox' || (firefoxSlotGranted.value && sceneLayers.value.length > 0))))
const glassMode = computed<'refract' | 'frost' | 'solid'>(() => {
  if (isOpaque.value)
    return 'solid'
  return refracting.value ? 'refract' : 'frost'
})

const lensFilterStyle = computed(() => {
  if (!refracting.value)
    return undefined
  if (mode.value === 'firefox-native')
    return `url(#${id})`
  const sat = mode.value === 'firefox'
    ? Math.min(effectiveSaturate.value, 1.35)
    : effectiveSaturate.value
  const baseFilter = `url(#${id}) saturate(${Number(sat.toFixed(2))})`
  if (!isDark.value)
    return baseFilter
  const brightness = props.active ? 1.09 : 1.04
  return `${baseFilter} brightness(${brightness})`
})

const pressLight = useGlassPressLight(parentRef, {
  riseMs: 220,
  fadeMs: 380,
  disabled: computed(() => !props.interactive || isOpaque.value || reduceMotion.value),
})

let resizeObserver: ResizeObserver | undefined
let themeObserver: MutationObserver | undefined
let resizeFrame = 0
let pointerFrame = 0
let pointerLastTime = 0
let pointerPressed = false
let targetLightX = REST_LIGHT_X
let targetLightY = REST_LIGHT_Y
let targetRimAngle = BASE_RIM_ANGLE
let targetHover = 0
let targetPress = 0
let targetGlow = 0
let currentLightX = REST_LIGHT_X
let currentLightY = REST_LIGHT_Y
let currentRimAngle = BASE_RIM_ANGLE
let currentHover = 0
let currentPress = 0
let currentGlow = 0
const cleanups: (() => void)[] = []
let stopFirefoxSlot: (() => void) | undefined
let stopScrollActivity: (() => void) | undefined
let stopScene: (() => void) | undefined

function getElementRoot(element: HTMLElement): GlassRoot {
  const root = element.getRootNode()
  if (typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot)
    return root
  return element.ownerDocument
}

function stopFirefoxObservation() {
  stopScene?.()
  stopScene = undefined
  stopScrollActivity?.()
  stopScrollActivity = undefined
  if (isFirefoxScrolling.value)
    isFirefoxScrolling.value = false
  setScrollingHint(sceneContainer.value, false)
}

function releaseFirefoxLiveSlot() {
  stopFirefoxObservation()
  stopFirefoxSlot?.()
  stopFirefoxSlot = undefined
  firefoxSlotGranted.value = false
}

function syncFirefoxLiveSlot() {
  releaseFirefoxLiveSlot()
  const element = surface.value
  if (!enabled.value || mode.value !== 'firefox' || !element)
    return
  if (!shouldUseFirefoxLiveRefraction(element, { tier: props.tier, variant: props.variant }))
    return
  const root = getElementRoot(element)
  const priority = getFirefoxSurfacePriority(props.variant, props.edges)
  stopFirefoxSlot = acquireFirefoxLiveSlot(root, element, priority, (granted) => {
    if (granted === firefoxSlotGranted.value && Boolean(stopScene) === granted)
      return
    firefoxSlotGranted.value = granted
    if (!granted) {
      stopFirefoxObservation()
      return
    }
    if (!stopScene && enabled.value && mode.value === 'firefox' && surface.value === element) {
      stopScene = observeFirefoxGlass(element, sceneRenderer.render)
      stopScrollActivity = subscribeGlassScrollActivity(root, (scrolling) => {
        isFirefoxScrolling.value = scrolling
        setScrollingHint(sceneContainer.value, scrolling)
      })
      queueResize()
    }
  })
}

function detectDarkMode(element: HTMLElement | undefined): boolean {
  if (!element)
    return false
  const root = element.getRootNode()
  const shadowHost = typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot
    ? root.host
    : null
  return Boolean(
    shadowHost?.classList.contains('dark')
    || element.closest('.dark')
    || element.ownerDocument.documentElement.classList.contains('dark'),
  )
}

function syncDarkMode() {
  const next = detectDarkMode(surface.value)
  if (next !== isDark.value)
    isDark.value = next
}

function updateMap() {
  resizeFrame = 0
  const element = surface.value
  if (!element || !active.value || isOpaque.value)
    return
  const width = element.clientWidth
  const height = element.clientHeight
  if (!width || !height)
    return

  const css = getComputedStyle(element)
  const parsedRadius = Number.parseFloat(css.borderTopLeftRadius)
  const radius = props.edges === 'bottom'
    ? 0
    : Number.isFinite(parsedRadius) ? parsedRadius : 24

  if (enabled.value) {
    try {
      if (mode.value === 'firefox-native') {
        offsetGroups.value = createFirefoxGlassFilter(width, height, radius, props.edges, strength.value)
      }
      else {
        mapUrl.value = glassLensDataUrl(width, height, radius, {
          curved: mode.value === 'firefox',
          bendMode: effectiveBendMode.value,
          bevel: effectiveBevel.value,
          edges: props.edges,
        })
      }
      size.value = { width, height }
    }
    catch {
      // Canvas or SVG restrictions must leave a usable frosted CSS surface.
      baseMode.value = 'fallback'
    }
  }

  try {
    shadingUrl.value = glassShadingDataUrl(width, height, radius, {
      theme: isDark.value ? 'dark' : 'light',
      bevel: effectiveBevel.value,
      edges: props.edges,
      variant: props.variant,
    })
  }
  catch {
    shadingUrl.value = undefined
  }
}

function queueResize() {
  if (resizeFrame)
    cancelAnimationFrame(resizeFrame)
  resizeFrame = requestAnimationFrame(updateMap)
}

function clearPointerVars() {
  const el = surface.value
  if (!el)
    return
  el.style.removeProperty('--lens-light-x')
  el.style.removeProperty('--lens-light-y')
  el.style.removeProperty('--lens-rim-angle')
  el.style.removeProperty('--lens-hover')
  el.style.removeProperty('--lens-press')
  el.style.removeProperty('--lens-glow')
}

function syncTargetGlow() {
  targetGlow = targetPress > 0 ? 1 : targetHover > 0 ? HOVER_GLOW_LEVEL : 0
}

function pingNeighborMirror() {
  if (effectiveNeighbors.value && surface.value)
    requestGlassMirrorRefresh(getElementRoot(surface.value), false)
}

function detachWindowRelease() {
  if (!pointerPressed || typeof window === 'undefined')
    return
  pointerPressed = false
  isPressed.value = false
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
}

function stepHighlight(now: number) {
  pointerFrame = 0
  const el = surface.value
  if (!el)
    return
  const dt = pointerLastTime ? clamp((now - pointerLastTime) / 1000, 0, 1 / 20) : 1 / 60
  pointerLastTime = now
  const blend = 1 - Math.exp(-16 * dt)

  currentLightX += (targetLightX - currentLightX) * blend
  currentLightY += (targetLightY - currentLightY) * blend
  currentRimAngle += (targetRimAngle - currentRimAngle) * blend
  currentHover += (targetHover - currentHover) * blend
  currentPress += (targetPress - currentPress) * blend
  currentGlow += (targetGlow - currentGlow) * (1 - Math.exp(-12 * dt))

  const settled = Math.abs(targetLightX - currentLightX) < 0.15
    && Math.abs(targetLightY - currentLightY) < 0.15
    && Math.abs(targetRimAngle - currentRimAngle) < 0.15
    && Math.abs(targetHover - currentHover) < 0.004
    && Math.abs(targetPress - currentPress) < 0.004
    && Math.abs(targetGlow - currentGlow) < 0.004

  if (settled) {
    currentLightX = targetLightX
    currentLightY = targetLightY
    currentRimAngle = targetRimAngle
    currentHover = targetHover
    currentPress = targetPress
    currentGlow = targetGlow
    pointerLastTime = 0
    if (targetHover === 0 && targetPress === 0 && targetGlow === 0 && targetRimAngle === BASE_RIM_ANGLE) {
      clearPointerVars()
      return
    }
  }

  el.style.setProperty('--lens-light-x', `${(Math.round(currentLightX * 2) / 2).toFixed(1)}%`)
  el.style.setProperty('--lens-light-y', `${(Math.round(currentLightY * 2) / 2).toFixed(1)}%`)
  el.style.setProperty('--lens-rim-angle', `${(Math.round(currentRimAngle * 2) / 2).toFixed(1)}deg`)
  el.style.setProperty('--lens-hover', clamp(currentHover, 0, 1).toFixed(3))
  el.style.setProperty('--lens-press', clamp(currentPress, 0, 1).toFixed(3))
  if (parentRef.value?.style.getPropertyValue('--lens-glow'))
    el.style.removeProperty('--lens-glow')
  else
    el.style.setProperty('--lens-glow', clamp(currentGlow, 0, 1).toFixed(3))

  if (!settled)
    pointerFrame = requestAnimationFrame(stepHighlight)
}

function scheduleHighlight() {
  if (isOpaque.value || reduceMotion.value || coarsePointer.value) {
    resetHighlight(true)
    return
  }
  if (!pointerFrame) {
    pointerLastTime = 0
    pointerFrame = requestAnimationFrame(stepHighlight)
  }
}

function aimHighlight(event: PointerEvent) {
  if (!surface.value || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY))
    return
  const rect = surface.value.getBoundingClientRect()
  if (!rect.width || !rect.height)
    return
  const rawX = clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100)
  const rawY = clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100)
  // Lean 40% toward cursor position quantized to 0.5 units to match upstream Fresnel tracking.
  targetLightX = Math.round((REST_LIGHT_X + (rawX - REST_LIGHT_X) * 0.4) * 2) / 2
  targetLightY = Math.round((REST_LIGHT_Y + (rawY - REST_LIGHT_Y) * 0.4) * 2) / 2
  targetRimAngle = computeRimAngle(rawX, rawY)
}

function canTrackPointer(event: PointerEvent): boolean {
  return props.interactive && !isOpaque.value && !reduceMotion.value && !coarsePointer.value && event.pointerType !== 'touch'
}

function onPointerEnter(event: PointerEvent) {
  if (!canTrackPointer(event))
    return
  targetHover = 1
  syncTargetGlow()
  aimHighlight(event)
  pingNeighborMirror()
  scheduleHighlight()
}

function onPointerMove(event: PointerEvent) {
  if (!canTrackPointer(event))
    return
  targetHover = 1
  syncTargetGlow()
  aimHighlight(event)
  scheduleHighlight()
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse')
    return
  if (!canTrackPointer(event))
    return
  targetPress = 1
  isPressed.value = true
  syncTargetGlow()
  aimHighlight(event)
  pingNeighborMirror()
  if (!pointerPressed && typeof window !== 'undefined') {
    pointerPressed = true
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    window.addEventListener('pointercancel', onPointerUp, { passive: true })
  }
  scheduleHighlight()
}

function onPointerUp() {
  detachWindowRelease()
  isPressed.value = false
  if (targetPress === 0 && currentPress === 0)
    return
  targetPress = 0
  syncTargetGlow()
  if (targetHover === 0) {
    targetLightX = REST_LIGHT_X
    targetLightY = REST_LIGHT_Y
    targetRimAngle = BASE_RIM_ANGLE
  }
  pingNeighborMirror()
  scheduleHighlight()
}

function onPointerLeave() {
  targetHover = 0
  syncTargetGlow()
  if (!pointerPressed) {
    targetLightX = REST_LIGHT_X
    targetLightY = REST_LIGHT_Y
    targetRimAngle = BASE_RIM_ANGLE
  }
  pingNeighborMirror()
  scheduleHighlight()
}

function resetHighlight(immediate = false) {
  detachWindowRelease()
  isPressed.value = false
  targetLightX = REST_LIGHT_X
  targetLightY = REST_LIGHT_Y
  targetRimAngle = BASE_RIM_ANGLE
  targetHover = 0
  targetPress = 0
  targetGlow = 0
  if (pointerFrame) {
    cancelAnimationFrame(pointerFrame)
    pointerFrame = 0
  }
  pointerLastTime = 0
  if (immediate || !props.interactive || isOpaque.value || reduceMotion.value || coarsePointer.value) {
    currentLightX = REST_LIGHT_X
    currentLightY = REST_LIGHT_Y
    currentRimAngle = BASE_RIM_ANGLE
    currentHover = 0
    currentPress = 0
    currentGlow = 0
    clearPointerVars()
    return
  }
  pointerFrame = requestAnimationFrame(stepHighlight)
}

watch(
  [parentRef, () => props.interactive],
  ([parent, isInteractive], _, onCleanup) => {
    if (!parent || !isInteractive) {
      resetHighlight(true)
      return
    }
    parent.addEventListener('pointerenter', onPointerEnter, { passive: true })
    parent.addEventListener('pointermove', onPointerMove, { passive: true })
    parent.addEventListener('pointerleave', onPointerLeave, { passive: true })
    parent.addEventListener('pointerdown', onPointerDown, { passive: true })
    parent.addEventListener('pointerup', onPointerUp, { passive: true })
    parent.addEventListener('pointercancel', onPointerUp, { passive: true })
    onCleanup(() => {
      detachWindowRelease()
      parent.removeEventListener('pointerenter', onPointerEnter)
      parent.removeEventListener('pointermove', onPointerMove)
      parent.removeEventListener('pointerleave', onPointerLeave)
      parent.removeEventListener('pointerdown', onPointerDown)
      parent.removeEventListener('pointerup', onPointerUp)
      parent.removeEventListener('pointercancel', onPointerUp)
    })
  },
  { flush: 'post' },
)

watch(
  [enabled, mode, () => props.tier, () => props.variant, () => props.edges],
  () => {
    queueResize()
    syncFirefoxLiveSlot()
  },
  { flush: 'post' },
)

watch(
  strength,
  () => {
    if (mode.value === 'firefox-native')
      queueResize()
  },
  { flush: 'post' },
)

watch(sceneContainer, (el, prev) => {
  if (prev)
    setScrollingHint(prev, false)
  if (el && isFirefoxScrolling.value)
    setScrollingHint(el, true)
})

watch(
  [parentRef, active, isOpaque, effectiveNeighbors, () => props.neighborReach, effectiveCanMelt],
  ([parent, isActive, opaque, neighborsOn, reach, canMeltOn], _, onCleanup) => {
    const el = surface.value
    if (!parent || !el || !isActive || opaque || !neighborsOn) {
      if (el)
        applyGlassMirrorVars(el, EMPTY_MIRROR)
      return
    }
    const unregister = registerGlassNeighbor(parent, {
      reach,
      canMelt: canMeltOn,
      onMirror: (state) => {
        if (surface.value)
          applyGlassMirrorVars(surface.value, state)
      },
    })
    onCleanup(() => {
      unregister()
      if (surface.value)
        applyGlassMirrorVars(surface.value, EMPTY_MIRROR)
    })
  },
  { flush: 'post' },
)

watch(
  [active, isOpaque, isDark, effectiveBendMode, effectiveBevel, () => props.edges, () => props.variant],
  queueResize,
  { flush: 'post' },
)

onActivated(() => active.value = true)
onDeactivated(() => active.value = false)

onMounted(() => {
  const nativeFirefox = supportsFirefoxBackdrop()
  const liveFirefox = supportsFirefoxGlass()
  if (nativeFirefox || liveFirefox) {
    cleanups.push(watch(() => settings.value.firefoxPreferScrollSync, (preferSync) => {
      baseMode.value = nativeFirefox && (preferSync || !liveFirefox) ? 'firefox-native' : 'firefox'
    }, { immediate: true }))
  }
  else if (
    /(?:Chrome|Chromium|Edg)\//.test(navigator.userAgent)
    && !/(?:EdgiOS|CriOS)\//.test(navigator.userAgent)
    && CSS.supports('backdrop-filter', 'url("#lens")')
  ) {
    baseMode.value = 'svg'
  }

  for (const [query, state] of [
    ['(prefers-reduced-transparency: reduce)', reduceTransparency],
    ['(prefers-reduced-motion: reduce)', reduceMotion],
    ['(pointer: coarse)', coarsePointer],
  ] as const) {
    const media = matchMedia(query)
    const update = () => {
      state.value = media.matches
      if (state.value)
        resetHighlight(true)
    }
    update()
    media.addEventListener('change', update)
    cleanups.push(() => media.removeEventListener('change', update))
  }

  const element = surface.value
  syncDarkMode()
  if (element && typeof MutationObserver !== 'undefined') {
    const root = element.getRootNode()
    const shadowHost = typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot
      ? root.host
      : null
    const targets = new Set<Element>()
    if (shadowHost)
      targets.add(shadowHost)
    const wrapper = element.closest('.bewly-wrapper')
    if (wrapper)
      targets.add(wrapper)
    targets.add(element.ownerDocument.documentElement)
    themeObserver = new MutationObserver(syncDarkMode)
    targets.forEach(target => themeObserver!.observe(target, { attributes: true, attributeFilter: ['class'] }))
  }

  parentRef.value = element?.parentElement || null
  resizeObserver = new ResizeObserver(queueResize)
  if (element)
    resizeObserver.observe(element)
  queueResize()
})

onBeforeUnmount(() => {
  releaseFirefoxLiveSlot()
  detachWindowRelease()
  if (surface.value)
    applyGlassMirrorVars(surface.value, EMPTY_MIRROR)
  resizeObserver?.disconnect()
  themeObserver?.disconnect()
  if (resizeFrame)
    cancelAnimationFrame(resizeFrame)
  if (pointerFrame)
    cancelAnimationFrame(pointerFrame)
  parentRef.value = null
  cleanups.forEach(cleanup => cleanup())
})
</script>

<template>
  <div
    ref="surface"
    class="bew-liquid-glass"
    :class="{
      'is-refracting': refracting,
      'is-firefox': refracting && mode === 'firefox',
      'is-opaque': isOpaque,
      'is-bottom-edge': edges === 'bottom',
      'is-dark': isDark,
      'is-active': props.active,
      'is-clear': props.clear,
    }"
    :data-refraction="refracting ? mode : 'fallback'"
    :data-glass-variant="variant"
    :data-glass-mode="glassMode"
    :data-glass-tier="tier"
    :data-glass-firefox-scrolling="isFirefoxScrolling ? 'true' : undefined"
    :style="{ '--lens-filter': lensFilterStyle }"
    aria-hidden="true"
  >
    <svg
      v-if="refracting"
      class="lens-definitions"
      width="0"
      height="0"
      focusable="false"
    >
      <defs>
        <filter
          :id="id"
          filterUnits="userSpaceOnUse"
          primitiveUnits="userSpaceOnUse"
          color-interpolation-filters="sRGB"
          x="0"
          y="0"
          :width="size.width"
          :height="size.height"
        >
          <template v-if="mode === 'firefox-native'">
            <feGaussianBlur
              in="SourceGraphic"
              :stdDeviation="frost"
              edgeMode="duplicate"
              result="scene"
              x="0"
              y="0"
              :width="size.width"
              :height="size.height"
            />
            <template v-for="(group, index) in offsetGroups" :key="index">
              <feOffset
                v-for="(patch, patchIndex) in group.patches"
                :key="patchIndex"
                in="scene"
                :dx="patch.dx * strength"
                :dy="patch.dy * strength"
                :x="patch.x"
                :y="patch.y"
                :width="patch.width"
                :height="patch.height"
                :result="`patch-${index}-${patchIndex}`"
              />
              <feMerge
                :x="group.x"
                :y="group.y"
                :width="group.width"
                :height="group.height"
                :result="`edge-${index}`"
              >
                <feMergeNode
                  v-for="(_, patchIndex) in group.patches"
                  :key="patchIndex"
                  :in="`patch-${index}-${patchIndex}`"
                />
              </feMerge>
            </template>
            <feMerge
              x="0"
              y="0"
              :width="size.width"
              :height="size.height"
            >
              <feMergeNode in="scene" />
              <feMergeNode
                v-for="(_, index) in offsetGroups"
                :key="index"
                :in="`edge-${index}`"
              />
            </feMerge>
          </template>
          <template v-else-if="mode === 'firefox'">
            <feGaussianBlur
              in="SourceGraphic"
              :stdDeviation="frost"
              edgeMode="duplicate"
              result="scene"
              x="0"
              y="0"
              :width="size.width"
              :height="size.height"
            />
            <feImage
              :href="mapUrl"
              x="0"
              y="0"
              :width="size.width"
              :height="size.height"
              preserveAspectRatio="none"
              result="lens"
            />
            <feDisplacementMap
              v-if="!useChromaticSplit"
              in="scene"
              in2="lens"
              :scale="displayStrength"
              xChannelSelector="R"
              yChannelSelector="G"
              result="refracted"
            />
            <template v-else>
              <feDisplacementMap
                in="scene"
                in2="lens"
                :scale="displayStrength * (1 + dispersion)"
                xChannelSelector="R"
                yChannelSelector="G"
                result="red"
              />
              <feColorMatrix
                in="red"
                type="matrix"
                values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="r"
              />
              <feDisplacementMap
                in="scene"
                in2="lens"
                :scale="displayStrength"
                xChannelSelector="R"
                yChannelSelector="G"
                result="green"
              />
              <feColorMatrix
                in="green"
                type="matrix"
                values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="g"
              />
              <feDisplacementMap
                in="scene"
                in2="lens"
                :scale="displayStrength * (1 - dispersion)"
                xChannelSelector="R"
                yChannelSelector="G"
                result="blue"
              />
              <feColorMatrix
                in="blue"
                type="matrix"
                values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                result="b"
              />
              <feBlend
                in="r"
                in2="g"
                mode="screen"
                result="rg"
              />
              <feBlend
                in="rg"
                in2="b"
                mode="screen"
                result="refracted"
              />
            </template>
            <feColorMatrix
              in="lens"
              type="matrix"
              result="specular"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 1 0 -0.5019607843137255"
            />
            <feComposite
              in="refracted"
              in2="specular"
              operator="arithmetic"
              k2="1"
              k3="1"
            />
          </template>
          <template v-else>
            <feImage
              :href="mapUrl"
              x="0"
              y="0"
              :width="size.width"
              :height="size.height"
              preserveAspectRatio="none"
              result="lens"
            />
            <feDisplacementMap
              v-if="!useChromaticSplit"
              in="SourceGraphic"
              in2="lens"
              :scale="displayStrength"
              xChannelSelector="R"
              yChannelSelector="G"
              result="refracted"
            />
            <template v-else>
              <feDisplacementMap
                in="SourceGraphic"
                in2="lens"
                :scale="displayStrength * (1 + dispersion)"
                xChannelSelector="R"
                yChannelSelector="G"
                result="red"
              />
              <feColorMatrix
                in="red"
                type="matrix"
                values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="r"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="lens"
                :scale="displayStrength"
                xChannelSelector="R"
                yChannelSelector="G"
                result="green"
              />
              <feColorMatrix
                in="green"
                type="matrix"
                values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                result="g"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="lens"
                :scale="displayStrength * (1 - dispersion)"
                xChannelSelector="R"
                yChannelSelector="G"
                result="blue"
              />
              <feColorMatrix
                in="blue"
                type="matrix"
                values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                result="b"
              />
              <feBlend
                in="r"
                in2="g"
                mode="screen"
                result="rg"
              />
              <feBlend
                in="rg"
                in2="b"
                mode="screen"
                result="refracted"
              />
            </template>
            <feGaussianBlur
              v-if="frost > 0"
              in="refracted"
              :stdDeviation="frost"
              edgeMode="duplicate"
              x="0"
              y="0"
              :width="size.width"
              :height="size.height"
            />
          </template>
        </filter>
      </defs>
    </svg>
    <span v-if="refracting && mode === 'firefox'" class="lens-scene-clip">
      <span ref="sceneContainer" class="lens-scene">
        <span
          v-for="layer in sceneLayers"
          :key="layer.id"
          :ref="element => sceneRenderer.bind(layer.id, element as HTMLElement | null)"
          class="lens-source"
        />
      </span>
    </span>
    <span class="lens-backdrop" />
    <span
      v-if="shadingUrl && !isOpaque"
      class="lens-shading"
      :style="{ backgroundImage: `url(&quot;${shadingUrl}&quot;)` }"
    />
    <span v-if="effectiveNeighbors && !isOpaque" class="lens-mirror-bleed" />
    <span v-if="!isOpaque && (interactive || props.active)" class="lens-glow" />
    <span class="lens-rim" />
    <span v-if="effectiveNeighbors && !isOpaque" class="lens-mirror" />
    <span v-if="!isOpaque && (interactive || props.active)" class="lens-glint" />
    <span
      v-if="interactive && !isOpaque"
      class="lens-press-light"
      :style="pressLight.style.value"
    />
  </div>
</template>

<style lang="scss" scoped>
.bew-liquid-glass {
  --_variant-tint: var(--bew-lens-tint-chrome);
  --_variant-frost: var(--bew-filter-glass-1);
  --_press-peak: 0.38;

  position: absolute;
  inset: 0;
  border-radius: inherit;
  overflow: hidden;
  pointer-events: none;
  box-shadow: var(--bew-shadow-2);

  &.is-dark {
    --_press-peak: 0.26;
  }

  &[data-glass-variant="control"] {
    --_variant-tint: var(--bew-lens-tint-control);
    box-shadow: var(--bew-shadow-1);
  }

  &[data-glass-variant="lens"] {
    --_variant-tint: var(--bew-lens-tint-lens);
    box-shadow: var(--bew-shadow-1);
  }

  &[data-glass-variant="search"] {
    --_variant-tint: var(--bew-lens-tint-search);
  }

  &[data-glass-variant="popover"] {
    --_variant-tint: var(--bew-lens-tint-popover);
    --_variant-frost: var(--bew-filter-glass-popover);
    box-shadow: var(--bew-shadow-3);
  }

  &[data-glass-variant="modal"] {
    --_variant-tint: var(--bew-lens-tint-modal);
    --_variant-frost: var(--bew-filter-glass-2);
    box-shadow: var(--bew-shadow-4);
  }

  &.is-clear {
    --_variant-tint: rgb(255 255 255 / 3%);

    &.is-dark {
      --_variant-tint: rgb(255 255 255 / 2%);
    }
  }

  .lens-definitions {
    position: absolute;
    width: 0;
    height: 0;
    pointer-events: none;
  }

  .lens-backdrop,
  .lens-shading,
  .lens-mirror-bleed,
  .lens-mirror,
  .lens-glow,
  .lens-rim,
  .lens-glint,
  .lens-press-light,
  .lens-scene-clip,
  .lens-scene,
  .lens-source {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
  }

  .lens-scene-clip {
    overflow: hidden;
    contain: layout paint style;
  }

  .lens-scene {
    background: var(--bew-bg);
    filter: var(--lens-filter);
    border-radius: 0;
  }

  .lens-source {
    background-repeat: no-repeat;
    border-radius: 0;
  }

  .lens-backdrop {
    background: var(--bew-lens-tint, var(--_variant-tint));
    -webkit-backdrop-filter: var(--_variant-frost);
    backdrop-filter: var(--_variant-frost);
  }

  .lens-shading {
    background-size: 100% 100%;
    background-repeat: no-repeat;
  }

  // Border-only rotating diagonal Fresnel rim + cursor-leaning spotlight + caustic bounce.
  .lens-rim {
    box-sizing: border-box;
    padding: 1.3px;
    background: radial-gradient(
        circle 170px at var(--lens-light-x, 22%) var(--lens-light-y, 8%),
        rgb(255 255 255 / 78%),
        rgb(220 246 255 / 22%) 44%,
        transparent 74%
      ),
      linear-gradient(var(--lens-rim-angle, 135deg), var(--bew-glass-rim-stops)),
      linear-gradient(180deg, transparent 74%, var(--bew-glass-caustic) 100%);
    -webkit-mask:
      linear-gradient(#000 0 0) content-box,
      linear-gradient(#000 0 0);
    mask:
      linear-gradient(#000 0 0) content-box,
      linear-gradient(#000 0 0);
    -webkit-mask-composite: xor;
    mask-composite: exclude;
  }

  &.is-dark .lens-rim {
    background: radial-gradient(
        circle 170px at var(--lens-light-x, 22%) var(--lens-light-y, 8%),
        rgb(255 255 255 / 58%),
        rgb(198 238 255 / 16%) 44%,
        transparent 74%
      ),
      linear-gradient(var(--lens-rim-angle, 135deg), var(--bew-glass-rim-stops)),
      linear-gradient(180deg, transparent 76%, var(--bew-glass-caustic) 100%);
  }

  .lens-glint {
    background: radial-gradient(
      ellipse 120% 90% at var(--lens-light-x, 22%) var(--lens-light-y, 8%),
      rgb(255 255 255 / 20%),
      rgb(224 248 255 / 6%) 46%,
      transparent 76%
    );
    opacity: calc(var(--lens-hover, 0) * 0.72 + var(--lens-press, 0) * 0.28);
  }

  &.is-dark .lens-glint {
    background: radial-gradient(
      ellipse 120% 90% at var(--lens-light-x, 22%) var(--lens-light-y, 8%),
      rgb(238 250 255 / 14%),
      rgb(196 238 255 / 4%) 46%,
      transparent 76%
    );
  }

  &.is-active {
    .lens-shading {
      filter: brightness(1.16) contrast(1.06);
    }

    .lens-glint {
      opacity: max(0.55, calc(var(--lens-hover, 0) * 0.72 + var(--lens-press, 0) * 0.28));
    }
  }

  &.is-bottom-edge {
    box-shadow: var(--bew-shadow-1);

    &[data-glass-variant="chrome"]:not(.is-clear) {
      --_variant-tint: var(--bew-lens-tint-chrome-bottom);
    }

    .lens-rim {
      padding: 0 0 1.35px;
      background: radial-gradient(
          ellipse 240px 18px at var(--lens-light-x, 50%) 100%,
          rgb(255 255 255 / 64%),
          transparent 75%
        ),
        linear-gradient(90deg, transparent, var(--bew-glass-caustic) 50%, transparent);
    }
  }

  .lens-press-light {
    background: radial-gradient(
      circle var(--lens-press-radius, 96px) at var(--lens-press-x, 50%) var(--lens-press-y, 50%),
      rgb(255 255 255 / calc(var(--_press-peak) * 100%)),
      transparent 72%
    );
    opacity: var(--lens-press-opacity, 0);
  }

  &.is-refracting {
    .lens-backdrop {
      background: var(--bew-lens-tint, var(--_variant-tint));
      -webkit-backdrop-filter: var(--lens-filter);
      backdrop-filter: var(--lens-filter);
    }
  }

  &.is-firefox {
    .lens-backdrop {
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }
  }

  &.is-opaque {
    .lens-backdrop {
      background: var(--bew-lens-solid-fill, var(--bew-glass-solid-fill));
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }

    .lens-rim {
      padding: 1px;
      background: var(--bew-lens-solid-border, var(--bew-border-color));
    }

    &.is-bottom-edge .lens-rim {
      padding: 0 0 1px;
    }
  }
}
</style>
