<script lang="ts" setup>
import type { CSSProperties } from 'vue'
import { computed, ref } from 'vue'

import { useGlassMotion, useGlassPressLight } from '~/composables/useGlassSpring'

type ButtonType
  = | 'default'
  | 'primary'
  | 'secondary'
  | 'tertiary'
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
}

const props = defineProps<Props>()

const emit = defineEmits(['click'])

const TINTED_TYPES = new Set<ButtonType>(['primary', 'info', 'success', 'warning', 'error'])

const buttonRef = ref<HTMLButtonElement | null>(null)
const resolvedType = computed<ButtonType>(() => props.type ?? 'default')
const isTertiary = computed(() => resolvedType.value === 'tertiary')
const hasFillColor = computed(() => {
  const value = props.color?.trim().toLowerCase()
  return Boolean(value && value !== 'transparent' && value !== 'none')
})
const isTinted = computed(() => TINTED_TYPES.has(resolvedType.value) || hasFillColor.value)
const isSculpted = computed(() => !isTertiary.value)
const isDisabled = computed(() => Boolean(props.disabled || props.loading))
const motionDisabled = computed(() => isDisabled.value || isTertiary.value)

const glassMotion = useGlassMotion(buttonRef, {
  hoverScale: 1.02,
  pressScale: 0.97,
  maxGrowPx: 3,
  hoverWobble: 0,
  disabled: motionDisabled,
})

const pressLight = useGlassPressLight(buttonRef, {
  disabled: motionDisabled,
})

