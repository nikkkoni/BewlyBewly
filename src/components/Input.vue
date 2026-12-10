<script lang="ts" setup>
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

const inputRef = ref<HTMLInputElement | null>(null)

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
    class="bew-input bew-glass-control"
    :style="{ height, padding }"
    rounded="$bew-radius"
    flex="~ items-center gap-2"
    box-border
  >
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
.bew-input.bew-glass-control {
  --bew-input-recess-bg: linear-gradient(180deg, rgb(15 23 42 / 5%) 0%, transparent 48%, rgb(255 255 255 / 26%) 100%);
  --bew-input-lip: rgb(255 255 255 / 62%);

  background-color: color-mix(in srgb, var(--bew-glass-track-bg) 52%, var(--bew-glass-control));
  background-image: var(--bew-input-recess-bg);
  border: 1px solid var(--bew-glass-border);
  box-shadow:
    var(--bew-glass-track-shadow),
    inset 0 -1px 0 var(--bew-input-lip);
  transition:
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    border-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-in) var(--bew-glass-ease);

  &:hover:not(:focus-within) {
    background-color: color-mix(in srgb, var(--bew-glass-track-bg) 34%, var(--bew-glass-control-hover));
    border-color: color-mix(in srgb, var(--bew-glass-border) 58%, var(--bew-text-3));
  }

  &:focus-within {
    background-color: var(--bew-glass-control-hover);
    border-color: color-mix(in srgb, var(--bew-theme-color) 80%, white 12%);
    box-shadow:
      var(--bew-glass-track-shadow),
      0 0 0 1px var(--bew-theme-color-60),
      0 0 0 4px var(--bew-theme-color-20);
  }
}

.bew-input__field {
  min-width: 0;
  color: var(--bew-text-1);

  &::placeholder {
    color: var(--bew-text-3);
  }

  &:focus-visible {
    outline: none;
  }
}

.prefix,
.suffix {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  color: var(--bew-text-2);
}

:host(.dark) .bew-input.bew-glass-control,
:root.dark .bew-input.bew-glass-control {
  --bew-input-recess-bg: linear-gradient(180deg, rgb(0 0 0 / 28%) 0%, transparent 52%, rgb(255 255 255 / 7%) 100%);
  --bew-input-lip: rgb(255 255 255 / 14%);
}

:host(.disable-frosted-glass) .bew-input.bew-glass-control,
:root.disable-frosted-glass .bew-input.bew-glass-control {
  background-color: var(--bew-glass-control);
  background-image: none;
  box-shadow: none;

  &:focus-within {
    border-color: var(--bew-theme-color);
    box-shadow: 0 0 0 3px var(--bew-theme-color-20);
  }
}

:host(.disable-shadow) .bew-input.bew-glass-control,
:root.disable-shadow .bew-input.bew-glass-control {
  box-shadow: none;

  &:focus-within {
    border-color: var(--bew-theme-color);
    outline: 2px solid var(--bew-theme-color-30);
    outline-offset: 0;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .bew-input.bew-glass-control {
    background-color: var(--bew-glass-control);
    background-image: none;
  }
}
</style>
