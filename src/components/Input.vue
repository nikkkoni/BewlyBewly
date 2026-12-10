<script lang="ts" setup>
import { computed, ref } from 'vue'

import LiquidGlass from '~/components/LiquidGlass.vue'
import { useGlassMotion } from '~/composables/useGlassSpring'
import { settings } from '~/logic'

type Size = 'small' | 'medium' | 'large'
interface Props {
  size?: Size
  type?: 'text' | 'password' | 'email' | 'number'
  min?: number
  max?: number
  placeholder?: string
}
const props = withDefaults(defineProps<Props>(), { size: 'medium' })

defineEmits(['enter'])

const modelValue = defineModel<string | number>()

const containerRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const isFocused = ref(false)

const glassMotion = useGlassMotion(containerRef, {
  hoverScale: 1.012,
  pressScale: 1.022,
  maxGrowPx: 3,
  hoverWobble: 0.01,
  pull: false,
})

const height = computed(() => {
  if (props.size === 'small')
    return '30px'
  if (props.size === 'medium')
    return '35px'
  if (props.size === 'large')
    return '40px'
  return '35px'
})

const padding = computed(() => {
  if (props.size === 'small')
    return '0 calc(var(--bew-base-font-size) * 0.5)'
  return '0 var(--bew-base-font-size)'
})

function focus() {
  inputRef.value?.focus()
}

defineExpose({ focus })
</script>

<template>
  <div
    ref="containerRef"
    class="bew-input bew-glass-control bew-glass-control--refracting"
    :class="{ 'is-focused': isFocused }"
    :style="[{ height, padding }, glassMotion.style.value]"
    rounded="$bew-radius"
    flex="~ items-center gap-2"
    box-border
  >
    <LiquidGlass
      class="bew-input__glass"
      variant="search"
      tier="micro"
      :can-melt="false"
      interactive
      :frost="0.45"
      :bevel="16"
      :strength="40"
      :active="isFocused || glassMotion.hovered.value"
      :disabled="settings.disableFrostedGlass"
      :reduced="settings.reduceFrostedGlassBlur"
    />

    <div v-if="$slots.prefix" class="prefix">
      <div flex items-center>
        <slot name="prefix" />
      </div>
    </div>

    <input
      ref="inputRef"
      v-model="modelValue"
      class="bew-input__field"
      :style="{ lineHeight: height }"
      :type="type"
      :min="min"
      :max="max"
      :placeholder="placeholder"
      w-inherit h-inherit
      outline-none flex-1 bg-transparent
      @focus="isFocused = true"
      @blur="isFocused = false"
      @keydown.enter="$emit('enter')"
    >

    <div v-if="$slots.suffix" class="suffix">
      <div flex items-center>
        <slot name="suffix" />
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.bew-input.bew-glass-control.bew-glass-control--refracting {
  --bew-input-hover-tint: color-mix(in srgb, var(--bew-lens-tint-search) 82%, rgb(255 255 255 / 14%));

  position: relative;
  isolation: isolate;
  background-color: transparent;
  background-image: none;
  border: 0;
  box-shadow: var(--bew-shadow-1);
  transition-property: background-color, border-color, box-shadow, color, opacity;
  transition-duration: var(--bew-glass-tempo-out);
  transition-timing-function: var(--bew-glass-ease);

  > .bew-input__glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
  }

  &:hover:not(:focus-within) {
    --bew-lens-tint: var(--bew-input-hover-tint);
  }

  &:focus-within {
    --bew-lens-tint: color-mix(in srgb, var(--bew-lens-tint-search) 78%, var(--bew-theme-color-20));
    box-shadow:
      0 0 0 1.25px color-mix(in srgb, var(--bew-theme-color) 76%, white 18%),
      0 0 0 4px var(--bew-theme-color-20),
      0 8px 22px -8px var(--bew-theme-color-40);
  }
}

.bew-input__field {
  position: relative;
  z-index: 1;
  min-width: 0;
  color: var(--bew-text-1);
  text-shadow: var(--bew-glass-text-shadow);

  &::placeholder {
    color: var(--bew-text-3);
  }

  &:focus-visible {
    outline: none;
  }
}

.prefix,
.suffix {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  flex-shrink: 0;
  color: var(--bew-text-2);
  text-shadow: var(--bew-glass-text-shadow);
}

:host(.dark) .bew-input.bew-glass-control.bew-glass-control--refracting,
:root.dark .bew-input.bew-glass-control.bew-glass-control--refracting {
  --bew-input-hover-tint: color-mix(in srgb, var(--bew-lens-tint-search) 82%, rgb(255 255 255 / 9%));
}

@mixin opaque-input {
  --bew-lens-tint: var(--bew-glass-control);
  background-color: var(--bew-glass-control);
  background-image: none;
  box-shadow: none;

  > .bew-input__glass {
    box-shadow: none;

    :deep(.lens-backdrop) {
      background: var(--bew-glass-control);
    }
  }

  &:hover:not(:focus-within) {
    --bew-lens-tint: var(--bew-glass-control-hover);
    background-color: var(--bew-glass-control-hover);

    > .bew-input__glass :deep(.lens-backdrop) {
      background: var(--bew-glass-control-hover);
    }
  }

  &:focus-within {
    --bew-lens-tint: var(--bew-glass-control);
    box-shadow:
      0 0 0 1px var(--bew-theme-color),
      0 0 0 3px var(--bew-theme-color-20);

    > .bew-input__glass :deep(.lens-backdrop) {
      background: var(--bew-glass-control);
    }
  }

  .bew-input__field,
  .prefix,
  .suffix {
    text-shadow: none;
  }
}

:host(.disable-frosted-glass) .bew-input.bew-glass-control.bew-glass-control--refracting,
:root.disable-frosted-glass .bew-input.bew-glass-control.bew-glass-control--refracting {
  @include opaque-input;
}

:host(.disable-shadow) .bew-input.bew-glass-control.bew-glass-control--refracting,
:root.disable-shadow .bew-input.bew-glass-control.bew-glass-control--refracting {
  box-shadow: none;

  > .bew-input__glass {
    box-shadow: none;
  }

  &:focus-within {
    outline: 2px solid var(--bew-theme-color-30);
    outline-offset: 0;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .bew-input.bew-glass-control.bew-glass-control--refracting,
  :host(.dark) .bew-input.bew-glass-control.bew-glass-control--refracting,
  :root.dark .bew-input.bew-glass-control.bew-glass-control--refracting {
    @include opaque-input;
  }
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .bew-input.bew-glass-control.bew-glass-control--refracting,
  :host(.dark) .bew-input.bew-glass-control.bew-glass-control--refracting,
  :root.dark .bew-input.bew-glass-control.bew-glass-control--refracting {
    @include opaque-input;
  }
}
</style>
