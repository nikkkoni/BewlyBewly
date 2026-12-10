<script lang="ts" setup>
import type { CSSProperties } from 'vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import LiquidGlass from '~/components/LiquidGlass.vue'
import { GLASS_SPRINGS, prefersReducedMotion, useGlassSpring } from '~/composables/useGlassSpring'
import { settings } from '~/logic'
import { clamp } from '~/utils/liquidGlassOptics'

interface Props {
  min?: number
  max?: number
  modelValue: number
  label: string
}
const props = withDefaults(defineProps<Props>(), {
  min: 0,
  max: 100,
})

const emit = defineEmits(['update:modelValue'])

const modelValue = ref<number>(props.modelValue)
const isHovered = ref(false)
const isPressed = ref(false)
let windowListening = false
let lastInputTime = 0

const scaleXSpring = useGlassSpring(1, GLASS_SPRINGS.press)
const scaleYSpring = useGlassSpring(1, GLASS_SPRINGS.press)
const stretchSpring = useGlassSpring(0, GLASS_SPRINGS.pullRelease)

watch(() => props.modelValue, (value) => {
  modelValue.value = value
})

watch([isHovered, isPressed], ([hovered, pressed]) => {
  if (prefersReducedMotion()) {
    scaleXSpring.snap(1)
    scaleYSpring.snap(1)
    stretchSpring.snap(0)
    return
  }
  if (pressed) {
    scaleXSpring.setTarget(1.42)
    scaleYSpring.setTarget(1.28)
  }
  else if (hovered) {
    scaleXSpring.setTarget(1.15)
    scaleYSpring.setTarget(1.1)
  }
  else {
    scaleXSpring.setTarget(1)
    scaleYSpring.setTarget(1)
  }
})

const progressRatio = computed(() => {
  const span = props.max - props.min
  if (span <= 0)
    return 0
  return clamp((Number(modelValue.value) - props.min) / span, 0, 1)
})

const progressPercent = computed(() => progressRatio.value * 100)

const thumbPositionCss = computed(() =>
  `calc(var(--b-thumb-width) / 2 + (100% - var(--b-thumb-width)) * ${progressRatio.value})`,
)

const fillWidthCss = computed(() => {
  if (progressPercent.value <= 0)
    return '0%'
  if (progressPercent.value >= 100)
    return '100%'
  return thumbPositionCss.value
})

