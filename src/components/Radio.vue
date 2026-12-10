<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import LiquidGlass from '~/components/LiquidGlass.vue'
import { GLASS_SPRINGS, useGlassMotion, useGlassSpring } from '~/composables/useGlassSpring'
import { settings } from '~/logic'
import { clamp } from '~/utils/liquidGlassOptics'

defineProps<{
  modelValue: boolean
  label?: string
}>()

const model = defineModel<boolean>()

const DRAG_THRESHOLD_PX = 3
const FALLBACK_TRAVEL_PX = 20

const trackRef = ref<HTMLElement | null>(null)
const thumbRef = ref<HTMLElement | null>(null)
const isHovered = ref(false)
const isPressed = ref(false)
const isDragging = ref(false)

const isChecked = computed(() => Boolean(model.value))
const isMagnifying = computed(() => isPressed.value || isDragging.value)
const isEngaged = computed(() => isHovered.value || isPressed.value || isDragging.value)

const trackMotion = useGlassMotion(trackRef, {
  hoverScale: 1.04,
  pressScale: 1.06,
  maxGrowPx: 3,
  hoverWobble: 0.024,
  pull: false,
})

const positionRatio = useGlassSpring(isChecked.value ? 1 : 0, GLASS_SPRINGS.slide)

watch(isChecked, (checked) => {
  if (!isDragging.value)
    positionRatio.setTarget(checked ? 1 : 0)
})

const trackVars = computed(() => ({
  '--b-thumb-ratio': positionRatio.value.value.toFixed(4),
}))

let dragStartX = 0
let dragStartRatio = 0
let dragRatio = 0
let windowListening = false
let suppressNextClick = false
let suppressTimer: ReturnType<typeof setTimeout> | undefined

function getTravelPx(): number {
  const track = trackRef.value
  const thumb = thumbRef.value
  if (!track || !thumb)
    return FALLBACK_TRAVEL_PX
  const style = getComputedStyle(track)
  const padX = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0)
  const travel = track.clientWidth - padX - thumb.offsetWidth
  return travel > 0 ? travel : FALLBACK_TRAVEL_PX
}

function detachWindowListeners() {
  if (!windowListening || typeof window === 'undefined')
    return
  windowListening = false
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerUp)
}

function clearSuppressTimer() {
  if (suppressTimer !== undefined) {
    clearTimeout(suppressTimer)
    suppressTimer = undefined
  }
}

function onPointerEnter(event: PointerEvent) {
  if (event.pointerType === 'touch')
    return
  isHovered.value = true
}

function onPointerLeave() {
  isHovered.value = false
}

function onTrackPointerDown(event: PointerEvent) {
  if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse')
    return
  isPressed.value = true
  isDragging.value = false
  dragStartX = Number.isFinite(event.clientX) ? event.clientX : 0
  dragStartRatio = clamp(positionRatio.value.value, 0, 1)
  dragRatio = dragStartRatio
  if (!windowListening && typeof window !== 'undefined') {
    windowListening = true
    window.addEventListener('pointermove', onWindowPointerMove, { passive: true })
    window.addEventListener('pointerup', onWindowPointerUp, { passive: true })
    window.addEventListener('pointercancel', onWindowPointerUp, { passive: true })
  }
}

function onWindowPointerMove(event: PointerEvent) {
  if (!isPressed.value || !Number.isFinite(event.clientX))
    return
  const dx = event.clientX - dragStartX
  if (!isDragging.value && Math.abs(dx) >= DRAG_THRESHOLD_PX)
    isDragging.value = true
  if (!isDragging.value)
    return
  dragRatio = clamp(dragStartRatio + dx / getTravelPx(), 0, 1)
  positionRatio.snap(dragRatio)
}

function onWindowPointerUp(event: PointerEvent) {
  detachWindowListeners()
  const wasDragging = isDragging.value
  isPressed.value = false
  isDragging.value = false
  if (!wasDragging)
    return
  const nextChecked = event.type === 'pointercancel' ? isChecked.value : dragRatio >= 0.5
  suppressNextClick = true
  clearSuppressTimer()
  suppressTimer = setTimeout(() => {
    suppressNextClick = false
    suppressTimer = undefined
  }, 0)
  if (isChecked.value !== nextChecked)
    model.value = nextChecked
  positionRatio.setTarget(nextChecked ? 1 : 0)
}

function onLabelClickCapture(event: MouseEvent) {
  if (!suppressNextClick)
    return
  suppressNextClick = false
  clearSuppressTimer()
  event.preventDefault()
  event.stopPropagation()
}

onBeforeUnmount(() => {
  detachWindowListeners()
  clearSuppressTimer()
})
</script>

