<script lang="ts" setup>
import { computed, ref, watch } from 'vue'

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

watch(() => props.modelValue, (value) => {
  modelValue.value = value
})

const progressPercent = computed(() => {
  const span = props.max - props.min
  if (span <= 0)
    return 0
  return Math.min(100, Math.max(0, ((Number(modelValue.value) - props.min) / span) * 100))
})

function handleInput(event: Event) {
  const nextValue = Number((event.target as HTMLInputElement).value)
  modelValue.value = nextValue
  emit('update:modelValue', nextValue)
}
</script>

<template>
  <label
    class="bew-slider" cursor-pointer flex items-center gap-3
    w="$b-slider-width"
  >
    <input
      :value="modelValue"
      type="range"
      :min="min"
      :max="max"
      class="bew-slider__input"
      :style="{ '--b-slider-progress': `${progressPercent}%` }"
      @input="handleInput"
    >
    <span class="bew-slider__label">{{ label }}</span>
  </label>
</template>

<style lang="scss" scoped>
@mixin slider-thumb {
  appearance: none;
  box-sizing: border-box;
  width: var(--b-thumb-size);
  height: var(--b-thumb-size);
  border-radius: 9999px;
  border: 1.25px solid transparent;
  background-image: var(--b-thumb-fill), var(--b-thumb-rim);
  background-origin: border-box;
  background-clip: padding-box, border-box;
  box-shadow: var(--b-thumb-shadow);
  cursor: pointer;
  transition:
    transform var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease),
    border-color var(--bew-glass-tempo-out) var(--bew-glass-ease);
}

.bew-slider {
  --b-slider-height: 8px;
  --b-slider-width: 100%;
  --b-thumb-size: 20px;
  --b-track-lip: rgb(255 255 255 / 44%);
  --b-track-sheen: linear-gradient(180deg, rgb(255 255 255 / 34%) 0%, rgb(255 255 255 / 4%) 54%, rgb(0 0 0 / 14%) 100%);
  --b-thumb-fill: radial-gradient(
    85% 65% at 36% 24%,
    rgb(255 255 255 / 100%) 0%,
    rgb(244 247 252 / 96%) 68%,
    rgb(224 231 242 / 92%) 100%
  );
  --b-thumb-rim: var(--bew-glass-rim-gradient);
  --b-thumb-shadow: inset 0 1px 0.5px rgb(255 255 255 / 100%), inset 0 -1.5px 2px rgb(15 23 42 / 10%),
    inset 0 0 0 0.75px rgb(15 23 42 / 8%), 0 3px 10px -2px rgb(15 23 42 / 24%), 0 1px 3px rgb(15 23 42 / 14%);
  --b-thumb-shadow-hover: var(--b-thumb-shadow), 0 0 0 3px var(--bew-theme-color-20);
  --b-thumb-shadow-active: var(--b-thumb-shadow), 0 0 0 5px var(--bew-theme-color-30);
}

.bew-slider__input {
  appearance: none;
  width: var(--b-slider-width);
  height: var(--b-slider-height);
  border: 0;
  border-radius: 9999px;
  outline: none;
  cursor: pointer;
  background-color: var(--bew-glass-track-bg);
  background-image: var(--b-track-sheen),
    linear-gradient(90deg, color-mix(in srgb, var(--bew-theme-color) 84%, white 16%) 0%, var(--bew-theme-color) 100%);
  background-size:
    var(--b-slider-progress, 0%) 100%,
    var(--b-slider-progress, 0%) 100%;
  background-repeat: no-repeat;
  box-shadow:
    var(--bew-glass-track-shadow),
    inset 0 -1px 0 var(--b-track-lip);

  &::-webkit-slider-thumb {
    @include slider-thumb;
  }

  &::-webkit-slider-thumb:hover {
    transform: scale(1.08);
    box-shadow: var(--b-thumb-shadow-hover);
  }

  &:active::-webkit-slider-thumb {
    transform: scale(0.98);
    box-shadow: var(--b-thumb-shadow-active);
  }

  &::-moz-range-thumb {
    @include slider-thumb;
  }

  &::-moz-range-thumb:hover {
    transform: scale(1.08);
    box-shadow: var(--b-thumb-shadow-hover);
  }

  &:active::-moz-range-thumb {
    transform: scale(0.98);
    box-shadow: var(--b-thumb-shadow-active);
  }

  &::-moz-range-track {
    background: transparent;
    border: 0;
  }
}

.bew-slider__label {
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  color: var(--bew-text-2);
}

:host(.dark) .bew-slider,
:root.dark .bew-slider {
  --b-track-lip: rgb(255 255 255 / 12%);
  --b-thumb-fill: radial-gradient(
    85% 65% at 36% 24%,
    rgb(255 255 255 / 98%) 0%,
    rgb(235 240 248 / 92%) 70%,
    rgb(212 220 234 / 88%) 100%
  );
  --b-thumb-shadow: inset 0 1px 0.75px rgb(255 255 255 / 96%), inset 0 -1.5px 2px rgb(0 0 0 / 24%),
    inset 0 0 0 0.75px rgb(0 0 0 / 22%), 0 4px 12px -2px rgb(0 0 0 / 48%);
}

:host(.disable-frosted-glass) .bew-slider,
:root.disable-frosted-glass .bew-slider {
  --b-track-sheen: linear-gradient(transparent, transparent);
  --b-thumb-fill: linear-gradient(#fff, #fff);
  --b-thumb-rim: linear-gradient(var(--bew-border-color), var(--bew-border-color));
}

:host(.disable-shadow) .bew-slider,
:root.disable-shadow .bew-slider {
  --b-thumb-shadow: 0 0 0 transparent;
  --b-thumb-shadow-hover: 0 0 0 2px var(--bew-theme-color-30);
  --b-thumb-shadow-active: 0 0 0 3px var(--bew-theme-color-40);
  --b-thumb-rim: linear-gradient(var(--bew-border-color), var(--bew-border-color));

  .bew-slider__input {
    box-shadow: inset 0 0 0 1px var(--bew-border-color);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .bew-slider {
    --b-track-sheen: linear-gradient(transparent, transparent);
    --b-thumb-fill: linear-gradient(#fff, #fff);
    --b-thumb-rim: linear-gradient(var(--bew-border-color), var(--bew-border-color));
  }
}

@media (prefers-reduced-motion: reduce) {
  .bew-slider__input {
    &::-webkit-slider-thumb:hover,
    &:active::-webkit-slider-thumb,
    &::-moz-range-thumb:hover,
    &:active::-moz-range-thumb {
      transform: none;
    }
  }
}
</style>
