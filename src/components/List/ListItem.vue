<script setup lang="ts">

</script>

<template>
  <div
    class="b-list-item"
    p="x-4 y-2"
    flex="~ gap-2"
  >
    <slot />
  </div>
</template>

<style lang="scss" scoped>
.b-list-item {
  border-radius: calc(var(--bew-radius) - 4px);
  transition:
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    box-shadow var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &:nth-child(odd) {
    background-color: color-mix(in srgb, var(--bew-glass-surface-subtle-bg) 72%, var(--bew-fill-1));
  }

  &:hover {
    background-color: color-mix(in srgb, var(--bew-fill-2) 60%, var(--bew-glass-surface-subtle-bg));
    box-shadow: var(--bew-shadow-edge-glow-1);
  }

  &:active {
    background-color: color-mix(in srgb, var(--bew-fill-2) 82%, var(--bew-glass-surface-subtle-bg));
  }

  > * {
    --uno: "flex items-center flex-1 shrink-0";
  }

  & + & {
    --uno: "mt-1 border-$bew-border-color";
  }
}

:host(.disable-frosted-glass) .b-list-item,
:root.disable-frosted-glass .b-list-item {
  &:nth-child(odd) {
    background-color: var(--bew-fill-1);
  }

  &:hover,
  &:active {
    background-color: var(--bew-fill-2);
  }
}

:host(.disable-shadow) .b-list-item:hover,
:root.disable-shadow .b-list-item:hover {
  box-shadow: none;
}
</style>