<template>
  <label
    class="bew-switch"
    :class="{
      'is-checked': isChecked,
      'is-hovered': isHovered,
      'is-pressed': isPressed,
      'is-dragging': isDragging,
      'is-engaged': isEngaged,
    }"
    cursor="pointer" pointer="auto" inline-flex items-center
    gap-3
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
    @click.capture="onLabelClickCapture"
  >
    <span v-if="label" class="bew-switch__label">{{ label }}</span>
    <input
      v-model="model"
      class="bew-switch__input"
      type="checkbox"
      role="switch"
      :aria-checked="isChecked"
    >
    <span
      ref="trackRef"
      class="bew-switch__track bew-glass-track"
      :style="[trackMotion.style.value, trackVars]"
      @pointerdown="onTrackPointerDown"
    >
      <span class="bew-switch__track-fill" aria-hidden="true" />
      <span
        ref="thumbRef"
        class="bew-switch__thumb"
        aria-hidden="true"
      >
        <span class="bew-switch__thumb-droplet">
          <LiquidGlass
            class="bew-switch__thumb-glass"
            variant="lens"
            tier="micro"
            :neighbors="false"
            :can-melt="false"
            :strength="56"
            :bevel="12"
            :frost="0"
            :clear="isMagnifying"
            :active="isEngaged"
            :disabled="settings.disableFrostedGlass"
            :reduced="settings.reduceFrostedGlassBlur"
          />
          <span class="bew-switch__thumb-pearl" />
        </span>
      </span>
    </span>
  </label>
</template>

<style lang="scss" scoped>
.bew-switch {
  --b-button-width: 52px;
  --b-button-height: 26px;
  --b-track-padding: 2px;
  --b-thumb-width: 28px;
  --b-thumb-height: calc(var(--b-button-height) - var(--b-track-padding) * 2);
  --b-thumb-travel: calc(var(--b-button-width) - var(--b-track-padding) * 2 - var(--b-thumb-width));
  --b-track-lip: rgb(255 255 255 / 46%);
  --b-thumb-pearl-bg: radial-gradient(
    90% 72% at 36% 22%,
    rgb(255 255 255 / 92%) 0%,
    rgb(243 248 255 / 78%) 64%,
    rgb(225 235 248 / 64%) 100%
  );
  --b-thumb-shadow: inset 0 1px 0.75px rgb(255 255 255 / 96%), inset 0 -1.25px 1.75px rgb(15 23 42 / 12%),
    inset 0 0 0 0.75px rgb(15 23 42 / 8%), 0 3px 10px -2px rgb(15 23 42 / 26%), 0 1px 2.5px rgb(15 23 42 / 14%);
  --b-thumb-shadow-clear: inset 0 1.25px 1px rgb(255 255 255 / 86%), inset 0 -1.25px 1.5px rgb(255 235 219 / 42%),
    0 6px 18px -4px rgb(15 23 42 / 34%), 0 2px 5px -1px rgb(15 23 42 / 18%);

  position: relative;
  user-select: none;
  touch-action: pan-y;
}

.bew-switch__label {
  text-shadow: var(--bew-glass-text-shadow);
}

.bew-switch__input {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: 0;
  opacity: 0;
  pointer-events: none;

  &:focus-visible + .bew-switch__track {
    outline: 2px solid var(--bew-theme-color);
    outline-offset: 4px;
  }
}

.bew-switch__track.bew-glass-track {
  position: relative;
  isolation: isolate;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  width: var(--b-button-width);
  height: var(--b-button-height);
  padding: var(--b-track-padding);
  background: transparent;
  box-shadow: none;
  overflow: visible;
  touch-action: none;
}

.bew-switch__track-fill {
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: 9999px;
  overflow: hidden;
  pointer-events: none;
  background-color: var(--bew-glass-track-bg);
  background-image: linear-gradient(180deg, rgb(15 23 42 / 6%) 0%, transparent 54%, rgb(255 255 255 / 24%) 100%);
  box-shadow:
    var(--bew-glass-track-shadow),
    inset 0 -1px 0 var(--b-track-lip);
  transition:
    background-color var(--bew-glass-tempo-in) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);
}

.bew-switch__thumb {
  position: relative;
  z-index: 1;
  display: block;
  width: var(--b-thumb-width);
  height: var(--b-thumb-height);
  pointer-events: none;
  transform: translate3d(calc(var(--b-thumb-ratio, 0) * var(--b-thumb-travel)), 0, 0);
  will-change: transform;
}

.bew-switch__thumb-droplet {
  position: relative;
  isolation: isolate;
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 9999px;
  overflow: hidden;
  background: transparent;
  box-shadow: var(--b-thumb-shadow);
  transform: scale(1, 1);
  will-change: transform;
  transition:
    transform 240ms var(--bew-glass-spring-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);

  > .bew-switch__thumb-glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
    box-shadow: none;
  }
}

.bew-switch__thumb-pearl {
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
  pointer-events: none;
  background: var(--b-thumb-pearl-bg);
  opacity: 1;
  transition: opacity 180ms var(--bew-glass-ease);
}