const thumbMotionStyle = computed<CSSProperties>(() => {
  const stretch = clamp(stretchSpring.value.value, -0.1, 0.24)
  const sx = scaleXSpring.value.value * (1 + stretch)
  const sy = scaleYSpring.value.value / Math.sqrt(1 + Math.max(-0.5, stretch))
  if (Math.abs(sx - 1) < 0.0005 && Math.abs(sy - 1) < 0.0005)
    return {}
  return {
    transform: `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
  }
})

function detachWindowRelease() {
  if (!windowListening || typeof window === 'undefined')
    return
  windowListening = false
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerUp)
}

function onPointerEnter(event: PointerEvent) {
  if (event.pointerType === 'touch')
    return
  isHovered.value = true
}

function onPointerLeave() {
  isHovered.value = false
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse')
    return
  isPressed.value = true
  lastInputTime = performance.now()
  if (!windowListening && typeof window !== 'undefined') {
    windowListening = true
    window.addEventListener('pointerup', onWindowPointerUp, { passive: true })
    window.addEventListener('pointercancel', onWindowPointerUp, { passive: true })
  }
}

function onWindowPointerUp() {
  detachWindowRelease()
  isPressed.value = false
  lastInputTime = 0
}

function handleInput(event: Event) {
  const prevValue = Number(modelValue.value)
  const nextValue = Number((event.target as HTMLInputElement).value)
  const span = props.max - props.min
  if (isPressed.value && span > 0 && !prefersReducedMotion()) {
    const now = performance.now()
    const elapsed = lastInputTime ? Math.max(8, now - lastInputTime) : 16
    lastInputTime = now
    const speed = Math.abs(nextValue - prevValue) / span / elapsed
    const boost = clamp(speed * 95, 0, 0.22)
    if (boost > 0.006)
      stretchSpring.impulse(boost * 18)
  }
  modelValue.value = nextValue
  emit('update:modelValue', nextValue)
}

onBeforeUnmount(detachWindowRelease)
</script>

<template>
  <label
    class="bew-slider"
    :class="{
      'is-hovered': isHovered,
      'is-pressed': isPressed,
    }"
    cursor-pointer flex items-center gap-3
    w="$b-slider-width"
  >
    <span
      class="bew-slider__control"
      :style="{ '--b-slider-progress': `${progressPercent}%` }"
      @pointerenter="onPointerEnter"
      @pointerleave="onPointerLeave"
    >
      <span class="bew-slider__track" aria-hidden="true">
        <span
          class="bew-slider__fill"
          :style="{ width: fillWidthCss }"
        />
      </span>
      <span
        class="bew-slider__thumb-anchor"
        :style="{ left: thumbPositionCss }"
        aria-hidden="true"
      >
        <span
          class="bew-slider__thumb"
          :style="thumbMotionStyle"
        >
          <LiquidGlass
            class="bew-slider__thumb-glass"
            variant="lens"
            tier="micro"
            :neighbors="false"
            :can-melt="false"
            :strength="58"
            :bevel="12"
            :frost="0"
            :clear="isPressed"
            :active="isHovered || isPressed"
            :disabled="settings.disableFrostedGlass"
            :reduced="settings.reduceFrostedGlassBlur"
          />
          <span class="bew-slider__thumb-pearl" />
        </span>
      </span>
      <input
        :value="modelValue"
        type="range"
        :min="min"
        :max="max"
        class="bew-slider__input"
        @input="handleInput"
        @pointerdown="onPointerDown"
      >
    </span>
    <span class="bew-slider__label">{{ label }}</span>
  </label>
</template>

<style lang="scss" scoped>
.bew-slider {
  --b-slider-height: 8px;
  --b-slider-width: 100%;
  --b-thumb-width: 28px;
  --b-thumb-height: 18px;
  --b-track-lip: rgb(255 255 255 / 46%);
  --b-track-sheen: linear-gradient(180deg, rgb(255 255 255 / 44%) 0%, rgb(255 255 255 / 8%) 52%, rgb(0 0 0 / 16%) 100%);
  --b-thumb-pearl-bg: radial-gradient(
    90% 72% at 36% 22%,
    rgb(255 255 255 / 92%) 0%,
    rgb(242 247 254 / 78%) 64%,
    rgb(224 233 246 / 64%) 100%
  );
  --b-thumb-shadow: inset 0 1px 0.75px rgb(255 255 255 / 96%), inset 0 -1.25px 1.75px rgb(15 23 42 / 12%),
    inset 0 0 0 0.75px rgb(15 23 42 / 8%), 0 3px 10px -2px rgb(15 23 42 / 26%), 0 1px 2.5px rgb(15 23 42 / 14%);
  --b-thumb-shadow-clear: inset 0 1.25px 1px rgb(255 255 255 / 88%), inset 0 -1.25px 1.5px rgb(255 235 219 / 42%),
    0 6px 20px -4px rgb(15 23 42 / 34%), 0 2px 6px -1px rgb(15 23 42 / 18%);

  user-select: none;
}

.bew-slider__control {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 0;
  height: 28px;
  overflow: visible;

  &:has(.bew-slider__input:focus-visible) {
    .bew-slider__track {
      outline: 2px solid var(--bew-theme-color);
      outline-offset: 4px;
    }

    .bew-slider__thumb {
      box-shadow:
        var(--b-thumb-shadow),
        0 0 0 3px var(--bew-theme-color-30);
    }
  }
}

.bew-slider__track {
  position: relative;
  z-index: 0;
  width: 100%;
  height: var(--b-slider-height);
  border-radius: 9999px;
  background-color: var(--bew-glass-track-bg);
  background-image: linear-gradient(180deg, rgb(15 23 42 / 7%) 0%, transparent 56%, rgb(255 255 255 / 26%) 100%);
  box-shadow:
    var(--bew-glass-track-shadow),
    inset 0 -1px 0 var(--b-track-lip);
  pointer-events: none;
}

.bew-slider__fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  border-radius: 9999px;
  background-color: color-mix(in srgb, var(--bew-theme-color) 78%, transparent);
  background-image: var(--b-track-sheen);
  box-shadow:
    inset 0 1px 0.75px rgb(255 255 255 / 54%),
    inset 0 -0.75px 1px rgb(0 0 0 / 18%),
    0 2px 12px -1px var(--bew-theme-color-50);
  pointer-events: none;
}

.bew-slider__thumb-anchor {
  position: absolute;
  top: 50%;
  z-index: 1;
  width: var(--b-thumb-width);
  height: var(--b-thumb-height);
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.bew-slider__thumb {
  position: relative;
  isolation: isolate;
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 9999px;
  overflow: hidden;
  background: transparent;
  box-shadow: var(--b-thumb-shadow);
  will-change: transform;
  transition: box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);

  > .bew-slider__thumb-glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
    box-shadow: none;
  }
}

.bew-slider__thumb-pearl {
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
  pointer-events: none;
  background: var(--b-thumb-pearl-bg);
  opacity: 1;
  transition: opacity 180ms var(--bew-glass-ease);
}

.bew-slider.is-hovered {
  .bew-slider__thumb-pearl {
    opacity: 0.72;
  }

  .bew-slider__fill {
    background-color: color-mix(in srgb, var(--bew-theme-color) 84%, transparent);
    box-shadow:
      inset 0 1px 0.75px rgb(255 255 255 / 60%),
      inset 0 -0.75px 1px rgb(0 0 0 / 16%),
      0 2px 14px var(--bew-theme-color-60);
  }
}

.bew-slider.is-pressed {
  .bew-slider__thumb {
    box-shadow: var(--b-thumb-shadow-clear);
  }

  .bew-slider__thumb-pearl {
    opacity: 0;
  }
}

.bew-slider__input {
  position: absolute;
  inset: 0;
  z-index: 2;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  opacity: 0;
  cursor: pointer;
  appearance: none;

  &::-webkit-slider-thumb {
    appearance: none;
    width: var(--b-thumb-width);
    height: 100%;
    cursor: pointer;
  }

  &::-moz-range-thumb {
    width: var(--b-thumb-width);
    height: 100%;
    border: 0;
    cursor: pointer;
  }
}

.bew-slider__label {
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  color: var(--bew-text-2);
  text-shadow: var(--bew-glass-text-shadow);
}

:host(.dark) .bew-slider,
:root.dark .bew-slider {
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
    0 8px 22px -4px rgb(0 0 0 / 56%), 0 2px 6px -1px rgb(0 0 0 / 34%);

  .bew-slider__track {
    background-image: linear-gradient(180deg, rgb(0 0 0 / 26%) 0%, transparent 56%, rgb(255 255 255 / 8%) 100%);
  }
}

@mixin opaque-slider {
  --b-track-sheen: none;
  --b-thumb-pearl-bg: #fff;

  .bew-slider__track {
    background-image: none;
  }

  .bew-slider__fill,
  &.is-hovered .bew-slider__fill {
    background-color: var(--bew-theme-color);
    background-image: none;
    box-shadow: none;
  }

  &.is-hovered .bew-slider__thumb-pearl,
  &.is-pressed .bew-slider__thumb-pearl {
    opacity: 1;
  }

  &.is-pressed .bew-slider__thumb {
    box-shadow: var(--b-thumb-shadow);
  }

  .bew-slider__label {
    text-shadow: none;
  }
}

:host(.disable-frosted-glass) .bew-slider,
:root.disable-frosted-glass .bew-slider {
  @include opaque-slider;
}

:host(.disable-shadow) .bew-slider,
:root.disable-shadow .bew-slider {
  --b-thumb-shadow: none;
  --b-thumb-shadow-clear: none;

  .bew-slider__track {
    box-shadow: inset 0 0 0 1px var(--bew-border-color);
  }

  .bew-slider__fill,
  &.is-hovered .bew-slider__fill {
    box-shadow: none;
  }

  .bew-slider__thumb {
    box-sizing: border-box;
    border: 1px solid var(--bew-border-color);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .bew-slider,
  :host(.dark) .bew-slider,
  :root.dark .bew-slider {
    @include opaque-slider;
  }
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .bew-slider,
  :host(.dark) .bew-slider,
  :root.dark .bew-slider {
    @include opaque-slider;
  }
}
</style>
