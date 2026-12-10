<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { useSlidingGlassLens } from '~/composables/useGlassSpring'
import { settings } from '~/logic'
import { getUserID } from '~/utils/main'

const { t } = useI18n()
const listRef = ref<HTMLElement | null>(null)
const { style: hoverLensStyle } = useSlidingGlassLens(listRef, '', {
  followHover: true,
  itemSelector: '.popup-row',
  hideWhenIdle: true,
  maxStretchX: 0.1,
  maxStretchY: 0.24,
})

const list = computed((): { name: string, url: string, icon: string }[] => [
  { name: t('topbar.notifications'), url: '//message.bilibili.com', icon: 'i-mingcute:notification-line' },
  { name: t('topbar.moments'), url: '//t.bilibili.com/', icon: 'i-tabler:windmill' },
  { name: t('topbar.favorites'), url: `//space.bilibili.com/${getUserID() ?? ''}/favlist`, icon: 'i-mingcute:star-line' },
  { name: t('topbar.history'), url: '//www.bilibili.com/history', icon: 'i-mingcute:time-line' },
  { name: t('topbar.watch_later'), url: '//www.bilibili.com/watchlater/#/list', icon: 'i-mingcute:carplay-line' },
  { name: t('topbar.creative_center'), url: '//member.bilibili.com/platform/home', icon: 'i-mingcute:bulb-line' },
])
</script>

<template>
  <div
    class="bew-glass-surface bew-refracting-popup"
    border="!0"
    h="[calc(100vh-100px)]" max-h-280px
    w="180px"
    rounded="$bew-radius"
  >
    <LiquidGlass
      class="popup-material"
      variant="popover"
      :disabled="settings.disableFrostedGlass"
      :reduced="settings.reduceFrostedGlassBlur"
    />
    <div pos="relative" z="1" h-full rounded="inherit" overflow-y-auto>
      <div
        ref="listRef"
        class="popup-list"
        pos="relative"
        p="3"
        flex="~ col gap-1"
      >
        <span
          v-if="!settings.disableFrostedGlass"
          aria-hidden="true"
          class="bew-glass-hover-lens"
          :style="hoverLensStyle"
        />
        <ALink
          v-for="item in list"
          :key="item.name"
          :href="item.url"
          class="group popup-row"
          :class="{ 'is-solid': settings.disableFrostedGlass }"
          type="topBar"
          pos="relative"
          z="1"
          p="x-3 y-2"
          rounded="10px"
          flex="~"
          items="center"
        >
          <i :class="item.icon" class="mr-3 shrink-0" text="$bew-text-2 group-hover:$bew-text-1" transition-colors duration-200 />
          <span class="flex-1">{{ item.name }}</span>
        </ALink>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.popup-list {
  text-shadow: var(--bew-glass-text-shadow);
}

.popup-row {
  transition:
    background-color var(--bew-glass-tempo-out) var(--bew-glass-ease),
    color var(--bew-glass-tempo-out) var(--bew-glass-ease);

  &.is-solid:hover {
    background-color: var(--bew-fill-2);
  }
}

:host(.disable-frosted-glass),
:root.disable-frosted-glass {
  .bew-glass-hover-lens {
    display: none;
  }

  .popup-row:hover {
    background-color: var(--bew-fill-2);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .bew-glass-hover-lens {
    display: none;
  }

  .popup-row:hover {
    background-color: var(--bew-fill-2);
  }
}
</style>