.bew-switch.is-checked .bew-switch__track-fill {
  background-color: color-mix(in srgb, var(--bew-theme-color) 74%, transparent);
  background-image: linear-gradient(
    180deg,
    rgb(255 255 255 / 40%) 0%,
    rgb(255 255 255 / 10%) 38%,
    transparent 64%,
    rgb(0 0 0 / 16%) 100%
  );
  box-shadow:
    inset 0 1px 1.5px rgb(255 255 255 / 50%),
    inset 0 -1px 1.5px rgb(0 0 0 / 22%),
    inset 0 0 0 1px color-mix(in srgb, var(--bew-theme-color) 74%, rgb(255 255 255 / 26%)),
    0 4px 14px -3px var(--bew-theme-color-50);
}

.bew-switch.is-hovered {
  &:not(.is-checked) .bew-switch__track-fill {
    background-color: color-mix(in srgb, var(--bew-glass-track-bg) 68%, var(--bew-fill-2));
  }

  &.is-checked .bew-switch__track-fill {
    background-color: color-mix(in srgb, var(--bew-theme-color) 82%, transparent);
    box-shadow:
      inset 0 1px 1.5px rgb(255 255 255 / 56%),
      inset 0 -1px 1.5px rgb(0 0 0 / 20%),
      inset 0 0 0 1px color-mix(in srgb, var(--bew-theme-color) 76%, rgb(255 255 255 / 32%)),
      0 5px 18px -3px var(--bew-theme-color-60);
  }

  .bew-switch__thumb-droplet {
    transform: scale(1.16, 1.1);
  }

  .bew-switch__thumb-pearl {
    opacity: 0.72;
  }
}

.bew-switch.is-pressed,
.bew-switch.is-dragging {
  .bew-switch__thumb-droplet {
    transform: scale(1.42, 1.24);
    box-shadow: var(--b-thumb-shadow-clear);
  }

  .bew-switch__thumb-pearl {
    opacity: 0;
  }
}

:host(.dark) .bew-switch,
:root.dark .bew-switch {
  --b-track-lip: rgb(255 255 255 / 14%);
  --b-thumb-pearl-bg: radial-gradient(
    90% 72% at 36% 22%,
    rgb(255 255 255 / 88%) 0%,
    rgb(232 240 252 / 72%) 66%,
    rgb(206 218 236 / 58%) 100%
  );
  --b-thumb-shadow: inset 0 1px 0.75px rgb(255 255 255 / 92%), inset 0 -1.25px 1.75px rgb(0 0 0 / 26%),
    inset 0 0 0 0.75px rgb(0 0 0 / 22%), 0 4px 12px -2px rgb(0 0 0 / 48%);
  --b-thumb-shadow-clear: inset 0 1.25px 1px rgb(255 255 255 / 74%), inset 0 -1.25px 1.5px rgb(255 235 219 / 28%),
    0 8px 20px -4px rgb(0 0 0 / 56%), 0 2px 6px -1px rgb(0 0 0 / 34%);

  .bew-switch__track-fill {
    background-image: linear-gradient(180deg, rgb(0 0 0 / 26%) 0%, transparent 56%, rgb(255 255 255 / 8%) 100%);
  }
}

@mixin opaque-switch {
  --b-thumb-pearl-bg: #fff;

  .bew-switch__label {
    text-shadow: none;
  }

  .bew-switch__track-fill {
    background-image: none;
  }

  &.is-checked .bew-switch__track-fill,
  &.is-hovered.is-checked .bew-switch__track-fill {
    background-color: var(--bew-theme-color);
    background-image: none;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bew-theme-color) 78%, black 18%);
  }

  &.is-hovered .bew-switch__thumb-pearl,
  &.is-pressed .bew-switch__thumb-pearl,
  &.is-dragging .bew-switch__thumb-pearl {
    opacity: 1;
  }

  &.is-pressed .bew-switch__thumb-droplet,
  &.is-dragging .bew-switch__thumb-droplet {
    box-shadow: var(--b-thumb-shadow);
  }
}

:host(.disable-frosted-glass) .bew-switch,
:root.disable-frosted-glass .bew-switch {
  @include opaque-switch;
}

:host(.disable-shadow) .bew-switch,
:root.disable-shadow .bew-switch {
  --b-thumb-shadow: none;
  --b-thumb-shadow-clear: none;

  .bew-switch__track-fill,
  &.is-checked .bew-switch__track-fill,
  &.is-hovered.is-checked .bew-switch__track-fill {
    box-shadow: inset 0 0 0 1px var(--bew-border-color);
  }

  .bew-switch__thumb-droplet {
    box-sizing: border-box;
    border: 1px solid var(--bew-border-color);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .bew-switch,
  :host(.dark) .bew-switch,
  :root.dark .bew-switch {
    @include opaque-switch;
  }
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .bew-switch,
  :host(.dark) .bew-switch,
  :root.dark .bew-switch {
    @include opaque-switch;
  }
}

@media (prefers-reduced-motion: reduce) {
  .bew-switch.is-hovered .bew-switch__thumb-droplet,
  .bew-switch.is-pressed .bew-switch__thumb-droplet,
  .bew-switch.is-dragging .bew-switch__thumb-droplet {
    transform: none;
  }
}
</style>
