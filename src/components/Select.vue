<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'

import LiquidGlass from '~/components/LiquidGlass.vue'
import { useGlassMotion, useSlidingGlassLens } from '~/composables/useGlassSpring'
import { settings } from '~/logic'

const props = defineProps<{
  options: OptionType[]
  modelValue: any
}>()

const emit = defineEmits(['update:modelValue', 'change'])

interface OptionType {
  value: any
  label: string
}

const triggerRef = ref<HTMLElement | null>(null)
const optionsListRef = ref<HTMLElement | null>(null)
const label = ref<string>('')
const showOptions = ref<boolean>(false)

const triggerMotion = useGlassMotion(triggerRef, {
  hoverScale: 1.02,
  pressScale: 1.045,
  maxGrowPx: 4,
  hoverWobble: 0.018,
  pull: true,
  maxPullPx: 5,
})

const {
  style: lensStyle,
  ready: lensReady,
  visible: lensVisible,
  update: lensUpdate,
} = useSlidingGlassLens(optionsListRef, '.bew-select-option--selected', {
  followHover: true,
  itemSelector: '.bew-select-option',
  hideWhenIdle: false,
  maxStretchX: 0.1,
  maxStretchY: 0.24,
})

function syncLabel() {
  if (props.options)
    label.value = `${props.options.find((item: OptionType) => item.value === props.modelValue)?.label}`
}

onUpdated(syncLabel)
onMounted(syncLabel)

watch(showOptions, async (open) => {
  if (!open)
    return
  await nextTick()
  lensUpdate(true)
})

watch([() => props.modelValue, () => props.options], async () => {
  syncLabel()
  if (!showOptions.value)
    return
  await nextTick()
  lensUpdate(false)
}, { deep: true })

function onClickOption(val: OptionType) {
  window.removeEventListener('click', closeOptions)
  label.value = val.label
  emit('update:modelValue', val.value)
  emit('change', val.value)
  showOptions.value = false
}

function closeOptions() {
  showOptions.value = false
}

/** when you click on it outside, the selection option will be turned off  */
function onMouseLeave() {
  window.addEventListener('click', closeOptions)
}

function onMouseEnter() {
  window.removeEventListener('click', closeOptions)
}

onBeforeUnmount(() => {
  window.removeEventListener('click', closeOptions)
})
</script>

<template>
  <div
    class="bew-select"
    pos="relative"
    @mouseleave="onMouseLeave"
    @mouseenter="onMouseEnter"
  >
    <div
      ref="triggerRef"
      class="bew-select-trigger bew-glass-control bew-glass-control--refracting"
      :class="{ 'is-open': showOptions }"
      :style="triggerMotion.style.value"
      p="x-4"
      rounded="$bew-radius"
      text="left $bew-text-1"
      cursor="pointer"
      flex="~"
      justify="between"
      items="center" w="full"
      box-border
      @click="showOptions = !showOptions"
    >
      <LiquidGlass
        class="bew-select__glass"
        variant="control"
        tier="micro"
        interactive
        :frost="0.3"
        :bevel="16"
        :strength="42"
        :active="showOptions || triggerMotion.hovered.value"
        :disabled="settings.disableFrostedGlass"
        :reduced="settings.reduceFrostedGlassBlur"
      />
      <div
        class="bew-select-label"
        truncate
        overflow="hidden"
        m="r-2"
        v-text="label === 'undefined' ? '' : label"
      />

      <!-- arrow -->
      <div
        class="bew-select-chevron"
        :class="{ 'is-open': showOptions }"
      />
    </div>
    <Transition name="dropdown" @after-enter="lensUpdate(true)">
      <div
        v-if="showOptions"
        class="bew-select-dropdown bew-glass-surface bew-refracting-popup"
        border="!0"
        pos="absolute"
        m="t-2"
        rounded="$bew-radius" z="10"
        w="full" overflow="hidden" will-change-transform transform-gpu
      >
        <LiquidGlass
          class="bew-select__popup-glass popup-material"
          variant="popover"
          :disabled="settings.disableFrostedGlass"
          :reduced="settings.reduceFrostedGlassBlur"
        />
        <div
          ref="optionsListRef"
          class="bew-select-options"
          flex="~ col gap-1"
          max-h-300px
        >
          <span
            v-show="lensReady && lensVisible"
            class="bew-glass-hover-lens bew-select__hover-lens"
            :style="lensStyle"
            aria-hidden="true"
          />
          <div
            v-for="option in options"
            :key="option.value"
            class="bew-select-option"
            :class="{
              'is-selected': option.value === modelValue,
              'bew-select-option--selected': option.value === modelValue,
            }"
            w="full"
            box-border
            cursor="pointer"
            @click="onClickOption(option)"
          >
            <span v-text="option.label" />
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style lang="scss" scoped>
.bew-select-trigger.bew-glass-control.bew-glass-control--refracting {
  --bew-select-hover-tint: rgb(255 255 255 / 20%);

  position: relative;
  isolation: isolate;
  min-height: 35px;
  padding-block: 6px;
  background-color: transparent;
  background-image: none;
  border: 0;
  box-shadow: var(--bew-shadow-1);
  user-select: none;
  transition-property: background-color, border-color, box-shadow, color, opacity;
  transition-duration: var(--bew-glass-tempo-out);
  transition-timing-function: var(--bew-glass-ease);

  > .bew-select__glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
  }

  &:hover:not(.is-open) {
    --bew-lens-tint: var(--bew-select-hover-tint);

    .bew-select-chevron {
      border-color: var(--bew-text-1);
    }
  }

  &.is-open {
    --bew-lens-tint: color-mix(in srgb, var(--bew-lens-tint-control) 74%, var(--bew-theme-color-20));
    box-shadow:
      0 0 0 1.25px color-mix(in srgb, var(--bew-theme-color) 76%, white 18%),
      0 0 0 4px var(--bew-theme-color-20),
      0 8px 22px -8px var(--bew-theme-color-40);
  }
}

