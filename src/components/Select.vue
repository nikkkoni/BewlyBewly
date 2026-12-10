<script setup lang="ts">
const props = defineProps<{
  options: OptionType[]
  modelValue: any
}>()

const emit = defineEmits(['update:modelValue', 'change'])

interface OptionType {
  value: any
  label: string
}

const label = ref<string>('')
const showOptions = ref<boolean>(false)

onUpdated(() => {
  // fix the issue when the dropdown menu text doesn't update in real-time based on the updated page language
  if (props.options)
    label.value = `${props.options.find((item: OptionType) => item.value === props.modelValue)?.label}`
})

onMounted(() => {
  if (props.options)
    label.value = `${props.options.find((item: OptionType) => item.value === props.modelValue)?.label}`
})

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
    pos="relative"
    @mouseleave="onMouseLeave"
    @mouseenter="onMouseEnter"
  >
    <div
      class="bew-select-trigger bew-glass-control"
      :class="{ 'is-open': showOptions }"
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
      <div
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
    <Transition name="dropdown">
      <div
        v-if="showOptions"
        class="bew-select-dropdown bew-glass-surface"
        pos="absolute"
        m="t-2"
        rounded="$bew-radius" z="1"
        w="full" overflow="hidden" will-change-transform transform-gpu
      >
        <div
          class="bew-select-options"
          flex="~ col gap-1"
          max-h-300px overflow-y-overlay
        >
          <div
            v-for="option in options"
            :key="option.value"
            class="bew-select-option"
            :class="{ 'is-selected': option.value === modelValue }"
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
.bew-select-trigger.bew-glass-control {
  --bew-select-recess-bg: linear-gradient(180deg, rgb(15 23 42 / 5%) 0%, transparent 48%, rgb(255 255 255 / 26%) 100%);
  --bew-select-lip: rgb(255 255 255 / 62%);

  min-height: 35px;
  padding-block: 6px;
  background-color: color-mix(in srgb, var(--bew-glass-track-bg) 52%, var(--bew-glass-control));
  background-image: var(--bew-select-recess-bg);
  border: 1px solid var(--bew-glass-border);
  box-shadow:
    var(--bew-glass-track-shadow),
    inset 0 -1px 0 var(--bew-select-lip);
  user-select: none;
  transition:
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    border-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-in) var(--bew-glass-ease);

  &:hover:not(.is-open) {
    background-color: color-mix(in srgb, var(--bew-glass-track-bg) 34%, var(--bew-glass-control-hover));
    border-color: color-mix(in srgb, var(--bew-glass-border) 58%, var(--bew-text-3));

    .bew-select-chevron {
      border-color: var(--bew-text-2);
    }
  }

  &.is-open {
    background-color: var(--bew-glass-control-hover);
    border-color: color-mix(in srgb, var(--bew-theme-color) 80%, white 12%);
    box-shadow:
      var(--bew-glass-track-shadow),
      0 0 0 1px var(--bew-theme-color-60),
      0 0 0 4px var(--bew-theme-color-20);
  }
}

.bew-select-chevron {
  display: inline-block;
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  margin-left: 8px;
  border-right: 1.75px solid var(--bew-text-3);
  border-bottom: 1.75px solid var(--bew-text-3);
  border-bottom-right-radius: 1px;
  transform: translateY(-2px) rotate(45deg);
  transition:
    transform var(--bew-glass-tempo-in) var(--bew-glass-ease),
    border-color var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &.is-open {
    border-color: var(--bew-theme-color);
    transform: translateY(2px) rotate(225deg);
  }
}

.bew-select-options {
  position: relative;
  z-index: 1;
  padding: 6px;
  overflow-y: auto;
}

.bew-select-option {
  padding: 7px 10px;
  border-radius: calc(var(--bew-radius) - 5px);
  color: var(--bew-text-1);
  transition:
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &:hover:not(.is-selected) {
    background-color: color-mix(in srgb, var(--bew-fill-2) 60%, var(--bew-glass-surface-subtle-bg));
  }

  &.is-selected {
    background-color: var(--bew-theme-color-20);
    color: var(--bew-theme-color);
    font-weight: 600;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 26%),
      inset 0 0 0 1px var(--bew-theme-color-30);
  }
}

.dropdown-enter-active {
  transition:
    opacity var(--bew-glass-tempo-in) var(--bew-glass-ease),
    transform var(--bew-glass-tempo-in) var(--bew-glass-ease);
}

.dropdown-leave-active {
  transition:
    opacity var(--bew-glass-tempo-out) var(--bew-glass-ease),
    transform var(--bew-glass-tempo-out) var(--bew-glass-ease);
}

.dropdown-enter-from,
.dropdown-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.97);
}

:host(.dark) .bew-select-trigger.bew-glass-control,
:root.dark .bew-select-trigger.bew-glass-control {
  --bew-select-recess-bg: linear-gradient(180deg, rgb(0 0 0 / 28%) 0%, transparent 52%, rgb(255 255 255 / 7%) 100%);
  --bew-select-lip: rgb(255 255 255 / 14%);
}

:host(.disable-frosted-glass) .bew-select-trigger.bew-glass-control,
:root.disable-frosted-glass .bew-select-trigger.bew-glass-control {
  background-color: var(--bew-glass-control);
  background-image: none;
  box-shadow: none;

  &.is-open {
    border-color: var(--bew-theme-color);
    box-shadow: 0 0 0 3px var(--bew-theme-color-20);
  }
}

:host(.disable-frosted-glass) .bew-select-option,
:root.disable-frosted-glass .bew-select-option {
  &:hover:not(.is-selected) {
    background-color: var(--bew-fill-2);
  }

  &.is-selected {
    box-shadow: inset 0 0 0 1px var(--bew-theme-color-30);
  }
}

:host(.disable-shadow) .bew-select-trigger.bew-glass-control,
:root.disable-shadow .bew-select-trigger.bew-glass-control {
  box-shadow: none;

  &.is-open {
    border-color: var(--bew-theme-color);
    outline: 2px solid var(--bew-theme-color-30);
    outline-offset: 0;
  }
}

:host(.disable-shadow) .bew-select-option.is-selected,
:root.disable-shadow .bew-select-option.is-selected {
  box-shadow: none;
}

@media (prefers-reduced-transparency: reduce) {
  .bew-select-trigger.bew-glass-control {
    background-color: var(--bew-glass-control);
    background-image: none;
  }
}
</style>
