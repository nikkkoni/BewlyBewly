<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, watch } from 'vue'

import { useGlassPressLight } from '~/composables/useGlassSpring'
import { settings } from '~/logic'
import type { GlassSceneLayer } from '~/utils/firefoxGlass'
import { observeFirefoxGlass, supportsFirefoxGlass } from '~/utils/firefoxGlass'
import { createFirefoxGlassFilter, type GlassOffsetGroup, supportsFirefoxBackdrop } from '~/utils/firefoxGlassFilter'
import { glassLensDataUrl, glassShadingDataUrl } from '~/utils/glassLens'
import { createGlassSceneRenderer } from '~/utils/glassSceneRenderer'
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
}>(), {
  variant: 'chrome',
  edges: 'all',
  interactive: false,
})

const REST_LIGHT_X = 22
const REST_LIGHT_Y = 8

const surface = ref<HTMLElement>()
const parentRef = ref<HTMLElement | null>(null)
const size = ref({ width: 0, height: 0 })
const mapUrl = ref<string>()
const shadingUrl = ref<string>()
const mode = ref<'svg' | 'firefox-native' | 'firefox' | 'fallback'>('fallback')
const active = ref(true)
const isDark = ref(false)
const sceneLayers = shallowRef<GlassSceneLayer[]>([])
const offsetGroups = shallowRef<GlassOffsetGroup[]>([])
const sceneRenderer = createGlassSceneRenderer(layers => sceneLayers.value = layers)
const reduceTransparency = ref(false)
const reduceMotion = ref(false)
const id = `bew-lens-${Math.random().toString(36).slice(2)}`

const preset = computed(() => GLASS_VARIANTS[props.variant])
const effectiveBendMode = computed(() => props.bendMode ?? preset.value.bendMode)
const effectiveBevel = computed(() => props.bevel ?? preset.value.bevel)
const baseStrength = computed(() =>
  props.strength ?? (props.edges === 'bottom' ? preset.value.bottomStrength : preset.value.strength),
)
const strength = computed(() => props.reduced ? baseStrength.value * 0.5 : baseStrength.value)
const baseFrost = computed(() =>
  props.frost ?? (props.edges === 'bottom' ? preset.value.bottomFrost : preset.value.frost),
)
const frost = computed(() => Math.max(0, props.reduced ? baseFrost.value * 0.5 : baseFrost.value))
const dispersion = computed(() => {
  if (props.reduced)
    return 0
  return Math.max(0, props.dispersion ?? preset.value.dispersion)
})
const useChromaticSplit = computed(() => dispersion.value > 0)
const effectiveSaturate = computed(() => {
  const target = props.saturate ?? preset.value.saturate
  return props.reduced ? 1 + (target - 1) * 0.65 : target
})

const isOpaque = computed(() => Boolean(props.disabled) || reduceTransparency.value)
const enabled = computed(() => active.value && mode.value !== 'fallback' && !isOpaque.value)
const refracting = computed(() => enabled.value && (mode.value === 'firefox-native'
  ? offsetGroups.value.length > 0
  : !!mapUrl.value && (mode.value !== 'firefox' || sceneLayers.value.length > 0)))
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
  return `url(#${id}) saturate(${Number(sat.toFixed(2))})`
})

const pressLight = useGlassPressLight(parentRef, {
  disabled: computed(() => !props.interactive || isOpaque.value || reduceMotion.value),
})

let resizeObserver: ResizeObserver | undefined
let themeObserver: MutationObserver | undefined
let resizeFrame = 0
let pointerFrame = 0
let pointerX = REST_LIGHT_X
let pointerY = REST_LIGHT_Y
let appliedLightX = REST_LIGHT_X
let appliedLightY = REST_LIGHT_Y
const cleanups: (() => void)[] = []
let stopScene: (() => void) | undefined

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
        offsetGroups.value = createFirefoxGlassFilter(width, height, radius, props.edges)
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
      mode.value = 'fallback'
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

function updateHighlight() {
  pointerFrame = 0
  if (!surface.value)
    return
  if (pointerX === appliedLightX && pointerY === appliedLightY)
    return
  appliedLightX = pointerX
  appliedLightY = pointerY
  surface.value.style.setProperty('--lens-light-x', `${pointerX}%`)
  surface.value.style.setProperty('--lens-light-y', `${pointerY}%`)
}

function onPointerMove(event: PointerEvent) {
  if (isOpaque.value || reduceMotion.value || event.pointerType === 'touch' || !surface.value)
    return
  const rect = surface.value.getBoundingClientRect()
  if (!rect.width || !rect.height)
    return
  const rawX = clamp((event.clientX - rect.left) / rect.width * 100, 0, 100)
  const rawY = clamp((event.clientY - rect.top) / rect.height * 100, 0, 100)
  // Lean 40% toward cursor position quantized to 0.5% to mirror upstream studio lighting.
  pointerX = Math.round((REST_LIGHT_X + (rawX - REST_LIGHT_X) * 0.4) * 2) / 2
  pointerY = Math.round((REST_LIGHT_Y + (rawY - REST_LIGHT_Y) * 0.4) * 2) / 2
  if (!pointerFrame)
    pointerFrame = requestAnimationFrame(updateHighlight)
}

