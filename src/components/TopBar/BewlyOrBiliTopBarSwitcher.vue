<script setup lang="ts">
import { settings } from '~/logic'

function toggleBewlyTopBar() {
  settings.value.useOriginalBilibiliTopBar = !settings.value.useOriginalBilibiliTopBar
  settings.value.showTopBar = !settings.value.showTopBar
}
</script>

<template>
  <div
    class="group"
    pos="fixed top-0 right-0"
    z-10
    w-full
    flex="~ items-center justify-center"
    m="t-[calc(var(--bew-top-bar-height)-20px)]"
    p="t-30px"
  >
    <button
      pos="absolute"
      class="top-bar-switch bew-glass-control bew-glass-control--pill bew-glass-control--floating opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto"
      transform="translate-y--100% group-hover:translate-y-0 hover:translate-y-0 focus-visible:translate-y-0"
      flex="~ items-center gap-2"
      text="$bew-text-2 hover:$bew-text-1 sm"
      p="x-3 y-1.5" mt-2
      @click="toggleBewlyTopBar"
    >
      <i i-mingcute:transfer-3-line text-xs />
      <span>
        <template v-if="settings.showTopBar">
          {{ $t('topbar.switch_to_bili_top_bar') }}
        </template>
        <template v-else>
          {{ $t('topbar.switch_to_bewly_top_bar') }}
        </template>
      </span>
    </button>
  </div>
</template>

<style lang="scss" scoped>
.top-bar-switch {
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  transition:
    opacity var(--bew-glass-tempo-out) var(--bew-glass-ease),
    transform var(--bew-glass-tempo-in) var(--bew-glass-ease),
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &:hover {
    background-color: var(--bew-glass-control-hover);
  }
}
</style>