.bew-select-label {
  position: relative;
  z-index: 1;
  text-shadow: var(--bew-glass-text-shadow);
}

.bew-select-chevron {
  position: relative;
  z-index: 1;
  display: inline-block;
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  margin-left: 8px;
  border-right: 1.75px solid var(--bew-text-2);
  border-bottom: 1.75px solid var(--bew-text-2);
  border-bottom-right-radius: 1px;
  transform: translateY(-2px) rotate(45deg);
  transition:
    transform var(--bew-glass-tempo-in) var(--bew-glass-spring-ease),
    border-color var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &.is-open {
    border-color: var(--bew-theme-color);
    transform: translateY(2px) rotate(225deg);
  }
}

.bew-select-dropdown.bew-refracting-popup {
  isolation: isolate;
  transform-origin: top center;

  > .bew-select__popup-glass {
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
    overflow: hidden;
    pointer-events: none;
  }
}

.bew-select-options {
  position: relative;
  z-index: 1;
  padding: 6px;
  overflow-y: auto;
}

.bew-select__hover-lens {
  border-radius: calc(var(--bew-radius) - 5px);
}

.bew-select-option {
  position: relative;
  z-index: 1;
  padding: 7px 10px;
  border-radius: calc(var(--bew-radius) - 5px);
  color: var(--bew-text-1);
  text-shadow: var(--bew-glass-text-shadow);
  transition:
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &.is-selected {
    background-color: color-mix(in srgb, var(--bew-theme-color) 16%, transparent);
    color: var(--bew-theme-color);
    font-weight: 600;
    box-shadow: inset 0 0 0 1px var(--bew-theme-color-30);
  }
}

.dropdown-enter-active {
  transition:
    opacity var(--bew-glass-tempo-in) var(--bew-glass-ease),
    transform var(--bew-glass-tempo-in) var(--bew-glass-spring-ease);
}

.dropdown-leave-active {
  transition:
    opacity var(--bew-glass-tempo-out) var(--bew-glass-ease),
    transform var(--bew-glass-tempo-out) var(--bew-glass-ease);
}

.dropdown-enter-from,
.dropdown-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.95);
}

:host(.dark) .bew-select-trigger.bew-glass-control.bew-glass-control--refracting,
:root.dark .bew-select-trigger.bew-glass-control.bew-glass-control--refracting {
  --bew-select-hover-tint: rgb(255 255 255 / 12%);
}

@mixin opaque-select {
  .bew-select-trigger.bew-glass-control.bew-glass-control--refracting {
    --bew-lens-tint: var(--bew-glass-control);
    background-color: var(--bew-glass-control);
    background-image: none;
    box-shadow: none;

    > .bew-select__glass {
      box-shadow: none;

      :deep(.lens-backdrop) {
        background: var(--bew-glass-control);
      }
    }

    &:hover:not(.is-open) {
      --bew-lens-tint: var(--bew-glass-control-hover);
      background-color: var(--bew-glass-control-hover);

      > .bew-select__glass :deep(.lens-backdrop) {
        background: var(--bew-glass-control-hover);
      }
    }

    &.is-open {
      --bew-lens-tint: var(--bew-glass-control);
      box-shadow:
        0 0 0 1px var(--bew-theme-color),
        0 0 0 3px var(--bew-theme-color-20);

      > .bew-select__glass :deep(.lens-backdrop) {
        background: var(--bew-glass-control);
      }
    }
  }

  .bew-select__hover-lens {
    display: none;
  }

  .bew-select-label,
  .bew-select-option {
    text-shadow: none;
  }

  .bew-select-option {
    &:hover:not(.is-selected) {
      background-color: var(--bew-fill-2);
    }

    &.is-selected {
      background-color: var(--bew-theme-color-20);
      box-shadow: inset 0 0 0 1px var(--bew-theme-color-30);
    }
  }
}

:host(.disable-frosted-glass) .bew-select,
:root.disable-frosted-glass .bew-select {
  @include opaque-select;
}

:host(.disable-shadow) .bew-select,
:root.disable-shadow .bew-select {
  .bew-select-trigger.bew-glass-control.bew-glass-control--refracting {
    box-shadow: none;

    > .bew-select__glass {
      box-shadow: none;
    }

    &.is-open {
      outline: 2px solid var(--bew-theme-color-30);
      outline-offset: 0;
    }
  }

  .bew-select-option.is-selected {
    box-shadow: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .bew-select,
  :host(.dark) .bew-select,
  :root.dark .bew-select {
    @include opaque-select;
  }
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .bew-select,
  :host(.dark) .bew-select,
  :root.dark .bew-select {
    @include opaque-select;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dropdown-enter-from,
  .dropdown-leave-to {
    transform: none;
  }
}
</style>
