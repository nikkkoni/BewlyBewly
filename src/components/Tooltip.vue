<script lang="ts" setup>
defineProps<{
  content: string
  placement: 'left' | 'right' | 'top' | 'bottom' | 'bottom-left' | 'bottom-right'
  type?: 'default' | 'dark' | 'white'
}>()

const tooltipPos = ref({ left: 0, top: 0 })
const tooltipRef = ref(null)
</script>

<template>
  <span
    class="b-tooltip-wrapper"
    :style="{
      top: `${tooltipPos.top}px`,
      left: `${tooltipPos.left}px`,
    }"
  >
    <div
      ref="tooltipRef"
      class="b-tooltip"
      :class="[
        `b-tooltip--placement-${placement ?? 'top'}`,
        `b-tooltip--type-${type ?? 'default'}`,
        {
          'bew-glass-surface': (type ?? 'default') === 'default',
          'bew-glass-badge': type === 'dark',
        },
      ]"
    >
      {{ content }}
    </div>
    <slot />
  </span>
</template>

<style lang="scss" scoped>
.b-tooltip-wrapper {
  --uno: "flex items-center relative";

  .b-tooltip {
    --uno: "absolute px-2.5 lh-2em rounded-full pointer-events-none text-sm whitespace-nowrap";
    opacity: 0;
    scale: 0.95;
    visibility: hidden;
    transition:
      opacity var(--bew-glass-tempo-out) var(--bew-glass-ease),
      scale var(--bew-glass-tempo-out) var(--bew-glass-ease),
      visibility 0s linear var(--bew-glass-tempo-out);

    &--placement-right {
      --uno: "left-[calc(100%+0.5em)]";
    }

    &--placement-left {
      --uno: "right-[calc(100%+0.5em)]";
    }

    &--placement-top {
      --uno: "top--2.5em left-1/2 translate-x--1/2";
    }

    &--placement-bottom {
      --uno: "bottom--2.5em left-1/2 translate-x--1/2";
    }

    &--placement-bottom-left {
      --uno: "bottom--2.5em left--2";
    }

    &--placement-bottom-right {
      --uno: "bottom--2.5em right--2";
    }

    &--type-default {
      color: var(--bew-text-1);
      text-shadow: var(--bew-glass-text-shadow);
    }

    &--type-dark {
      background-color: rgb(18 18 22 / 76%);
      color: #fff;
    }

    &--type-white {
      color: hsl(217 19% 10%);
      background-color: rgb(255 255 255 / 84%);
      border: 1px solid rgb(15 23 42 / 12%);
      box-shadow: var(--bew-shadow-edge-glow-1), var(--bew-shadow-2);
      -webkit-backdrop-filter: var(--bew-filter-glass-badge);
      backdrop-filter: var(--bew-filter-glass-badge);

      &::after {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        padding: 1px;
        background: var(--bew-glass-rim-gradient);
        pointer-events: none;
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

  &:hover .b-tooltip,
  &:has(:focus-visible) .b-tooltip {
    opacity: 1;
    scale: 1;
    visibility: visible;
    transition:
      opacity var(--bew-glass-tempo-in) var(--bew-glass-ease),
      scale var(--bew-glass-tempo-in) var(--bew-glass-spring-ease),
      visibility 0s;
  }
}

:host(.disable-frosted-glass) .b-tooltip-wrapper .b-tooltip,
:root.disable-frosted-glass .b-tooltip-wrapper .b-tooltip {
  &--type-default {
    text-shadow: none;
  }

  &--type-dark {
    background-color: rgb(24 24 28 / 92%);
  }

  &--type-white {
    background-color: #fff;
    border-color: var(--bew-border-color);

    &::after {
      display: none;
    }
  }
}

:host(.disable-shadow) .b-tooltip-wrapper .b-tooltip,
:root.disable-shadow .b-tooltip-wrapper .b-tooltip {
  box-shadow: none;
}

@media (prefers-reduced-transparency: reduce) {
  .b-tooltip-wrapper .b-tooltip {
    &--type-default {
      text-shadow: none;
    }

    &--type-dark {
      background-color: rgb(24 24 28 / 94%);
    }

    &--type-white {
      background-color: #fff;

      &::after {
        display: none;
      }
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .b-tooltip-wrapper .b-tooltip {
    scale: 1;
  }
}
</style>
