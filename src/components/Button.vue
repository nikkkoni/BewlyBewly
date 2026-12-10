<script lang="ts" setup>
import type { CSSProperties } from 'vue'
import { computed, ref } from 'vue'

import LiquidGlass from '~/components/LiquidGlass.vue'
import { useGlassMotion, useGlassPressLight } from '~/composables/useGlassSpring'
import { settings } from '~/logic'

type ButtonType
  = | 'default'
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'text'
  | 'info'
  | 'success'
  | 'warning'
  | 'error'

interface Props {
  type?: ButtonType
  size?: 'small' | 'medium' | 'large'
  color?: string
  textColor?: string
  strong?: boolean
  round?: boolean
  block?: boolean
  center?: boolean
  disabled?: boolean
  loading?: boolean
  refract?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  refract: true,
})

const emit = defineEmits(['click'])

const TINTED_TYPES = new Set<ButtonType>(['primary', 'info', 'success', 'warning', 'error'])
const TINTED_COLOR_VARS: Partial<Record<ButtonType, string>> = {
  primary: 'var(--bew-theme-color)',
  info: 'var(--bew-info-color)',
  success: 'var(--bew-success-color)',
  warning: 'var(--bew-warning-color)',
  error: 'var(--bew-error-color)',
}

const buttonRef = ref<HTMLButtonElement | null>(null)
const resolvedType = computed<ButtonType>(() => props.type ?? 'default')
const isGhost = computed(() => resolvedType.value === 'tertiary' || resolvedType.value === 'text')
const hasFillColor = computed(() => {
  const value = props.color?.trim().toLowerCase()
  return Boolean(value && value !== 'transparent' && value !== 'none')
})
const neighborColor = computed(() => hasFillColor.value ? props.color?.trim() : TINTED_COLOR_VARS[resolvedType.value])
const isTinted = computed(() => TINTED_TYPES.has(resolvedType.value) || hasFillColor.value)
const isSculpted = computed(() => !isGhost.value || hasFillColor.value)
const shouldRefract = computed(() => isSculpted.value && props.refract)
const isDisabled = computed(() => Boolean(props.disabled || props.loading))
const motionDisabled = computed(() => isDisabled.value || isGhost.value)

const glassMotion = useGlassMotion(buttonRef, {
  hoverScale: 1.045,
  pressScale: 1.08,
  maxGrowPx: 6,
  hoverWobble: 0.032,
  pull: true,
  disabled: motionDisabled,
})

const pressLight = useGlassPressLight(buttonRef, {
  disabled: computed(() => motionDisabled.value || shouldRefract.value),
})

const isLensActive = computed(() => !isDisabled.value && (glassMotion.hovered.value || glassMotion.pressed.value))

const buttonStyle = computed<CSSProperties>(() => ({
  '--b-button-color': hasFillColor.value ? props.color : undefined,
  '--b-button-color-hover': hasFillColor.value
    ? `color-mix(in srgb, ${props.color} 90%, white 10%)`
    : undefined,
  'backgroundColor': !shouldRefract.value && props.color ? props.color : undefined,
  'color': props.textColor || undefined,
  '--b-button-radius': props.round ? '9999px' : undefined,
  '--b-button-custom-glow': hasFillColor.value
    ? `color-mix(in srgb, ${props.color} 44%, transparent)`
    : undefined,
  '--b-button-custom-glow-hover': hasFillColor.value
    ? `color-mix(in srgb, ${props.color} 58%, transparent)`
    : undefined,
  'width': props.block ? '100%' : 'var(--b-button-width)',
  'justifyContent': props.center ? 'center' : undefined,
}))

function handleClick(evt: MouseEvent) {
  if (isDisabled.value)
    return
  emit('click', evt)
}
</script>