const buttonStyle = computed<CSSProperties>(() => ({
  'backgroundColor': props.color || undefined,
  'color': props.textColor || undefined,
  '--b-button-radius': props.round ? '9999px' : undefined,
  '--b-button-custom-glow': hasFillColor.value
    ? `color-mix(in srgb, ${props.color} 42%, transparent)`
    : undefined,
  '--b-button-custom-glow-hover': hasFillColor.value
    ? `color-mix(in srgb, ${props.color} 54%, transparent)`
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
        'bew-glass-control--tinted': isTinted,
        'bew-glass-control--pill': Boolean(round),
        'b-button--sculpted': isSculpted,
        'b-button--tinted': isTinted,
        'b-button--strong': Boolean(strong),
        'b-button--custom-color': Boolean(color || textColor),
        'b-button--motion-enabled': !motionDisabled,
      },
    ]"
    :style="[buttonStyle, glassMotion.style.value]"
    :disabled="isDisabled"
    @click="handleClick"
  >
    <span v-if="isTinted" class="b-button__glow" aria-hidden="true" />
    <span
      v-if="isSculpted && pressLight.active.value"
      class="b-button__press-light"
      :style="pressLight.style.value"
      aria-hidden="true"
    />
    <slot name="left" />
    <slot />
    <slot name="right" />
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
  --b-button-crown-alpha: 0.56;
  --b-button-crown-mid-alpha: 0.16;
  --b-button-glint-top: rgb(255 255 255 / 78%);
  --b-button-glint-bottom: rgb(255 255 255 / 42%);
  --b-button-groove: rgb(15 23 42 / 7.5%);
  --b-button-groove-soft: rgb(15 23 42 / 5%);
  --b-button-tinted-rim: linear-gradient(
    135deg,
    rgb(255 255 255 / 88%) 0%,
    rgb(255 255 255 / 26%) 28%,
    rgb(255 255 255 / 8%) 50%,
    rgb(255 255 255 / 24%) 74%,
    rgb(255 255 255 / 72%) 100%
  );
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
  cursor: pointer;
  user-select: none;

  & svg {
    font-size: var(--b-button-icon-size);
  }

  // Keep sculpted background tied to --b-button-color so semantic and caller
  // overrides always win over .bew-glass-control regardless of CSS order,
  // while leaving border, background-image, and box-shadow untouched.
  &.b-button--sculpted {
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

    // Diagonal Fresnel specular hairline sitting cleanly over the outer rim.
    &::after {
      content: "";
      position: absolute;
      inset: -1px;
      border-radius: inherit;
      padding: 1.15px;
      background: var(--bew-glass-rim-gradient);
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

  // Avoid CSS transform transitions competing with idle-free rAF spring motion.
  &.b-button--motion-enabled {
    transition-property: background-color, border-color, box-shadow, color, opacity;
  }

  &.b-button--tinted {
    text-shadow: 0 1px 1.5px rgb(0 0 0 / 18%);
    --b-button-crown-alpha: 0.5;
    --b-button-crown-mid-alpha: 0.16;

    &:hover:not(:disabled) {
      --b-button-crown-alpha: 0.62;
      --b-button-crown-mid-alpha: 0.22;

      .b-button__glow {
        box-shadow: 0 10px 26px -5px var(--b-button-glow-hover);
      }
    }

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
      background: var(--b-button-tinted-rim);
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
    text-shadow: none;
  }

  &--type-error {
    --b-button-color: var(--bew-error-color);
    --b-button-color-hover: color-mix(in srgb, var(--bew-error-color) 90%, white 10%);
    --b-button-text-color: #fff;
    --b-button-glow: var(--bew-error-color-50);
    --b-button-glow-hover: var(--bew-error-color-60);
  }

  &--type-tertiary {
    --b-button-color: transparent;
    --b-button-color-hover: color-mix(in srgb, var(--bew-fill-2) 62%, var(--bew-glass-surface-subtle-bg));
    --b-button-text-color: var(--bew-text-1);
    background-color: var(--b-button-color);
    border: 1px solid transparent;
    box-shadow: none;
    transition:
      background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
      border-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
      box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease),
      transform var(--bew-glass-tempo-out) var(--bew-glass-ease);

    &:hover:not(:disabled),
    &:focus-visible:not(:disabled) {
      background-color: var(--b-button-color-hover);
      border-color: var(--bew-glass-border);
      box-shadow: var(--bew-shadow-edge-glow-1);
    }

    &:active:not(:disabled) {
      transform: scale(0.98);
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
  --b-button-crown-alpha: 0.22;
  --b-button-crown-mid-alpha: 0.05;
  --b-button-glint-top: rgb(255 255 255 / 38%);
  --b-button-glint-bottom: rgb(255 255 255 / 16%);
  --b-button-groove: rgb(0 0 0 / 48%);
  --b-button-groove-soft: rgb(0 0 0 / 28%);
  --b-button-tinted-rim: linear-gradient(
    135deg,
    rgb(255 255 255 / 76%) 0%,
    rgb(255 255 255 / 22%) 28%,
    rgb(255 255 255 / 7%) 50%,
    rgb(255 255 255 / 20%) 74%,
    rgb(255 255 255 / 60%) 100%
  );
  --b-button-press-peak: 0.18;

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

:host(.disable-frosted-glass) .b-button,
:root.disable-frosted-glass .b-button {
  text-shadow: none;

  &::before,
  &::after,
  .b-button__glow,
  .b-button__press-light {
    display: none;
  }

  &.b-button--tinted {
    background-image: none;
    border-color: transparent;
  }

  &.b-button--type-tertiary {
    --b-button-color-hover: var(--bew-fill-2);

    &:hover:not(:disabled),
    &:focus-visible:not(:disabled) {
      border-color: transparent;
    }
  }
}

:host(.disable-shadow) .b-button,
:root.disable-shadow .b-button {
  text-shadow: none;

  &::before {
    box-shadow: none;
  }

  .b-button__glow {
    display: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .b-button {
    text-shadow: none;

    &::before,
    &::after,
    .b-button__glow,
    .b-button__press-light {
      display: none;
    }

    &.b-button--tinted {
      background-image: none;
      border-color: transparent;
    }
  }
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .b-button {
    &::before,
    &::after,
    .b-button__glow,
    .b-button__press-light {
      display: none;
    }

    &.b-button--tinted {
      background-image: none;
      border-color: transparent;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .b-button--type-tertiary:active:not(:disabled) {
    transform: none;
  }
}
</style>
