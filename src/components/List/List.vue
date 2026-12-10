<script setup lang="ts">
withDefaults(defineProps<{
  highlightFirst?: boolean
  pinTop?: boolean
}>(), {
  highlightFirst: false,
})
</script>

<template>
  <div
    class="b-list"
    :class="{ 'highlight-first': highlightFirst, 'pin-top': pinTop }"
  >
    <slot />
  </div>
</template>

<style lang="scss" scoped>
.b-list {
  &.highlight-first :deep(.b-list-item:first-child) {
    background-color: color-mix(in srgb, var(--bew-fill-2) 68%, var(--bew-glass-control)) !important;
    box-shadow: var(--bew-shadow-edge-glow-1);
    font-weight: 700;
  }

  &.pin-top :deep(.b-list-item:first-child) {
    --uno: "sticky top-0 z-1";
  }

  &.pin-top.highlight-first :deep(.b-list-item:first-child) {
    background-color: var(--bew-glass-panel) !important;
  }
}

:host(.disable-frosted-glass) .b-list.highlight-first :deep(.b-list-item:first-child),
:root.disable-frosted-glass .b-list.highlight-first :deep(.b-list-item:first-child) {
  background-color: var(--bew-fill-2) !important;
}

:host(.disable-shadow) .b-list.highlight-first :deep(.b-list-item:first-child),
:root.disable-shadow .b-list.highlight-first :deep(.b-list-item:first-child) {
  box-shadow: none;
}
</style>