<template>
  <button
    ref="buttonRef"
    class="b-button"
    :class="[
      `b-button--type-${resolvedType}`,
      `b-button--size-${size ?? 'medium'}`,
      {
        'bew-glass-control': isSculpted,
        'bew-glass-control--refracting': shouldRefract,
        'bew-glass-control--tinted': isTinted,
        'bew-glass-control--pill': Boolean(round),
        'b-button--sculpted': isSculpted,
        'b-button--refracting': shouldRefract,
        'b-button--tinted': isTinted,
        'b-button--ghost': isGhost && !hasFillColor,
        'b-button--strong': Boolean(strong),
        'b-button--custom-color': Boolean(color || textColor),
        'b-button--motion-enabled': !motionDisabled,
      },
    ]"
    :style="[buttonStyle, glassMotion.style.value]"
    :data-glass-neighbor-color="neighborColor"
    :disabled="isDisabled"
    @click="handleClick"
  >
    <span v-if="isTinted" class="b-button__glow" aria-hidden="true" />
    <LiquidGlass
      v-if="shouldRefract"
      class="b-button__glass"
      variant="control"
      tier="micro"
      interactive
      :active="isLensActive"
      :disabled="settings.disableFrostedGlass"
      :reduced="settings.reduceFrostedGlassBlur"
    />
    <span
      v-if="isSculpted && !shouldRefract && pressLight.active.value"
      class="b-button__press-light"
      :style="pressLight.style.value"
      aria-hidden="true"
    />
    <span class="b-button__content">
      <slot name="left" />
      <slot />
      <slot name="right" />
    </span>
  </button>
</template>

<style lang="scss" scoped>
:where(.b-button) {
  --b-button-color: color-mix(in srgb, var(--bew-glass-control-hover) 70%, var(--bew-glass-control));
  --b-button-color-hover: var(--bew-glass-control-hover);
  --b-button-text-color: var(--bew-text-1);
  --b-button-radius: var(--bew-radius);
  --b-button-padding: 14px;
  --b-button-font-size: 14px;
  --b-button-icon-size: 15px;
  --b-button-width: fit-content;
  --b-button-height: 35px;
  --b-button-glow: var(--b-button-custom-glow, transparent);
  --b-button-glow-hover: var(--b-button-custom-glow-hover, var(--b-button-glow));
  --b-button-clear-hover-tint: rgb(255 255 255 / 20%);
  --b-button-crown-alpha: 0.56;
  --b-button-crown-mid-alpha: 0.16;
  --b-button-glint-top: rgb(255 255 255 / 78%);
  --b-button-glint-bottom: rgb(255 255 255 / 42%);
  --b-button-groove: rgb(15 23 42 / 7.5%);
  --b-button-groove-soft: rgb(15 23 42 / 5%);
  --b-button-tinted-rim-stops: rgb(255 255 255 / 90%) 0%, rgb(255 255 255 / 28%) 28%, rgb(255 255 255 / 8%) 50%,
    rgb(255 255 255 / 24%) 74%, rgb(255 255 255 / 76%) 100%;
  --b-button-press-peak: 0.3;
}