function resetHighlight() {
  pointerX = REST_LIGHT_X
  pointerY = REST_LIGHT_Y
  if (pointerFrame)
    cancelAnimationFrame(pointerFrame)
  updateHighlight()
}

watch([enabled, mode], ([value]) => {
  queueResize()
  stopScene?.()
  stopScene = undefined
  if (value && mode.value === 'firefox' && surface.value)
    stopScene = observeFirefoxGlass(surface.value, sceneRenderer.render)
}, { flush: 'post' })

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
      mode.value = nativeFirefox && (preferSync || !liveFirefox) ? 'firefox-native' : 'firefox'
    }, { immediate: true }))
  }
  else if (
    /(?:Chrome|Chromium|Edg)\//.test(navigator.userAgent)
    && !/(?:EdgiOS|CriOS)\//.test(navigator.userAgent)
    && CSS.supports('backdrop-filter', 'url("#lens")')
  ) {
    mode.value = 'svg'
  }

  for (const [query, state] of [
    ['(prefers-reduced-transparency: reduce)', reduceTransparency],
    ['(prefers-reduced-motion: reduce)', reduceMotion],
  ] as const) {
    const media = matchMedia(query)
    const update = () => {
      state.value = media.matches
      resetHighlight()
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
  parentRef.value?.addEventListener('pointermove', onPointerMove, { passive: true })
  parentRef.value?.addEventListener('pointerleave', resetHighlight, { passive: true })
  resizeObserver = new ResizeObserver(queueResize)
  if (element)
    resizeObserver.observe(element)
  queueResize()
})

onBeforeUnmount(() => {
  stopScene?.()
  resizeObserver?.disconnect()
  themeObserver?.disconnect()
  if (resizeFrame)
    cancelAnimationFrame(resizeFrame)
  if (pointerFrame)
    cancelAnimationFrame(pointerFrame)
  parentRef.value?.removeEventListener('pointermove', onPointerMove)
  parentRef.value?.removeEventListener('pointerleave', resetHighlight)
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
    }"
    :data-refraction="refracting ? mode : 'fallback'"
    :data-glass-variant="variant"
    :data-glass-mode="glassMode"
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
              :scale="strength"
              xChannelSelector="R"
              yChannelSelector="G"
              result="refracted"
            />
            <template v-else>
              <feDisplacementMap
                in="scene"
                in2="lens"
                :scale="strength * (1 + dispersion)"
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
                :scale="strength"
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
                :scale="strength * (1 - dispersion)"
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
              :scale="strength"
              xChannelSelector="R"
              yChannelSelector="G"
              result="refracted"
            />
            <template v-else>
              <feDisplacementMap
                in="SourceGraphic"
                in2="lens"
                :scale="strength * (1 + dispersion)"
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
                :scale="strength"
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
                :scale="strength * (1 - dispersion)"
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
      <span class="lens-scene">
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
    <span class="lens-rim" />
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
  --_press-peak: 0.28;

  position: absolute;
  inset: 0;
  border-radius: inherit;
  overflow: hidden;
  pointer-events: none;
  box-shadow: var(--bew-shadow-2);

  &.is-dark {
    --_press-peak: 0.16;
  }

  &[data-glass-variant="control"] {
    --_variant-tint: var(--bew-lens-tint-control);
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
    --_variant-frost: var(--bew-filter-glass-1);
    box-shadow: var(--bew-shadow-3);
  }

  &[data-glass-variant="modal"] {
    --_variant-tint: var(--bew-lens-tint-modal);
    --_variant-frost: var(--bew-filter-glass-2);
    box-shadow: var(--bew-shadow-4);
  }

  .lens-definitions {
    position: absolute;
    width: 0;
    height: 0;
    pointer-events: none;
  }

  .lens-backdrop,
  .lens-shading,
  .lens-rim,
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

  // Border-only cursor-leaning specular sheen + faint warm bottom caustic echo.
  .lens-rim {
    box-sizing: border-box;
    padding: 1.15px;
    background: radial-gradient(
        circle 160px at var(--lens-light-x, 22%) var(--lens-light-y, 8%),
        rgb(255 255 255 / 62%),
        rgb(255 255 255 / 12%) 46%,
        transparent 76%
      ),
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
        circle 160px at var(--lens-light-x, 22%) var(--lens-light-y, 8%),
        rgb(255 255 255 / 38%),
        rgb(255 255 255 / 8%) 46%,
        transparent 76%
      ),
      linear-gradient(180deg, transparent 76%, var(--bew-glass-caustic) 100%);
  }

  &.is-bottom-edge {
    box-shadow: var(--bew-shadow-1);

    .lens-rim {
      padding: 0 0 1.25px;
      background: radial-gradient(
          ellipse 220px 16px at var(--lens-light-x, 50%) 100%,
          rgb(255 255 255 / 48%),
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
      background: var(--bew-glass-solid-fill);
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }

    .lens-rim {
      padding: 1px;
      background: var(--bew-border-color);
    }

    &.is-bottom-edge .lens-rim {
      padding: 0 0 1px;
    }
  }
}
</style>