.b-button {
  position: relative;
  isolation: isolate;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  height: var(--b-button-height);
  padding-inline: var(--b-button-padding);
  border-radius: var(--b-button-radius);
  color: var(--b-button-text-color);
  font-size: var(--b-button-font-size);
  line-height: var(--b-button-height);
  overflow: visible;
  cursor: pointer;
  user-select: none;

  & svg {
    font-size: var(--b-button-icon-size);
  }

  &__content {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: inherit;
    gap: inherit;
    flex: 1 1 auto;
    min-width: 0;
  }

  &.b-button--sculpted:not(.b-button--refracting) {
    background-color: var(--b-button-color);

    &:hover:not(:disabled) {
      background-color: var(--b-button-color-hover);
      --b-button-crown-alpha: 0.68;
      --b-button-crown-mid-alpha: 0.22;
    }

    &::before {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: inherit;
      pointer-events: none;
      z-index: 0;
      background: radial-gradient(
          118% 60% at 50% -18%,
          rgb(255 255 255 / calc(var(--b-button-crown-alpha) * 100%)) 0%,
          rgb(255 255 255 / calc(var(--b-button-crown-mid-alpha) * 100%)) 44%,
          transparent 66%
        ),
        radial-gradient(96% 42% at 50% 118%, var(--bew-glass-caustic) 0%, transparent 64%);
      box-shadow:
        inset 0 1.25px 0.75px var(--b-button-glint-top),
        inset 0 4px 8px -5px var(--b-button-glint-top),
        inset 0 -1.25px 1.5px var(--b-button-glint-bottom),
        inset 0 0 0 2.25px var(--b-button-groove),
        inset 0 2px 5px var(--b-button-groove-soft);
      transition:
        opacity var(--bew-glass-tempo-out) var(--bew-glass-ease),
        box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);
    }

    &::after {
      content: "";
      position: absolute;
      inset: -1px;
      border-radius: inherit;
      padding: 1.15px;
      background: linear-gradient(var(--lens-rim-angle, 135deg), var(--bew-glass-rim-stops));
      pointer-events: none;
      z-index: 2;
      -webkit-mask:
        linear-gradient(#000 0 0) content-box,
        linear-gradient(#000 0 0);
      mask:
        linear-gradient(#000 0 0) content-box,
        linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask-composite: exclude;
    }
  }

  // Live crystal-clear <LiquidGlass variant="control"> sits cleanly behind foreground slots
  // while leaving the outer colored glow halo unclipped.
  &.b-button--refracting {
    background-color: transparent;
    background-image: none;
    border: 0;
    box-shadow: var(--bew-shadow-1);
    text-shadow: var(--bew-glass-text-shadow);

    > .b-button__glass {
      position: absolute;
      inset: 0;
      z-index: 0;
      border-radius: inherit;
      overflow: hidden;
      pointer-events: none;
    }

    &:not(.b-button--tinted):hover:not(:disabled) {
      --bew-lens-tint: var(--b-button-clear-hover-tint);
      background-color: transparent;
    }

    &.b-button--tinted {
      --bew-glass-tint-color: var(--b-button-color);
      --bew-lens-tint: color-mix(in srgb, var(--bew-glass-tint-color) 60%, transparent);
      border: 1px solid rgb(255 255 255 / 34%);
      box-shadow: var(--bew-glass-control-edge-tinted);
      background-color: transparent;
      background-image: none;
      text-shadow: 0 1px 2px rgb(0 0 0 / 28%);

      &:hover:not(:disabled) {
        --bew-glass-tint-color: var(--b-button-color-hover);
      }

      // Slim crown & bevel lip accents keep the translucent sapphire core crisp and refracting.
      &::before {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        pointer-events: none;
        z-index: 1;
        background: linear-gradient(
          180deg,
          rgb(255 255 255 / 24%) 0%,
          rgb(255 255 255 / 4%) 28%,
          transparent 58%,
          rgb(0 0 0 / 12%) 100%
        );
        box-shadow:
          inset 0 1.25px 0.75px rgb(255 255 255 / 64%),
          inset 0 -1.25px 1.25px rgb(255 255 255 / 22%),
          inset 0 0 0 1.5px rgb(0 0 0 / 18%);
      }

      &::after {
        content: "";
        position: absolute;
        inset: -1px;
        border-radius: inherit;
        padding: 1.15px;
        background: linear-gradient(var(--lens-rim-angle, 135deg), var(--b-button-tinted-rim-stops));
        pointer-events: none;
        z-index: 2;
        -webkit-mask:
          linear-gradient(#000 0 0) content-box,
          linear-gradient(#000 0 0);
        mask:
          linear-gradient(#000 0 0) content-box,
          linear-gradient(#000 0 0);
        -webkit-mask-composite: xor;
        mask-composite: exclude;
      }
    }
  }

  // Avoid CSS transform transitions competing with idle-free rAF spring motion.
  &.b-button--motion-enabled {
    transition-property: background-color, border-color, box-shadow, color, opacity;
  }

  &.b-button--tinted {
    text-shadow: 0 1px 2px rgb(0 0 0 / 28%);
    --b-button-crown-alpha: 0.5;
    --b-button-crown-mid-alpha: 0.16;

    &:hover:not(:disabled) {
      --b-button-crown-alpha: 0.62;
      --b-button-crown-mid-alpha: 0.22;

      .b-button__glow {
        box-shadow: 0 10px 26px -5px var(--b-button-glow-hover);
      }
    }

    &:not(.b-button--refracting) {
      &::before {
        background: radial-gradient(
            118% 58% at 50% -16%,
            rgb(255 255 255 / calc(var(--b-button-crown-alpha) * 100%)) 0%,
            rgb(255 255 255 / calc(var(--b-button-crown-mid-alpha) * 100%)) 42%,
            transparent 64%
          ),
          radial-gradient(96% 42% at 50% 118%, rgb(255 255 255 / 26%) 0%, transparent 62%);
        box-shadow:
          inset 0 1.5px 1px rgb(255 255 255 / 66%),
          inset 0 -1.5px 1.5px rgb(255 255 255 / 24%),
          inset 0 0 0 2.5px rgb(0 0 0 / 22%),
          inset 0 -3px 6px -2px rgb(0 0 0 / 28%);
      }

      &::after {
        background: linear-gradient(var(--lens-rim-angle, 135deg), var(--b-button-tinted-rim-stops));
      }
    }
  }

  &__glow {
    position: absolute;
    inset: 1px;
    border-radius: inherit;
    pointer-events: none;
    z-index: -1;
    box-shadow: 0 8px 22px -5px var(--b-button-glow);
    transition: box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);
  }

  &__press-light {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
    z-index: 1;
    background: radial-gradient(
      circle var(--lens-press-radius, 96px) at var(--lens-press-x, 50%) var(--lens-press-y, 50%),
      rgb(255 255 255 / calc(var(--b-button-press-peak) * 100%)),
      transparent 72%
    );
    opacity: var(--lens-press-opacity, 0);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
    transform: none;
  }

  &--type-secondary {
    --b-button-color: var(--bew-glass-control);
    --b-button-color-hover: var(--bew-glass-control-hover);
    --b-button-text-color: var(--bew-text-1);
  }

  &--type-primary {
    --b-button-color: var(--bew-theme-color);
    --b-button-color-hover: color-mix(in srgb, var(--bew-theme-color) 90%, white 10%);
    --b-button-text-color: #fff;
    --b-button-glow: var(--bew-theme-color-50);
    --b-button-glow-hover: var(--bew-theme-color-60);
  }

  &--type-info {
    --b-button-color: var(--bew-info-color);
    --b-button-color-hover: color-mix(in srgb, var(--bew-info-color) 90%, white 10%);
    --b-button-text-color: #fff;
    --b-button-glow: var(--bew-info-color-50);
    --b-button-glow-hover: var(--bew-info-color-60);
  }

  &--type-success {
    --b-button-color: var(--bew-success-color);
    --b-button-color-hover: color-mix(in srgb, var(--bew-success-color) 90%, white 10%);
    --b-button-text-color: #fff;
    --b-button-glow: var(--bew-success-color-50);
    --b-button-glow-hover: var(--bew-success-color-60);
  }

  &--type-warning {
    --b-button-color: var(--bew-warning-color);
    --b-button-color-hover: color-mix(in srgb, var(--bew-warning-color) 90%, white 10%);
    --b-button-text-color: hsl(217 19% 10%);
    --b-button-glow: var(--bew-warning-color-40);
    --b-button-glow-hover: var(--bew-warning-color-50);

    &.b-button--tinted {
      text-shadow: none;
    }
  }

  &--type-error {
    --b-button-color: var(--bew-error-color);
    --b-button-color-hover: color-mix(in srgb, var(--bew-error-color) 90%, white 10%);
    --b-button-text-color: #fff;
    --b-button-glow: var(--bew-error-color-50);
    --b-button-glow-hover: var(--bew-error-color-60);
  }

  &--ghost {
    --b-button-color: transparent;
    --b-button-color-hover: var(--bew-glass-hover-lens-bg);
    --b-button-text-color: var(--bew-text-1);
    background: var(--b-button-color);
    border: 1px solid transparent;
    box-shadow: none;
    text-shadow: var(--bew-glass-text-shadow);
    transition:
      background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
      border-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
      box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease),
      transform var(--bew-glass-tempo-out) var(--bew-glass-spring-ease);

    &:hover:not(:disabled),
    &:focus-visible:not(:disabled) {
      background: var(--b-button-color-hover);
      border-color: var(--bew-glass-border);
      box-shadow: var(--bew-glass-hover-lens-shadow);
    }

    &:active:not(:disabled) {
      transform: scale(1.03);
    }
  }

  &--size-small {
    --b-button-padding: 12px;
    --b-button-font-size: 12px;
    --b-button-icon-size: 13px;
    --b-button-height: 30px;
  }

  &--size-large {
    --b-button-padding: 12px;
    --b-button-font-size: 15px;
    --b-button-icon-size: 16px;
    --b-button-height: 40px;
  }

  &--strong {
    font-weight: 800;
  }
}

:host(.dark) .b-button,
:root.dark .b-button {
  --b-button-clear-hover-tint: rgb(255 255 255 / 12%);
  --b-button-crown-alpha: 0.22;
  --b-button-crown-mid-alpha: 0.05;
  --b-button-glint-top: rgb(255 255 255 / 38%);
  --b-button-glint-bottom: rgb(255 255 255 / 16%);
  --b-button-groove: rgb(0 0 0 / 48%);
  --b-button-groove-soft: rgb(0 0 0 / 28%);
  --b-button-tinted-rim-stops: rgb(255 255 255 / 78%) 0%, rgb(255 255 255 / 22%) 28%, rgb(255 255 255 / 7%) 50%,
    rgb(255 255 255 / 20%) 74%, rgb(255 255 255 / 62%) 100%;
  --b-button-press-peak: 0.18;

  &.b-button--refracting.b-button--tinted {
    --bew-lens-tint: color-mix(in srgb, var(--bew-glass-tint-color) 63%, transparent);
    border-color: rgb(255 255 255 / 28%);
  }

  &.b-button--sculpted:not(.b-button--tinted):hover:not(:disabled) {
    --b-button-crown-alpha: 0.3;
    --b-button-crown-mid-alpha: 0.09;
  }

  &.b-button--tinted {
    --b-button-crown-alpha: 0.44;
    --b-button-crown-mid-alpha: 0.12;

    &:hover:not(:disabled) {
      --b-button-crown-alpha: 0.54;
      --b-button-crown-mid-alpha: 0.18;
    }
  }
}

@mixin opaque-button {
  text-shadow: none;

  &::before,
  &::after,
  .b-button__glow,
  .b-button__press-light {
    display: none;
  }

  &.b-button--refracting {
    --bew-lens-tint: var(--b-button-color);
    background-color: var(--b-button-color);
    box-shadow: none;

    > .b-button__glass {
      box-shadow: none;

      :deep(.lens-backdrop) {
        background: var(--b-button-color);
      }
    }

    &:not(.b-button--tinted):hover:not(:disabled) {
      --bew-lens-tint: var(--b-button-color-hover);
      background-color: var(--b-button-color-hover);

      > .b-button__glass :deep(.lens-backdrop) {
        background: var(--b-button-color-hover);
      }
    }

    &.b-button--tinted {
      --bew-lens-tint: var(--b-button-color);
      background-color: var(--b-button-color);
      background-image: none;
      border-color: transparent;
      box-shadow: none;

      > .b-button__glass :deep(.lens-rim) {
        display: none;
      }

      &:hover:not(:disabled) {
        --bew-lens-tint: var(--b-button-color-hover);
        background-color: var(--b-button-color-hover);

        > .b-button__glass :deep(.lens-backdrop) {
          background: var(--b-button-color-hover);
        }
      }
    }
  }

  &.b-button--tinted {
    background-image: none;
    border-color: transparent;
  }

  &.b-button--ghost {
    --b-button-color-hover: var(--bew-fill-2);

    &:hover:not(:disabled),
    &:focus-visible:not(:disabled) {
      border-color: transparent;
      box-shadow: none;
    }
  }
}

:host(.disable-frosted-glass) .b-button,
:root.disable-frosted-glass .b-button {
  @include opaque-button;
}

:host(.disable-shadow) .b-button,
:root.disable-shadow .b-button {
  text-shadow: none;
  box-shadow: none;

  &::before {
    box-shadow: none;
  }

  > .b-button__glass {
    box-shadow: none;
  }

  .b-button__glow {
    display: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .b-button,
  :host(.dark) .b-button,
  :root.dark .b-button {
    @include opaque-button;
  }
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .b-button,
  :host(.dark) .b-button,
  :root.dark .b-button {
    @include opaque-button;
  }
}

@media (prefers-reduced-motion: reduce) {
  .b-button--ghost:active:not(:disabled) {
    transform: none;
  }
}
</style>
